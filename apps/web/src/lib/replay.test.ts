import { describe, expect, it } from 'vitest';
import type { RoundReplay } from './games';
import { replayAt } from './replay';

// Ví dụ tay: 20 giây, 3 phương án; An (chỗ 1) chạm A lúc 0,5 s rồi B lúc 2 s, Chốt B lúc 4 s; Bình (chỗ 2) chạm B lúc 1 s,
// đổi sang A lúc 8 s, Chốt A lúc 9 s; Cường (chỗ 3) không làm gì.
const replay: RoundReplay = {
  ordinal: 1,
  roundMs: 20_000,
  options: 3,
  key: 1,
  hasMoves: true,
  players: [
    { seat: 1, name: 'An' },
    { seat: 2, name: 'Bình' },
    { seat: 3, name: 'Cường' },
  ],
  moves: [
    { seat: 2, atMs: 8000, option: 0 },
    { seat: 1, atMs: 500, option: 0 },
    { seat: 2, atMs: 1000, option: 1 },
    { seat: 1, atMs: 2000, option: 1 },
  ],
  commits: [
    { seat: 1, atMs: 4000, option: 1, correct: true, auto: false },
    { seat: 2, atMs: 9000, option: 0, correct: false, auto: false },
  ],
};

const leans = (ms: number) => replayAt(replay, ms).input.players.map((p) => p.lean);

describe('replayAt', () => {
  it('chưa ai chạm ở thời điểm 0', () => {
    expect(leans(0)).toEqual([null, null, null]);
    expect(replayAt(replay, 0).counts).toEqual([0, 0, 0]);
  });

  it('Lựa chọn tạm là lần chạm gần nhất tính đến thời điểm đó (mốc đúng bằng thì tính); danh sách chạm không cần đã sắp xếp', () => {
    expect(leans(500)).toEqual([0, null, null]);
    expect(leans(1500)).toEqual([0, 1, null]);
    expect(leans(2000)).toEqual([1, 1, null]);
    expect(leans(7999)).toEqual([1, 1, null]);
    expect(leans(8000)).toEqual([1, 0, null]);
  });

  it('đã Chốt thì giữ Phương án đã Chốt và tính vào số người đã Chốt', () => {
    const early = replayAt(replay, 3999);
    expect(early.committed).toBe(0);
    const at = replayAt(replay, 4000);
    expect(at.committed).toBe(1);
    expect(at.input.players.map((p) => p.committed)).toEqual([true, false, false]);
    expect(replayAt(replay, 9000).committed).toBe(2);
    expect(replayAt(replay, 9000).counts).toEqual([1, 1, 0]);
  });

  it('đầu vào bộ vẽ: chỗ ngồi → nhân vật, đang nghĩ đến hết giờ rồi chốt sổ, không sương mù, không đáp án', () => {
    const during = replayAt(replay, 5000).input;
    expect(during).toMatchObject({
      phase: 'thinking',
      options: 3,
      key: null,
      fog: false,
      showNames: true,
      roundIndex: 0,
    });
    expect(during.players.map((p) => [p.id, p.name])).toEqual([
      ['s1', 'An'],
      ['s2', 'Bình'],
      ['s3', 'Cường'],
    ]);
    expect(replayAt(replay, 20_000).input.phase).toBe('closed');
  });

  it('câu hai phương án vẫn dựng đủ hai cột; thời điểm vượt khung được kẹp', () => {
    const two = { ...replay, options: 2 };
    expect(replayAt(two, 0).input.options).toBe(2);
    expect(replayAt(replay, 99_999).input.phase).toBe('closed');
    expect(replayAt(replay, -5).counts).toEqual([0, 0, 0]);
  });
});
