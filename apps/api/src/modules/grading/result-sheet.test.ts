import { RESULT_SHEET_PARTS, type ResultSheetShow } from '@exam/shared';
import { describe, expect, it } from 'vitest';
import { pdfPages } from './pdf-reader.test-support';
import type { PersonResultItem } from './person-results.service';
import {
  chosenText,
  renderResultSheets,
  type SheetContext,
  type SheetPerson,
} from './result-sheet';

// Phiếu kết quả (docs/plan/xuat-bai-lam-thiet-ke.md): đọc lại chữ trong PDF.

const show = Object.fromEntries(RESULT_SHEET_PARTS.map((part) => [part, true])) as ResultSheetShow;
const context: SheetContext = {
  school: 'Trường Đại học Bạc Liêu',
  unit: 'Khoa Công nghệ',
  sessionTitle: 'Thi kết thúc học phần',
  finalized: true,
  exportedAt: new Date('2026-12-01T05:30:00+07:00'),
  show,
};

const item = (no: number, over: Partial<PersonResultItem> = {}): PersonResultItem => ({
  itemId: `i${no}`,
  sectionId: 's',
  no,
  type: 'single_choice',
  points: 0.25,
  score: 0.25,
  verdict: 'correct',
  answer: { optionId: 'b' },
  optionIds: ['a', 'b', 'c', 'd'],
  statementIds: [],
  ...over,
});

const person = (fullName: string, items: PersonResultItem[]): SheetPerson => ({
  fullName,
  code: 'SV001',
  classLabel: 'CNTT1',
  variant: null,
  resolvedAppeals: 0,
  result: {
    userId: fullName,
    attemptCount: 1,
    countedAttemptId: 'a',
    countedAttemptNo: 1,
    submittedAt: new Date('2026-11-30T09:41:00+07:00'),
    summary: {
      rawScore: 1,
      maxScore: 10,
      finalScore: 1,
      scaledScore: 1,
      percent: 10,
      penaltyPercent: 0,
      voided: false,
    },
    penalties: [],
    items,
  },
});

const render = async (people: SheetPerson[], over: Partial<SheetContext> = {}) => {
  let pauses = 0;
  const file = await renderResultSheets(people, { ...context, ...over }, async () => {
    pauses++;
  });
  return { pages: pdfPages(file), pauses };
};

const range = (n: number) => Array.from({ length: n }, (_, k) => item(k + 1));

describe('chữ ở cột "Đã chọn"', () => {
  it('chữ cái theo thứ tự đã thấy, xếp theo bảng chữ cái; chùm đúng/sai từng Mệnh đề; tự luận đếm từ; bỏ trống là —', () => {
    const seen = ['o3', 'o1', 'o2'];
    expect(chosenText(item(1, { optionIds: seen, answer: { optionId: 'o1' } }))).toBe('B');
    expect(
      chosenText(
        item(1, {
          type: 'multiple_choice',
          optionIds: seen,
          answer: { optionIds: ['o2', 'o3'] },
        }),
      ),
    ).toBe('A, C');
    const cluster = { type: 'true_false_cluster' as const, statementIds: ['x', 'y', 'z'] };
    expect(chosenText(item(1, { ...cluster, answer: { answers: { x: true, z: false } } }))).toBe(
      'a:Đ b:— c:S',
    );
    expect(chosenText(item(1, { ...cluster, answer: { answers: {} } }))).toBe('—');
    expect(chosenText(item(1, { type: 'essay', answer: { text: '  một hai\nba ' } }))).toBe('3 từ');
    expect(chosenText(item(1, { answer: null }))).toBe('—');
  });
});

describe('Phiếu kết quả PDF', () => {
  it('đề 40 câu vừa một trang mỗi người, không ô nào bị cắt, nhường vòng lặp sau mỗi người', async () => {
    const { pages, pauses } = await render([
      person('Nguyễn Hoàng Phương Thảo Quỳnh Anh Đặng Thị Ngọc Bích', range(40)),
      person('Trần Văn Bê', range(40)),
    ]);
    expect(pages).toHaveLength(2);
    expect(pauses).toBe(2);
    expect(pages[0]).toContain('Nguyễn Hoàng Phương Thảo Quỳnh Anh Đặng Thị Ngọc Bích');
    expect(pages[0]).toContain('40\nB\nĐúng\n0,25/0,25');
    expect(pages.join('\n')).not.toContain('…');
    expect(pages[1]).toContain('Trần Văn Bê');
    expect(pages[1]).toContain('Trang 1/1');
  });

  it('chùm 8 Mệnh đề vẫn ghi đủ, dù đề dài', async () => {
    const statements = ['1', '2', '3', '4', '5', '6', '7', '8'];
    const eight = item(30, {
      type: 'true_false_cluster',
      statementIds: statements,
      answer: { answers: Object.fromEntries(statements.map((id) => [id, true])) },
    });
    const { pages } = await render([person('An', [...range(29), eight])]);
    expect(pages.join('\n')).toContain('a:Đ b:Đ c:Đ d:Đ e:Đ f:Đ g:Đ h:Đ');
    expect(pages.join('\n')).not.toContain('…');
  });

  it('đề 120 câu sang trang: đủ mọi câu, lặp đầu bảng, đánh số trang theo từng người', async () => {
    const { pages } = await render([person('An', range(120)), person('Bê', range(3))]);
    const mine = pages.slice(0, -1);
    expect(mine.length).toBeGreaterThanOrEqual(2);
    mine.forEach((page, index) => {
      expect(page).toContain('Câu\nĐã chọn\nKết luận\nĐiểm');
      expect(page).toContain(`Trang ${index + 1}/${mine.length}`);
    });
    for (const no of [1, 60, 119, 120]) expect(mine.join('\n')).toContain(`\n${no}\nB\n`);
    expect(pages.at(-1)).toContain('Trang 1/1');
  });

  it('bài tự luận rất dài chảy sang trang sau, chữ ký vẫn còn', async () => {
    const essay = item(1, {
      type: 'essay',
      points: 5,
      score: 4,
      verdict: 'partial',
      answer: { text: 'từ '.repeat(900) },
      essay: { answer: 'Đoạn văn trả lời tự luận của Người dự thi. '.repeat(140), feedback: 'Đạt' },
    });
    const { pages } = await render([person('An', [essay])]);
    expect(pages.length).toBeGreaterThan(1);
    const all = pages.join('\n');
    expect(all).toContain('Nhận xét: Đạt');
    expect(all).toContain('Người ra đề');
    expect(pages.at(-1)).toContain(`Trang ${pages.length}/${pages.length}`);
  });

  it('bị Hủy kết quả thì luôn ghi, kể cả khi tắt phần Mức xử lý', async () => {
    const voided = person('An', range(1));
    voided.result.summary.voided = true;
    const { pages } = await render([voided], { show: { ...show, penalty: false } });
    expect(pages[0]).toContain('Kết quả đã bị hủy.');
  });
});
