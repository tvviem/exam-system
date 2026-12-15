import { describe, expect, it } from 'vitest';
import { rankLine } from './rank-line';

describe('rankLine', () => {
  it('tiến bậc khi hạng sau nhỏ hơn hạng trước', () => {
    expect(rankLine({ before: 5, now: 2, of: 20 })).toEqual({
      kind: 'up',
      steps: 3,
      now: 2,
      of: 20,
    });
  });
  it('giữ hạng hoặc tụt thì chỉ báo hạng hiện tại, không nhắc tụt bậc', () => {
    expect(rankLine({ before: 4, now: 4, of: 9 })).toEqual({ kind: 'plain', now: 4, of: 9 });
    expect(rankLine({ before: 1, now: 6, of: 9 })).toEqual({ kind: 'plain', now: 6, of: 9 });
  });
  it('ván chỉ có một người thì không báo gì', () => {
    expect(rankLine({ before: 1, now: 1, of: 1 })).toBeNull();
  });
  it('không có dữ liệu hạng (bảng xếp hạng Tắt) thì không báo gì', () => {
    expect(rankLine(undefined)).toBeNull();
  });
});
