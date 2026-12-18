import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { REDIS } from '../../redis/redis.module';

/** Kênh Redis của Ván chơi: api và worker (job đóng vòng) báo, cổng socket ở mọi bản api nghe và đẩy xuống. */
export const LIVE_GAME_CHANNEL = 'live-game:events';

/** `host`: số liệu Bảng điều khiển đổi (chạm, Chốt, vào ván), gộp 100 ms. `phase`: vòng đổi pha, báo cả Người chơi. */
export interface LiveGameMessage {
  t: 'host' | 'phase' | 'kicked';
  id: string;
  /** Chỉ có với `kicked`: người bị Mời ra. */
  userId?: string;
}

const log = new Logger('LiveEvents');
const WARN_EVERY_MS = 30_000;

/**
 * Báo kênh đẩy của Ván chơi. Gọi sau khi giao dịch đã xác nhận; không ném lỗi, không chờ: Redis hỏng thì chỉ mất tin đẩy,
 * điện thoại và Bảng điều khiển vẫn đúng nhờ hỏi lại REST (ADR-0002, ADR-0014).
 */
@Injectable()
export class LiveEvents {
  private lastWarn = Number.NEGATIVE_INFINITY;

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  host(gameId: string): void {
    this.publish({ t: 'host', id: gameId });
  }

  phase(gameId: string): void {
    this.publish({ t: 'phase', id: gameId });
  }

  /** Báo riêng người bị Mời ra (G6c); cổng socket đẩy `game.kicked` và đưa họ ra khỏi phòng Người chơi. */
  kicked(gameId: string, userId: string): void {
    this.publish({ t: 'kicked', id: gameId, userId });
  }

  private publish(message: LiveGameMessage) {
    this.redis.publish(LIVE_GAME_CHANNEL, JSON.stringify(message)).catch((error) => {
      const now = performance.now();
      if (now - this.lastWarn < WARN_EVERY_MS) return;
      this.lastWarn = now;
      log.warn(`Không báo được kênh Ván chơi: ${String(error)}`);
    });
  }
}
