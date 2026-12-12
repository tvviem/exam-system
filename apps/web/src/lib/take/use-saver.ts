import { useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { saveResponses } from '../take';
import { takeStore, takeStoreDurable } from './idb-store';
import { persistQueue } from './offline-attempt';
import { createSaveEngine } from './save-engine';
import {
  emptyQueue,
  type SaveItem,
  type SaveStatus,
  saveStatusOf,
  seedAnswers,
} from './save-queue';

export { type StopReason, stopReasonOf } from './save-engine';

import type { StopReason } from './save-engine';

const subscribeOnline = (notify: () => void) => {
  window.addEventListener('online', notify);
  window.addEventListener('offline', notify);
  return () => {
    window.removeEventListener('online', notify);
    window.removeEventListener('offline', notify);
  };
};

export function useSaver(options: {
  attemptId: string;
  /** Câu trả lời đã biết lúc mở màn (server, cộng phần còn giữ trên máy), kèm `clientSeq` để đếm tiếp. */
  known: SaveItem[];
  /** Thay đổi còn giữ trên máy từ lần trước mà server chưa nhận: gửi lại ngay khi có thể (Q243). */
  unsent?: SaveItem[];
  onServerTime: (time: { deadline: string; serverNow: string }) => void;
  onStop: (reason: StopReason) => void;
}) {
  const { attemptId, onServerTime, onStop } = options;
  // Một bộ máy cho cả đời màn làm bài; trạng thái hàng đợi đọc qua useSyncExternalStore.
  const [engine] = useState(() =>
    createSaveEngine({
      attemptId,
      initial: { ...seedAnswers(emptyQueue(), options.known), pending: options.unsent ?? [] },
      durable: takeStoreDurable,
      send: saveResponses,
      persist: (queue) => persistQueue(takeStore, attemptId, queue),
    }),
  );
  const { queue: view, durable } = useSyncExternalStore(engine.subscribe, engine.getSnapshot);
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine);

  // Hàm báo ra ngoài mới nhất, đặt trước khi trình duyệt vẽ để mọi phản hồi của server sau đó gọi đúng bản mới.
  useLayoutEffect(() => engine.setHandlers({ onServerTime, onStop }));

  useEffect(() => {
    engine.start();
    // Có mạng lại thì gửi ngay phần đang chờ.
    const goOnline = () => void engine.flush();
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('online', goOnline);
      engine.stop();
    };
  }, [engine]);

  const status: SaveStatus = saveStatusOf(view, online);

  // Hàng đợi đã nằm trên máy (IndexedDB) thì đóng tab hay tải lại không mất gì; chỉ khi không ghi được mới hỏi lại.
  useEffect(() => {
    if (status === 'saved' || durable) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [status, durable]);

  const unsaved = view.pending.length + view.inflight.length;
  return useMemo(
    () => ({
      status,
      unsaved,
      unsavedNow: engine.unsaved,
      rejected: view.rejected,
      change: engine.change,
      drain: engine.drain,
    }),
    [status, unsaved, view.rejected, engine],
  );
}
