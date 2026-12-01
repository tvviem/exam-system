import { setImmediate as nextTurn } from 'node:timers/promises';
import type { ResultSheetsRequest } from '@exam/shared';
import { Inject, Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import type { Actor } from '../../common/actor';
import { CLOCK, type Clock } from '../../common/clock';
import { EXAMINER_DIRECTORY, type ExaminerDirectory } from '../../common/examiner-directory';
import { fileSlug } from '../../common/file-slug';
import { safeCell } from '../../common/safe-cell';
import { SCHOOL } from '../../common/school';
import { AuditService } from '../audit/audit.service';
import { ExportPeopleService } from './export-people.service';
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
    @Inject(EXAMINER_DIRECTORY) private readonly examiners: ExaminerDirectory,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly scope: ExportPeopleService,
    private readonly audit: AuditService,
  ) {}

  async export(
    actor: Actor,
    sessionId: string,
    request: ResultSheetsRequest,
  ): Promise<ExportedFile> {
    const {
      info,
      finalized,
      people: listed,
    } = await this.scope.load(actor, sessionId, request.userIds);
    const people: SheetPerson[] = listed.flatMap(({ result, userId: _id, ...person }) =>
      result ? [{ ...person, result }] : [],
    );
    const context: SheetContext = {
      school: SCHOOL,
      unit: request.unit || (await this.examiners.unitNameOf(actor.id)),
      sessionTitle: info.title,
      finalized,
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
