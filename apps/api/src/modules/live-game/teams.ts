/**
 * Chế độ đội của Ván chơi (docs/plan/van-choi-g3-g4.md mục 4.2, Q622): chia cân bằng và bảng điểm đội. Hàm thuần, nhận
 * bộ số ngẫu nhiên từ ngoài để test được.
 */

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

/**
 * Xếp `pending` vào các đội. `counts[i]` là số thành viên hiện có của đội `i + 1`; mỗi người (sau khi đảo ngẫu nhiên) vào đội
 * đang ít người nhất, hòa thì chọn ngẫu nhiên. Chia lúc bắt đầu thì `counts` toàn 0; người vào muộn thì truyền số hiện có.
 */
export function fillTeams(
  counts: readonly number[],
  pending: readonly string[],
  random: () => number,
): Map<string, number> {
  const size = [...counts];
  const out = new Map<string, number>();
  for (const userId of shuffled(pending, random)) {
    const min = Math.min(...size);
    const lowest = size.flatMap((n, index) => (n === min ? [index] : []));
    const pick = lowest[Math.floor(random() * lowest.length)] as number;
    size[pick] = (size[pick] ?? 0) + 1;
    out.set(userId, pick + 1);
  }
  return out;
}

export interface TeamScore {
  team: number;
  /** Trung bình điểm thành viên, làm tròn. */
  score: number;
  members: number;
}

/** Bảng điểm đội: người chưa có đội không tính, đội rỗng bị bỏ; xếp điểm cao trước, hòa thì đội số nhỏ trước. */
export function teamBoard(
  members: readonly { userId: string; team: number | null }[],
  scores: ReadonlyMap<string, number>,
  teams: number,
): TeamScore[] {
  const rows: TeamScore[] = [];
  for (let team = 1; team <= teams; team++) {
    const inTeam = members.filter((m) => m.team === team);
    if (inTeam.length === 0) continue;
    const total = inTeam.reduce((sum, m) => sum + (scores.get(m.userId) ?? 0), 0);
    rows.push({ team, score: Math.round(total / inTeam.length), members: inTeam.length });
  }
  return rows.sort((a, b) => b.score - a.score || a.team - b.team);
}
