import { ApiError } from '../api';
import type { SaveResponse } from '../take';
import {
  ack,
  type Change,
  enqueue,
  fail,
  knownAnswers,
  nextBatch,
  type QueueState,
  retryDelayMs,
  type SaveItem,
  unsentOf,
} from './save-queue';

// Bộ máy hàng đợi lưu bài (Q241), không phụ thuộc React: gộp thao tác, gửi từng lô, thử lại khi lỗi mạng, dừng khi server báo
// Lượt không còn nhận. `useSaver` đọc nó qua useSyncExternalStore (ADR-0011); tách riêng để thử được bằng test đơn vị.

/** Lý do dừng hẳn: thiết bị bị thu hồi, Lượt đã đóng hoặc không còn tồn tại. */
export type StopReason = 'DEVICE_REVOKED' | 'ATTEMPT_CLOSED' | 'NOT_FOUND';

export const CHOICE_DELAY_MS = 300;
export const TEXT_DELAY_MS = 800;

export function stopReasonOf(error: unknown): StopReason | null {
  if (!(error instanceof ApiError)) return null;
  if (error.status === 404) return 'NOT_FOUND';
  if (error.code !== 'INVALID_STATE') return null;
  if (error.details.reason === 'DEVICE_REVOKED') return 'DEVICE_REVOKED';
  if (error.details.reason === 'ATTEMPT_CLOSED') return 'ATTEMPT_CLOSED';
  return null;
}

/**
 * Lỗi do chính lô gửi đi (dữ liệu sai hình dạng): thử lại cũng vô ích, nên bỏ lô thay vì kẹt vòng lặp. Các lỗi 4xx khác
 * (401 hết phiên đăng nhập, 408, 429) có thể tự hết nên vẫn thử lại, không bao giờ âm thầm bỏ câu trả lời.
 */
const isBadRequest = (error: unknown) =>
  error instanceof ApiError && [400, 413, 422].includes(error.status);

export interface ServerTime {
  deadline: string;
  serverNow: string;
}

export interface SaveEngineSnapshot {
  queue: QueueState;
  /** `false` khi không ghi được hàng đợi xuống máy: màn làm bài cảnh báo trước khi đóng tab. */
  durable: boolean;
}

export interface SaveEngineHandlers {
  onServerTime: (time: ServerTime) => void;
  onStop: (reason: StopReason) => void;
}

export interface SaveEngine {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => SaveEngineSnapshot;
  /** Hàm báo ra ngoài mới nhất (thành phần dựng lại thì đổi hàm). */
  setHandlers: (handlers: SaveEngineHandlers) => void;
  /** Ghi nhận một thay đổi của Người dự thi; `text` bật độ trễ dài hơn cho ô tự luận đang gõ. */
  change: (item: Change, kind?: 'choice' | 'text') => void;
  /** Gửi ngay những gì còn chờ (rời ô tự luận, trước khi Nộp bài). `true` nếu hàng đợi đã trống. */
  drain: (options?: { retryNow?: boolean }) => Promise<boolean>;
  flush: () => Promise<void>;
  /** Số câu còn chờ server nhận, đọc ngay lúc gọi (dùng trong các vòng bất đồng bộ, không phải lúc dựng). */
  unsaved: () => number;
  /** Màn làm bài mở: còn phần chưa gửi từ lần trước thì gửi ngay. */
  start: () => void;
  /** Rời màn: gửi nốt phần đang chờ rồi mới ngừng, kẻo mất thay đổi cuối; sau đó không hẹn thử lại nữa. */
  stop: () => void;
}

export function createSaveEngine(deps: {
  attemptId: string;
  initial: QueueState;
  durable: boolean;
  send: (attemptId: string, batch: SaveItem[]) => Promise<SaveResponse>;
  persist: (queue: QueueState) => Promise<unknown>;
}): SaveEngine {
  let snapshot: SaveEngineSnapshot = { queue: deps.initial, durable: deps.durable };
  let handlers: SaveEngineHandlers = { onServerTime: () => {}, onStop: () => {} };
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sending = false;
  let stopped = false;
  let active = false;
  let written = '';

  const queue = () => snapshot.queue;
  const publish = (next: SaveEngineSnapshot) => {
    snapshot = next;
    for (const listener of listeners) listener();
  };

  // Ghi hàng đợi xuống máy sau mỗi thay đổi (bỏ qua khi phần chưa gửi không đổi), để tải lại trang hay mất mạng lâu không
  // mất câu trả lời (Q243).
  const commit = (next: QueueState) => {
    publish({ ...snapshot, queue: next });
    const key = JSON.stringify([knownAnswers(next), unsentOf(next)]);
    if (key === written) return;
    written = key;
    deps.persist(next).catch(() => {
      if (snapshot.durable) publish({ ...snapshot, durable: false });
    });
  };

  const schedule = (delay: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), delay);
  };

  async function flush(): Promise<void> {
    if (sending || stopped || !active) return;
    const { batch, queue: inflight } = nextBatch(queue());
    if (batch.length === 0) return;
    commit(inflight);
    sending = true;
    try {
      const response = await deps.send(deps.attemptId, batch);
      commit(ack(queue(), response.results));
      handlers.onServerTime(response);
    } catch (error) {
      const reason = stopReasonOf(error);
      if (reason) {
        stopped = true;
        handlers.onStop(reason);
      } else if (isBadRequest(error)) {
        commit(
          ack(
            queue(),
            batch.map((item) => ({
              itemId: item.itemId,
              status: 'rejected' as const,
              reason: 'bad_request',
            })),
          ),
        );
      } else if (active) {
        commit(fail(queue()));
        schedule(retryDelayMs(queue().failures));
      }
    } finally {
      sending = false;
    }
    if (!stopped && queue().failures === 0) await flush();
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => snapshot,
    setHandlers(next) {
      handlers = next;
    },
    change(item, kind = 'choice') {
      if (stopped) return;
      commit(enqueue(queue(), item));
      // Đang chờ thử lại sau lỗi thì giữ nhịp lùi 1, 2, 4… giây, không đặt lại về 300 ms.
      if (queue().failures === 0) schedule(kind === 'text' ? TEXT_DELAY_MS : CHOICE_DELAY_MS);
    },
    async drain(options = {}) {
      // Rời ô tự luận (`retryNow: false`) không được phá nhịp thử lại khi đang mất mạng.
      if (options.retryNow === false && queue().failures > 0) return false;
      clearTimeout(timer);
      while (!stopped && (queue().pending.length > 0 || queue().inflight.length > 0)) {
        if (sending) {
          await new Promise((resolve) => setTimeout(resolve, 50));
          continue;
        }
        await flush();
        if (queue().failures > 0) return false;
      }
      return queue().pending.length === 0 && queue().inflight.length === 0;
    },
    flush,
    unsaved: () => queue().pending.length + queue().inflight.length,
    start() {
      active = true;
      if (queue().pending.length > 0) void flush();
    },
    stop() {
      void flush();
      active = false;
      clearTimeout(timer);
    },
  };
}
