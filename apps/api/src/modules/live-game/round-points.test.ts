import { describe, expect, it } from 'vitest';
import { roundPoints } from './round-points';

// Điểm vòng của Ván chơi (van-choi-tai-lop-thiet-ke.md mục 5.3): đúng 1.000, thưởng nhanh tối đa 30% giảm dần theo
// thời gian, chuỗi đúng liên tiếp thêm tối đa 20%. Sai hoặc không chốt: 0.
const ROUND = 20_000;

describe('roundPoints', () => {
  it('sai thì 0, dù nhanh hay đang có chuỗi', () => {
    expect(roundPoints({ correct: false, elapsedMs: 0, roundMs: ROUND, streak: 5 })).toBe(0);
  });

  it('đúng ngay khi mở vòng, chưa có chuỗi: 1.000 + 300', () => {
    expect(roundPoints({ correct: true, elapsedMs: 0, roundMs: ROUND, streak: 1 })).toBe(1300);
  });

  it('đúng ở nửa thời gian: thưởng nhanh còn một nửa', () => {
    expect(roundPoints({ correct: true, elapsedMs: 10_000, roundMs: ROUND, streak: 1 })).toBe(1150);
  });

  it('đúng khi hết giờ (Chốt thay): không có thưởng nhanh', () => {
    expect(roundPoints({ correct: true, elapsedMs: ROUND, roundMs: ROUND, streak: 1 })).toBe(1000);
  });

  it('chốt sau hạn được +10 giây vẫn không âm thưởng nhanh', () => {
    expect(roundPoints({ correct: true, elapsedMs: 25_000, roundMs: ROUND, streak: 1 })).toBe(1000);
  });

  it('chuỗi đúng: mỗi câu đúng liên tiếp trước đó thêm 5%, tối đa 20%', () => {
    const at = (streak: number) =>
      roundPoints({ correct: true, elapsedMs: ROUND, roundMs: ROUND, streak });
    expect([1, 2, 3, 4, 5, 9].map(at)).toEqual([1000, 1050, 1100, 1150, 1200, 1200]);
  });

  it('đủ cả hai thưởng: tối đa 1.500', () => {
    expect(roundPoints({ correct: true, elapsedMs: 0, roundMs: ROUND, streak: 7 })).toBe(1500);
  });
});
