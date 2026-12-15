import { useEffect, useState } from 'react';

/** Giá trị trễ `ms` mili giây sau lần đổi cuối (ô tìm gọi server). Hẹn giờ là hệ thống ngoài React (ADR-0011). */
export function useDebounced<T>(value: T, ms = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}
