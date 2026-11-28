import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';
import { CLOCK, type Clock } from '../../../common/clock';
import { REDIS } from '../../../redis/redis.module';

export const KNOWN_DEVICE_TTL_MS = 180 * 24 * 3_600_000;
const MAX_DEVICES_PER_USER = 10;
/** 256 bit viết base64url. */
const DEVICE_ID = /^[A-Za-z0-9_-]{43}$/;

const hashOf = (deviceId: string) => createHash('sha256').update(deviceId).digest('hex');
/** Tập thiết bị của một người: điểm là mốc hết hạn. */
const userKey = (userId: string) => `auth:known:${userId}`;
/** Đánh dấu mã do hệ thống cấp, để không nhận mã máy khách tự đặt. */
const issuedKey = (hash: string) => `auth:device:${hash}`;

/**
 * Thiết bị quen (ADR-0010): trình duyệt đã đăng nhập đúng một tài khoản. Chỉ giữ bản băm, trong Redis: mất thì mọi máy thành lạ cho
 * tới lần đăng nhập đúng kế tiếp (ADR-0002).
 */
@Injectable()
export class KnownDevices {
  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Nguồn đếm riêng nếu người này từng đăng nhập đúng trên thiết bị đó và chưa hết hạn; `null` nếu là máy lạ. */
  async sourceOf(userId: string, deviceId: string | undefined): Promise<string | null> {
    if (!deviceId || !DEVICE_ID.test(deviceId)) return null;
    const hash = hashOf(deviceId);
    const expiresAt = await this.redis.zscore(userKey(userId), hash);
    if (expiresAt === null || Number(expiresAt) <= this.clock.now().getTime()) return null;
    return `device:${hash}`;
  }

  /**
   * Nhớ thiết bị sau khi đăng nhập đúng, và trả mã để đặt cookie. Giữ mã đang có nếu do hệ thống cấp (máy dùng chung nhớ được nhiều
   * người), không thì cấp mã mới.
   */
  async remember(userId: string, deviceId: string | undefined): Promise<string> {
    const reusable =
      deviceId !== undefined &&
      DEVICE_ID.test(deviceId) &&
      (await this.redis.exists(issuedKey(hashOf(deviceId)))) === 1;
    const id = reusable ? deviceId : randomBytes(32).toString('base64url');
    const hash = hashOf(id);
    const now = this.clock.now().getTime();
    const key = userKey(userId);
    await this.redis
      .multi()
      .zadd(key, now + KNOWN_DEVICE_TTL_MS, hash)
      .zremrangebyscore(key, '-inf', now)
      // Chỉ giữ những thiết bị dùng gần nhất.
      .zremrangebyrank(key, 0, -(MAX_DEVICES_PER_USER + 1))
      .pexpire(key, KNOWN_DEVICE_TTL_MS)
      .set(issuedKey(hash), '1', 'PX', KNOWN_DEVICE_TTL_MS)
      .exec();
    return id;
  }

  /** Quên mọi thiết bị của một người, trừ `keep` (thiết bị đang dùng để đổi mật khẩu). */
  async forget(userId: string, keep?: string): Promise<void> {
    const key = userKey(userId);
    const kept = keep && DEVICE_ID.test(keep) ? hashOf(keep) : null;
    const others = (await this.redis.zrange(key, '0', '-1')).filter((hash) => hash !== kept);
    if (others.length > 0) await this.redis.zrem(key, ...others);
  }
}
