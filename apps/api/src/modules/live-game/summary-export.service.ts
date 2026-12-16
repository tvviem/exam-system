import { plainTextOf } from '@exam/shared';
import { Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { safeCell } from '../../common/safe-cell';
import { fullStemOf } from './game-question';
import { LiveGameService } from './live-game.service';
import type { Title } from './summarize';
import { SummaryService } from './summary.service';

export const XLSX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const TITLE_NAMES: Record<Title, string> = {
  'kien-dinh': 'Kiên định',
  'dam-doi-y': 'Dám đổi ý',
  'ben-bi': 'Bền bỉ',
  'tien-bo': 'Tiến bộ',
  'tham-tu': 'Thám tử',
  'co-mat': 'Có mặt',
};

const letter = (index: number) => String.fromCharCode(65 + index);

/**
 * Xuất Excel tổng kết Ván chơi cho Người ra đề (docs/plan/van-choi-g3-g4.md mục 3.3): *Tổng hợp*, *Người chơi* (mỗi người
 * một dòng, mỗi câu một cột) và *Từng câu* (Bản đồ phân vân). Chỉ các vòng đã Hé lộ. Ô văn bản người dùng đi qua `safeCell`.
 */
@Injectable()
export class SummaryExportService {
  constructor(
    private readonly games: LiveGameService,
    private readonly summary: SummaryService,
  ) {}

  async build(ownerId: string, id: string): Promise<{ file: Buffer; filename: string }> {
    const game = await this.games.owned(ownerId, id);
    const { summary, questions, rounds } = await this.summary.compute(game);
    const workbook = new ExcelJS.Workbook();

    const overview = workbook.addWorksheet('Tổng hợp');
    overview.addRow(['Mã ván', game.code]);
    overview.addRow([
      'Ngày',
      game.createdAt.toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
    ]);
    overview.addRow(['Số người chơi', summary.players.length]);
    overview.addRow(['Số câu đã Hé lộ', rounds.length]);
    overview.addRow(['Thời gian mỗi câu (giây)', game.roundSeconds]);

    const people = workbook.addWorksheet('Người chơi');
    people.addRow([
      'Họ và tên',
      'Điểm',
      'Đúng',
      'Đã Chốt',
      'Danh hiệu',
      ...rounds.map((r) => `Câu ${r.ordinal}`),
    ]);
    for (const p of [...summary.players].sort((a, b) => b.score - a.score)) {
      people.addRow([
        safeCell(p.name),
        p.score,
        p.correct,
        p.answered,
        p.titles.map((t) => TITLE_NAMES[t]).join(', '),
        ...rounds.map((r) => {
          const c = r.commits.find((x) => x.userId === p.userId);
          return c ? (c.correct ? 'Đúng' : 'Sai') : 'Chưa Chốt';
        }),
      ]);
    }

    const perQuestion = workbook.addWorksheet('Từng câu');
    perQuestion.addRow([
      'Câu',
      'Nội dung',
      'Đáp án',
      'Tỷ lệ đúng (%)',
      'Số người Chốt',
      'Chốt trung vị (giây)',
      'Số lần đổi trung bình',
      'Đổi từ đúng sang sai',
      'Phương án nhiễu nhất',
    ]);
    for (const stat of summary.rounds) {
      const q = questions.get(stat.ordinal);
      const options = q?.options.map((o) => o.id) ?? [];
      const nameOf = (optionId: string) => letter(Math.max(0, options.indexOf(optionId)));
      perQuestion.addRow([
        stat.ordinal,
        safeCell(q ? plainTextOf(fullStemOf(q)) : ''),
        q ? nameOf(q.key) : '',
        stat.correctRate === null ? '' : Math.round(stat.correctRate * 100),
        stat.committed,
        stat.medianCommitMs === null ? '' : Math.round(stat.medianCommitMs / 100) / 10,
        stat.avgChanges === null ? '' : Math.round(stat.avgChanges * 10) / 10,
        stat.flipsToWrong,
        stat.topDistractor
          ? `${nameOf(stat.topDistractor.optionId)} (${stat.topDistractor.count} người)`
          : '',
      ]);
    }
    for (const sheet of [people, perQuestion]) sheet.getRow(1).font = { bold: true };
    overview.getColumn(1).font = { bold: true };

    const file = Buffer.from(await workbook.xlsx.writeBuffer());
    return { file, filename: `tong-ket-van-choi-${game.code}.xlsx` };
  }
}
