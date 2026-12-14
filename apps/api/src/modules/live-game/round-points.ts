/** Điểm vòng khi đúng, trước thưởng (van-choi-tai-lop-thiet-ke.md mục 5.3). */
const BASE = 1000;
/** Thưởng nhanh tối đa (30%), giảm tuyến tính về 0 khi hết thời gian của vòng. */
const SPEED_MAX = 300;
/** Mỗi câu đúng liên tiếp trước đó thêm 5%, tối đa 20%. */
const STREAK_STEP = 50;
const STREAK_MAX = 200;

export interface RoundPointsInput {
  correct: boolean;
  /** Từ lúc mở vòng tới lúc Chốt; Chốt thay khi hết giờ tính bằng cả vòng. */
  elapsedMs: number;
  /** Thời gian của vòng khi mở (không tính phần +10 giây). */
  roundMs: number;
  /** Số câu đúng liên tiếp tính cả câu này. */
  streak: number;
}

/** Điểm của một Người chơi trong một vòng của Ván chơi; không phải điểm học phần, không vào Kết quả. */
export function roundPoints({ correct, elapsedMs, roundMs, streak }: RoundPointsInput): number {
  if (!correct) return 0;
  const left = Math.min(1, Math.max(0, 1 - elapsedMs / roundMs));
  const speed = Math.round(SPEED_MAX * left);
  const chain = Math.min(STREAK_MAX, Math.max(0, streak - 1) * STREAK_STEP);
  return BASE + speed + chain;
}
