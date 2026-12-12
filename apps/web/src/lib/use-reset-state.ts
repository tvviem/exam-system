import { type Dispatch, type SetStateAction, useState } from 'react';

/**
 * State tự về `initial` khi `resetKey` đổi (ví dụ: đổi bộ lọc thì về trang 1). Giá trị suy ra ngay khi dựng nên không có lượt
 * vẽ nào còn giá trị cũ, thay cho mẫu `useEffect(() => setX(initial), [bộ lọc])` (ADR-0011).
 */
export function useResetState<T>(initial: T, resetKey: string): [T, Dispatch<SetStateAction<T>>] {
  const [box, setBox] = useState({ key: resetKey, value: initial });
  const value = box.key === resetKey ? box.value : initial;
  const setValue: Dispatch<SetStateAction<T>> = (action) =>
    setBox((previous) => {
      const current = previous.key === resetKey ? previous.value : initial;
      return {
        key: resetKey,
        value: typeof action === 'function' ? (action as (old: T) => T)(current) : action,
      };
    });
  return [value, setValue];
}
