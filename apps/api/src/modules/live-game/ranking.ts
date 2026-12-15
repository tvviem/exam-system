/**
 * Thứ hạng của một Người chơi trước và sau một vòng (docs/plan/van-choi-g3-g4.md mục 4.2), để điện thoại báo "bạn đã tiến
 * n bậc". Hàm thuần: `scores` là điểm tích lũy sau vòng, `roundPoints` là điểm riêng của vòng đó; điểm trước vòng là hiệu của hai.
 * Hạng = 1 + số người điểm cao hơn hẳn (đồng điểm thì đồng hạng); người chưa có điểm nào tính 0.
 */
export function rankMovement(
  userIds: string[],
  scores: ReadonlyMap<string, number>,
  roundPoints: ReadonlyMap<string, number>,
  me: string,
): { before: number; now: number; of: number } {
  const after = (id: string) => scores.get(id) ?? 0;
  const before = (id: string) => after(id) - (roundPoints.get(id) ?? 0);
  const rank = (score: (id: string) => number) =>
    1 + userIds.filter((id) => score(id) > score(me)).length;
  return { before: rank(before), now: rank(after), of: userIds.length };
}
