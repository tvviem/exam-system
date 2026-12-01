import type { AttemptPrintsRequest, AttemptPrintView } from '@exam/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Actor } from '../../common/actor';
import { ApiError } from '../../common/api-error';
import { CLOCK, type Clock } from '../../common/clock';
import { EXAMINER_DIRECTORY, type ExaminerDirectory } from '../../common/examiner-directory';
import { GRADING_SOURCE, type GradingSource } from '../../common/grading-source';
import { SCHOOL } from '../../common/school';
import { AuditService } from '../audit/audit.service';
import { EffectiveContentService } from './effective-content.service';
import { ExportPeopleService } from './export-people.service';

/**
 * Dữ liệu cho trang "Bản in bài làm" (docs/plan/xuat-bai-lam-thiet-ke.md mục 5, 6): đề đúng như từng người đã nhận ở Lượt
 * được tính, kèm lựa chọn, kết luận và điểm. Không bao giờ có Đáp án đúng. Trình duyệt người ra đề tự in.
 */
@Injectable()
export class AttemptPrintsService {
  constructor(
    @Inject(GRADING_SOURCE) private readonly source: GradingSource,
    @Inject(EXAMINER_DIRECTORY) private readonly examiners: ExaminerDirectory,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly content: EffectiveContentService,
    private readonly scope: ExportPeopleService,
    private readonly audit: AuditService,
  ) {}

  async view(
    actor: Actor,
    sessionId: string,
    request: AttemptPrintsRequest,
  ): Promise<AttemptPrintView> {
    const { info, finalized, people } = await this.scope.load(actor, sessionId, request.userIds);
    const content = await this.content.contentOf(info.examId);
    if (!content) throw new ApiError('NOT_FOUND');
    const attemptIds = people.flatMap((p) => (p.result ? [p.result.countedAttemptId] : []));
    const papers = await this.source.papersOf(attemptIds, content);

    const printed = people.flatMap(({ result, ...person }) => {
      if (!result) return [];
      const items = new Map(result.items.map((item) => [item.itemId, item]));
      return [
        {
          ...person,
          attemptNo: result.countedAttemptNo,
          attemptCount: result.attemptCount,
          submittedAt: result.submittedAt.toISOString(),
          summary: result.summary,
          penalties: result.penalties.map(({ id, reason, type, percent }) => ({
            id,
            reason,
            type,
            percent,
          })),
          instructions: content.instructions,
          sections: (papers.get(result.countedAttemptId) ?? []).map((section) => ({
            ...section,
            items: section.items.map((item) => {
              const mine = items.get(item.itemId);
              return {
                ...item,
                answer: mine?.answer ?? null,
                verdict: mine?.verdict ?? ('blank' as const),
                score: mine?.score ?? null,
                feedback: mine?.essay?.feedback ?? null,
              };
            }),
          })),
        },
      ];
    });
    const view: AttemptPrintView = {
      sessionTitle: info.title,
      school: SCHOOL,
      unit: request.unit || (await this.examiners.unitNameOf(actor.id)),
      finalized,
      exportedAt: this.clock.now().toISOString(),
      mediaBase: `/api/sessions/${sessionId}/try-media`,
      people: printed,
    };
    // Ghi lúc LẤY dữ liệu: hệ thống không biết người dùng có in ra hay không.
    await this.audit.record({
      actor,
      action: 'session.export_attempt_prints',
      entityType: 'session',
      entityId: sessionId,
      after: { people: printed.length },
    });
    return view;
  }
}
