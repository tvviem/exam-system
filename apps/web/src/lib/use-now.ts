import { useSyncExternalStore } from 'react';

/**
 * Đồng hồ dùng chung, đọc qua `useSyncExternalStore` thay vì gọi `Date.now()` hay `performance.now()` trong lúc dựng (ADR-0011):
 * dựng là hàm thuần, thời gian là hệ thống ngoài React. Mỗi chu kỳ (1 giây, 1 phút…) một đồng hồ, chỉ chạy khi có thành phần
 * đăng ký, nên chỉ những ô hiển thị giờ mới vẽ lại theo nhịp, không phải cả trang.
 */
interface Tick {
  /** Giờ hệ thống (ms từ 1970), để so với mốc giờ của server. */
  wall: number;
  /** Đồng hồ đơn điệu (`performance.now()`), để đo khoảng đã trôi không bị lệch khi đổi giờ máy. */
  mono: number;
}

interface Clock {
  tick: Tick;
  listeners: Set<() => void>;
  timer?: ReturnType<typeof setInterval>;
  subscribe: (notify: () => void) => () => void;
  read: () => Tick;
}

const clocks = new Map<number, Clock>();
const sample = (): Tick => ({ wall: Date.now(), mono: performance.now() });

function clockFor(intervalMs: number): Clock {
  const existing = clocks.get(intervalMs);
  if (existing) return existing;
  const clock: Clock = {
    tick: sample(),
    listeners: new Set(),
    subscribe(notify) {
      clock.listeners.add(notify);
      if (clock.listeners.size === 1) {
        clock.timer = setInterval(() => {
          clock.tick = sample();
          for (const listener of clock.listeners) listener();
        }, intervalMs);
      }
      return () => {
        clock.listeners.delete(notify);
        if (clock.listeners.size === 0) clearInterval(clock.timer);
      };
    },
    read() {
      // Không ai đăng ký thì đồng hồ đứng: lần đọc đầu sau một lúc lâu lấy mốc mới. Giữ nguyên trong cùng chu kỳ nên mọi lần đọc
      // của một lượt dựng thấy cùng một giá trị, như React yêu cầu.
      if (clock.listeners.size === 0 && performance.now() - clock.tick.mono >= intervalMs) {
        clock.tick = sample();
      }
      return clock.tick;
    },
  };
  clocks.set(intervalMs, clock);
  return clock;
}

function useTick(intervalMs: number): Tick {
  const clock = clockFor(intervalMs);
  return useSyncExternalStore(clock.subscribe, clock.read, clock.read);
}

/** Giờ hệ thống (ms), cập nhật mỗi `intervalMs`. */
export const useNow = (intervalMs = 1000): number => useTick(intervalMs).wall;

/** Đồng hồ đơn điệu (ms, như `performance.now()`), cập nhật mỗi `intervalMs`. */
export const useMonotonicNow = (intervalMs = 1000): number => useTick(intervalMs).mono;
