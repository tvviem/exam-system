import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm';
import { ApiError } from '../../common/api-error';
import { type Database, DB } from '../../db/db.module';
import { liveGameCommits, liveGameMoves, liveGameRounds } from './live-game.schema';
import { type Game, LiveGameService } from './live-game.service';
import { PlayService } from './play.service';
import { type PlayerStat, type Summary, type SummaryRound, summarize } from './summarize';

/**
 * Tổng kết sau ván (docs/plan/van-choi-g3-g4.md mục 3): đọc các vòng **đã Hé lộ**, đưa cho hàm thuần `summarize`. Vòng chưa
 * Hé lộ không có mặt ở đây nên không lộ đáp án hay số liệu (ADR-0013).
 */
@Injectable()
export class SummaryService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly games: LiveGameService,
    private readonly play: PlayService,
  ) {}

  /** Người ra đề: từng câu (kèm nội dung và đáp án), người cần kèm, danh hiệu của từng người. */
  async forHost(ownerId: string, id: string) {
    const game = await this.games.owned(ownerId, id);
    const { summary, questions, names } = await this.compute(game);
    return {
      status: game.status,
      ...summary,
      rounds: summary.rounds.map((r) => {
        const q = questions.get(r.ordinal);
        return {
          ...r,
          question: q && { stem: q.stem, options: q.options },
          answer: q?.key ?? null,
        };
      }),
      players: summary.players,
      names: Object.fromEntries(names),
    };
  }

  /** Người chơi: chỉ phần của chính mình và số liệu cả lớp, sau khi ván kết thúc. */
  async forPlayer(userId: string, gameId: string) {
    const game = await this.play.joined(userId, gameId);
    if (game.status !== 'ended') throw new ApiError('INVALID_STATE', { reason: 'GAME_NOT_ENDED' });
    const { summary, questions, rounds } = await this.compute(game);
    const mine = summary.players.find((p) => p.userId === userId) as PlayerStat;
    const rank = 1 + summary.players.filter((p) => p.score > mine.score).length;
    const choice = (ordinal: number) =>
      rounds.find((r) => r.ordinal === ordinal)?.commits.find((c) => c.userId === userId);
    return {
      me: {
        name: mine.name,
        score: mine.score,
        correct: mine.correct,
        answered: mine.answered,
        titles: mine.titles,
        bestMoment: mine.bestMoment,
        rank,
        players: summary.players.length,
        rounds: rounds.length,
      },
      hardest: summary.hardest,
      rounds: summary.rounds.map((r) => {
        const c = choice(r.ordinal);
        return {
          ordinal: r.ordinal,
          classRate: r.correctRate,
          mine: c ? { option: c.optionId, correct: c.correct } : null,
        };
      }),
      // Ôn tập: câu mình sai hoặc bỏ qua, kèm đáp án (đã Hé lộ trong ván nên được xem, ADR-0013).
      review: summary.rounds.flatMap((r) => {
        const c = choice(r.ordinal);
        const q = questions.get(r.ordinal);
        if (c?.correct || !q) return [];
        return [
          {
            ordinal: r.ordinal,
            stem: q.stem,
            options: q.options,
            answer: q.key,
            mine: c?.optionId ?? null,
          },
        ];
      }),
    };
  }

  private async compute(game: Game) {
    const rounds = await this.db
      .select()
      .from(liveGameRounds)
      .where(and(eq(liveGameRounds.gameId, game.id), isNotNull(liveGameRounds.revealedAt)))
      .orderBy(asc(liveGameRounds.ordinal));
    const ids = rounds.map((r) => r.id);
    const commits =
      ids.length === 0
        ? []
        : await this.db.select().from(liveGameCommits).where(inArray(liveGameCommits.roundId, ids));
    const moves =
      ids.length === 0
        ? []
        : await this.db.select().from(liveGameMoves).where(inArray(liveGameMoves.roundId, ids));
    const people = await this.games.players(game.id);
    const questions = new Map<number, Awaited<ReturnType<LiveGameService['question']>>>();
    const input: SummaryRound[] = [];
    for (const round of rounds) {
      const question = await this.games.question(game, round);
      questions.set(round.ordinal, question);
      input.push({
        ordinal: round.ordinal,
        roundMs: round.roundMs,
        key: question.key,
        options: question.options.map((o) => o.id),
        commits: commits
          .filter((c) => c.roundId === round.id)
          .map((c) => ({
            userId: c.userId,
            optionId: c.optionId,
            auto: c.auto,
            atMs: c.committedAt.getTime() - round.openedAt.getTime(),
            changes: c.changes,
            correct: c.correct ?? false,
            points: c.points ?? 0,
          })),
        moves: moves
          .filter((m) => m.roundId === round.id)
          .map(({ userId, atMs, optionId }) => ({ userId, atMs, optionId })),
      });
    }
    const summary: Summary = summarize(
      input,
      people.map((p) => ({ userId: p.userId, name: p.displayName })),
    );
    return {
      summary,
      questions,
      rounds: input,
      names: new Map(people.map((p) => [p.userId, p.displayName])),
    };
  }
}
