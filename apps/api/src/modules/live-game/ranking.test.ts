import { describe, expect, it } from 'vitest';
import { rankMovement } from './ranking';

const ids = ['a', 'b', 'c', 'd'];
const map = (o: Record<string, number>) => new Map(Object.entries(o));

describe('rankMovement', () => {
  it('thứ hạng trước và sau vòng; điểm vòng được trừ ra để biết điểm trước vòng', () => {
    // Sau vòng: b 300, a 100, c 0, d 0. Vòng này b +300 nên trước vòng b 0, a 100.
    const scores = map({ a: 100, b: 300 });
    const round = map({ b: 300 });
    expect(rankMovement(ids, scores, round, 'b')).toEqual({ before: 2, now: 1, of: 4 });
    expect(rankMovement(ids, scores, round, 'a')).toEqual({ before: 1, now: 2, of: 4 });
  });

  it('điểm bằng nhau đồng hạng: hạng = 1 + số người điểm cao hơn hẳn', () => {
    const scores = map({ a: 100, b: 100, c: 50 });
    expect(rankMovement(ids, scores, new Map(), 'a')).toEqual({ before: 1, now: 1, of: 4 });
    expect(rankMovement(ids, scores, new Map(), 'b')).toEqual({ before: 1, now: 1, of: 4 });
    expect(rankMovement(ids, scores, new Map(), 'c')).toEqual({ before: 3, now: 3, of: 4 });
    // Người chưa có điểm nào xếp cuối cùng, đồng hạng nhau.
    expect(rankMovement(ids, scores, new Map(), 'd')).toEqual({ before: 4, now: 4, of: 4 });
  });

  it('người không có Chốt ở vòng này giữ nguyên điểm; người mới chưa có điểm không bị coi là hạng nhất', () => {
    const scores = map({ a: 500 });
    const round = map({ a: 500 });
    // Trước vòng mọi người 0 điểm nên đồng hạng 1; sau vòng a hạng 1, còn lại hạng 2.
    expect(rankMovement(ids, scores, round, 'a')).toEqual({ before: 1, now: 1, of: 4 });
    expect(rankMovement(ids, scores, round, 'c')).toEqual({ before: 1, now: 2, of: 4 });
  });
});
