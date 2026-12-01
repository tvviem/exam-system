import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, gte, inArray } from 'drizzle-orm';
import type { ExamContentData } from '../../common/exam-content';
import type { GradableAttempt, GradingExecutor, GradingSource } from '../../common/grading-source';
import { SESSION_ENTRY, type SessionEntry } from '../../common/session-entry';
import { type Database, DB } from '../../db/db.module';
import { attempts, responses, type StoredLayout } from './attempt.schema';
import { buildAttemptSections } from './attempt-view';

/** Các câu trong bố cục của Lượt; `null` nếu không có bố cục hợp lệ. */
function itemIdsOfLayout(layout: StoredLayout | null | undefined): string[] | null {
  if (!layout?.sections) return null;
  return layout.sections.flatMap((section) => section.items.map((item) => item.itemId));
}

/** `optionOrder` của những câu có xáo trong bố cục của Lượt. */
function optionOrdersOfLayout(layout: StoredLayout | null | undefined): Map<string, string[]> {
  const entries = layout?.sections?.flatMap((section) => section.items) ?? [];
  return new Map(
    entries.flatMap((item) => (item.optionOrder ? [[item.itemId, item.optionOrder]] : [])),
  );
}

/** Cài đặt cổng `GRADING_SOURCE` (Q285): đưa bài làm đã nộp cho `grading` mà không để nó đọc bảng của `attempt`. */
@Injectable()
export class GradingSourceService implements GradingSource {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(SESSION_ENTRY) private readonly entry: SessionEntry,
  ) {}

  async papersOf(attemptIds: string[], content: ExamContentData) {
    if (attemptIds.length === 0) return new Map();
    const rows = await this.db
      .select({ id: attempts.id, layout: attempts.layout })
      .from(attempts)
      .where(and(inArray(attempts.id, attemptIds), eq(attempts.status, 'submitted')));
    return new Map(
      rows.flatMap((row) => {
        if (!row.layout?.sections) return [];
        const sections = buildAttemptSections({
          content,
          layout: row.layout,
          responses: new Map(),
          showScoringRules: false,
        });
        const shown = sections.map(({ id, title, instructions, items }) => ({
          id,
          title,
          instructions,
          items: items.map(({ itemId, no, points, type, stem, payload }) => ({
            itemId,
            no,
            points,
            type,
            stem,
            payload,
          })),
        }));
        return [[row.id, shown] as const];
      }),
    );
  }

  async loadSubmitted(
    attemptIds: string[],
    executor: GradingExecutor = this.db,
    options: { lock?: boolean } = {},
  ): Promise<GradableAttempt[]> {
    if (attemptIds.length === 0) return [];
    const query = executor
      .select({
        id: attempts.id,
        sessionId: attempts.sessionId,
        userId: attempts.userId,
        attemptNo: attempts.attemptNo,
        layout: attempts.layout,
      })
      .from(attempts)
      .where(and(inArray(attempts.id, attemptIds), eq(attempts.status, 'submitted')))
      .orderBy(attempts.id);
    const rows = await (options.lock ? query.for('share') : query);
    if (rows.length === 0) return [];

    const saved = await executor
      .select({ attemptId: responses.attemptId, itemId: responses.itemId, value: responses.value })
      .from(responses)
      .where(
        inArray(
          responses.attemptId,
          rows.map((row) => row.id),
        ),
      );
    const valuesOf = new Map<string, Map<string, unknown>>();
    for (const row of saved) {
      const map = valuesOf.get(row.attemptId) ?? new Map<string, unknown>();
      map.set(row.itemId, row.value);
      valuesOf.set(row.attemptId, map);
    }

    // Bộ đề của Phiên thi: hỏi một lần cho mỗi Phiên thi (qua một người trong Danh sách của Phiên thi đó).
    const examOf = new Map<string, string | null>();
    for (const row of rows) {
      if (examOf.has(row.sessionId)) continue;
      const gate = await this.entry.gateFor(row.sessionId, row.userId, executor);
      examOf.set(row.sessionId, gate?.examId ?? null);
    }
    return rows.flatMap((row) => {
      const examId = examOf.get(row.sessionId);
      if (!examId) return [];
      return [
        {
          attemptId: row.id,
          sessionId: row.sessionId,
          examId,
          userId: row.userId,
          attemptNo: row.attemptNo,
          itemIds: itemIdsOfLayout(row.layout),
          optionOrders: optionOrdersOfLayout(row.layout),
          responses: valuesOf.get(row.id) ?? new Map<string, unknown>(),
        },
      ];
    });
  }

  async attemptsOfSession(sessionId: string, executor: GradingExecutor = this.db) {
    const rows = await executor
      .select({
        attemptId: attempts.id,
        userId: attempts.userId,
        attemptNo: attempts.attemptNo,
        submittedAt: attempts.submittedAt,
      })
      .from(attempts)
      .where(and(eq(attempts.sessionId, sessionId), eq(attempts.status, 'submitted')))
      .orderBy(attempts.userId, attempts.attemptNo);
    return rows.flatMap((row) =>
      row.submittedAt ? [{ ...row, submittedAt: row.submittedAt }] : [],
    );
  }

  async attemptsOfUser(sessionId: string, userId: string, executor: GradingExecutor = this.db) {
    const rows = await executor
      .select({
        attemptId: attempts.id,
        userId: attempts.userId,
        attemptNo: attempts.attemptNo,
        submittedAt: attempts.submittedAt,
      })
      .from(attempts)
      .where(
        and(
          eq(attempts.sessionId, sessionId),
          eq(attempts.userId, userId),
          eq(attempts.status, 'submitted'),
        ),
      )
      .orderBy(attempts.attemptNo);
    return rows.flatMap((row) =>
      row.submittedAt ? [{ ...row, submittedAt: row.submittedAt }] : [],
    );
  }

  async inProgressCount(sessionId: string, executor: GradingExecutor = this.db) {
    const [row] = await executor
      .select({ n: count() })
      .from(attempts)
      .where(and(eq(attempts.sessionId, sessionId), eq(attempts.status, 'in_progress')));
    return row?.n ?? 0;
  }

  async sessionIdsOf(attemptIds: string[], executor: GradingExecutor = this.db) {
    if (attemptIds.length === 0) return new Map<string, string>();
    const rows = await executor
      .select({ id: attempts.id, sessionId: attempts.sessionId })
      .from(attempts)
      .where(inArray(attempts.id, attemptIds));
    return new Map(rows.map((row) => [row.id, row.sessionId]));
  }

  async itemIdsOf(attemptIds: string[], executor: GradingExecutor = this.db) {
    const result = new Map<string, Set<string>>();
    if (attemptIds.length === 0) return result;
    const rows = await executor
      .select({ id: attempts.id, layout: attempts.layout })
      .from(attempts)
      .where(inArray(attempts.id, attemptIds));
    for (const row of rows) {
      const ids = itemIdsOfLayout(row.layout);
      if (ids) result.set(row.id, new Set(ids));
    }
    return result;
  }

  async displayNumbers(attemptIds: string[]) {
    const result = new Map<string, Map<string, number>>();
    if (attemptIds.length === 0) return result;
    const rows = await this.db
      .select({ id: attempts.id, layout: attempts.layout })
      .from(attempts)
      .where(inArray(attempts.id, attemptIds));
    for (const row of rows) {
      const numbers = new Map<string, number>();
      let no = 0;
      for (const section of row.layout?.sections ?? []) {
        for (const item of section.items) numbers.set(item.itemId, ++no);
      }
      if (numbers.size > 0) result.set(row.id, numbers);
    }
    return result;
  }

  async submittedSince(since: Date, limit: number, offset: number): Promise<string[]> {
    const rows = await this.db
      .select({ id: attempts.id })
      .from(attempts)
      .where(and(eq(attempts.status, 'submitted'), gte(attempts.submittedAt, since)))
      .orderBy(desc(attempts.submittedAt), desc(attempts.id))
      .limit(limit)
      .offset(offset);
    return rows.map((row) => row.id);
  }
}
