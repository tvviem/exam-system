import { describe, expect, it } from 'vitest';
import { fillTeams, teamBoard } from './teams';

// Bộ số ngẫu nhiên cố định cho test: lần lượt trả các giá trị trong [0, 1).
const sequence = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length] as number;
};

const sizes = (assigned: Map<string, number>, teams: number) =>
  Array.from({ length: teams }, (_, t) => [...assigned.values()].filter((x) => x === t + 1).length);

describe('fillTeams', () => {
  it('chia cân bằng: các đội hơn kém nhau không quá một người, mọi người đều có đội', () => {
    const people = Array.from({ length: 10 }, (_, i) => `u${i}`);
    for (const seed of [0, 0.3, 0.7, 0.99]) {
      const assigned = fillTeams([0, 0, 0], people, sequence(seed, 0.5, 0.1));
      expect(assigned.size).toBe(10);
      expect(sizes(assigned, 3).sort()).toEqual([3, 3, 4]);
    }
  });

  it('người vào muộn vào đội đang ít người nhất', () => {
    const assigned = fillTeams([4, 2, 3], ['late'], sequence(0.5));
    expect(assigned.get('late')).toBe(2);
  });

  it('nhiều người vào muộn tiếp tục lấp đội ít nhất cho đến khi đều nhau', () => {
    const start = [3, 0, 1, 1];
    const assigned = fillTeams(start, ['a', 'b', 'c', 'd', 'e'], sequence(0.2, 0.9));
    const total = sizes(assigned, 4).map((n, i) => n + (start[i] ?? 0));
    expect(total.reduce((a, b) => a + b, 0)).toBe(10);
    // Đội đã đông nhất (3 người) không nhận thêm khi các đội kia còn ít hơn: tối đa chênh một người.
    expect(Math.max(...total) - Math.min(...total)).toBeLessThanOrEqual(1);
    expect(sizes(assigned, 4)[0]).toBe(0);
  });

  it('không có ai cần chia thì trả về rỗng', () => {
    expect(fillTeams([1, 1], [], sequence(0.5)).size).toBe(0);
  });

  it('kết quả phụ thuộc số ngẫu nhiên (đảo thứ tự) nhưng luôn hợp lệ', () => {
    const a = fillTeams([0, 0], ['x', 'y', 'z', 'w'], sequence(0.01));
    const b = fillTeams([0, 0], ['x', 'y', 'z', 'w'], sequence(0.99));
    expect(sizes(a, 2)).toEqual([2, 2]);
    expect(sizes(b, 2)).toEqual([2, 2]);
    expect(JSON.stringify([...a])).not.toBe(JSON.stringify([...b]));
  });
});

describe('teamBoard', () => {
  const members = [
    { userId: 'a', team: 1 },
    { userId: 'b', team: 1 },
    { userId: 'c', team: 2 },
    { userId: 'd', team: 2 },
    { userId: 'e', team: 2 },
    { userId: 'f', team: null },
  ];

  it('điểm đội là trung bình điểm thành viên (người chưa có điểm tính 0), làm tròn, xếp từ cao xuống thấp', () => {
    const scores = new Map([
      ['a', 1000],
      ['b', 500],
      ['c', 1000],
    ]);
    // Đội 1: (1000+500)/2 = 750. Đội 2: 1000/3 = 333,3 -> 333. Người chưa có đội không tính.
    expect(teamBoard(members, scores, 3)).toEqual([
      { team: 1, score: 750, members: 2 },
      { team: 2, score: 333, members: 3 },
    ]);
  });

  it('đội không có thành viên bị bỏ; điểm bằng nhau thì đội số nhỏ trước', () => {
    expect(teamBoard(members, new Map(), 4)).toEqual([
      { team: 1, score: 0, members: 2 },
      { team: 2, score: 0, members: 3 },
    ]);
  });
});
