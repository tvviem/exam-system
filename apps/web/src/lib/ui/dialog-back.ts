import { useBlocker } from '@tanstack/react-router';
import { useSyncExternalStore } from 'react';

/**
 * Nút Back của máy (trên iPhone là cử chỉ vuốt về) là một bước lùi trong lịch sử trình duyệt. Chrome trên Android đổi nó thành
 * sự kiện `cancel` của hộp thoại; Safari iOS thì không, nên hộp bị bỏ lại và trang phía sau bị rời đi (mất các câu đang chọn dở).
 *
 * Mỗi hộp đang mở đăng ký một hàm đóng ở đây (ngăn xếp: hộp mở sau nằm trên). Khi có bước lùi, `useDialogBackBlocker` (gắn một lần
 * ở gốc) chặn bước lùi và chạy hàm của hộp trên cùng, cùng việc với phím Esc. Hết hộp thì Back là việc của trình duyệt như thường.
 */

const stack: Array<() => void> = [];
const listeners = new Set<() => void>();
let depth = 0;

function publish() {
  depth = stack.length;
  for (const listener of listeners) listener();
}

/** Hộp mở thì đăng ký hàm "Back = Esc" của nó; trả hàm gỡ đăng ký khi hộp đóng. */
export function registerDialogBack(handler: () => void): () => void {
  stack.push(handler);
  publish();
  return () => {
    const at = stack.lastIndexOf(handler);
    if (at !== -1) stack.splice(at, 1);
    publish();
  };
}

/**
 * Hộp đang mở sẽ nhận bước lùi này. Chỗ khác cũng chặn lịch sử (hỏi "rời trang?") phải nhường: hộp được đóng trước,
 * hỏi rời trang chỉ khi không còn hộp nào.
 */
export const dialogHandlesBack = (action: string) => action === 'BACK' && stack.length > 0;

function shouldBlockFn({ action }: { action: string }) {
  if (!dialogHandlesBack(action)) return false;
  stack[stack.length - 1]?.();
  return true;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getDepth = () => depth;

/** Gắn một lần ở gốc ứng dụng (trong Router). Chỉ chặn khi có hộp mở. */
export function useDialogBackBlocker() {
  const open = useSyncExternalStore(subscribe, getDepth, getDepth) > 0;
  useBlocker({ shouldBlockFn, enableBeforeUnload: false, disabled: !open });
}
