import type { RichText } from '@exam/shared';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { ApiError, validationFailed } from '../../common/api-error';
import { CLOCK, type Clock } from '../../common/clock';
import { type Database, DB } from '../../db/db.module';
import { JoinRateLimiter } from './join-rate-limiter';
import { type Lean, LeanStore } from './lean-store';
import { LiveEvents } from './live-events';
import { liveGameBans, liveGameCommits, liveGamePlayers, liveGameRounds } from './live-game.schema';
import {
  type Game,
  LiveGameService,
  phaseOf,
  type Round,
  type RoundPhase,
} from './live-game.service';
import { rankMovement } from './ranking';
import { TeamsService } from './teams.service';

/**
 * Phía Người chơi của Ván chơi. Đáp án đúng chỉ có trong trạng thái của vòng **đã Hé lộ** (ADR-0013); Lựa chọn tạm và Chốt
 * tới sau hạn bị từ chối ngay khi nhận (ADR-0014).
 */
@Injectable()
export class PlayService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly games: LiveGameService,
    private readonly leans: LeanStore,
    private readonly events: LiveEvents,
    private readonly teams: TeamsService,
    private readonly limiter: JoinRateLimiter,
  ) {}

  /** Vào ván bằng Mã ván; nhập sai bị đếm và khóa khi quá hạn mức (G6b, Q636). `ip` null thì chỉ đếm theo tài khoản. */
  async join(user: { id: string; fullName: string }, code: string, ip: string | null) {
    await this.limiter.guard(user.id, ip);
    const game = await this.games.byOpenCode(code);
    // Người bị Mời ra nhận cùng phản hồi như mã sai (không lộ "bạn bị mời ra") và cũng bị đếm.
    if (!game || (await this.isBanned(game.id, user.id))) {
      await this.limiter.failed(user.id, ip);
      throw new ApiError('NOT_FOUND');
    }
    // Ván khóa: người đã vào vào lại được, người mới thì không. Không tính là nhập sai (mã đã đúng).
    if (game.locked && !(await this.isPlayer(game.id, user.id)))
      throw new ApiError('INVALID_STATE', { reason: 'GAME_LOCKED' });
    await this.db
      .insert(liveGamePlayers)
      .values({
        gameId: game.id,
        userId: user.id,
        displayName: user.fullName,
        joinedAt: this.clock.now(),
      })
      .onConflictDoNothing();
    await this.teams.onJoin(game);
    this.events.host(game.id);
    return { gameId: game.id };
  }

  private async isBanned(gameId: string, userId: string) {
    const [row] = await this.db
      .select({ userId: liveGameBans.userId })
      .from(liveGameBans)
      .where(and(eq(liveGameBans.gameId, gameId), eq(liveGameBans.userId, userId)));
    return row !== undefined;
  }

  private async isPlayer(gameId: string, userId: string) {
    const [row] = await this.db
      .select({ userId: liveGamePlayers.userId })
      .from(liveGamePlayers)
      .where(and(eq(liveGamePlayers.gameId, gameId), eq(liveGamePlayers.userId, userId)));
    return row !== undefined;
  }

  async state(userId: string, gameId: string) {
    const game = await this.joined(userId, gameId);
    return (await this.statesOf(game, [userId])).get(userId);
  }

  /** Trạng thái riêng của nhiều Người chơi, dựng một lượt (cho tin đổi pha tới cả phòng). Người chưa vào ván bị bỏ qua. */
  async statesFor(gameId: string, userIds: string[]) {
    const game = await this.games.byId(gameId);
    if (!game) return new Map<string, PlayerState>();
    const players = new Set((await this.games.players(gameId)).map((p) => p.userId));
    return this.statesOf(
      game,
      [...new Set(userIds)].filter((id) => players.has(id)),
    );
  }

  async lean(userId: string, gameId: string, ordinal: number, option: string) {
    const { game, round } = await this.openRound(userId, gameId, ordinal, option);
    const atMs = Math.max(0, this.clock.now().getTime() - round.openedAt.getTime());
    await this.leans.set(game.id, round.ordinal, userId, option, atMs);
    this.events.host(game.id);
  }

  /** Chốt: ghi PostgreSQL trước khi báo; gửi lại cùng Phương án thì thành công như cũ (idempotent). */
  async commit(userId: string, gameId: string, ordinal: number, option: string) {
    const { game, round } = await this.openRound(userId, gameId, ordinal, option);
    const lean = await this.leans.of(game.id, round.ordinal, userId);
    const changes = lean ? lean.picks - (lean.option === option ? 1 : 0) : 0;
    const saved = await this.db.transaction(async (tx) => {
      // Khóa chia sẻ dòng vòng: nối đuôi với việc đóng vòng (khóa độc quyền), nên không Chốt lọt sau khi vòng đã đóng.
      const [locked] = await tx
        .select()
        .from(liveGameRounds)
        .where(eq(liveGameRounds.id, round.id))
        .for('share');
      const now = this.clock.now();
      if (!locked || locked.closedAt || now >= locked.deadline) return null;
      await tx
        .insert(liveGameCommits)
        .values({
          roundId: round.id,
          userId,
          optionId: option,
          auto: false,
          committedAt: now,
          changes,
        })
        .onConflictDoNothing();
      const [row] = await tx
        .select()
        .from(liveGameCommits)
        .where(and(eq(liveGameCommits.roundId, round.id), eq(liveGameCommits.userId, userId)));
      return row ?? null;
    });
    if (!saved) throw new ApiError('INVALID_STATE', { reason: 'ROUND_CLOSED' });
    this.events.host(game.id);
    if (saved.optionId !== option)
      throw new ApiError('INVALID_STATE', { reason: 'ALREADY_COMMITTED' });
    return { committed: saved.optionId, auto: saved.auto };
  }

  async joined(userId: string, gameId: string): Promise<Game> {
    const game = await this.games.byId(gameId);
    if (!game) throw new ApiError('NOT_FOUND');
    const [player] = await this.db
      .select({ userId: liveGamePlayers.userId })
      .from(liveGamePlayers)
      .where(and(eq(liveGamePlayers.gameId, gameId), eq(liveGamePlayers.userId, userId)));
    if (!player) throw new ApiError('NOT_FOUND');
    return game;
  }

  /** Vòng `ordinal` phải là vòng đang chạy, chưa đóng và chưa quá hạn; Phương án phải thuộc câu của vòng. */
  private async openRound(userId: string, gameId: string, ordinal: number, option: string) {
    const game = await this.joined(userId, gameId);
    const round = game.status === 'playing' ? await this.games.currentRound(game) : null;
    if (
      !round ||
      round.ordinal !== ordinal ||
      round.closedAt ||
      this.clock.now() >= round.deadline
    ) {
      throw new ApiError('INVALID_STATE', { reason: 'ROUND_CLOSED' });
    }
    const question = await this.games.question(game, round);
    if (!question.options.some((o) => o.id === option)) throw validationFailed('option', 'unknown');
    return { game, round };
  }

  private async statesOf(game: Game, userIds: string[]): Promise<Map<string, PlayerState>> {
    const round = await this.games.currentRound(game);
    const scores = await this.games.scores(game.id);
    const people = await this.games.players(game.id);
    const shared = round
      ? await this.roundShared(
          game,
          round,
          scores,
          people.map((p) => p.userId),
        )
      : null;
    const seats = new Map(people.map((p, index) => [p.userId, index + 1]));
    const teamOf = new Map(people.map((p) => [p.userId, p.team]));
    const states = new Map<string, PlayerState>();
    for (const userId of userIds) {
      states.set(userId, {
        gameId: game.id,
        status: game.status,
        seat: seats.get(userId) ?? 0,
        team: teamOf.get(userId) ?? null,
        stageWaitMs: 0,
        score: scores.get(userId) ?? 0,
        round: shared ? shared.view(userId) : null,
      });
    }
    return states;
  }

  /** Phần chung của vòng cho mọi Người chơi; `view(userId)` thêm phần riêng. Đáp án chỉ có khi vòng đã Hé lộ. */
  private async roundShared(
    game: Game,
    round: Round,
    scores: ReadonlyMap<string, number>,
    everyone: string[],
  ) {
    const question = await this.games.question(game, round);
    const phase = phaseOf(round);
    const commits = await this.games.commitsOf(round.id);
    const roundPoints = new Map([...commits].map(([id, c]) => [id, c.points ?? 0]));
    const leans: Map<string, Lean> = round.closedAt
      ? new Map()
      : await this.leans.all(game.id, round.ordinal);
    const base = {
      ordinal: round.ordinal,
      total: game.roundsPlan.length,
      phase,
      deadline: round.deadline.toISOString(),
      serverNow: this.clock.now().toISOString(),
      // Xây mới từ trường cho phép, không bỏ trường khỏi bản chụp (như `candidateViewOf`).
      question: {
        type: 'single_choice' as const,
        stem: question.stem,
        options: question.options.map(({ id, content }) => ({ id, content })),
        // Chỉ Câu chùm có Mệnh đề; chỉ Mệnh đề của Vòng này, không có Mệnh đề khác hay khóa.
        ...(question.statement ? { statement: question.statement } : {}),
      },
    };
    return {
      view: (userId: string): NonNullable<PlayerState['round']> => {
        const commit = commits.get(userId);
        return {
          ...base,
          me: {
            lean: leans.get(userId)?.option ?? null,
            committed: commit?.optionId ?? null,
            auto: commit?.auto ?? false,
          },
          ...(phase === 'revealed'
            ? {
                result: {
                  key: question.key,
                  ...(question.explanation ? { explanation: question.explanation } : {}),
                  correct: commit?.correct ?? false,
                  points: commit?.points ?? 0,
                  // Tắt bảng xếp hạng thì không báo thứ hạng (Người ra đề đã chọn không xếp hạng).
                  ...(game.leaderboard === 'off'
                    ? {}
                    : { rank: rankMovement(everyone, scores, roundPoints, userId) }),
                },
              }
            : {}),
        };
      },
    };
  }
}

/** Trạng thái riêng của một Người chơi: REST `GET /play/:gameId` và tin `game.state` cùng dạng này. */
export interface PlayerState {
  gameId: string;
  status: Game['status'];
  /** Số thứ tự vào ván (từ 1): chọn nhân vật, trùng với Màn chiếu (Q618). */
  seat: number;
  /** Đội (từ 1) khi ván theo đội; rỗng khi chưa chia hoặc chơi cá nhân. */
  team: number | null;
  /** Chờ chừng này mili giây sau khi Hé lộ mới hiện kết quả, vì Màn chiếu đang mở (Q619). 0 khi không có Màn chiếu hoặc qua REST. */
  stageWaitMs: number;
  score: number;
  round: {
    ordinal: number;
    total: number;
    phase: RoundPhase;
    deadline: string;
    serverNow: string;
    question: {
      type: 'single_choice';
      stem: RichText;
      options: { id: string; content: RichText }[];
      /** Mệnh đề của Vòng khi là Câu chùm đúng/sai (G4c): Phần dẫn ở `stem`, hai Phương án `true`/`false`. */
      statement?: { index: number; content: RichText };
    };
    me: { lean: string | null; committed: string | null; auto: boolean };
    /** Chỉ có khi vòng đã Hé lộ (ADR-0013). */
    result?: {
      key: string;
      /** Lời giải của câu (Q629); không có nếu câu không có Lời giải. */
      explanation?: RichText;
      correct: boolean;
      points: number;
      /** Thứ hạng trước và sau vòng, trên tổng số người; không có khi bảng xếp hạng Tắt. */
      rank?: { before: number; now: number; of: number };
    };
  } | null;
}
