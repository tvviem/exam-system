import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Redis } from 'ioredis';
import { ApiError } from '../../common/api-error';
import { CLOCK, type Clock } from '../../common/clock';
import { REDIS } from '../../redis/redis.module';

/** Mỗi tài khoản: nhập sai Mã ván quá `max` lần trong `windowMs` thì khóa `lockMs` (Q636). */
export const JOIN_ACCOUNT_LIMIT = { max: 5, windowMs: 60_000, lockMs: 5 * 60_000 };
/**
 * Mỗi địa chỉ IP, gộp mọi tài khoản. Cao hơn nhiều so với mức tài khoản vì cả lớp thường dùng chung một Wi-Fi (một IP): hạn
 * mức thấp sẽ khóa oan cả lớp khi vài bạn gõ nhầm. Đủ chặn một chỗ chạy nhiều tài khoản để dò mã (docs/plan/van-choi-xoa-va-bao-ve-ma-van.md mục 3.2).
 */
export const JOIN_IP_LIMIT = { max: 100, windowMs: 5 * 60_000, lockMs: 5 * 60_000 };

type Limit = typeof JOIN_ACCOUNT_LIMIT;

// Ghi một lần nhập sai (thời điểm lấy từ Clock nên kiểm thử tua được): xóa các lần cũ quá cửa sổ, thêm lần này, đủ `max` thì
// đặt khóa tới `now + lockMs` và xóa bộ đếm để hết khóa thì đếm lại từ đầu. Trả số lần sai trong cửa sổ.
const FAIL_SCRIPT = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', tonumber(ARGV[1]) - tonumber(ARGV[2]))
redis.call('ZADD', KEYS[1], ARGV[1], ARGV[5])
redis.call('PEXPIRE', KEYS[1], ARGV[2])
local n = redis.call('ZCARD', KEYS[1])
if n >= tonumber(ARGV[3]) then
  redis.call('SET', KEYS[2], tonumber(ARGV[1]) + tonumber(ARGV[4]), 'PX', ARGV[4])
  redis.call('DEL', KEYS[1])
end
return n`;

/**
 * Chặn dò Mã ván (G6b, Q636): mã chỉ có 6 chữ số nên một tài khoản Người dự thi "ảo" có thể thử hàng loạt để vào ván của lớp
 * khác. Chỉ lần nhập sai (không có ván đang mở với mã đó) mới được đếm; vào đúng xóa bộ đếm của tài khoản. Khi đang bị khóa,
 * mã đúng cũng bị từ chối bằng cùng một lỗi `RATE_LIMITED` nên không thể thử mã qua trạng thái khóa. Redis hỏng thì không chặn
 * (ADR-0002: Redis chỉ chứa dữ liệu tạm).
 */
@Injectable()
export class JoinRateLimiter {
  private readonly log = new Logger(JoinRateLimiter.name);
  private lastWarn = 0;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Ném `RATE_LIMITED` (kèm `retryAfterMs`) nếu tài khoản hay IP đang bị khóa. */
  async guard(userId: string, ip: string | null): Promise<void> {
    const now = this.clock.now().getTime();
    const keys = this.keys(userId, ip);
    try {
      const values = await this.redis.mget(keys.map((k) => k.lock));
      const waits = values.map((v) => (v ? Number(v) - now : 0));
      const wait = Math.max(0, ...waits);
      if (wait > 0) throw new ApiError('RATE_LIMITED', { retryAfterMs: wait });
    } catch (error) {
      if (error instanceof ApiError) throw error;
      this.warn(error);
    }
  }

  /** Ghi một lần nhập sai Mã ván. */
  async failed(userId: string, ip: string | null): Promise<void> {
    const now = this.clock.now().getTime();
    try {
      await Promise.all(
        this.keys(userId, ip).map(({ fail, lock, limit }) =>
          this.redis.eval(
            FAIL_SCRIPT,
            2,
            fail,
            lock,
            String(now),
            String(limit.windowMs),
            String(limit.max),
            String(limit.lockMs),
            `${now}:${randomUUID()}`,
          ),
        ),
      );
    } catch (error) {
      this.warn(error);
    }
  }

  /** Vào đúng: bộ đếm lần sai của tài khoản về 0 (bộ đếm IP giữ nguyên để không dùng một mã đúng xóa đếm rồi dò tiếp). */
  async succeeded(userId: string): Promise<void> {
    try {
      await this.redis.del(`game:join:fail:u:${userId}`);
    } catch (error) {
      this.warn(error);
    }
  }

  private keys(userId: string, ip: string | null): { fail: string; lock: string; limit: Limit }[] {
    const keys = [
      {
        fail: `game:join:fail:u:${userId}`,
        lock: `game:join:lock:u:${userId}`,
        limit: JOIN_ACCOUNT_LIMIT,
      },
    ];
    if (ip)
      keys.push({
        fail: `game:join:fail:ip:${ip}`,
        lock: `game:join:lock:ip:${ip}`,
        limit: JOIN_IP_LIMIT,
      });
    return keys;
  }

  private warn(error: unknown) {
    if (performance.now() - this.lastWarn < 30_000) return;
    this.lastWarn = performance.now();
    this.log.warn(`Không đếm được giới hạn nhập Mã ván: ${String(error)}`);
  }
}
