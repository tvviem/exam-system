import { useEffect, useEffectEvent } from 'react';

/**
 * Nghe phím trên cả trang. `handler` luôn thấy prop và state mới nhất mà không gỡ rồi gắn lại trình nghe sau mỗi lần dựng
 * (`useEffectEvent`, ADR-0011). `enabled = false` thì không nghe.
 */
export function useWindowKeydown(handler: (event: KeyboardEvent) => void, enabled = true): void {
  const onKey = useEffectEvent(handler);
  useEffect(() => {
    if (!enabled) return;
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [enabled]);
}
