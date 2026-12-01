import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, inArray } from 'drizzle-orm';
import type { Actor } from '../../common/actor';
import { ApiError } from '../../common/api-error';
import { CANDIDATE_DIRECTORY, type CandidateDirectory } from '../../common/candidate-directory';
import { GRADING_SESSIONS, type GradingSessions } from '../../common/grading-sessions';
import { type Database, DB } from '../../db/db.module';
import { appeals } from './grading.schema';
import { GradingAccessService } from './grading-access.service';
import { GradingStatusService } from './grading-status.service';
import { type PersonResult, PersonResultsService } from './person-results.service';

export interface ExportPerson {
  userId: string;
  fullName: string;
  code: string | null;
  classLabel: string | null;
  variant: string | null;
  /** Vắng nếu người này không có Lượt đã nộp. */
  result?: PersonResult;
  /** Số Phúc khảo của Lượt được tính đã được trả lời. */
  resolvedAppeals: number;
}

/**
 * Phạm vi của mọi bản xuất bài làm (docs/plan/xuat-bai-lam-thiet-ke.md): chỉ chủ Phiên thi, chỉ sau Công bố (Q541, Q543);
 * người trong phạm vi theo tên gọi, kèm Kết quả của Lượt được tính. Không ai có bài thì báo `NO_RESULTS`.
 */
@Injectable()
export class ExportPeopleService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(GRADING_SESSIONS) private readonly sessions: GradingSessions,
    @Inject(CANDIDATE_DIRECTORY) private readonly directory: CandidateDirectory,
    private readonly access: GradingAccessService,
    private readonly status: GradingStatusService,
    private readonly results: PersonResultsService,
  ) {}

  /** `userIds` bỏ trống là cả Danh sách dự thi. */
  async load(actor: Actor, sessionId: string, userIds?: string[]) {
    const { info, role } = await this.access.require(actor.id, sessionId);
    if (role !== 'owner') throw new ApiError('NOT_FOUND');
    const state = (await this.status.releaseStates([sessionId])).get(sessionId);
    if (!state) throw new ApiError('INVALID_STATE', { reason: 'NOT_RELEASED' });

    const roster = await this.sessions.roster(sessionId);
    const entryOf = new Map(roster.map((entry) => [entry.userId, entry]));
    const chosen = userIds ? new Set(userIds) : null;
    // Ai có Lượt thì chắc chắn còn trong Danh sách (khóa ngoại của `attempts`).
    const ids = roster.map((entry) => entry.userId).filter((id) => !chosen || chosen.has(id));
    const profiles = ids.length
      ? (await this.directory.page(ids, { limit: ids.length, offset: 0, sort: 'name' })).items
      : [];
    const results = await this.results.resultsFor(
      info,
      profiles.map((profile) => profile.id),
      { content: false },
    );
    if (results.length === 0) throw new ApiError('INVALID_STATE', { reason: 'NO_RESULTS' });

    const answered = await this.resolvedAppeals(results.map((r) => r.countedAttemptId));
    const resultOfUser = new Map(results.map((result) => [result.userId, result]));
    const people: ExportPerson[] = profiles.map((profile) => {
      const entry = entryOf.get(profile.id);
      const result = resultOfUser.get(profile.id);
      return {
        userId: profile.id,
        fullName: profile.fullName,
        code: profile.code,
        classLabel: entry?.classLabel ?? null,
        variant: entry?.variantLabel ?? null,
        result,
        resolvedAppeals: result ? (answered.get(result.countedAttemptId) ?? 0) : 0,
      };
    });
    return { info, finalized: state.finalizedAt !== null, people };
  }

  private async resolvedAppeals(attemptIds: string[]): Promise<Map<string, number>> {
    const rows = await this.db
      .select({ attemptId: appeals.attemptId, n: count() })
      .from(appeals)
      .where(and(inArray(appeals.attemptId, attemptIds), eq(appeals.status, 'resolved')))
      .groupBy(appeals.attemptId);
    return new Map(rows.map((row) => [row.attemptId, row.n]));
  }
}
