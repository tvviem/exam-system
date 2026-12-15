import { type Avatar, avatarOfSeat } from './stage-model';

/**
 * Màu đội (Q622): sáu sắc cách xa nhau trên vòng màu để phân biệt được cả khi nhân vật nhỏ. Màu đội ghi đè màu nhân vật
 * (giữ kiểu phụ kiện theo chỗ ngồi); tên đội luôn đi kèm màu nên không chỉ dựa vào màu.
 */
export const TEAM_HUES = [0, 215, 130, 48, 280, 175] as const;

export const teamHue = (team: number): number => TEAM_HUES[team - 1] ?? 0;

/** Nhân vật của người ở chỗ `seat`; có đội thì tô màu đội. */
export function teamAvatar(seat: number, team: number | null): Avatar {
  const base = avatarOfSeat(seat);
  return team ? { ...base, hue: teamHue(team) } : base;
}
