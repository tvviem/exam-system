export interface RankMovement {
  before: number;
  now: number;
  of: number;
}

export type RankLine =
  | { kind: 'up'; steps: number; now: number; of: number }
  | { kind: 'plain'; now: number; of: number };

/**
 * Dòng thứ hạng sau mỗi lần Hé lộ trên điện thoại. Chỉ nhắc "tiến n bậc" khi có tiến; giữ hạng hoặc tụt thì chỉ báo hạng
 * hiện tại (không nhấn mạnh việc tụt). Không có dữ liệu hạng (bảng xếp hạng Tắt) hoặc ván một người: không báo.
 */
export function rankLine(rank: RankMovement | undefined): RankLine | null {
  if (!rank || rank.of < 2) return null;
  const steps = rank.before - rank.now;
  return steps > 0
    ? { kind: 'up', steps, now: rank.now, of: rank.of }
    : { kind: 'plain', now: rank.now, of: rank.of };
}
