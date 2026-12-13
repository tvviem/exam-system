import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api';
import type { SaveResponse } from '../take';
import { CHOICE_DELAY_MS, createSaveEngine, TEXT_DELAY_MS } from './save-engine';
import { emptyQueue, type SaveItem } from './save-queue';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const TIME = { deadline: '2026-12-13T09:00:00.000Z', serverNow: '2026-12-13T08:00:00.000Z' };

const savedAll = (batch: SaveItem[]): SaveResponse => ({
  status: 'in_progress',
  ...TIME,
  results: batch.map((item) => ({ itemId: item.itemId, status: 'saved' as const })),
});

function setup(
  options: { send?: (batch: SaveItem[]) => Promise<SaveResponse>; persistFails?: boolean } = {},
) {
  const sent: SaveItem[][] = [];
  const send = vi.fn(async (_attemptId: string, batch: SaveItem[]) => {
    sent.push(batch);
    return options.send ? options.send(batch) : savedAll(batch);
  });
  const engine = createSaveEngine({
    attemptId: 'attempt-1',
    initial: emptyQueue(),
    durable: true,
    send,
    persist: () => (options.persistFails ? Promise.reject(new Error('quota')) : Promise.resolve()),
  });
  const onServerTime = vi.fn();
  const onStop = vi.fn();
  engine.setHandlers({ onServerTime, onStop });
  engine.start();
  return { engine, sent, send, onServerTime, onStop };
}

const pending = (engine: ReturnType<typeof setup>['engine']) => {
  const { queue } = engine.getSnapshot();
  return queue.pending.length + queue.inflight.length;
};

describe('bộ máy lưu bài', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('gộp các lần chọn trong 300 ms thành một lô, server nhận xong thì hết chờ và báo giờ server', async () => {
    const { engine, sent, onServerTime } = setup();
    engine.change({ itemId: A, value: { optionId: 'x' } });
    engine.change({ itemId: A, value: { optionId: 'y' } });
    engine.change({ itemId: B, value: { optionId: 'z' } });
    expect(pending(engine)).toBe(2);
    await vi.advanceTimersByTimeAsync(CHOICE_DELAY_MS - 1);
    expect(sent).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(sent).toEqual([
      [
        { itemId: A, clientSeq: 2, value: { optionId: 'y' } }, // đổi ý lần hai: chỉ gửi bản mới nhất
        { itemId: B, clientSeq: 1, value: { optionId: 'z' } },
      ],
    ]);
    expect(pending(engine)).toBe(0);
    expect(onServerTime).toHaveBeenCalledWith(expect.objectContaining(TIME));
  });

  it('ô tự luận chờ lâu hơn (đang gõ) trước khi gửi', async () => {
    const { engine, sent } = setup();
    engine.change({ itemId: A, value: { text: 'đang gõ' } }, 'text');
    await vi.advanceTimersByTimeAsync(CHOICE_DELAY_MS);
    expect(sent).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(TEXT_DELAY_MS - CHOICE_DELAY_MS);
    expect(sent).toHaveLength(1);
  });

  it('mất mạng: giữ câu trả lời, thử lại sau 1 giây rồi 2 giây, có mạng thì gửi được', async () => {
    let calls = 0;
    const { engine, sent } = setup({
      send: async (batch) => {
        calls += 1;
        if (calls <= 2) throw new TypeError('Failed to fetch');
        return savedAll(batch);
      },
    });
    engine.change({ itemId: A, value: { optionId: 'x' } });
    await vi.advanceTimersByTimeAsync(CHOICE_DELAY_MS);
    expect(sent).toHaveLength(1);
    expect(engine.getSnapshot().queue.failures).toBe(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toHaveLength(2);
    expect(engine.getSnapshot().queue.failures).toBe(2);
    await vi.advanceTimersByTimeAsync(1999);
    expect(sent).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(sent).toHaveLength(3);
    expect(pending(engine)).toBe(0);
    expect(sent[2]).toEqual([{ itemId: A, clientSeq: 1, value: { optionId: 'x' } }]);
  });

  it('server báo thiết bị bị thu hồi: dừng hẳn, báo lý do, không nhận thêm thay đổi', async () => {
    const { engine, sent, onStop } = setup({
      send: async () => {
        throw new ApiError(409, 'INVALID_STATE', { reason: 'DEVICE_REVOKED' });
      },
    });
    engine.change({ itemId: A, value: { optionId: 'x' } });
    await vi.advanceTimersByTimeAsync(CHOICE_DELAY_MS);
    expect(onStop).toHaveBeenCalledWith('DEVICE_REVOKED');
    engine.change({ itemId: B, value: { optionId: 'y' } });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(sent).toHaveLength(1);
  });

  it('lô sai hình dạng (400): bỏ lô, đánh dấu bị từ chối, không kẹt vòng thử lại', async () => {
    const { engine, sent } = setup({
      send: async () => {
        throw new ApiError(400, 'VALIDATION');
      },
    });
    engine.change({ itemId: A, value: { optionId: 'x' } });
    await vi.advanceTimersByTimeAsync(CHOICE_DELAY_MS);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(sent).toHaveLength(1);
    expect(pending(engine)).toBe(0);
    expect(engine.getSnapshot().queue.rejected).toEqual([
      expect.objectContaining({ itemId: A, reason: 'bad_request' }),
    ]);
  });

  it('không ghi được hàng đợi xuống máy: báo không còn bền (để cảnh báo trước khi đóng tab)', async () => {
    const { engine } = setup({ persistFails: true });
    expect(engine.getSnapshot().durable).toBe(true);
    engine.change({ itemId: A, value: { optionId: 'x' } });
    await vi.advanceTimersByTimeAsync(0);
    expect(engine.getSnapshot().durable).toBe(false);
  });

  it('rời màn: gửi nốt ngay phần đang chờ, lỗi thì không hẹn thử lại nữa', async () => {
    const { engine, sent } = setup({
      send: async () => {
        throw new TypeError('Failed to fetch');
      },
    });
    engine.change({ itemId: A, value: { optionId: 'x' } });
    engine.stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent).toHaveLength(1);
  });

  it('drain (trước khi Nộp bài): gửi ngay không chờ nhịp, trả true khi hàng đợi trống', async () => {
    const { engine, sent } = setup();
    engine.change({ itemId: A, value: { optionId: 'x' } });
    await expect(engine.drain()).resolves.toBe(true);
    expect(sent).toHaveLength(1);
  });

  it('báo cho người đăng ký mỗi khi hàng đợi đổi, ảnh chụp giữ nguyên giữa hai lần đổi', async () => {
    const { engine } = setup();
    const listener = vi.fn();
    engine.subscribe(listener);
    const before = engine.getSnapshot();
    expect(engine.getSnapshot()).toBe(before);
    engine.change({ itemId: A, value: { optionId: 'x' } });
    expect(listener).toHaveBeenCalled();
    expect(engine.getSnapshot()).not.toBe(before);
  });
});
