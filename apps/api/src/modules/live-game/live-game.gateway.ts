import {
  gameHostRoom,
  gamePlayersRoom,
  gameStageRoom,
  LIVE_EVENT,
  LIVE_HOST_COALESCE_MS,
  LIVE_REVEAL_WAIT_MS,
  LIVE_SEND,
  type LiveAck,
  type LiveCommitAck,
} from '@exam/shared';
import { Inject, Logger, type OnApplicationShutdown } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Redis } from 'ioredis';
import type { Server, Socket } from 'socket.io';
import { z } from 'zod';
import { ApiError } from '../../common/api-error';
import { REALTIME_GATEWAY_OPTIONS, socketUser } from '../../common/socket-user';
import { REDIS } from '../../redis/redis.module';
import { Coalescer } from '../realtime/coalescer';
import { LIVE_GAME_CHANNEL, type LiveGameMessage } from './live-events';
import { LiveGameService } from './live-game.service';
import { PlayService } from './play.service';

const joinSchema = z.strictObject({ gameId: z.uuid(), as: z.enum(['host', 'stage', 'player']) });
const choiceSchema = z.strictObject({
  gameId: z.uuid(),
  round: z.number().int().min(1).max(1000),
  option: z.string().min(1).max(64),
});
const messageSchema = z.strictObject({
  t: z.enum(['host', 'phase', 'kicked']),
  id: z.uuid(),
  userId: z.uuid().optional(),
});

/** Lỗi nghiệp vụ thành lý do trong xác nhận (`ROUND_CLOSED`, `ALREADY_COMMITTED`...); lỗi khác giấu đi. */
function reasonOf(error: unknown): string {
  if (error instanceof ApiError) {
    const body = error.getResponse() as { code: string; reason?: string };
    return body.reason ?? body.code;
  }
  return 'UNAVAILABLE';
}

/**
 * Kênh đẩy của Ván chơi (ADR-0014): tin mang dữ liệu. Dùng chung máy chủ Socket.IO và bước bắt tay của `RealtimeGateway`.
 *
 * - Lên: vào phòng, Lựa chọn tạm (kiểm hạn ngay khi nhận), Chốt (xác nhận sau khi ghi PostgreSQL).
 * - Xuống: `game.host` cho phòng Bảng điều khiển, gộp `LIVE_HOST_COALESCE_MS`; `game.state` riêng từng Người chơi khi đổi pha.
 * - Nguồn tin là kênh Redis `live-game:events`, nên job đóng vòng ở worker và nhiều bản api vẫn đúng.
 */
@WebSocketGateway(REALTIME_GATEWAY_OPTIONS)
export class LiveGameGateway implements OnGatewayInit, OnApplicationShutdown {
  private readonly log = new Logger(LiveGameGateway.name);
  @WebSocketServer() private server!: Server;
  private subscriber: Redis | undefined;
  private readonly hostPush = new Coalescer(LIVE_HOST_COALESCE_MS, (gameId) => {
    void this.pushHost(gameId);
    void this.pushStage(gameId);
  });

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly games: LiveGameService,
    private readonly play: PlayService,
  ) {}

  afterInit() {
    const subscriber = this.redis.duplicate({ maxRetriesPerRequest: null });
    this.subscriber = subscriber;
    subscriber.on('error', (error) => this.log.warn(`Kênh Redis Ván chơi lỗi: ${String(error)}`));
    subscriber.on('message', (_channel, raw) => this.dispatch(raw));
    void subscriber.subscribe(LIVE_GAME_CHANNEL).catch((error) => {
      this.log.warn(`Không nghe được kênh Ván chơi: ${String(error)}`);
    });
  }

  async onApplicationShutdown() {
    this.hostPush.dispose();
    await this.subscriber?.quit().catch(() => this.subscriber?.disconnect());
  }

  @SubscribeMessage(LIVE_SEND.join)
  async join(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<LiveAck> {
    const parsed = joinSchema.safeParse(body);
    if (!parsed.success) return { ok: false, reason: 'VALIDATION_FAILED' };
    const { gameId, as } = parsed.data;
    const { userId } = socketUser(socket);
    try {
      if (as === 'host' || as === 'stage') {
        await this.games.owned(userId, gameId);
        await socket.join(as === 'host' ? gameHostRoom(gameId) : gameStageRoom(gameId));
      } else {
        await this.play.joined(userId, gameId);
        await socket.join(gamePlayersRoom(gameId));
      }
      return { ok: true };
    } catch (error) {
      return { ok: false, reason: reasonOf(error) };
    }
  }

  @SubscribeMessage(LIVE_SEND.lean)
  async lean(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<LiveAck> {
    const parsed = choiceSchema.safeParse(body);
    if (!parsed.success) return { ok: false, reason: 'VALIDATION_FAILED' };
    const { gameId, round, option } = parsed.data;
    try {
      await this.play.lean(socketUser(socket).userId, gameId, round, option);
      return { ok: true };
    } catch (error) {
      return { ok: false, reason: reasonOf(error) };
    }
  }

  @SubscribeMessage(LIVE_SEND.commit)
  async commit(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: unknown,
  ): Promise<LiveCommitAck> {
    const parsed = choiceSchema.safeParse(body);
    if (!parsed.success) return { ok: false, reason: 'VALIDATION_FAILED' };
    const { gameId, round, option } = parsed.data;
    try {
      const saved = await this.play.commit(socketUser(socket).userId, gameId, round, option);
      return { ok: true, ...saved };
    } catch (error) {
      return { ok: false, reason: reasonOf(error) };
    }
  }

  private dispatch(raw: string) {
    let message: LiveGameMessage;
    try {
      const result = messageSchema.safeParse(JSON.parse(raw));
      if (!result.success) return;
      message = result.data;
    } catch {
      return; // tin hỏng bị bỏ qua, không làm sập cổng
    }
    this.hostPush.trigger(message.id);
    if (message.t === 'phase') void this.pushPlayers(message.id);
    if (message.t === 'kicked' && message.userId) void this.pushKicked(message.id, message.userId);
  }

  /** Người bị Mời ra nhận `game.kicked` rồi rời phòng Người chơi: không nhận thêm tin nào của ván. */
  private async pushKicked(gameId: string, userId: string) {
    try {
      for (const socket of await this.server.in(gamePlayersRoom(gameId)).fetchSockets()) {
        if (socketUser(socket).userId !== userId) continue;
        socket.emit(LIVE_EVENT.kicked, { gameId });
        socket.leave(gamePlayersRoom(gameId));
      }
    } catch (error) {
      this.log.warn(`Không báo được người bị mời ra: ${String(error)}`);
    }
  }

  private async pushHost(gameId: string) {
    try {
      const game = await this.games.byId(gameId);
      if (!game) return;
      this.server.to(gameHostRoom(gameId)).emit(LIVE_EVENT.host, await this.games.hostView(game));
    } catch (error) {
      this.log.warn(`Không đẩy được Bảng điều khiển: ${String(error)}`);
    }
  }

  /** Màn chiếu chỉ nhận phần dành cho Màn chiếu; không ai mở thì không dựng (đỡ truy vấn khi lớp đông). */
  private async pushStage(gameId: string) {
    try {
      if ((await this.server.in(gameStageRoom(gameId)).fetchSockets()).length === 0) return;
      const game = await this.games.byId(gameId);
      if (!game) return;
      this.server
        .to(gameStageRoom(gameId))
        .emit(LIVE_EVENT.stage, await this.games.stageView(game));
    } catch (error) {
      this.log.warn(`Không đẩy được Màn chiếu: ${String(error)}`);
    }
  }

  /** Mỗi Người chơi nhận trạng thái riêng (Chốt của mình, điểm), dựng một lượt cho cả phòng. */
  private async pushPlayers(gameId: string) {
    try {
      const sockets = await this.server.in(gamePlayersRoom(gameId)).fetchSockets();
      if (sockets.length === 0) return;
      const states = await this.play.statesFor(
        gameId,
        sockets.map((s) => socketUser(s).userId),
      );
      // Có Màn chiếu đang mở thì điện thoại chờ tới mốc Màn chiếu lộ đáp án (Q619).
      const stageOpen = (await this.server.in(gameStageRoom(gameId)).fetchSockets()).length > 0;
      const game = stageOpen ? await this.games.byId(gameId) : null;
      const stageWaitMs = game ? LIVE_REVEAL_WAIT_MS[game.fog ? 'fog' : 'clear'] : 0;
      for (const socket of sockets) {
        const state = states.get(socketUser(socket).userId);
        if (state) socket.emit(LIVE_EVENT.state, { ...state, stageWaitMs });
      }
    } catch (error) {
      this.log.warn(`Không đẩy được trạng thái Người chơi: ${String(error)}`);
    }
  }
}
