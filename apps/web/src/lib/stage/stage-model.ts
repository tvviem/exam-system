// Kiểu và hằng của Màn chiếu (docs/plan/van-choi-g2.md): dùng chung cho bộ vẽ Canvas, âm thanh và các màn hình.

/** Cảnh (Q594). G2 chỉ dùng Bến đảo; bộ vẽ đã có đủ năm Cảnh, G5 thêm việc chọn Cảnh. */
export type SceneId = 'ben-dao' | 'tram-vu-tru' | 'bang-mach' | 'hai-trinh' | 'ga-tau';

export type Phase = 'lobby' | 'thinking' | 'closed' | 'revealed' | 'ended';

export interface Avatar {
  hue: number;
  /** Kiểu phụ kiện: 0 không, 1 mũ, 2 nơ, 3 kính. */
  extra: 0 | 1 | 2 | 3;
}

/** Nhãn Phương án theo thứ tự: A, B, C… (tối đa tám). */
export const OPTION_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

/** Nhân vật gán sẵn theo số thứ tự vào ván (Q618): không đổi giữa các Vòng, Màn chiếu và điện thoại cùng một nhân vật. */
export function avatarOfSeat(seat: number): Avatar {
  const n = Math.max(0, seat - 1);
  return { hue: (n * 137) % 360, extra: (n % 4) as Avatar['extra'] };
}
