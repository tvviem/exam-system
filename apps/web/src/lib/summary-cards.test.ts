import { describe, expect, it } from 'vitest';
import type { PlayerSummary } from './games';
import { cardsOf, classBars } from './summary-cards';

const summary = (patch: Partial<PlayerSummary> = {}): PlayerSummary => ({
  me: {
    name: 'An',
    score: 2000,
    correct: 2,
    answered: 2,
    titles: ['ben-bi'],
    bestMoment: null,
    rank: 1,
    players: 2,
    rounds: 2,
  },
  hardest: 1,
  rounds: [
    { ordinal: 1, classRate: 0.5, mine: { option: 'o2', correct: true } },
    { ordinal: 2, classRate: 2 / 3, mine: { option: 'o1', correct: false } },
    { ordinal: 3, classRate: null, mine: null },
  ],
  review: [],
  ...patch,
});

describe('cardsOf', () => {
  it('luôn có Tổng và Danh hiệu; thẻ Cả lớp khi có vòng đã Hé lộ', () => {
    expect(cardsOf(summary())).toEqual(['total', 'titles', 'class']);
  });

  it('thêm Khoảnh khắc đẹp nhất khi có, Ôn tập khi có câu cần xem lại; không có thì bỏ thẻ', () => {
    const full = summary({
      me: { ...summary().me, bestMoment: { ordinal: 1, kind: 'flip' } },
      review: [
        {
          ordinal: 2,
          stem: { type: 'doc', content: [] } as never,
          options: [],
          answer: 'o2',
          mine: 'o1',
        },
      ],
    });
    expect(cardsOf(full)).toEqual(['total', 'titles', 'best', 'class', 'review']);
  });

  it('ván không có vòng nào Hé lộ thì chỉ còn hai thẻ đầu', () => {
    expect(cardsOf(summary({ rounds: [] }))).toEqual(['total', 'titles']);
  });
});

describe('classBars', () => {
  it('phần trăm làm tròn, mình đúng / sai / không Chốt, đánh dấu câu khó nhất', () => {
    expect(classBars(summary())).toEqual([
      { ordinal: 1, percent: 50, mine: 'right', hardest: true },
      { ordinal: 2, percent: 67, mine: 'wrong', hardest: false },
      { ordinal: 3, percent: null, mine: 'none', hardest: false },
    ]);
  });
});
