import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { Actor } from '../../../common/actor';
import { ApiError, type ApiErrorCode } from '../../../common/api-error';
import { CLOCK, type Clock } from '../../../common/clock';
import { type Database, DB } from '../../../db/db.module';
import { AuditService } from '../../audit/audit.service';
import { loginEvents, users } from '../identity.schema';
import { hashPassword, verifyPassword } from '../password/password-hasher';
import { checkPasswordPolicy } from '../password/password-policy';
import { UsersRepository } from '../users.repository';
import type { AuthenticatedUser } from './auth.types';
import { type AuthSessionMeta, AuthSessionStore } from './auth-session-store';
import { KnownDevices } from './known-devices';
import { LoginBlock } from './login-block';
import { LoginRateLimiter } from './login-rate-limiter';
import { networkOf } from './rate-key';

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly usersRepo: UsersRepository,
    private readonly authSessions: AuthSessionStore,
    private readonly rateLimiter: LoginRateLimiter,
    private readonly loginBlock: LoginBlock,
    private readonly knownDevices: KnownDevices,
    private readonly audit: AuditService,
  ) {}

  async login(rawIdentifier: string, password: string, meta: AuthSessionMeta) {
    const identifier = rawIdentifier.trim();
    let found: ReturnType<UsersRepository['findActiveByIdentifier']> | undefined;
    const lookup = () => {
      found ??= this.usersRepo.findActiveByIdentifier(identifier);
      return found;
    };
    // Chỉ tra người dùng trước khi đếm khi trình duyệt gửi mã thiết bị: gửi dồn không kèm mã bị chặn trước khi tra người dùng.
    const candidate = meta.knownDevice ? await lookup() : undefined;
    const device = candidate
      ? await this.knownDevices.sourceOf(candidate.id, meta.knownDevice)
      : null;
    const allowed =
      candidate && device
        ? await this.rateLimiter.allowKnownDevice(candidate.id, device)
        : await this.rateLimiter.allow(meta.ip, identifier);
    if (!allowed) {
      if (await this.rateLimiter.firstRefusal(meta.ip)) {
        await this.recordLogin({ userId: null, identifier, failureReason: 'RATE_LIMITED', meta });
      }
      throw new ApiError('RATE_LIMITED');
    }
    const user = await lookup();
    // Khóa tạm theo nguồn: Thiết bị quen, hoặc mạng của địa chỉ.
    const source = device ?? networkOf(meta.ip);
    const fail = async (code: ApiErrorCode): Promise<never> => {
      await this.recordLogin({ userId: user?.id ?? null, identifier, failureReason: code, meta });
      throw new ApiError(code);
    };

    // Luôn chạy Argon2 và chỉ báo bị chặn khi mật khẩu đúng: sai mật khẩu thì mọi trường hợp đều trả cùng
    // một lỗi, nên không dò được tài khoản nào tồn tại qua thời gian phản hồi hay mã lỗi.
    const passwordOk = await verifyPassword(user?.passwordHash ?? null, password);
    if (!user) return fail('INVALID_CREDENTIALS');
    const blocked = await this.loginBlock.isBlocked(user.id, source);
    if (!passwordOk) {
      if (!blocked) await this.loginBlock.registerFailure(user.id, source);
      return fail('INVALID_CREDENTIALS');
    }
    if (blocked) return fail('LOGIN_TEMPORARILY_BLOCKED');
    if (user.status === 'locked') return fail('ACCOUNT_LOCKED');
    if (user.passwordExpiresAt && this.clock.now() >= user.passwordExpiresAt) {
      return fail('TEMPORARY_PASSWORD_EXPIRED');
    }

    await this.loginBlock.clearPair(user.id, source);
    return this.startSession(user, identifier, meta);
  }

  /** Mở Phiên đăng nhập cho người đã được xác thực bằng cách khác (mật khẩu hoặc nhận Lời mời). */
  async startSession(
    user: { id: string; isAdmin: boolean },
    identifier: string,
    meta: AuthSessionMeta,
  ) {
    await this.db.update(users).set({ lastLoginAt: this.clock.now() }).where(eq(users.id, user.id));
    const session = await this.authSessions.create(user, meta);
    const deviceId = await this.knownDevices.remember(user.id, meta.knownDevice);
    await this.recordLogin({ userId: user.id, identifier, failureReason: null, meta });
    return { token: session.token, maxAgeSeconds: session.maxAgeSeconds, deviceId };
  }

  async changePassword(
    user: AuthenticatedUser,
    authSessionId: string,
    currentPassword: string,
    newPassword: string,
    actor: Actor,
    knownDevice?: string,
  ) {
    const row = await this.usersRepo.findById(user.id);
    if (!row || !(await verifyPassword(row.passwordHash, currentPassword))) {
      throw new ApiError('WRONG_CURRENT_PASSWORD');
    }
    const violations = checkPasswordPolicy(newPassword, user);
    if (violations.length > 0) throw new ApiError('PASSWORD_POLICY', { violations });

    await this.db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({
          passwordHash: await hashPassword(newPassword),
          mustChangePassword: false,
          passwordExpiresAt: null,
        })
        .where(eq(users.id, user.id));
      // Chỉ ghi việc đã đổi, tuyệt đối không ghi mật khẩu.
      await this.audit.record(
        { actor, action: 'account.change-password', entityType: 'user', entityId: user.id },
        tx,
      );
    });
    await this.authSessions.revokeAllForUser(user.id, 'password_changed', authSessionId);
    await this.knownDevices.forget(user.id, knownDevice);
  }

  /** Ghi lịch sử đăng nhập; `failureReason` null nghĩa là thành công. */
  private async recordLogin(event: {
    userId: string | null;
    identifier: string;
    failureReason: ApiErrorCode | null;
    meta: AuthSessionMeta;
  }): Promise<void> {
    await this.db.insert(loginEvents).values({
      userId: event.userId,
      identifierTried: event.identifier.slice(0, 320),
      success: event.failureReason === null,
      failureReason: event.failureReason,
      ip: event.meta.ip,
      userAgent: event.meta.userAgent,
      at: this.clock.now(),
    });
  }
}
