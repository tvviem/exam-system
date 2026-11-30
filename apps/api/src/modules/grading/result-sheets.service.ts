import { setImmediate as nextTurn } from 'node:timers/promises';
import type { ResultSheetsRequest } from '@exam/shared';
import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, inArray } from 'drizzle-orm';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import type { Actor } from '../../common/actor';
import { ApiError } from '../../common/api-error';
import { CANDIDATE_DIRECTORY, type CandidateDirectory } from '../../common/candidate-directory';
import { CLOCK, type Clock } from '../../common/clock';
import { EXAMINER_DIRECTORY, type ExaminerDirectory } from '../../common/examiner-directory';
import { fileSlug } from '../../common/file-slug';
import { GRADING_SESSIONS, type GradingSessions } from '../../common/grading-sessions';
import { safeCell } from '../../common/safe-cell';
import { SCHOOL } from '../../common/school';
import { type Database, DB } from '../../db/db.module';
import { AuditService } from '../audit/audit.service';
import { appeals } from './grading.schema';
import { GradingAccessService } from './grading-access.service';
import { GradingStatusService } from './grading-status.service';
import { PersonResultsService } from './person-results.service';
import { renderResultSheets, type SheetContext, type SheetPerson } from './result-sheet';

export interface ExportedFile {
  file: Buffer;
  filename: string;
  contentType: 'application/pdf' | 'application/zip';
}

/**
 * Xuất Phiếu kết quả (docs/plan/xuat-bai-lam-thiet-ke.md): chỉ chủ Phiên thi, chỉ sau Công bố (Q541, Q543). Không lưu tệp trên
 * máy chủ; mỗi lần xuất ghi Nhật ký thao tác.
 */
@Injectable()
export class ResultSheetsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(GRADING_SESSIONS) private readonly sessions: GradingSessions,
    @Inject(CANDIDATE_DIRECTORY) private readonly directory: CandidateDirectory,
    @Inject(EXAMINER_DIRECTORY) private readonly examiners: ExaminerDirectory,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly access: GradingAccessService,
    private readonly status: GradingStatusService,
    private readonly results: PersonResultsService,
    private readonly audit: AuditService,
  ) {}

  async export(
    actor: Actor,
    sessionId: string,
    request: ResultSheetsRequest,
  ): Promise<ExportedFile> {
    const { info, role } = await this.access.require(actor.id, sessionId);
    if (role !== 'owner') throw new ApiError('NOT_FOUND');
    const state = (await this.status.releaseStates([sessionId])).get(sessionId);
    if (!state) throw new ApiError('INVALID_STATE', { reason: 'NOT_RELEASED' });

    const roster = await this.sessions.roster(sessionId);
    const entryOf = new Map(roster.map((entry) => [entry.userId, entry]));
    const chosen = request.userIds ? new Set(request.userIds) : null;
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
    const listed = profiles.map((profile) => {
      const entry = entryOf.get(profile.id);
      return {
        userId: profile.id,
        fullName: profile.fullName,
        code: profile.code,
        classLabel: entry?.classLabel ?? null,
        variant: entry?.variantLabel ?? null,
        result: resultOfUser.get(profile.id),
      };
    });
    const people: SheetPerson[] = listed.flatMap(({ result, userId: _id, ...person }) =>
      result
        ? [{ ...person, result, resolvedAppeals: answered.get(result.countedAttemptId) ?? 0 }]
        : [],
    );
    const context: SheetContext = {
      school: SCHOOL,
      unit: request.unit || (await this.examiners.unitNameOf(actor.id)),
      sessionTitle: info.title,
      finalized: state.finalizedAt !== null,
      exportedAt: this.clock.now(),
      show: request.show,
    };
    const name = `phieu-ket-qua-${fileSlug(info.title, 'phien-thi')}`;
    const exported: ExportedFile =
      request.file === 'pdf'
        ? {
            file: await renderResultSheets(people, context, () => nextTurn()),
            filename: `${name}.pdf`,
            contentType: 'application/pdf',
          }
        : {
            file: await this.zipOf(people, listed, context),
            filename: `${name}.zip`,
            contentType: 'application/zip',
          };
    await this.audit.record({
      actor,
      action: 'session.export_result_sheets',
      entityType: 'session',
      entityId: sessionId,
      after: { people: people.length, file: request.file },
    });
    return exported;
  }

  private async resolvedAppeals(attemptIds: string[]): Promise<Map<string, number>> {
    const rows = await this.db
      .select({ attemptId: appeals.attemptId, n: count() })
      .from(appeals)
      .where(and(inArray(appeals.attemptId, attemptIds), eq(appeals.status, 'resolved')))
      .groupBy(appeals.attemptId);
    return new Map(rows.map((row) => [row.attemptId, row.n]));
  }

  /** Mỗi người một PDF, kèm Excel liệt kê mọi người trong phạm vi xuất, cả người không làm bài (Q549). */
  private async zipOf(
    people: SheetPerson[],
    listed: { userId: string; fullName: string; code: string | null; classLabel: string | null }[],
    context: SheetContext,
  ): Promise<Buffer> {
    const zip = new JSZip();
    const fileOf = new Map<string, { name: string; score: number }>();
    const taken = new Set<string>();
    for (const person of people) {
      const stem = [
        (person.code ?? '').replace(/[^A-Za-z0-9_-]+/g, '-'),
        fileSlug(person.fullName, 'nguoi-du-thi'),
      ]
        .filter(Boolean)
        .join('-');
      let name = `${stem}.pdf`;
      for (let n = 2; taken.has(name); n++) name = `${stem}-${n}.pdf`;
      taken.add(name);
      zip.file(name, await renderResultSheets([person], context, () => nextTurn()));
      fileOf.set(person.result.userId, { name, score: person.result.summary.finalScore });
    }

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Danh sách');
    sheet.addRow(['Mã định danh', 'Họ và tên', 'Lớp', 'Điểm', 'Tên tệp', 'Ghi chú']).font = {
      bold: true,
    };
    for (const person of listed) {
      const file = fileOf.get(person.userId);
      sheet.addRow([
        safeCell(person.code ?? ''),
        safeCell(person.fullName),
        safeCell(person.classLabel ?? ''),
        file?.score ?? '',
        file?.name ?? '',
        file ? '' : 'Không làm bài',
      ]);
    }
    sheet.columns.forEach((column, index) => {
      column.width = [16, 28, 14, 10, 40, 18][index] ?? 14;
    });
    zip.file('danh-sach.xlsx', Buffer.from(await workbook.xlsx.writeBuffer()));
    return zip.generateAsync({ type: 'nodebuffer', compression: 'STORE' });
  }
}
