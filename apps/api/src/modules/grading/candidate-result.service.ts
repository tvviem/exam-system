import { countableAttempts, resultOf } from '@exam/scoring';
import { Inject, Injectable } from '@nestjs/common';
import { inArray, sql } from 'drizzle-orm';
import { ApiError } from '../../common/api-error';
import {
  GRADING_SESSIONS,
  type GradingSessionInfo,
  type GradingSessions,
} from '../../common/grading-sessions';
import { GRADING_SOURCE, type GradingSource } from '../../common/grading-source';
import { type Database, DB } from '../../db/db.module';
import { responseGrades } from './grading.schema';
import { GradingStatusService } from './grading-status.service';
import { PersonResultsService } from './person-results.service';

/**
 * Kết quả của chính Người dự thi sau Công bố (docs/plan/slice-5.md, PR 5c; Q297): điểm, Mức xử lý, từng câu theo thứ tự họ đã
 * thấy. Mọi câu đi qua danh sách trường cho phép: không có Đáp án đúng, hướng dẫn chấm, bậc thang, dù bật xem lại đề.
 */
@Injectable()
export class CandidateResultService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(GRADING_SESSIONS) private readonly sessions: GradingSessions,
    @Inject(GRADING_SOURCE) private readonly source: GradingSource,
    private readonly status: GradingStatusService,
    private readonly people: PersonResultsService,
  ) {}

  /**
   * Lượt được tính của một Người dự thi (Q292): cùng cách chọn với `result()`. Phúc khảo về câu gửi cho Lượt này (Q300). Chỉ đọc
   * tổng điểm của vài Lượt của người đó, không tải cả Phiên thi.
   */
  async countedAttempt(info: GradingSessionInfo, userId: string) {
    const mine = await this.source.attemptsOfUser(info.sessionId, userId);
    if (mine.length === 0) return null;
    const countable = countableAttempts(mine, info.attemptScoring);
    const totals = await this.db
      .select({
        attemptId: responseGrades.attemptId,
        total: sql<string>`coalesce(sum(${responseGrades.score}), 0)`,
      })
      .from(responseGrades)
      .where(
        inArray(
          responseGrades.attemptId,
          countable.map((attempt) => attempt.attemptId),
        ),
      )
      .groupBy(responseGrades.attemptId);
    const totalOf = new Map(totals.map((row) => [row.attemptId, Number(row.total)]));
    const result = resultOf({
      attempts: countable.map((attempt) => ({
        attemptId: attempt.attemptId,
        attemptNo: attempt.attemptNo,
        rawScore: totalOf.get(attempt.attemptId) ?? 0,
        maxScore: 1,
      })),
      attemptScoring: info.attemptScoring,
      penalties: [],
    });
    const counted = countable.find((attempt) => attempt.attemptId === result?.countedAttemptId);
    return counted ? { attemptId: counted.attemptId, attemptNo: counted.attemptNo } : null;
  }

  async result(userId: string, sessionId: string) {
    const info = await this.sessions.info(sessionId);
    if (!info || !(await this.sessions.isInRoster(sessionId, userId))) {
      throw new ApiError('NOT_FOUND');
    }
    const state = (await this.status.releaseStates([sessionId])).get(sessionId);
    if (!state) throw new ApiError('INVALID_STATE', { reason: 'NOT_RELEASED' });

    const [[mine], variant] = await Promise.all([
      this.people.resultsFor(info, [userId], { content: info.reviewAfterRelease }),
      this.sessions.variantLabelOf(sessionId, userId),
    ]);
    if (!mine) throw new ApiError('NOT_FOUND');
    return {
      session: {
        sessionId,
        title: info.title,
        opensAt: info.opensAt,
        durationMinutes: info.durationMinutes,
      },
      releasedAt: state.releasedAt,
      appealUntil: state.appealUntil,
      finalizedAt: state.finalizedAt,
      reviewAfterRelease: info.reviewAfterRelease,
      attemptCount: mine.attemptCount,
      countedAttemptNo: mine.countedAttemptNo,
      summary: mine.summary,
      penalties: mine.penalties,
      variant,
      // Đúng như lúc làm bài (Q566); chỉ có khi được xem lại đề.
      ...(mine.guide ? { guide: mine.guide } : {}),
      items: mine.items.map((item) => ({
        no: item.no,
        type: item.type,
        points: item.points,
        score: item.score,
        verdict: item.verdict,
        ...(item.cluster ? { cluster: item.cluster } : {}),
        ...(item.essay ? { essay: item.essay } : {}),
        // Xem lại đề (Q297): nội dung câu và lựa chọn CỦA CHÍNH HỌ, chỉ khi Phiên thi cho phép.
        ...(item.content
          ? { review: { ...item.content, answer: item.answer, sectionId: item.sectionId } }
          : {}),
      })),
    };
  }
}
