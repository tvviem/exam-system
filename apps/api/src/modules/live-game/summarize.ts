/**
 * Tổng kết Ván chơi (docs/plan/van-choi-g3-g4.md mục 3): hàm thuần, nhận dữ liệu đã đọc từ PostgreSQL và trả số liệu cho
 * Người ra đề (Bản đồ phân vân, người cần kèm) và cho từng Người chơi (điểm, danh hiệu). Không truy cập DB, không
 * biết Đáp án đúng ngoài trường `key` của vòng đã Hé lộ mà người gọi truyền vào.
 */

export type Title = 'kien-dinh' | 'dam-doi-y' | 'ben-bi' | 'tien-bo' | 'tham-tu' | 'co-mat';

export interface SummaryRound {
  ordinal: number;
  roundMs: number;
  /** Phương án đúng; chỉ truyền cho vòng đã Hé lộ. */
  key: string;
  options: string[];
  commits: {
    userId: string;
    optionId: string;
    /** Chốt thay khi hết giờ. */
    auto: boolean;
    /** Mili giây từ lúc mở vòng tới lúc Chốt. */
    atMs: number;
    changes: number;
    correct: boolean;
    points: number;
  }[];
  /** Các lần chạm Lựa chọn tạm trước khi Chốt. */
  moves: { userId: string; atMs: number; optionId: string }[];
}

export interface RoundStat {
  ordinal: number;
  /** Số người đã Chốt (kể cả Chốt thay). */
  committed: number;
  correctRate: number | null;
  avgChanges: number | null;
  /** Trung vị thời gian Chốt, bỏ Chốt thay. */
  medianCommitMs: number | null;
  /** Số người từng chạm Phương án đúng nhưng Chốt sai: dấu hiệu Phương án nhiễu mạnh hoặc câu mơ hồ. */
  flipsToWrong: number;
  topDistractor: { optionId: string; count: number } | null;
}

export interface PlayerStat {
  userId: string;
  name: string;
  score: number;
  correct: number;
  answered: number;
  titles: Title[];
  /** Tỷ lệ đúng trên số vòng đã Chốt; null khi chưa Chốt vòng nào. */
  correctRate: number | null;
  /** Câu đổi ý từ sai sang đúng đầu tiên, không có thì câu khó nhất mà người đó làm đúng. */
  bestMoment: { ordinal: number; kind: 'flip' | 'hard' } | null;
}

export interface Summary {
  rounds: RoundStat[];
  players: PlayerStat[];
  /** Số thứ tự vòng có tỷ lệ đúng thấp nhất (hòa thì vòng đầu); null khi chưa ai Chốt hoặc cả lớp đúng hết. */
  hardest: number | null;
  /** Người đúng dưới 50 % số vòng đã Chốt, thấp nhất trước. */
  needHelp: PlayerStat[];
}

const median = (values: number[]): number | null => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2
    ? (sorted[mid] as number)
    : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
};

function roundStat(round: SummaryRound): RoundStat {
  const { commits, moves, key } = round;
  const touchedKey = new Set(moves.filter((m) => m.optionId === key).map((m) => m.userId));
  const wrongPicks = new Map<string, number>();
  for (const c of commits) {
    if (!c.correct) wrongPicks.set(c.optionId, (wrongPicks.get(c.optionId) ?? 0) + 1);
  }
  const [top] = [...wrongPicks].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return {
    ordinal: round.ordinal,
    committed: commits.length,
    correctRate:
      commits.length === 0 ? null : commits.filter((c) => c.correct).length / commits.length,
    avgChanges:
      commits.length === 0 ? null : commits.reduce((n, c) => n + c.changes, 0) / commits.length,
    medianCommitMs: median(commits.filter((c) => !c.auto).map((c) => c.atMs)),
    flipsToWrong: commits.filter((c) => !c.correct && touchedKey.has(c.userId)).length,
    topDistractor: top ? { optionId: top[0], count: top[1] } : null,
  };
}

export function summarize(
  rounds: SummaryRound[],
  players: { userId: string; name: string }[],
): Summary {
  const stats = rounds.map(roundStat);
  const rated = stats.filter((s) => s.correctRate !== null && s.correctRate < 1);
  const hardest =
    rated.length === 0
      ? null
      : rated.reduce((a, b) => ((b.correctRate as number) < (a.correctRate as number) ? b : a))
          .ordinal;

  const half = Math.ceil(rounds.length / 2);
  const result: PlayerStat[] = players.map(({ userId, name }) => {
    const mine = rounds.map((r) => ({
      round: r,
      commit: r.commits.find((c) => c.userId === userId),
      moves: r.moves.filter((m) => m.userId === userId),
    }));
    const done = mine.filter((m) => m.commit);
    const correct = done.filter((m) => m.commit?.correct).length;
    const titles: Title[] = [];
    const early = done.filter(
      (m) => m.commit && !m.commit.auto && m.commit.correct && m.commit.atMs <= m.round.roundMs / 2,
    );
    if (early.length >= 3) titles.push('kien-dinh');
    if (done.some((m) => m.commit?.correct && m.moves.some((mv) => mv.optionId !== m.round.key))) {
      titles.push('dam-doi-y');
    }
    if (rounds.length > 0 && mine.every((m) => m.commit && !m.commit.auto)) titles.push('ben-bi');
    const rate = (part: typeof mine) =>
      part.length === 0 ? 0 : part.filter((m) => m.commit?.correct).length / part.length;
    if (rounds.length >= 2 && rate(mine.slice(half)) > rate(mine.slice(0, half)))
      titles.push('tien-bo');
    if (hardest !== null && mine.some((m) => m.round.ordinal === hardest && m.commit?.correct)) {
      titles.push('tham-tu');
    }
    if (titles.length === 0) titles.push('co-mat');
    const flip = done.find(
      (m) => m.commit?.correct && m.moves.some((mv) => mv.optionId !== m.round.key),
    );
    const hardRight = mine.find((m) => m.round.ordinal === hardest && m.commit?.correct);
    const bestMoment = flip
      ? { ordinal: flip.round.ordinal, kind: 'flip' as const }
      : hardRight
        ? { ordinal: hardRight.round.ordinal, kind: 'hard' as const }
        : null;
    return {
      userId,
      name,
      score: done.reduce((n, m) => n + (m.commit?.points ?? 0), 0),
      correct,
      answered: done.length,
      titles,
      correctRate: done.length === 0 ? null : correct / done.length,
      bestMoment,
    };
  });

  const needHelp = result
    .filter((p) => p.correctRate !== null && p.correctRate < 0.5)
    .sort((a, b) => (a.correctRate as number) - (b.correctRate as number));
  return { rounds: stats, players: result, hardest, needHelp };
}
