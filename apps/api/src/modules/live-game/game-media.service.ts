import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { EXAM_CONTENT, type ExamContentProvider } from '../../common/exam-content';
import type { GameMedia } from '../../common/game-media';
import { type Database, DB } from '../../db/db.module';
import { liveGamePlayers, liveGames } from './live-game.schema';

/** Cài đặt cổng `GAME_MEDIA` cho `question-bank`. */
@Injectable()
export class GameMediaService implements GameMedia {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(EXAM_CONTENT) private readonly content: ExamContentProvider,
  ) {}

  async canView(userId: string, gameId: string, illustrationId: string): Promise<boolean> {
    const [game] = await this.db.select().from(liveGames).where(eq(liveGames.id, gameId));
    if (!game) return false;
    if (game.ownerId !== userId) {
      const [player] = await this.db
        .select({ userId: liveGamePlayers.userId })
        .from(liveGamePlayers)
        .where(and(eq(liveGamePlayers.gameId, gameId), eq(liveGamePlayers.userId, userId)));
      if (!player) return false;
    }
    return this.content.hasIllustration(game.examId, illustrationId);
  }
}
