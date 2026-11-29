import { Inject, Injectable } from '@nestjs/common';
import { EXAM_CONTENT, type ExamContentProvider } from '../../common/exam-content';
import { GRADING_SESSIONS, type GradingSessions } from '../../common/grading-sessions';
import { GRADING_SOURCE, type GradingSource } from '../../common/grading-source';
import type { ResultMedia } from '../../common/result-media';
import { CandidateResultService } from './candidate-result.service';
import { GradingStatusService } from './grading-status.service';

/** Cài đặt cổng `RESULT_MEDIA` (Q565): cùng điều kiện với việc Người dự thi thấy nội dung câu ở "Kết quả của tôi". */
@Injectable()
export class ResultMediaService implements ResultMedia {
  constructor(
    @Inject(GRADING_SESSIONS) private readonly sessions: GradingSessions,
    @Inject(GRADING_SOURCE) private readonly source: GradingSource,
    @Inject(EXAM_CONTENT) private readonly content: ExamContentProvider,
    private readonly results: CandidateResultService,
    private readonly status: GradingStatusService,
  ) {}

  async canReview(userId: string, sessionId: string, illustrationId: string): Promise<boolean> {
    const info = await this.sessions.info(sessionId);
    if (!info?.reviewAfterRelease) return false;
    if (!(await this.sessions.isInRoster(sessionId, userId))) return false;
    if (!(await this.status.releaseStates([sessionId])).has(sessionId)) return false;
    const holders = await this.content.itemIdsWithIllustration(info.examId, illustrationId);
    if (holders.length === 0) return false;
    const counted = await this.results.countedAttempt(info, userId);
    if (!counted) return false;
    // Lượt không có bố cục hợp lệ coi như nhận mọi câu của Bộ đề, như màn Kết quả.
    const laid = (await this.source.itemIdsOf([counted.attemptId])).get(counted.attemptId);
    return holders.some((itemId) => !laid || laid.has(itemId));
  }
}
