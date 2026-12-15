import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { REDIS } from '../../redis/redis.module';

/** Lựa chọn tạm hiện tại của một Người chơi trong vòng, kèm số lần đã chạm. */
export interface Lean {
  option: string;
  picks: number;
}

/** Giữ lâu hơn mọi vòng; vòng đóng thì Lựa chọn tạm đã chuyển thành Chốt trong PostgreSQL (ADR-0002, ADR-0014). */
const TTL_SECONDS = 60 * 60;

const keyOf = (gameId: string, ordinal: number) => `live:${gameId}:r:${ordinal}`;
const movesKey = (gameId: string, ordinal: number) => `live:${gameId}:m:${ordinal}`;

/** Một lần chạm: người, mili giây từ lúc mở vòng, Phương án. */
export interface Move {
  userId: string;
  atMs: number;
  optionId: string;
}

/** Lựa chọn tạm của vòng đang chạy, chỉ ở Redis: mất thì không sai nghiệp vụ vì chỉ là thông tin quan sát. */
@Injectable()
export class LeanStore {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** `atMs`: mili giây từ lúc mở vòng tới lúc chạm; ghi kèm vào nhật ký chạm để phát lại và thống kê (G3). */
  async set(
    gameId: string,
    ordinal: number,
    userId: string,
    option: string,
    atMs: number,
  ): Promise<void> {
    const key = keyOf(gameId, ordinal);
    const log = movesKey(gameId, ordinal);
    const previous = await this.redis.hget(key, userId);
    const picks = previous ? (JSON.parse(previous) as Lean).picks + 1 : 1;
    await this.redis
      .multi()
      .hset(key, userId, JSON.stringify({ option, picks } satisfies Lean))
      .expire(key, TTL_SECONDS)
      .rpush(log, JSON.stringify({ u: userId, t: atMs, o: option }))
      .expire(log, TTL_SECONDS)
      .exec();
  }

  async all(gameId: string, ordinal: number): Promise<Map<string, Lean>> {
    const raw = await this.redis.hgetall(keyOf(gameId, ordinal));
    return new Map(Object.entries(raw).map(([userId, v]) => [userId, JSON.parse(v) as Lean]));
  }

  /** Nhật ký chạm của vòng theo thứ tự đến. */
  async moves(gameId: string, ordinal: number): Promise<Move[]> {
    const raw = await this.redis.lrange(movesKey(gameId, ordinal), 0, -1);
    return raw.map((line) => {
      const { u, t, o } = JSON.parse(line) as { u: string; t: number; o: string };
      return { userId: u, atMs: t, optionId: o };
    });
  }

  async of(gameId: string, ordinal: number, userId: string): Promise<Lean | null> {
    const raw = await this.redis.hget(keyOf(gameId, ordinal), userId);
    return raw ? (JSON.parse(raw) as Lean) : null;
  }
}
