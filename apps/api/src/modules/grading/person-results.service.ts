import { countableAttempts, fromCenti, type PenaltyInput, resultOf, toCenti } from '@exam/scoring';
import { type CandidateSource, candidateViewOf, inAttemptOrder } from '@exam/shared';
import { Inject, Injectable } from '@nestjs/common';
import { inArray } from 'drizzle-orm';
import { drawTotalsOfContent, type ExamContentData } from '../../common/exam-content';
import type { GradingSessionInfo } from '../../common/grading-sessions';
import { GRADING_SOURCE, type GradingSource } from '../../common/grading-source';
import {
  VIOLATION_PENALTIES,
  type ViolationPenalties,
  type ViolationRecord,
} from '../../common/violation-penalties';
import { type Database, DB } from '../../db/db.module';
import { EffectiveContentService } from './effective-content.service';
import { responseGrades } from './grading.schema';
import { type GradingItem, itemsOf } from './grading-layout';

/** Một câu trong Kết quả của một người, theo thứ tự họ đã thấy lúc làm bài. */
export interface PersonResultItem {
  itemId: string;
  sectionId: string;
  no: number;
  type: GradingItem['type'];
  points: number;
  score: number | null;
  verdict: 'correct' | 'partial' | 'wrong' | 'blank' | 'pending';
  /** `value` của Câu trả lời đã lưu; `null` nếu bỏ trống. */
  answer: unknown;
  /** Mã Phương án theo thứ tự đã thấy (chữ cái A, B… theo vị trí); câu không có Phương án thì rỗng. */
  optionIds: string[];
  /** Mã Mệnh đề của chùm đúng/sai (không xáo, Q215). */
  statementIds: string[];
  /** Chùm đúng/sai: chỉ số đếm Mệnh đề nhận định đúng, không nói Mệnh đề nào sai (Q297). */
  cluster?: { correct: number; total: number };
  essay?: { answer: string; feedback: string | null };
  /** Nội dung câu đã bỏ đáp án, Phương án theo thứ tự đã thấy; chỉ có khi được yêu cầu. */
  content?: { stem: unknown; payload: unknown };
}

export interface PersonResult {
  userId: string;
  /** Số Lượt đã nộp. */
  attemptCount: number;
  countedAttemptId: string;
  countedAttemptNo: number;
  submittedAt: Date;
  summary: {
    rawScore: number;
    maxScore: number;
    finalScore: number;
    scaledScore: number;
    percent: number;
    penaltyPercent: number;
    voided: boolean;
  };
  /** Các Mức xử lý đã quyết (bỏ "không trừ"). */
  penalties: {
    id: string;
    action: ViolationRecord['action'];
    reason: string;
    type: ViolationRecord['penaltyType'];
    percent: number | null;
  }[];
  items: PersonResultItem[];
  /** Hướng dẫn chung và các Phần có câu trong bài, theo thứ tự đã thấy (Q566); chỉ có khi yêu cầu nội dung. */
  guide?: {
    instructions: unknown;
    sections: { id: string; title: string | null; instructions: unknown }[];
  };
}

/** Đọc theo nhóm, không hỏi cơ sở dữ liệu từng người một. */
const BATCH = 50;

/**
 * Kết quả của Lượt được tính (Q292) của từng người, dùng chung cho màn Kết quả của Người dự thi và các bản xuất
 * (docs/plan/xuat-bai-lam-thiet-ke.md mục 5). Mọi nội dung câu đi qua danh sách trường cho phép: **không bao giờ** chứa Đáp án
 * đúng, hướng dẫn chấm hay bậc thang. Chỉ đọc bản chụp của Bộ đề.
 */
@Injectable()
export class PersonResultsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(GRADING_SOURCE) private readonly source: GradingSource,
    private readonly content: EffectiveContentService,
    @Inject(VIOLATION_PENALTIES) private readonly violations: ViolationPenalties,
  ) {}

  /** Theo thứ tự `userIds`; người không có Lượt đã nộp thì vắng. */
  async resultsFor(
    info: GradingSessionInfo,
    userIds: string[],
    options: { content: boolean },
  ): Promise<PersonResult[]> {
    const single = userIds.length === 1 ? (userIds[0] as string) : null;
    const [attempts, content, violations] = await Promise.all([
      single
        ? this.source.attemptsOfUser(info.sessionId, single)
        : this.source.attemptsOfSession(info.sessionId),
      this.content.contentOf(info.examId),
      single
        ? this.violations.listForUser(info.sessionId, single)
        : this.violations.list(info.sessionId),
    ]);
    if (!content) return [];
    const items = itemsOf(content);
    const maxScore = fromCenti(
      drawTotalsOfContent(content, info.drawOverrides, info.variantTotals).maxCenti,
    );
    const attemptsOf = groupBy(attempts, (attempt) => attempt.userId);
    const violationsOf = groupBy(violations, (violation) => violation.userId);
    const wanted = userIds.filter((userId) => attemptsOf.has(userId));

    const results: PersonResult[] = [];
    for (let start = 0; start < wanted.length; start += BATCH) {
      const batch = wanted.slice(start, start + BATCH).map((userId) => {
        const mine = attemptsOf.get(userId) ?? [];
        return { userId, mine, countable: countableAttempts(mine, info.attemptScoring) };
      });
      const attemptIds = batch.flatMap((person) => person.countable.map((a) => a.attemptId));
      const grades = await this.db
        .select()
        .from(responseGrades)
        .where(inArray(responseGrades.attemptId, attemptIds));
      const rowsOf = groupBy(grades, (row) => row.attemptId);

      const chosen = batch.flatMap((person) => {
        const mineViolations = violationsOf.get(person.userId) ?? [];
        const penalties: PenaltyInput[] = mineViolations.map((violation) => ({
          type: violation.penaltyType,
          percent: violation.penaltyPercent,
        }));
        const result = resultOf({
          attempts: person.countable.map((attempt) => ({
            attemptId: attempt.attemptId,
            attemptNo: attempt.attemptNo,
            rawScore: fromCenti(
              (rowsOf.get(attempt.attemptId) ?? []).reduce(
                (sum, row) => sum + (row.score === null ? 0 : toCenti(Number(row.score))),
                0,
              ),
            ),
            maxScore,
          })),
          attemptScoring: info.attemptScoring,
          penalties,
        });
        const counted = person.countable.find((a) => a.attemptId === result?.countedAttemptId);
        return result && counted ? [{ ...person, result, counted, mineViolations }] : [];
      });

      const countedIds = chosen.map((person) => person.counted.attemptId);
      const [loaded, numbers, laidOut] = await Promise.all([
        this.source.loadSubmitted(countedIds),
        this.source.displayNumbers(countedIds),
        this.source.itemIdsOf(countedIds),
      ]);
      const attemptById = new Map(loaded.map((attempt) => [attempt.attemptId, attempt]));

      for (const { userId, mine, result, counted, mineViolations } of chosen) {
        const attempt = attemptById.get(counted.attemptId);
        const seen = numbers.get(counted.attemptId);
        const laid = laidOut.get(counted.attemptId);
        const byItem = new Map(
          (rowsOf.get(counted.attemptId) ?? []).map((row) => [row.itemId, row]),
        );
        // Chỉ các câu người này đã được rút; câu chưa từng hiện không có trong Kết quả của họ.
        const seenItems = items
          .filter((item) => !laid || laid.has(item.itemId))
          .map((item) =>
            itemResult(
              item,
              byItem.get(item.itemId),
              attempt?.responses.get(item.itemId),
              attempt?.optionOrders.get(item.itemId),
              seen?.get(item.itemId) ?? item.no,
              options.content,
            ),
          )
          .sort((a, b) => a.no - b.no);
        results.push({
          userId,
          attemptCount: mine.length,
          countedAttemptId: counted.attemptId,
          countedAttemptNo: counted.attemptNo,
          submittedAt: counted.submittedAt,
          summary: {
            rawScore: result.rawScore,
            maxScore,
            finalScore: result.finalScore,
            scaledScore: result.scaledScore,
            percent:
              result.voided || maxScore === 0
                ? 0
                : Math.round((result.finalScore / maxScore) * 1000) / 10,
            penaltyPercent: result.penaltyPercent,
            voided: result.voided,
          },
          penalties: mineViolations
            .filter((v) => v.penaltyDecidedAt !== null && v.penaltyType !== 'none')
            .map((v) => ({
              id: v.id,
              action: v.action,
              reason: v.reason,
              type: v.penaltyType,
              percent: v.penaltyPercent,
            })),
          items: seenItems,
          ...(options.content ? { guide: guideOf(content, seenItems) } : {}),
        });
      }
    }
    return results;
  }
}

/** Các Phần có câu trong bài, xếp theo câu đầu tiên của Phần mà người đó đã thấy. */
function guideOf(content: ExamContentData, items: PersonResultItem[]) {
  const firstNo = new Map<string, number>();
  for (const item of items) {
    if (!firstNo.has(item.sectionId)) firstNo.set(item.sectionId, item.no);
  }
  return {
    instructions: content.instructions,
    sections: content.sections
      .filter((section) => firstNo.has(section.id))
      .sort((a, b) => (firstNo.get(a.id) ?? 0) - (firstNo.get(b.id) ?? 0))
      .map(({ id, title, instructions }) => ({ id, title, instructions })),
  };
}

function itemResult(
  item: GradingItem,
  row: typeof responseGrades.$inferSelect | undefined,
  value: unknown,
  optionOrder: string[] | undefined,
  no: number,
  withContent: boolean,
): PersonResultItem {
  const view = candidateViewOf(
    { type: item.type, stem: item.stem, payload: item.payload } as unknown as CandidateSource,
    { showScoringRules: false },
  );
  // Phương án theo thứ tự đã thấy lúc làm bài, để chữ cái khớp nhau.
  const payload = inAttemptOrder(view, optionOrder) as {
    options?: { id: string }[];
    statements?: { id: string }[];
  };
  return {
    itemId: item.itemId,
    sectionId: item.sectionId,
    no,
    type: item.type,
    points: item.points,
    score: row?.score === null || row === undefined ? null : Number(row.score),
    verdict: row?.verdict ?? 'blank',
    answer: value ?? null,
    optionIds: payload.options?.map((option) => option.id) ?? [],
    statementIds: payload.statements?.map((statement) => statement.id) ?? [],
    ...(item.type === 'true_false_cluster' ? { cluster: clusterCounts(item.payload, value) } : {}),
    ...(item.type === 'essay'
      ? {
          essay: {
            answer: (value as { text?: string } | null | undefined)?.text ?? '',
            feedback: row?.feedback ?? null,
          },
        }
      : {}),
    ...(withContent ? { content: { stem: view.stem, payload } } : {}),
  };
}

function groupBy<T>(rows: T[], keyOf: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

/** Số Mệnh đề nhận định đúng trên tổng số của một chùm đúng/sai. */
function clusterCounts(payload: Record<string, unknown>, value: unknown) {
  const statements = (payload.statements as { id: string; key: boolean }[] | undefined) ?? [];
  const answers =
    (value as { answers?: Record<string, unknown> } | null | undefined)?.answers ?? {};
  return {
    correct: statements.filter((statement) => answers[statement.id] === statement.key).length,
    total: statements.length,
  };
}
