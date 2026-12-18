import { randomInt } from 'node:crypto';
import type { LiveScene } from '@exam/shared';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import type { Actor } from '../../common/actor';
import { ApiError, validationFailed } from '../../common/api-error';
import { CLOCK, type Clock } from '../../common/clock';
import { EXAM_CATALOG, type ExamCatalog } from '../../common/exam-catalog';
import { EXAM_CONTENT, type ExamContentProvider } from '../../common/exam-content';
import { uniqueViolationOf } from '../../common/pg-error';
import { type Database, DB, type Transaction } from '../../db/db.module';
import { JOB_QUEUE, type JobQueue } from '../../queue/job-queue';
import { AuditService } from '../audit/audit.service';
import { type GameQuestion, gameQuestionOf, roundsOf } from './game-question';
import { LeanStore } from './lean-store';
import { LiveEvents } from './live-events';
import {
  liveGameBans,
  liveGameCommits,
  liveGameMoves,
  liveGamePlayers,
  liveGameRounds,
  liveGames,
  type RoundPlan,
} from './live-game.schema';
import { roundPoints } from './round-points';
import { projectStage, type StageView } from './stage-view';
import { teamBoard } from './teams';
import { TeamsService } from './teams.service';

const EXTEND_MS = 10_000;
const CODE_ATTEMPTS = 20;
const LEADERBOARD_SIZE = 5;
const LIST_LIMIT = 50;
/** Ván không có thao tác nào chừng này thì tự Kết thúc (Q607). */
const IDLE_END_MS = 3 * 60 * 60 * 1000;

export type Game = typeof liveGames.$inferSelect;
export type Round = typeof liveGameRounds.$inferSelect;
export type RoundPhase = 'thinking' | 'closed' | 'revealed';
export type { GameQuestion };

export interface GameSettingsInput {
  examId: string;
  roundSeconds: number;
  leaderboard: 'off' | 'top5' | 'full';
  scene: LiveScene;
  /** Số đội (2 đến 6); không nêu là chơi cá nhân. */
  teams?: number;
  /** Tự khóa khi bắt đầu Vòng 1 (G6c, Q637); không nêu là bật. */
  lockOnStart?: boolean;
  questionIds?: string[];
}

export const phaseOf = (round: Round): RoundPhase =>
  round.revealedAt ? 'revealed' : round.closedAt ? 'closed' : 'thinking';

/**
 * Vòng đời Ván chơi (docs/plan/van-choi-g1.md). Server quyết hạn vòng và điểm. Hết hạn thì vòng được đóng ở lần đọc hoặc
 * ghi kế tiếp (`closeIfDue`): Lựa chọn tạm chưa Chốt trở thành Chốt `auto` trong cùng giao dịch khóa vòng.
 */
@Injectable()
export class LiveGameService {
  private readonly log = new Logger(LiveGameService.name);
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(EXAM_CATALOG) private readonly catalog: ExamCatalog,
    @Inject(EXAM_CONTENT) private readonly content: ExamContentProvider,
    private readonly leans: LeanStore,
    private readonly events: LiveEvents,
    private readonly teams: TeamsService,
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    private readonly audit: AuditService,
  ) {}

  async create(ownerId: string, input: GameSettingsInput) {
    const status = await this.catalog.statusOwnedBy(ownerId, input.examId);
    if (!status) throw new ApiError('NOT_FOUND');
    if (status !== 'published')
      throw new ApiError('INVALID_STATE', { reason: 'EXAM_NOT_PUBLISHED' });
    const data = await this.content.contentOf(input.examId);
    const items = (data?.sections ?? []).flatMap((s) => s.items);
    // Câu chọn một là một Vòng, Câu chùm đúng/sai là một Vòng mỗi Mệnh đề (G4c); loại khác bị bỏ qua.
    const playable = items.filter((i) => roundsOf(i.itemId, i.snapshot).length > 0);
    if (playable.length === 0) throw new ApiError('INVALID_STATE', { reason: 'NO_PLAYABLE_ITEMS' });
    const planOf = (list: typeof items) => list.flatMap((i) => roundsOf(i.itemId, i.snapshot));
    if (!input.questionIds)
      return this.insert(ownerId, input, planOf(playable), items.length - playable.length);

    // Câu được chọn giữ thứ tự trong Bộ đề; câu ngoài Bộ đề hay không chơi được bị từ chối cả lô.
    const wanted = new Set(input.questionIds);
    const chosen = playable.filter((i) => wanted.has(i.snapshot.questionId));
    if (chosen.length !== wanted.size) throw validationFailed('questionIds', 'not_playable');
    return this.insert(ownerId, input, planOf(chosen), 0);
  }

  /** "Tạo lại": ván mới cùng Bộ đề, các câu và thời gian mỗi câu của ván cũ. */
  async again(ownerId: string, id: string) {
    const game = await this.owned(ownerId, id);
    const status = await this.catalog.statusOwnedBy(ownerId, game.examId);
    if (status !== 'published')
      throw new ApiError('INVALID_STATE', { reason: 'EXAM_NOT_PUBLISHED' });
    return this.insert(
      ownerId,
      {
        examId: game.examId,
        roundSeconds: game.roundSeconds,
        leaderboard: game.leaderboard,
        scene: game.scene,
        teams: game.teams ?? undefined,
        lockOnStart: game.lockOnStart,
      },
      game.roundsPlan,
      0,
    );
  }

  private async insert(
    ownerId: string,
    input: Omit<GameSettingsInput, 'questionIds'>,
    roundsPlan: RoundPlan[],
    skipped: number,
  ) {
    for (let attempt = 0; ; attempt++) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      try {
        const [game] = await this.db
          .insert(liveGames)
          .values({
            ownerId,
            examId: input.examId,
            code,
            roundSeconds: input.roundSeconds,
            leaderboard: input.leaderboard,
            scene: input.scene,
            teams: input.teams ?? null,
            lockOnStart: input.lockOnStart ?? true,
            roundsPlan,
            createdAt: this.clock.now(),
          })
          .returning();
        const created = game as Game;
        return {
          id: created.id,
          code,
          rounds: roundsPlan.length,
          skipped,
        };
      } catch (error) {
        if (uniqueViolationOf(error) !== 'live_games_open_code_uq' || attempt >= CODE_ATTEMPTS)
          throw error;
      }
    }
  }

  /** Các ván của Người ra đề, mới nhất trước (tối đa `LIST_LIMIT`). */
  async listOwned(ownerId: string) {
    const rows = await this.db
      .select({
        id: liveGames.id,
        examId: liveGames.examId,
        code: liveGames.code,
        status: liveGames.status,
        roundSeconds: liveGames.roundSeconds,
        rounds: sql<number>`jsonb_array_length(${liveGames.roundsPlan})`,
        players: sql<number>`(select count(*)::int from live_game_players p where p.game_id = ${liveGames.id})`,
        createdAt: liveGames.createdAt,
        endedAt: liveGames.endedAt,
      })
      .from(liveGames)
      .where(and(eq(liveGames.ownerId, ownerId), isNull(liveGames.hiddenAt)))
      .orderBy(desc(liveGames.createdAt))
      .limit(LIST_LIMIT);
    const titles = await this.catalog.titlesOf([...new Set(rows.map((r) => r.examId))]);
    return {
      items: rows.map((r) => ({
        ...r,
        examTitle: titles.get(r.examId) ?? null,
        createdAt: r.createdAt.toISOString(),
        endedAt: r.endedAt?.toISOString() ?? null,
      })),
    };
  }

  async owned(ownerId: string, id: string): Promise<Game> {
    const [game] = await this.db
      .select()
      .from(liveGames)
      .where(and(eq(liveGames.id, id), eq(liveGames.ownerId, ownerId), isNull(liveGames.hiddenAt)));
    if (!game) throw new ApiError('NOT_FOUND');
    return game;
  }

  /**
   * "Xóa" ván đã Kết thúc (G6a, Q633). Chưa Vòng nào Hé lộ: xóa cứng (cascade Người chơi, Vòng, Chốt, đường đi). Đã Hé lộ ít
   * nhất một Vòng: chỉ ẩn (`hidden_at`) để nhãn "Đã lộ đáp án" của ngân hàng (ADR-0013) không mất. Ghi nhật ký thao tác,
   * không kèm nội dung câu hay đáp án.
   */
  async remove(actor: Actor, id: string): Promise<{ result: 'deleted' | 'hidden' }> {
    const game = await this.owned(actor.id, id);
    if (game.status !== 'ended') throw new ApiError('INVALID_STATE', { reason: 'GAME_NOT_ENDED' });
    return this.db.transaction(async (tx) => {
      const [revealed] = await tx
        .select({ id: liveGameRounds.id })
        .from(liveGameRounds)
        .where(and(eq(liveGameRounds.gameId, id), isNotNull(liveGameRounds.revealedAt)))
        .limit(1);
      const [players] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(liveGamePlayers)
        .where(eq(liveGamePlayers.gameId, id));
      const result = revealed ? 'hidden' : 'deleted';
      if (revealed) {
        await tx.update(liveGames).set({ hiddenAt: this.clock.now() }).where(eq(liveGames.id, id));
      } else {
        await tx.delete(liveGames).where(eq(liveGames.id, id));
      }
      await this.audit.record(
        {
          actor,
          action: 'live_game.deleted',
          entityType: 'live_game',
          entityId: id,
          before: { code: game.code, rounds: game.roundsPlan.length, players: players?.n ?? 0 },
          after: { result },
        },
        tx,
      );
      return { result };
    });
  }

  async byOpenCode(code: string): Promise<Game | null> {
    const [game] = await this.db
      .select()
      .from(liveGames)
      .where(and(eq(liveGames.code, code), ne(liveGames.status, 'ended')));
    return game ?? null;
  }

  async byId(id: string): Promise<Game | null> {
    const [game] = await this.db.select().from(liveGames).where(eq(liveGames.id, id));
    return game ?? null;
  }

  /** Vòng mới nhất của ván (vòng đang chạy hoặc vừa Hé lộ), đã đóng nếu quá hạn. */
  async currentRound(game: Game): Promise<Round | null> {
    const [round] = await this.db
      .select()
      .from(liveGameRounds)
      .where(eq(liveGameRounds.gameId, game.id))
      .orderBy(desc(liveGameRounds.ordinal))
      .limit(1);
    if (!round) return null;
    if (!round.closedAt && this.clock.now() >= round.deadline) return this.close(game, round.id);
    return round;
  }

  async startRound(ownerId: string, id: string) {
    const game = await this.owned(ownerId, id);
    if (game.status === 'ended') throw new ApiError('INVALID_STATE', { reason: 'GAME_ENDED' });
    const current = await this.currentRound(game);
    if (current && !current.revealedAt) {
      throw new ApiError('INVALID_STATE', { reason: 'ROUND_NOT_REVEALED' });
    }
    const ordinal = (current?.ordinal ?? 0) + 1;
    const planned = game.roundsPlan[ordinal - 1];
    if (!planned) throw new ApiError('INVALID_STATE', { reason: 'NO_MORE_ROUNDS' });
    // Bắt đầu vòng 1 mà chưa chia đội thì chia ngay (người đã có đội giữ nguyên).
    if (ordinal === 1) {
      await this.teams.fillUnassigned(game);
      // Tự khóa khi bắt đầu Vòng 1 (G6c, Q637): người đã vào vẫn vào lại được; Người ra đề mở khóa tay được.
      if (game.lockOnStart && !game.locked)
        await this.db.update(liveGames).set({ locked: true }).where(eq(liveGames.id, game.id));
    }
    const now = this.clock.now();
    const roundMs = game.roundSeconds * 1000;
    const opened = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(liveGameRounds)
        .values({
          gameId: game.id,
          ordinal,
          examItemId: planned.itemId,
          statement: planned.statement ?? null,
          openedAt: now,
          roundMs,
          deadline: new Date(now.getTime() + roundMs),
        })
        .onConflictDoNothing()
        .returning();
      await tx
        .update(liveGames)
        .set({ status: 'playing', startedAt: game.startedAt ?? now })
        .where(eq(liveGames.id, game.id));
      return row;
    });
    if (opened) await this.scheduleClose(opened);
    this.events.phase(game.id);
    return this.hostState(ownerId, id);
  }

  async extend(ownerId: string, id: string) {
    const game = await this.owned(ownerId, id);
    const round = await this.currentRound(game);
    if (!round || round.closedAt) throw new ApiError('INVALID_STATE', { reason: 'ROUND_CLOSED' });
    const [extended] = await this.db
      .update(liveGameRounds)
      .set({
        deadline: sql`${liveGameRounds.deadline} + make_interval(secs => ${EXTEND_MS / 1000})`,
      })
      .where(and(eq(liveGameRounds.id, round.id), isNull(liveGameRounds.closedAt)))
      .returning();
    if (extended) await this.scheduleClose(extended);
    this.events.phase(game.id);
    return this.hostState(ownerId, id);
  }

  /** Hé lộ: đóng vòng nếu còn mở (Chốt thay), chấm và ghi điểm từng Chốt. Gọi lại khi đã Hé lộ thì không đổi gì. */
  async reveal(ownerId: string, id: string) {
    const game = await this.owned(ownerId, id);
    const current = await this.currentRound(game);
    if (!current) throw new ApiError('INVALID_STATE', { reason: 'NO_ROUND' });
    const round = current.closedAt ? current : await this.close(game, current.id);
    if (!round.revealedAt) {
      const question = await this.question(game, round);
      await this.db.transaction(async (tx) => {
        const [locked] = await tx
          .select()
          .from(liveGameRounds)
          .where(eq(liveGameRounds.id, round.id))
          .for('update');
        if (locked?.revealedAt) return;
        const commits = await tx
          .select()
          .from(liveGameCommits)
          .where(eq(liveGameCommits.roundId, round.id));
        const streaks = await this.previousStreaks(tx, game.id, round.ordinal);
        for (const c of commits) {
          const correct = c.optionId === question.key;
          const elapsedMs = c.auto
            ? round.roundMs
            : c.committedAt.getTime() - round.openedAt.getTime();
          const streak = correct ? (streaks.get(c.userId) ?? 0) + 1 : 0;
          await tx
            .update(liveGameCommits)
            .set({
              correct,
              points: roundPoints({ correct, elapsedMs, roundMs: round.roundMs, streak }),
            })
            .where(
              and(eq(liveGameCommits.roundId, round.id), eq(liveGameCommits.userId, c.userId)),
            );
        }
        await tx
          .update(liveGameRounds)
          .set({ revealedAt: this.clock.now() })
          .where(eq(liveGameRounds.id, round.id));
      });
      this.events.phase(game.id);
    }
    return this.hostState(ownerId, id);
  }

  async end(ownerId: string, id: string) {
    const game = await this.owned(ownerId, id);
    if (game.status !== 'ended') {
      await this.db
        .update(liveGames)
        .set({ status: 'ended', endedAt: this.clock.now() })
        .where(eq(liveGames.id, game.id));
      this.events.phase(game.id);
    }
    return this.hostState(ownerId, id);
  }

  /** Khóa hay mở khóa ván (G6c, Q637): khóa thì người mới không vào được, người đã vào vào lại bình thường. */
  async setLocked(ownerId: string, id: string, locked: boolean) {
    const game = await this.owned(ownerId, id);
    if (game.status === 'ended') throw new ApiError('INVALID_STATE', { reason: 'GAME_ENDED' });
    await this.db.update(liveGames).set({ locked }).where(eq(liveGames.id, game.id));
    this.events.host(game.id);
    return { locked };
  }

  /**
   * Mời ra (G6c, Q638): xóa Người chơi cùng mọi Chốt và đường đi của họ trong ván này, cấm vào lại. Xếp hạng, thống kê, Excel
   * tính lại theo người còn lại. Chỉ khi ván chưa kết thúc. Ghi nhật ký thao tác.
   */
  async removePlayer(actor: Actor, id: string, userId: string) {
    const game = await this.owned(actor.id, id);
    if (game.status === 'ended') throw new ApiError('INVALID_STATE', { reason: 'GAME_ENDED' });
    await this.db.transaction(async (tx) => {
      const [player] = await tx
        .select({ userId: liveGamePlayers.userId })
        .from(liveGamePlayers)
        .where(and(eq(liveGamePlayers.gameId, game.id), eq(liveGamePlayers.userId, userId)));
      if (!player) throw new ApiError('NOT_FOUND');
      const rounds = tx
        .select({ id: liveGameRounds.id })
        .from(liveGameRounds)
        .where(eq(liveGameRounds.gameId, game.id));
      await tx
        .delete(liveGameMoves)
        .where(and(eq(liveGameMoves.userId, userId), inArray(liveGameMoves.roundId, rounds)));
      await tx
        .delete(liveGameCommits)
        .where(and(eq(liveGameCommits.userId, userId), inArray(liveGameCommits.roundId, rounds)));
      await tx
        .delete(liveGamePlayers)
        .where(and(eq(liveGamePlayers.gameId, game.id), eq(liveGamePlayers.userId, userId)));
      await tx
        .insert(liveGameBans)
        .values({ gameId: game.id, userId, bannedAt: this.clock.now() })
        .onConflictDoNothing();
      await this.audit.record(
        {
          actor,
          action: 'live_game.player_removed',
          entityType: 'live_game',
          entityId: game.id,
          after: { userId },
        },
        tx,
      );
    });
    this.events.kicked(game.id, userId);
    this.events.phase(game.id);
    return this.hostState(actor.id, id);
  }

  async hostState(ownerId: string, id: string) {
    return this.hostView(await this.owned(ownerId, id));
  }

  /** Đổi thiết lập Màn chiếu (Q616): có hiệu lực ngay, báo Bảng điều khiển và Màn chiếu. */
  async setStageSettings(
    ownerId: string,
    id: string,
    settings: { fog?: boolean; anonymous?: boolean; scene?: LiveScene },
  ) {
    const game = await this.owned(ownerId, id);
    const [saved] = await this.db
      .update(liveGames)
      .set(settings)
      .where(eq(liveGames.id, game.id))
      .returning({ fog: liveGames.fog, anonymous: liveGames.anonymous, scene: liveGames.scene });
    this.events.host(game.id);
    return saved as { fog: boolean; anonymous: boolean; scene: LiveScene };
  }

  async stageState(ownerId: string, id: string) {
    return this.stageView(await this.owned(ownerId, id));
  }

  /** Trạng thái Màn chiếu (không có Đáp án đúng trước Hé lộ): qua REST hoặc phòng `game:{id}:stage`. */
  async stageView(game: Game): Promise<StageView> {
    const players = await this.players(game.id);
    const round = await this.currentRound(game);
    let source: Parameters<typeof projectStage>[0]['round'] = null;
    if (round) {
      const commits = await this.commitsOf(round.id);
      const leans = round.closedAt ? new Map() : await this.leans.all(game.id, round.ordinal);
      source = {
        ordinal: round.ordinal,
        total: game.roundsPlan.length,
        phase: phaseOf(round),
        deadline: round.deadline.toISOString(),
        serverNow: this.clock.now().toISOString(),
        question: await this.question(game, round),
        commits: new Map([...commits].map(([userId, c]) => [userId, c.optionId])),
        leans: new Map([...leans].map(([userId, l]) => [userId, l.option])),
      };
    }
    return projectStage({
      game,
      players: players.map((p) => ({ userId: p.userId, fullName: p.displayName, team: p.team })),
      scores: await this.scores(game.id),
      round: source,
    });
  }

  /** Trạng thái Bảng điều khiển (có Đáp án đúng): chỉ gửi cho chủ ván, qua REST hoặc phòng `game:{id}:host`. */
  async hostView(game: Game) {
    const players = await this.players(game.id);
    const round = await this.currentRound(game);
    const scores = await this.scores(game.id);
    const [first] = await this.db
      .select({ openedAt: liveGameRounds.openedAt })
      .from(liveGameRounds)
      .where(eq(liveGameRounds.gameId, game.id))
      .orderBy(asc(liveGameRounds.ordinal))
      .limit(1);
    const leaderboard = players
      .map((p) => ({ userId: p.userId, name: p.displayName, score: scores.get(p.userId) ?? 0 }))
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'vi'))
      .slice(0, LEADERBOARD_SIZE);
    return {
      id: game.id,
      examId: game.examId,
      status: game.status,
      code: game.code,
      roundSeconds: game.roundSeconds,
      fog: game.fog,
      anonymous: game.anonymous,
      scene: game.scene,
      locked: game.locked,
      lockOnStart: game.lockOnStart,
      leaderboard,
      teams: game.teams,
      teamBoard: game.teams ? teamBoard(players, scores, game.teams) : [],
      // `late`: vào sau khi Vòng 1 đã mở (G6c, Q639), để Người ra đề thấy ai vào muộn mà Mời ra.
      players: players.map((p) => ({
        userId: p.userId,
        name: p.displayName,
        team: p.team,
        joinedAt: p.joinedAt.toISOString(),
        late: first !== undefined && p.joinedAt > first.openedAt,
      })),
      round: round ? await this.hostRound(game, round, players) : null,
    };
  }

  private async hostRound(
    game: Game,
    round: Round,
    players: { userId: string; displayName: string }[],
  ) {
    const question = await this.question(game, round);
    const commits = await this.commitsOf(round.id);
    const leans = round.closedAt ? new Map() : await this.leans.all(game.id, round.ordinal);
    const counts: Record<string, number> = {};
    for (const p of players) {
      const option = commits.get(p.userId)?.optionId ?? leans.get(p.userId)?.option;
      if (option) counts[option] = (counts[option] ?? 0) + 1;
    }
    return {
      ordinal: round.ordinal,
      total: game.roundsPlan.length,
      phase: phaseOf(round),
      deadline: round.deadline.toISOString(),
      serverNow: this.clock.now().toISOString(),
      // Bảng điều khiển thấy Đáp án đúng suốt vòng nhưng Lời giải chỉ sau Hé lộ, như Màn chiếu và điện thoại (Q629).
      question: {
        ...question,
        explanation: phaseOf(round) === 'revealed' ? question.explanation : null,
      },
      counts,
      /** Chỗ của từng người theo thứ tự vào ván, để Cảnh trên Bảng điều khiển đặt nhân vật (G2c). */
      choices: players.map((p) => ({
        userId: p.userId,
        option: commits.get(p.userId)?.optionId ?? leans.get(p.userId)?.option ?? null,
        committed: commits.has(p.userId),
      })),
      committed: commits.size,
      waiting: players
        .filter((p) => !commits.has(p.userId))
        .map((p) => ({ userId: p.userId, name: p.displayName })),
    };
  }

  /**
   * Job `live-game.close-round`: đóng vòng nếu đã tới hạn. Tới sớm (vòng vừa được +10 giây, job mới đã xếp theo hạn mới) hay
   * vòng đã đóng thì không làm gì.
   */
  async closeIfDue(roundId: string): Promise<void> {
    const [round] = await this.db
      .select()
      .from(liveGameRounds)
      .where(eq(liveGameRounds.id, roundId));
    if (!round || round.closedAt || this.clock.now() < round.deadline) return;
    const game = await this.byId(round.gameId);
    if (game) await this.close(game, round.id);
  }

  /**
   * Job `live-game.sweep` (Q607): Kết thúc các ván không có thao tác nào (tạo, vào ván, mở/đóng/Hé lộ vòng) trong
   * `IDLE_END_MS`, để Mã ván không bị giữ mãi khi Người ra đề đóng máy. Trả số ván đã Kết thúc.
   */
  async endIdle(): Promise<number> {
    const now = this.clock.now();
    const before = new Date(now.getTime() - IDLE_END_MS);
    const ended = await this.db
      .update(liveGames)
      .set({ status: 'ended', endedAt: now })
      .where(
        and(
          ne(liveGames.status, 'ended'),
          sql`greatest(
            ${liveGames.createdAt},
            (select max(greatest(r.opened_at, r.closed_at, r.revealed_at)) from live_game_rounds r
              where r.game_id = ${liveGames.id}),
            (select max(p.joined_at) from live_game_players p where p.game_id = ${liveGames.id})
          ) < ${before}`,
        ),
      )
      .returning({ id: liveGames.id });
    for (const { id } of ended) this.events.phase(id);
    return ended.length;
  }

  /** Xếp job đóng vòng đúng hạn. Redis hỏng thì vòng vẫn đóng ở lần đọc hoặc ghi kế tiếp; chỉ trễ tin báo hết giờ. */
  private async scheduleClose(round: Round) {
    const delayMs = Math.max(0, round.deadline.getTime() - this.clock.now().getTime());
    await this.queue
      .enqueue('live-game.close-round', { roundId: round.id }, { delayMs })
      .catch((error) => this.log.warn(`Không hẹn giờ đóng vòng được: ${String(error)}`));
  }

  /** Đóng vòng: khóa dòng vòng, đặt `closed_at`, Chốt thay Lựa chọn tạm của người chưa Chốt. */
  async close(game: Game, roundId: string): Promise<Round> {
    let closedNow = false;
    const round = await this.db.transaction(async (tx) => {
      const [round] = await tx
        .select()
        .from(liveGameRounds)
        .where(eq(liveGameRounds.id, roundId))
        .for('update');
      if (!round) throw new ApiError('NOT_FOUND');
      if (round.closedAt) return round;
      const now = this.clock.now();
      const closedAt = new Date(Math.min(now.getTime(), round.deadline.getTime()));
      // Chỉ người còn trong ván: người bị Mời ra giữa vòng không được Chốt thay hay ghi đường đi (G6c).
      const present = new Set(
        (
          await tx
            .select({ userId: liveGamePlayers.userId })
            .from(liveGamePlayers)
            .where(eq(liveGamePlayers.gameId, game.id))
        ).map((p) => p.userId),
      );
      const leans = new Map(
        [...(await this.leans.all(game.id, round.ordinal))].filter(([userId]) =>
          present.has(userId),
        ),
      );
      if (leans.size > 0) {
        await tx
          .insert(liveGameCommits)
          .values(
            [...leans].map(([userId, lean]) => ({
              roundId,
              userId,
              optionId: lean.option,
              auto: true,
              committedAt: closedAt,
              changes: lean.picks - 1,
            })),
          )
          .onConflictDoNothing();
      }
      const moves = (await this.leans.moves(game.id, round.ordinal)).filter((m) =>
        present.has(m.userId),
      );
      if (moves.length > 0) {
        await tx.insert(liveGameMoves).values(moves.map((m) => ({ roundId, ...m })));
      }
      const [closed] = await tx
        .update(liveGameRounds)
        .set({ closedAt })
        .where(eq(liveGameRounds.id, roundId))
        .returning();
      closedNow = true;
      return closed as Round;
    });
    if (closedNow) this.events.phase(game.id);
    return round;
  }

  async question(game: Game, round: Round): Promise<GameQuestion> {
    const items = await this.content.itemsOf(game.examId, [round.examItemId]);
    const snapshot = items.get(round.examItemId)?.snapshot;
    if (!snapshot) throw new ApiError('NOT_FOUND');
    return gameQuestionOf(snapshot, round.statement);
  }

  async players(gameId: string) {
    return this.db
      .select({
        userId: liveGamePlayers.userId,
        displayName: liveGamePlayers.displayName,
        team: liveGamePlayers.team,
        joinedAt: liveGamePlayers.joinedAt,
      })
      .from(liveGamePlayers)
      .where(eq(liveGamePlayers.gameId, gameId))
      .orderBy(asc(liveGamePlayers.joinedAt));
  }

  async commitsOf(roundId: string) {
    const rows = await this.db
      .select()
      .from(liveGameCommits)
      .where(eq(liveGameCommits.roundId, roundId));
    return new Map(rows.map((r) => [r.userId, r]));
  }

  /** Tổng điểm của từng Người chơi qua các vòng đã Hé lộ. */
  async scores(gameId: string): Promise<Map<string, number>> {
    const rows = await this.db
      .select({
        userId: liveGameCommits.userId,
        score: sql<number>`coalesce(sum(${liveGameCommits.points}), 0)::int`,
      })
      .from(liveGameCommits)
      .innerJoin(liveGameRounds, eq(liveGameRounds.id, liveGameCommits.roundId))
      .where(eq(liveGameRounds.gameId, gameId))
      .groupBy(liveGameCommits.userId);
    return new Map(rows.map((r) => [r.userId, r.score]));
  }

  /** Số vòng đúng liên tiếp ngay trước vòng `ordinal` của từng người (vòng không Chốt làm đứt chuỗi). */
  private async previousStreaks(
    tx: Transaction,
    gameId: string,
    ordinal: number,
  ): Promise<Map<string, number>> {
    const rounds = await tx
      .select({ id: liveGameRounds.id })
      .from(liveGameRounds)
      .where(and(eq(liveGameRounds.gameId, gameId), sql`${liveGameRounds.ordinal} < ${ordinal}`))
      .orderBy(desc(liveGameRounds.ordinal));
    if (rounds.length === 0) return new Map();
    const commits = await tx
      .select({
        roundId: liveGameCommits.roundId,
        userId: liveGameCommits.userId,
        correct: liveGameCommits.correct,
      })
      .from(liveGameCommits)
      .where(
        inArray(
          liveGameCommits.roundId,
          rounds.map((r) => r.id),
        ),
      );
    const correct = new Set(
      commits.filter((c) => c.correct).map((c) => `${c.roundId}:${c.userId}`),
    );
    const streaks = new Map<string, number>();
    for (const userId of new Set(commits.map((c) => c.userId))) {
      let n = 0;
      for (const r of rounds) {
        if (!correct.has(`${r.id}:${userId}`)) break;
        n++;
      }
      streaks.set(userId, n);
    }
    return streaks;
  }
}
