import { describe, expect, it } from 'vitest';
import { confusionRows } from './confusion-map';
import type { HostSummary } from './games';

const text = (t: string) =>
  ({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }],
  }) as never;
const options = ['a', 'b', 'c'].map((id) => ({ id, content: text(id) })) as never;

const round = (
  ordinal: number,
  patch: Partial<HostSummary['rounds'][number]> = {},
): HostSummary['rounds'][number] => ({
  ordinal,
  committed: 10,
  correctRate: 0.5,
  avgChanges: 0.4,
  medianCommitMs: 6500,
  flipsToWrong: 0,
  topDistractor: null,
  question: { stem: text(`Câu số ${ordinal}`), options },
  answer: 'a',
  ...patch,
});

const summary = (rounds: HostSummary['rounds']): HostSummary => ({
  status: 'ended',
  hardest: null,
  rounds,
  players: [],
  needHelp: [],
});

describe('confusionRows', () => {
  it('đổi số liệu thô sang dòng để hiện: phần trăm, giây, chữ cái phương án nhiễu', () => {
    const [row] = confusionRows(
      summary([
        round(1, {
          correctRate: 2 / 3,
          medianCommitMs: 6540,
          avgChanges: 0.333,
          topDistractor: { optionId: 'c', count: 4 },
        }),
      ]),
      'ordinal',
    );
    expect(row).toMatchObject({
      ordinal: 1,
      preview: 'Câu số 1',
      correctPercent: 67,
      medianSeconds: 6.5,
      avgChanges: 0.3,
      distractor: { letter: 'C', count: 4 },
    });
  });

  it('câu chưa ai Chốt không chia cho 0', () => {
    const [row] = confusionRows(
      summary([
        round(1, { committed: 0, correctRate: null, avgChanges: null, medianCommitMs: null }),
      ]),
      'ordinal',
    );
    expect(row).toMatchObject({
      correctPercent: null,
      medianSeconds: null,
      avgChanges: null,
      flipPercent: 0,
      review: false,
    });
  });

  it('nên xem lại khi từ 20 % người Chốt đã đổi từ đúng sang sai', () => {
    const rows = confusionRows(
      summary([
        round(1, { flipsToWrong: 1 }),
        round(2, { flipsToWrong: 2 }),
        round(3, { flipsToWrong: 0 }),
      ]),
      'ordinal',
    );
    expect(rows.map((r) => [r.flipPercent, r.review])).toEqual([
      [10, false],
      [20, true],
      [0, false],
    ]);
  });

  it('thứ tự "cần xem lại trước": đổi đúng→sai nhiều nhất, rồi tỷ lệ đúng thấp, rồi thứ tự câu', () => {
    const rows = confusionRows(
      summary([
        round(1, { flipsToWrong: 0, correctRate: 0.9 }),
        round(2, { flipsToWrong: 3, correctRate: 0.5 }),
        round(3, { flipsToWrong: 0, correctRate: 0.2 }),
        round(4, { flipsToWrong: 3, correctRate: 0.4 }),
      ]),
      'review',
    );
    expect(rows.map((r) => r.ordinal)).toEqual([4, 2, 3, 1]);
  });
});
