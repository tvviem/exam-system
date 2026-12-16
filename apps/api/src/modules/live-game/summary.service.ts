import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm';
import { ApiError } from '../../common/api-error';
import { type Database, DB } from '../../db/db.module';
import { fullStemOf } from './game-question';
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
          question: q && { stem: fullStemOf(q), options: q.options },
          answer: q?.key ?? null,
        };
      }),
      players: summary.players,
      names: Object.fromEntries(names),
    };
  }

  /**
   * Phát lại một câu đã Hé lộ: đường đi của từng người, đổi sang chỗ ngồi (thứ tự vào ván, từ 1) và vị trí Phương án, để
   * trình duyệt tua trên máy mà không gọi lại. Không có mã người dùng. Ván cũ chưa ghi đường đi thì `hasMoves` là false.
   */
  async replay(ownerId: string, id: string, ordinal: number) {
    const game = await this.games.owned(ownerId, id);
    const [round] = await this.db
      .select()
      .from(liveGameRounds)
      .where(
        and(
          eq(liveGameRounds.gameId, game.id),
          eq(liveGameRounds.ordinal, ordinal),
          isNotNull(liveGameRounds.revealedAt),
        ),
      );
    if (!round) throw new ApiError('NOT_FOUND');
    const [question, people, commits, moves] = await Promise.all([
      this.games.question(game, round),
      this.games.players(game.id),
      this.db.select().from(liveGameCommits).where(eq(liveGameCommits.roundId, round.id)),
      this.db
        .select()
        .from(liveGameMoves)
        .where(eq(liveGameMoves.roundId, round.id))
        .orderBy(asc(liveGameMoves.atMs)),
    ]);
    const seatOf = new Map(people.map((p, index) => [p.userId, index + 1]));
    const ids = question.options.map((o) => o.id);
    const position = (optionId: string) => {
      const index = ids.indexOf(optionId);
      return index < 0 ? null : index;
    };
    return {
      ordinal: round.ordinal,
      roundMs: round.roundMs,
      options: ids.length,
      key: position(question.key),
      hasMoves: moves.length > 0,
      players: people.map((p, index) => ({ seat: index + 1, name: p.displayName })),
      moves: moves.flatMap((m) => {
        const seat = seatOf.get(m.userId);
        const option = position(m.optionId);
        return seat === undefined || option === null ? [] : [{ seat, atMs: m.atMs, option }];
      }),
      commits: commits
        .flatMap((c) => {
          const seat = seatOf.get(c.userId);
          return seat === undefined
            ? []
            : [
                {
                  seat,
                  atMs: c.committedAt.getTime() - round.openedAt.getTime(),
                  option: position(c.optionId),
                  correct: c.correct ?? false,
                  auto: c.auto,
                },
              ];
        })
        .sort((a, b) => a.atMs - b.atMs || a.seat - b.seat),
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
            stem: fullStemOf(q),
            options: q.options,
            answer: q.key,
            mine: c?.optionId ?? null,
          },
        ];
      }),
    };
  }

  async compute(game: Game) {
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
