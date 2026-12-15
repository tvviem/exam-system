import { describe, expect, it } from 'vitest';
import { type SummaryRound, summarize } from './summarize';

// Tổng kết Ván chơi (docs/plan/van-choi-g3-g4.md mục 3): hàm thuần, ví dụ tính tay.
// Ván 3 vòng, mỗi vòng 20 giây, đáp án đúng luôn là "a"; An, Bình, Cường chơi.

const commit = (
  userId: string,
  optionId: string,
  atMs: number,
  extra: { auto?: boolean; changes?: number; points?: number } = {},
) => ({
  userId,
  optionId,
  atMs,
  auto: extra.auto ?? false,
  changes: extra.changes ?? 0,
  correct: optionId === 'a',
  points: extra.points ?? (optionId === 'a' ? 1000 : 0),
});

const round = (ordinal: number, patch: Partial<SummaryRound>): SummaryRound => ({
  ordinal,
  roundMs: 20_000,
  key: 'a',
  options: ['a', 'b', 'c'],
  commits: [],
  moves: [],
  ...patch,
});

const players = [
  { userId: 'an', name: 'An' },
  { userId: 'binh', name: 'Bình' },
  { userId: 'cuong', name: 'Cường' },
];

// Vòng 1: An đúng sớm (4 s); Bình đổi b→a rồi đúng (12 s); Cường sai (c, 15 s).
// Vòng 2: An đúng (6 s); Bình chạm a rồi đổi sang b và Chốt sai (đúng→sai); Cường sai b.
// Vòng 3: An đúng (5 s); Bình sai c; Cường không Chốt (không có dòng nào).
const rounds: SummaryRound[] = [
  round(1, {
    commits: [
      commit('an', 'a', 4000),
      commit('binh', 'a', 12000, { changes: 1 }),
      commit('cuong', 'c', 15000),
    ],
    moves: [
      { userId: 'binh', atMs: 3000, optionId: 'b' },
      { userId: 'binh', atMs: 9000, optionId: 'a' },
    ],
  }),
  round(2, {
    commits: [
      commit('an', 'a', 6000),
      commit('binh', 'b', 14000, { changes: 1 }),
      commit('cuong', 'b', 8000),
    ],
    moves: [
      { userId: 'binh', atMs: 5000, optionId: 'a' },
      { userId: 'binh', atMs: 11000, optionId: 'b' },
    ],
  }),
  round(3, {
    commits: [commit('an', 'a', 5000), commit('binh', 'c', 16000)],
  }),
];

describe('summarize: thống kê từng câu cho Người ra đề', () => {
  const { rounds: stats } = summarize(rounds, players);

  it('tỷ lệ đúng tính trên người đã Chốt; số người Chốt', () => {
    expect(stats.map((r) => [r.committed, r.correctRate])).toEqual([
      [3, 2 / 3],
      [3, 1 / 3],
      [2, 1 / 2],
    ]);
  });

  it('thời gian Chốt trung vị (bỏ Chốt thay), số lần đổi trung bình', () => {
    expect(stats[0]).toMatchObject({ medianCommitMs: 12000, avgChanges: 1 / 3 });
    expect(stats[2]?.medianCommitMs).toBe(10500);
  });

  it('đổi từ đúng sang sai: đã từng chạm đáp án đúng nhưng Chốt sai', () => {
    expect(stats.map((r) => r.flipsToWrong)).toEqual([0, 1, 0]);
  });

  it('phương án nhiễu hút nhiều người nhất', () => {
    expect(stats[0]?.topDistractor).toEqual({ optionId: 'c', count: 1 });
    expect(stats[1]?.topDistractor).toEqual({ optionId: 'b', count: 2 });
  });
});

describe('summarize: cả ván', () => {
  it('câu khó nhất là câu có tỷ lệ đúng thấp nhất, hòa thì câu đầu; người cần kèm là người đúng dưới 50 %', () => {
    const result = summarize(rounds, players);
    expect(result.hardest).toBe(2);
    expect(result.needHelp.map((p) => p.userId)).toEqual(['cuong', 'binh']);
  });

  it('tổng điểm và số câu đúng của từng người', () => {
    const { players: stats } = summarize(rounds, players);
    const an = stats.find((p) => p.userId === 'an');
    expect(an).toMatchObject({ correct: 3, answered: 3, score: 3000 });
    expect(stats.find((p) => p.userId === 'cuong')).toMatchObject({ correct: 0, answered: 2 });
  });
});

describe('summarize: danh hiệu (Q621)', () => {
  const titles = (userId: string) =>
    summarize(rounds, players).players.find((p) => p.userId === userId)?.titles;

  it('Kiên định: Chốt sớm (trong nửa đầu thời gian) và đúng, từ 3 lần', () => {
    expect(titles('an')).toContain('kien-dinh');
    expect(titles('binh')).not.toContain('kien-dinh');
  });

  it('Dám đổi ý: từng chạm đáp án sai rồi Chốt đúng', () => {
    expect(titles('binh')).toContain('dam-doi-y');
    expect(titles('an')).not.toContain('dam-doi-y');
  });

  it('Bền bỉ: tự Chốt ở mọi vòng', () => {
    expect(titles('an')).toContain('ben-bi');
    expect(titles('cuong')).not.toContain('ben-bi');
  });

  it('Thám tử: đúng ở câu cả lớp thấy khó nhất', () => {
    expect(titles('an')).toContain('tham-tu');
    expect(titles('cuong')).not.toContain('tham-tu');
  });

  it('Tiến bộ: tỷ lệ đúng nửa sau cao hơn nửa đầu', () => {
    // Cường: nửa đầu (vòng 1–2) 0/2; nửa sau (vòng 3) không Chốt => không tính. Bình: 1/2 rồi 0/1: không.
    expect(titles('binh')).not.toContain('tien-bo');
  });

  it('mỗi người ít nhất một danh hiệu: không đạt gì thì "Có mặt"', () => {
    expect(titles('cuong')).toEqual(['co-mat']);
    for (const p of summarize(rounds, players).players) expect(p.titles.length).toBeGreaterThan(0);
  });
});

describe('summarize: ván không có Chốt nào', () => {
  it('không chia cho 0: tỷ lệ rỗng, không có câu khó nhất', () => {
    const result = summarize([round(1, {})], players);
    expect(result.rounds[0]).toMatchObject({
      committed: 0,
      correctRate: null,
      medianCommitMs: null,
    });
    expect(result.hardest).toBeNull();
  });
});

describe('summarize: khoảnh khắc đẹp nhất', () => {
  const best = (userId: string) =>
    summarize(rounds, players).players.find((p) => p.userId === userId)?.bestMoment;

  it('ưu tiên câu đổi ý từ sai sang đúng; không có thì câu khó nhất mà mình làm đúng; không có gì thì null', () => {
    expect(best('binh')).toEqual({ ordinal: 1, kind: 'flip' });
    expect(best('an')).toEqual({ ordinal: 2, kind: 'hard' });
    expect(best('cuong')).toBeNull();
  });
});
