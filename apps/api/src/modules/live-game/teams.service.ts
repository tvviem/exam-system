import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm';
import { ApiError } from '../../common/api-error';
import { type Database, DB } from '../../db/db.module';
import { LiveEvents } from './live-events';
import { liveGamePlayers } from './live-game.schema';
import type { Game } from './live-game.service';
import { fillTeams } from './teams';

/**
 * Chia đội cho Ván chơi (docs/plan/van-choi-g3-g4.md mục 4.2, Q622). Ở sảnh Người ra đề bấm "Chia đội" (chia lại được); bắt
 * đầu vòng 1 mà chưa chia thì tự chia; người vào sau khi đã chia hoặc đã bắt đầu vào đội ít người nhất.
 */
@Injectable()
export class TeamsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly events: LiveEvents,
  ) {}

  /** Chia lại toàn bộ ngẫu nhiên cân bằng. Chỉ ở sảnh và chỉ khi ván theo đội. */
  async split(game: Game) {
    if (!game.teams) throw new ApiError('INVALID_STATE', { reason: 'NO_TEAMS' });
    if (game.status !== 'lobby') throw new ApiError('INVALID_STATE', { reason: 'GAME_STARTED' });
    const people = await this.people(game.id);
    const counts = Array.from({ length: game.teams }, () => 0);
    await this.apply(
      game.id,
      fillTeams(
        counts,
        people.map((p) => p.userId),
        Math.random,
      ),
    );
    this.events.phase(game.id);
  }

  /** Xếp những người chưa có đội vào đội đang ít người nhất. */
  async fillUnassigned(game: Game) {
    if (!game.teams) return;
    const people = await this.people(game.id);
    const counts = Array.from({ length: game.teams }, () => 0);
    for (const p of people) if (p.team) counts[p.team - 1] = (counts[p.team - 1] ?? 0) + 1;
    const pending = people.filter((p) => !p.team).map((p) => p.userId);
    if (pending.length === 0) return;
    await this.apply(game.id, fillTeams(counts, pending, Math.random));
  }

  /** Người vừa vào ván: ở sảnh chưa chia thì để trống (chờ "Chia đội"); còn lại vào đội ít người nhất ngay. */
  async onJoin(game: Game) {
    if (!game.teams) return;
    if (game.status === 'lobby') {
      const [split] = await this.db
        .select({ userId: liveGamePlayers.userId })
        .from(liveGamePlayers)
        .where(and(eq(liveGamePlayers.gameId, game.id), isNotNull(liveGamePlayers.team)))
        .limit(1);
      if (!split) return;
    }
    await this.fillUnassigned(game);
  }

  private people(gameId: string) {
    return this.db
      .select({ userId: liveGamePlayers.userId, team: liveGamePlayers.team })
      .from(liveGamePlayers)
      .where(eq(liveGamePlayers.gameId, gameId))
      .orderBy(asc(liveGamePlayers.joinedAt));
  }

  private async apply(gameId: string, assigned: Map<string, number>) {
    if (assigned.size === 0) return;
    const byTeam = new Map<number, string[]>();
    for (const [userId, team] of assigned) byTeam.set(team, [...(byTeam.get(team) ?? []), userId]);
    await this.db.transaction(async (tx) => {
      for (const [team, userIds] of byTeam) {
        await tx
          .update(liveGamePlayers)
          .set({ team })
          .where(and(eq(liveGamePlayers.gameId, gameId), inArray(liveGamePlayers.userId, userIds)));
      }
    });
  }
}
