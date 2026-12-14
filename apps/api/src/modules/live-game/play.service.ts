import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { ApiError, validationFailed } from '../../common/api-error';
import { CLOCK, type Clock } from '../../common/clock';
import { type Database, DB } from '../../db/db.module';
import { LeanStore } from './lean-store';
import { liveGameCommits, liveGamePlayers, liveGameRounds } from './live-game.schema';
import { type Game, LiveGameService, phaseOf, type Round } from './live-game.service';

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
  ) {}

  async join(user: { id: string; fullName: string }, code: string) {
    const game = await this.games.byOpenCode(code);
    if (!game) throw new ApiError('NOT_FOUND');
    await this.db
      .insert(liveGamePlayers)
      .values({
        gameId: game.id,
        userId: user.id,
        displayName: user.fullName,
        joinedAt: this.clock.now(),
      })
      .onConflictDoNothing();
    return { gameId: game.id };
  }

  async state(userId: string, gameId: string) {
    const game = await this.joined(userId, gameId);
    const round = await this.games.currentRound(game);
    const scores = await this.games.scores(game.id);
    return {
      gameId: game.id,
      status: game.status,
      score: scores.get(userId) ?? 0,
      round: round ? await this.roundView(game, round, userId) : null,
    };
  }

  async lean(userId: string, gameId: string, ordinal: number, option: string) {
    const { game, round } = await this.openRound(userId, gameId, ordinal, option);
    await this.leans.set(game.id, round.ordinal, userId, option);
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
    if (saved.optionId !== option)
      throw new ApiError('INVALID_STATE', { reason: 'ALREADY_COMMITTED' });
    return { committed: saved.optionId, auto: saved.auto };
  }

  private async joined(userId: string, gameId: string): Promise<Game> {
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

  private async roundView(game: Game, round: Round, userId: string) {
    const question = await this.games.question(game, round);
    const phase = phaseOf(round);
    const commit = (await this.games.commitsOf(round.id)).get(userId);
    const lean = round.closedAt ? null : await this.leans.of(game.id, round.ordinal, userId);
    return {
      ordinal: round.ordinal,
      total: game.itemIds.length,
      phase,
      deadline: round.deadline.toISOString(),
      serverNow: this.clock.now().toISOString(),
      // Xây mới từ trường cho phép, không bỏ trường khỏi bản chụp (như `candidateViewOf`).
      question: {
        type: 'single_choice' as const,
        stem: question.stem,
        options: question.options.map(({ id, content }) => ({ id, content })),
      },
      me: {
        lean: lean?.option ?? null,
        committed: commit?.optionId ?? null,
        auto: commit?.auto ?? false,
      },
      ...(phase === 'revealed'
        ? {
            result: {
              key: question.key,
              correct: commit?.correct ?? false,
              points: commit?.points ?? 0,
            },
          }
        : {}),
    };
  }
}
