import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { CLOCK, type Clock } from '../../../common/clock';
import { type Database, DB } from '../../../db/db.module';
import { AuditService } from '../../audit/audit.service';
import { AuthSessionStore } from '../auth/auth-session-store';
import { KnownDevices } from '../auth/known-devices';
import { LoginBlock } from '../auth/login-block';
import { authTokens, users } from '../identity.schema';
import { hashPassword } from '../password/password-hasher';
import {
  checkPasswordPolicy,
  type PasswordOwner,
  type PasswordPolicyViolation,
} from '../password/password-policy';
import { findActiveUserByEmail } from '../users.repository';

export type LinkPurpose = 'activation' | 'password_reset' | 'email_change' | 'support_link';

export type LinkProblem =
  | { state: 'unknown' }
  | { state: 'expired'; expiredAt: Date }
  | { state: 'used'; usedAt: Date }
  | { state: 'replaced' }
  | { state: 'blocked' };
export type LinkStatus = { state: 'ok'; expiresAt: Date } | LinkProblem;
/** Kết quả bấm liên kết đổi email; `previousEmail` chỉ để lớp trên gửi thư báo, không trả cho người gọi HTTP. */
export type ConfirmEmailResult =
  | { state: 'ok'; previousEmail: string | null; userId: string; newEmail: string }
  | LinkProblem
  | { state: 'email_taken' };

export type ConsumeResult =
  | { state: 'ok' }
  | LinkProblem
  | { state: 'policy'; violations: PasswordPolicyViolation[] };

/** Người dùng tự bấm liên kết nên không có phiên đăng nhập: nhật ký ghi IP và trình duyệt của yêu cầu. */
export interface LinkClient {
  ip: string | null;
  userAgent: string | null;
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** Hạn từng loại (Q381): kích hoạt 7 ngày, đặt lại 60 phút, đổi email 24 giờ, liên kết hỗ trợ 60 phút. */
const TTL_MS: Record<LinkPurpose, number> = {
  activation: 7 * DAY,
  password_reset: 60 * MINUTE,
  email_change: DAY,
  support_link: 60 * MINUTE,
};

interface LinkOwner extends PasswordOwner {
  activatedAt: Date | null;
  hasPassword: boolean;
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * Liên kết một lần (ADR-0009): `issue` sinh mã, `consume` dùng mã đặt mật khẩu. Mọi chi tiết (băm, hạn, một lần dùng,
 * vô hiệu mã cũ, thu hồi phiên, nhật ký) nằm bên trong; người gọi chỉ nhận kết quả có kiểu.
 */
@Injectable()
export class AuthLinks {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly sessions: AuthSessionStore,
    private readonly loginBlock: LoginBlock,
    private readonly knownDevices: KnownDevices,
  ) {}

  /** Phát hành mã mới và vô hiệu mã cũ cùng loại của người đó (mỗi loại chỉ một mã còn hiệu lực). */
  async issue(
    userId: string,
    purpose: LinkPurpose,
    options: { newEmail?: string; createdBy?: string; reason?: string } = {},
  ): Promise<{ token: string; expiresAt: Date }> {
    const now = this.clock.now();
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(now.getTime() + TTL_MS[purpose]);
    await this.db.transaction(async (tx) => {
      await tx
        .update(authTokens)
        .set({ replacedAt: now })
        .where(
          and(
            eq(authTokens.userId, userId),
            eq(authTokens.purpose, purpose),
            isNull(authTokens.usedAt),
            isNull(authTokens.replacedAt),
          ),
        );
      await tx.insert(authTokens).values({
        userId,
        purpose,
        tokenHash: hashToken(token),
        newEmail: options.newEmail ?? null,
        createdBy: options.createdBy ?? null,
        reason: options.reason ?? null,
        expiresAt,
        createdAt: now,
      });
    });
    return { token, expiresAt };
  }

  /** Vô hiệu mọi mã chưa dùng của người đó thuộc các loại này (ví dụ khi sửa email: mã gửi tới email cũ không được sống tiếp). */
  async revokeActive(
    userId: string,
    purposes: LinkPurpose[],
    executor: Pick<Database, 'update'> = this.db,
  ): Promise<void> {
    await executor
      .update(authTokens)
      .set({ replacedAt: this.clock.now() })
      .where(
        and(
          eq(authTokens.userId, userId),
          inArray(authTokens.purpose, purposes),
          isNull(authTokens.usedAt),
          isNull(authTokens.replacedAt),
        ),
      );
  }

  /** Xem mã còn dùng được không mà không tiêu mã (trang hiển thị trước khi người dùng gõ mật khẩu). */
  async status(token: string, purpose: LinkPurpose): Promise<LinkStatus> {
    const found = await this.evaluate(token, purpose);
    return 'problem' in found ? found.problem : { state: 'ok', expiresAt: found.link.expiresAt };
  }

  async consume(
    token: string,
    purpose: LinkPurpose,
    newPassword: string,
    client: LinkClient,
  ): Promise<ConsumeResult> {
    const found = await this.evaluate(token, purpose);
    if ('problem' in found) return found.problem;
    const { link, owner } = found;

    // Vi phạm chính sách thì từ chối mà KHÔNG tiêu mã: người dùng gõ lại được.
    const violations = checkPasswordPolicy(newPassword, owner);
    if (violations.length > 0) return { state: 'policy', violations };

    const now = this.clock.now();
    const passwordHash = await hashPassword(newPassword);
    const claimed = await this.db.transaction(async (tx) => {
      // Nhận mã bằng một câu lệnh có điều kiện: hai lần dùng đồng thời thì chỉ một lần nhận được.
      const [taken] = await tx
        .update(authTokens)
        .set({ usedAt: now })
        .where(
          and(eq(authTokens.id, link.id), isNull(authTokens.usedAt), isNull(authTokens.replacedAt)),
        )
        .returning({ id: authTokens.id });
      if (!taken) return false;
      await tx
        .update(users)
        .set({
          passwordHash,
          mustChangePassword: false,
          passwordExpiresAt: null,
          activatedAt: owner.activatedAt ?? now,
          // Liên kết hỗ trợ không chứng minh được hộp thư là của chính chủ (Q377): giữ nguyên trạng thái xác thực.
          ...(link.purpose === 'support_link' ? {} : { emailVerifiedAt: now }),
        })
        .where(eq(users.id, link.userId));
      // Đã đặt mật khẩu xong: mọi liên kết hỗ trợ còn lại của người này chết (không để sót liên kết đặt lại mật khẩu).
      await tx
        .update(authTokens)
        .set({ replacedAt: now })
        .where(
          and(
            eq(authTokens.userId, link.userId),
            eq(authTokens.purpose, 'support_link'),
            isNull(authTokens.usedAt),
            isNull(authTokens.replacedAt),
          ),
        );
      // Chỉ ghi việc đã làm, IP và trình duyệt; tuyệt đối không ghi mật khẩu hay mã.
      await this.audit.record(
        {
          actor: { id: link.userId, ip: client.ip },
          // Quy tắc trạng thái: chưa có mật khẩu là Chờ kích hoạt (không dựa vào `activated_at`, có thể rỗng ở dữ liệu cũ).
          action: owner.hasPassword ? 'account.password-reset' : 'account.activated',
          entityType: 'user',
          entityId: link.userId,
          after: {
            userAgent: client.userAgent,
            ...(link.purpose === 'support_link' ? { via: 'support_link' } : {}),
          },
        },
        tx,
      );
      return true;
    });
    if (!claimed) {
      const [latest] = await this.db
        .select({ usedAt: authTokens.usedAt })
        .from(authTokens)
        .where(eq(authTokens.id, link.id));
      return latest?.usedAt ? { state: 'used', usedAt: latest.usedAt } : { state: 'replaced' };
    }
    await this.sessions.revokeAllForUser(link.userId, 'password_reset');
    // Có mật khẩu mới thì mọi khóa đăng nhập tạm theo cặp (tài khoản, IP) hết ý nghĩa: người dùng vào được ngay (7d-3).
    await this.loginBlock.clear(link.userId);
    await this.knownDevices.forget(link.userId);
    return { state: 'ok' };
  }

  /**
   * Bấm liên kết đổi email (hoặc xác thực email đang lưu): email chỉ đổi lúc này, không phải lúc xin. Người bấm không cần
   * đăng nhập (có thể mở trên máy khác); việc chứng minh là họ nhận được thư ở địa chỉ mới.
   */
  async confirmEmail(token: string, client: LinkClient): Promise<ConfirmEmailResult> {
    const found = await this.evaluate(token, 'email_change');
    if ('problem' in found) return found.problem;
    const { link } = found;
    if (!link.newEmail) return { state: 'unknown' };
    // Trong lúc chờ liên kết, người khác có thể đã lấy địa chỉ này: kiểm lại trước khi đổi.
    const holder = await findActiveUserByEmail(this.db, link.newEmail);
    if (holder && holder.id !== link.userId) return { state: 'email_taken' };

    const now = this.clock.now();
    let previousEmail: string | null = null;
    const claimed = await this.db.transaction(async (tx) => {
      const [taken] = await tx
        .update(authTokens)
        .set({ usedAt: now })
        .where(
          and(eq(authTokens.id, link.id), isNull(authTokens.usedAt), isNull(authTokens.replacedAt)),
        )
        .returning({ id: authTokens.id });
      if (!taken) return false;
      const [before] = await tx
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, link.userId));
      previousEmail = before?.email ?? null;
      await tx
        .update(users)
        .set({ email: link.newEmail, emailVerifiedAt: now })
        .where(eq(users.id, link.userId));
      await this.audit.record(
        {
          actor: { id: link.userId, ip: client.ip },
          action: 'account.email-changed',
          entityType: 'user',
          entityId: link.userId,
          before: { email: before?.email ?? null },
          after: { email: link.newEmail, userAgent: client.userAgent },
        },
        tx,
      );
      return true;
    });
    if (!claimed) return { state: 'replaced' };
    return { state: 'ok', previousEmail, userId: link.userId, newEmail: link.newEmail };
  }

  /** Chủ của mã (không kiểm trạng thái), để gửi thư báo sau khi dùng xong. */
  async ownerOf(token: string): Promise<{ id: string; email: string | null } | null> {
    const [row] = await this.db
      .select({ id: users.id, email: users.email })
      .from(authTokens)
      .innerJoin(users, eq(users.id, authTokens.userId))
      .where(eq(authTokens.tokenHash, hashToken(token)));
    return row ?? null;
  }

  /**
   * Liên kết hỗ trợ (`support_link`) mở được ở cả trang kích hoạt lẫn trang đặt lại mật khẩu: cả hai đều là "đặt mật khẩu",
   * và người dùng luôn được báo đúng trạng thái (đã dùng, hết hạn…) thay vì "liên kết lạ". Các loại khác phải đúng loại.
   */
  private acceptsPurpose(actual: LinkPurpose, requested: LinkPurpose): boolean {
    if (actual === requested) return true;
    return (
      actual === 'support_link' && (requested === 'activation' || requested === 'password_reset')
    );
  }

  /**
   * Thứ tự kiểm: mã lạ hoặc sai loại (không nêu chi tiết), đã dùng, bị thay, hết hạn, tài khoản bị chặn.
   * Còn hạn tới trước `expires_at`, hết hạn từ đúng lúc đó.
   */
  private async evaluate(
    token: string,
    purpose: LinkPurpose,
  ): Promise<
    { link: typeof authTokens.$inferSelect; owner: LinkOwner } | { problem: LinkProblem }
  > {
    const [row] = await this.db
      .select({
        link: authTokens,
        status: users.status,
        removedAt: users.removedAt,
        activatedAt: users.activatedAt,
        username: users.username,
        email: users.email,
        code: users.code,
        hasPassword: sql<boolean>`${users.passwordHash} IS NOT NULL`,
      })
      .from(authTokens)
      .innerJoin(users, eq(users.id, authTokens.userId))
      .where(eq(authTokens.tokenHash, hashToken(token)));
    if (!row || !this.acceptsPurpose(row.link.purpose, purpose)) {
      return { problem: { state: 'unknown' } };
    }
    const { link } = row;
    if (link.usedAt) return { problem: { state: 'used', usedAt: link.usedAt } };
    if (link.replacedAt) return { problem: { state: 'replaced' } };
    if (this.clock.now().getTime() >= link.expiresAt.getTime()) {
      return { problem: { state: 'expired', expiredAt: link.expiresAt } };
    }
    if (row.removedAt || row.status === 'locked') return { problem: { state: 'blocked' } };
    return {
      link,
      owner: {
        username: row.username,
        email: row.email,
        code: row.code,
        activatedAt: row.activatedAt,
        hasPassword: row.hasPassword,
      },
    };
  }
}
