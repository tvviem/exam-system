import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { AnswerExposure } from '../../common/answer-exposure';
import { type Database, DB } from '../../db/db.module';

/** Bản cài đặt cổng `AnswerExposure` (ADR-0013): câu nào đã Hé lộ đáp án ở bao nhiêu Ván chơi. */
@Injectable()
export class AnswerExposureService implements AnswerExposure {
  constructor(@Inject(DB) private readonly db: Database) {}

  async revealedGamesOf(ownerId: string, questionIds: string[]): Promise<Map<string, number>> {
    const counts = new Map(questionIds.map((id) => [id, 0]));
    if (questionIds.length === 0) return counts;
    // `exam_items` là bảng của module `exam` (A1 cấm import): chỉ cần cột `question_id`, nên đọc bằng SQL thuần.
    const result = await this.db.execute<{ question_id: string; games: string }>(sql`
      SELECT i.question_id, count(DISTINCT g.id) AS games
      FROM live_game_rounds r
      JOIN live_games g ON g.id = r.game_id
      JOIN exam_items i ON i.id = r.exam_item_id
      WHERE g.owner_id = ${ownerId}
        AND r.revealed_at IS NOT NULL
        AND i.question_id IN (${sql.join(
          questionIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})
      GROUP BY i.question_id
    `);
    for (const row of result.rows) counts.set(row.question_id, Number(row.games));
    return counts;
  }
}
