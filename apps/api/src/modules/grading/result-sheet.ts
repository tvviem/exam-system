import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ResultSheetShow } from '@exam/shared';
import PDFDocument from 'pdfkit';
import type { PersonResult, PersonResultItem } from './person-results.service';

// Vẽ Phiếu kết quả (docs/plan/xuat-bai-lam-thiet-ke.md mục 2; Q550, Q558): mỗi người bắt đầu một trang A4, không có nội dung câu.

export interface SheetPerson {
  fullName: string;
  code: string | null;
  classLabel: string | null;
  variant: string | null;
  result: PersonResult;
  /** Số Phúc khảo của Lượt được tính đã được trả lời. */
  resolvedAppeals: number;
}

export interface SheetContext {
  school: string;
  unit: string | null;
  sessionTitle: string;
  /** Kết quả đã Chốt chưa (Q562). */
  finalized: boolean;
  exportedAt: Date;
  show: ResultSheetShow;
}

const VERDICTS = {
  correct: 'Đúng',
  partial: 'Một phần',
  wrong: 'Sai',
  blank: 'Bỏ trống',
  pending: 'Chờ chấm',
} as const;

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const SMALL = 'abcdefghijklmnopqrstuvwxyz';
const BLANK = '—';

const numberText = (value: number) => value.toLocaleString('vi-VN');
const timeText = (date: Date) =>
  date.toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

/** Cột "Đã chọn": chữ cái theo thứ tự đã thấy; chùm đúng/sai ghi từng Mệnh đề; tự luận ghi số từ. */
export function chosenText(item: PersonResultItem): string {
  const answer = item.answer as {
    optionId?: string;
    optionIds?: string[];
    answers?: Record<string, boolean>;
    text?: string;
  } | null;
  if (item.type === 'essay') {
    const words = answer?.text?.trim().split(/\s+/).filter(Boolean).length ?? 0;
    return words === 0 ? BLANK : `${words} từ`;
  }
  if (item.type === 'true_false_cluster') {
    const given = answer?.answers ?? {};
    if (!item.statementIds.some((id) => typeof given[id] === 'boolean')) return BLANK;
    return item.statementIds
      .map((id, index) => {
        const value = given[id];
        return `${SMALL[index]}:${value === undefined ? BLANK : value ? 'Đ' : 'S'}`;
      })
      .join(' ');
  }
  const chosen = new Set(answer?.optionIds ?? (answer?.optionId ? [answer.optionId] : []));
  const letters = item.optionIds.flatMap((id, index) => (chosen.has(id) ? [LETTERS[index]] : []));
  return letters.length === 0 ? BLANK : letters.join(', ');
}

const FONT_DIRECTORY = path.join(__dirname, '../../../assets/fonts');
let fonts: { regular: Buffer; bold: Buffer } | undefined;
const loadFonts = () => {
  fonts ??= {
    regular: readFileSync(path.join(FONT_DIRECTORY, 'BeVietnamPro-Regular.ttf')),
    bold: readFileSync(path.join(FONT_DIRECTORY, 'BeVietnamPro-Bold.ttf')),
  };
  return fonts;
};

const MARGIN = 40;
const WIDTH = 595.28 - 2 * MARGIN;
/** Chữ của bảng, đầu trang và chân trang không được xuống dưới mốc này. */
const BOTTOM = 841.89 - 52;
const ROW = 15;
/** Quá chừng này câu thì bảng chia hai cột để đề 40 câu vừa một trang. */
const ONE_COLUMN_MAX = 22;

/** Một tệp PDF cho `people`; `pause` được gọi sau mỗi người để nhường vòng lặp cho yêu cầu khác. */
export async function renderResultSheets(
  people: SheetPerson[],
  context: SheetContext,
  pause: () => Promise<void>,
): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: MARGIN,
    bufferPages: true,
    autoFirstPage: false,
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  const { regular, bold } = loadFonts();
  doc.registerFont('regular', regular);
  doc.registerFont('bold', bold);

  for (const person of people) {
    doc.addPage();
    // Trang đã xả khỏi bộ nhớ vẫn được đánh số: trang đầu của người này là trang cuối của khoảng đang giữ.
    const first = lastPage(doc);
    drawSheet(doc, person, context);
    drawFooters(doc, first, person, context);
    doc.flushPages();
    await pause();
  }
  doc.end();
  return done;
}

type Doc = InstanceType<typeof PDFDocument>;

/** Số thứ tự (từ 0, tính cả trang đã xả) của trang cuối cùng. */
function lastPage(doc: Doc): number {
  const { start, count } = doc.bufferedPageRange();
  return start + count - 1;
}

function drawSheet(doc: Doc, person: SheetPerson, context: SheetContext) {
  const { show } = context;
  const { result } = person;
  const line = (
    text: string,
    options: { bold?: boolean; size?: number; center?: boolean } = {},
  ) => {
    doc
      .font(options.bold ? 'bold' : 'regular')
      .fontSize(options.size ?? 10)
      .text(text, MARGIN, doc.y, { width: WIDTH, align: options.center ? 'center' : 'left' });
  };

  if (show.unit) {
    line(context.school.toLocaleUpperCase('vi-VN'), { bold: true, size: 10 });
    if (context.unit) line(context.unit);
    doc.moveDown(0.4);
  }
  line('PHIẾU KẾT QUẢ', { bold: true, size: 15, center: true });
  line(context.sessionTitle, { center: true });
  doc.moveDown(0.6);

  line(`Họ và tên: ${person.fullName}`, { bold: true, size: 11 });
  if (show.identity) {
    if (person.code) line(`Mã định danh: ${person.code}`);
    if (person.classLabel) line(`Lớp: ${person.classLabel}`);
    if (person.variant) line(`Mã đề: ${person.variant}`);
  }
  if (show.submission) {
    line(`Nộp lúc: ${timeText(result.submittedAt)}`);
    if (result.attemptCount > 1) {
      line(`Lượt được tính: lượt ${result.countedAttemptNo} trong ${result.attemptCount}`);
    }
  }
  doc.moveDown(0.4);
  const { summary } = result;
  line(`Điểm: ${numberText(summary.finalScore)}/${numberText(summary.maxScore)}`, {
    bold: true,
    size: 12,
  });
  line(`Điểm quy đổi (thang 10): ${numberText(summary.scaledScore)}`);
  if (show.penalty && result.penalties.length > 0) {
    line(`Điểm thô trước Mức xử lý: ${numberText(summary.rawScore)}`);
    for (const penalty of result.penalties) {
      const what = penalty.type === 'void' ? 'Hủy kết quả' : `trừ ${penalty.percent} %`;
      line(`Mức xử lý: ${what}. Lý do: ${penalty.reason}`);
    }
  }
  // Hủy kết quả luôn được ghi, kể cả khi tắt phần Mức xử lý: nếu không, điểm 0 không giải thích được.
  if (summary.voided) line('Kết quả đã bị hủy.', { bold: true });
  if (person.resolvedAppeals > 0) {
    line(`Đã trả lời ${person.resolvedAppeals} Phúc khảo của bài này.`);
  }
  if (!context.finalized) line('Kết quả tại thời điểm xuất, chưa Chốt.');
  doc.moveDown(0.6);

  drawTable(doc, result.items, show.chosen);
  drawEssays(doc, result.items, show);
  drawSignatures(doc, show);
}

/** Bề rộng các cột cố định; phần còn lại dành cho "Đã chọn". */
const COLUMN_WIDTHS = {
  1: { no: 40, verdict: 110, score: 70 },
  2: { no: 26, verdict: 52, score: 56 },
} as const;
const GAP = 15;

/** Đề dài chia hai cột, trừ khi có câu mà chữ ở cột "Đã chọn" sẽ bị cắt: bản lưu trữ không được mất dữ liệu. */
function columnsFor(doc: Doc, items: PersonResultItem[], showChosen: boolean): 1 | 2 {
  if (items.length <= ONE_COLUMN_MAX) return 1;
  if (!showChosen) return 2;
  const { no, verdict, score } = COLUMN_WIDTHS[2];
  const room = (WIDTH - GAP) / 2 - no - verdict - score - 4;
  doc.font('regular').fontSize(9);
  return items.every((item) => doc.widthOfString(chosenText(item)) <= room) ? 2 : 1;
}

function drawTable(doc: Doc, items: PersonResultItem[], showChosen: boolean) {
  const columns = columnsFor(doc, items, showChosen);
  const width = (WIDTH - GAP * (columns - 1)) / columns;
  const fixed = COLUMN_WIDTHS[columns];
  const chosen = width - fixed.no - fixed.verdict - fixed.score;
  const cell = (text: string, x: number, y: number, cellWidth: number) =>
    doc.text(text, x, y, { width: cellWidth - 4, height: ROW, lineBreak: false, ellipsis: true });
  const row = (values: [string, string, string, string], x: number, y: number) => {
    cell(values[0], x, y, fixed.no);
    if (showChosen) cell(values[1], x + fixed.no, y, chosen);
    cell(values[2], x + fixed.no + chosen, y, fixed.verdict);
    cell(values[3], x + fixed.no + chosen + fixed.verdict, y, fixed.score);
  };

  let index = 0;
  while (index < items.length) {
    if (doc.y + ROW * 3 > BOTTOM) doc.addPage();
    const top = doc.y;
    const room = Math.floor((BOTTOM - top) / ROW) - 1;
    const rows = Math.min(room, Math.ceil((items.length - index) / columns));
    for (let column = 0; column < columns && index < items.length; column++) {
      const x = MARGIN + column * (width + GAP);
      doc.font('bold').fontSize(9);
      row(['Câu', 'Đã chọn', 'Kết luận', 'Điểm'], x, top);
      doc
        .moveTo(x, top + ROW - 3)
        .lineTo(x + width, top + ROW - 3)
        .lineWidth(0.5)
        .stroke();
      doc.font('regular').fontSize(9);
      for (let n = 0; n < rows && index < items.length; n++, index++) {
        const item = items[index] as PersonResultItem;
        const score = item.score === null ? BLANK : numberText(item.score);
        row(
          [
            String(item.no),
            chosenText(item),
            VERDICTS[item.verdict],
            `${score}/${numberText(item.points)}`,
          ],
          x,
          top + ROW * (n + 1),
        );
      }
    }
    doc.x = MARGIN;
    doc.y = top + ROW * (rows + 1);
  }
}

function drawEssays(doc: Doc, items: PersonResultItem[], show: ResultSheetShow) {
  for (const item of items) {
    const essay = item.essay;
    if (!essay) continue;
    const answer = show.essay ? essay.answer.trim() : '';
    const feedback = show.feedback ? (essay.feedback?.trim() ?? '') : '';
    if (!answer && !feedback) continue;
    doc.moveDown(0.6);
    doc.font('bold').fontSize(10).text(`Câu ${item.no} (tự luận)`, MARGIN, doc.y, { width: WIDTH });
    doc.font('regular').fontSize(10);
    if (answer) doc.text(answer, { width: WIDTH });
    if (feedback) doc.text(`Nhận xét: ${feedback}`, { width: WIDTH });
  }
}

function drawSignatures(doc: Doc, show: ResultSheetShow) {
  const signers = [
    ...(show.candidateSignature ? [{ title: 'Người dự thi', column: 0 }] : []),
    ...(show.examinerSignature ? [{ title: 'Người ra đề', column: 1 }] : []),
  ];
  if (signers.length === 0) return;
  const height = 80;
  if (doc.y + height > BOTTOM) doc.addPage();
  const top = doc.y + 16;
  for (const { title, column } of signers) {
    const x = MARGIN + column * (WIDTH / 2);
    doc
      .font('bold')
      .fontSize(10)
      .text(title, x, top, { width: WIDTH / 2, align: 'center' });
    doc
      .font('regular')
      .fontSize(9)
      .text('(ký và ghi rõ họ tên)', x, top + 14, { width: WIDTH / 2, align: 'center' });
  }
}

/** Chân mỗi trang của một người: tên, Mã định danh, ngày xuất và số trang trong Phiếu của họ. */
function drawFooters(doc: Doc, first: number, person: SheetPerson, context: SheetContext) {
  const end = lastPage(doc) + 1;
  const total = end - first;
  for (let page = first; page < end; page++) {
    doc.switchToPage(page);
    // Chữ nằm trong lề dưới: bỏ lề tạm để pdfkit không tự thêm trang.
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const who = [person.fullName, context.show.identity ? person.code : null]
      .filter(Boolean)
      .join(' · ');
    doc
      .font('regular')
      .fontSize(8)
      .text(
        `${who} · Xuất lúc ${timeText(context.exportedAt)} · Trang ${page - first + 1}/${total}`,
        MARGIN,
        841.89 - 32,
        { width: WIDTH, align: 'right', lineBreak: false },
      );
    doc.page.margins.bottom = bottom;
  }
}
