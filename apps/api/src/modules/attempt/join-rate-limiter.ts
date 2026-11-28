import { Inject, Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';
import { CLOCK, type Clock } from '../../common/clock';
import { REDIS } from '../../redis/redis.module';

const WINDOW_MS = 10 * 60_000;
/** Sai quá số lần này trong 10 phút thì bị chặn tạm (Q201). */
const MAX_FAILURES = 5;

/** Đếm lần nhập sai Mã vào thi theo từng người (không theo IP vì cả lớp dùng chung một IP). */
@Injectable()
export class JoinRateLimiter {
  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private key(userId: string) {
    return `take:join:fail:${userId}:${Math.floor(this.clock.now().getTime() / WINDOW_MS)}`;
  }

  /**
   * Giữ một lượt TRƯỚC khi kiểm mã (đếm nguyên tử), nên nhiều yêu cầu gửi cùng lúc không vượt được trần. `false`: đã hết lượt.
   * Lượt giữ được coi là một lần sai, trừ khi gọi `release`.
   */
  async reserve(userId: string): Promise<boolean> {
    const key = this.key(userId);
    const result = await this.redis.multi().incr(key).pexpire(key, WINDOW_MS).exec();
    return Number(result?.[0]?.[1] ?? 0) <= MAX_FAILURES;
  }

  /** Mã đúng: trả lại lượt vừa giữ. */
  async release(userId: string): Promise<void> {
    await this.redis.decr(this.key(userId));
  }

  async clear(userId: string): Promise<void> {
    await this.redis.del(this.key(userId));
  }
}
