import { useEffect, useState, useSyncExternalStore } from 'react';

/**
 * Toàn màn hình theo trạng thái thật của trình duyệt (kể cả khi thoát bằng Esc): phím F để bật/tắt. Đang toàn màn hình mà
 * chuột đứng yên 2,5 giây thì `idle` để ẩn các nút điều khiển và con trỏ (thông tin vẫn hiện).
 */
function subscribe(notify: () => void) {
  document.addEventListener('fullscreenchange', notify);
  return () => document.removeEventListener('fullscreenchange', notify);
}

function toggle() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.();
}

export function useFullscreen() {
  const supported = typeof document !== 'undefined' && document.fullscreenEnabled;
  const active = useSyncExternalStore(
    subscribe,
    () => !!document.fullscreenElement,
    () => false,
  );
  // Gợi ý "Nhấn F hoặc Esc…" khi vừa vào toàn màn hình: chỉnh state ngay khi render theo giá trị trước đó (ADR-0011).
  const [prevActive, setPrevActive] = useState(active);
  const [hint, setHint] = useState(false);
  if (prevActive !== active) {
    setPrevActive(active);
    setHint(active);
  }
  const [idle, setIdle] = useState(false);
  if (!active && idle) setIdle(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, select');
      if (!typing && (e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey)
        toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (!hint) return;
    const timer = setTimeout(() => setHint(false), 2800);
    return () => clearTimeout(timer);
  }, [hint]);
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), 2500);
    };
    wake();
    window.addEventListener('pointermove', wake);
    window.addEventListener('pointerdown', wake);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('pointerdown', wake);
    };
  }, [active]);
  return { supported, active, idle, hint, toggle };
}
