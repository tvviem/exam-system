import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './support/app';
import { openLiveSession } from './support/live-session';
import { resetState } from './support/reset';
import type { Taker } from './support/take';

// Sau Công bố, Phương án phải đúng thứ tự (và chữ cái A, B, C) Người dự thi đã thấy lúc làm bài (docs/plan/xuat-bai-lam-thiet-ke.md,
// mục 4). Mỗi người bấm ô đầu tiên đang hiện trên màn hình của họ ở hai câu có Phương án.

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.app.close();
});
beforeEach(resetState);

const NAMES = ['an', 'binh', 'chi', 'dung'];
type Option = { id: string };
type Item = { itemId: string; type: string; payload: { options?: Option[] } };
/** Thứ tự Phương án một người thấy lúc làm bài, theo Loại câu. */
type Seen = Record<string, Record<string, string[]>>;
const idsOf = (item: Item) => (item.payload.options ?? []).map((option) => option.id);

async function takeAndRelease(shuffleOptions: boolean) {
  const live = await openLiveSession(t, NAMES, { shuffleOptions, reviewAfterRelease: true });
  const seen: Seen = {};
  for (const name of NAMES) {
    const taker = live.takers[name] as Taker;
    const id = live.attemptIds[name] as string;
    const view = (await taker.call('GET', `/take/attempts/${id}`)).json();
    const choices = (view.sections[0].items as Item[]).filter((item) => item.payload.options);
    seen[name] = Object.fromEntries(choices.map((item) => [item.type, idsOf(item)]));
    const saved = await taker.call('PUT', `/take/attempts/${id}/responses`, {
      items: choices.map((item) => {
        const first = idsOf(item)[0];
        const value = item.type === 'single_choice' ? { optionId: first } : { optionIds: [first] };
        return { itemId: item.itemId, value, clientSeq: 1 };
      }),
    });
    expect(saved.statusCode, saved.body).toBe(200);
    await taker.call('POST', `/take/attempts/${id}/submit`);
  }
  await t.queue.drain();
  t.clock.set(new Date('2026-11-02T10:30:00+07:00')); // quá Khung giờ
  await live.api('GET', `/sessions/${live.sessionId}/results`);
  const released = await live.api('POST', `/sessions/${live.sessionId}/release`, {
    appealPeriodDays: 3,
  });
  expect(released.statusCode, released.body).toBe(200);
  return { live, seen };
}

const ORIGINAL = ['o1', 'o2', 'o3'];

describe('thứ tự Phương án sau Công bố', () => {
  it.each([
    ['bật xáo', true],
    ['tắt xáo', false],
  ])('Người dự thi xem lại đúng thứ tự đã thấy lúc làm bài (%s)', async (_label, shuffle) => {
    const { live, seen } = await takeAndRelease(shuffle);
    const reviewed: Seen = {};
    for (const name of NAMES) {
      const taker = live.takers[name] as Taker;
      const result = (await taker.call('GET', `/take/sessions/${live.sessionId}/result`)).json();
      const items = result.items.filter((item: { review?: Item }) => item.review?.payload.options);
      reviewed[name] = Object.fromEntries(
        items.map((item: { type: string; review: Item }) => [item.type, idsOf(item.review)]),
      );
    }
    expect(reviewed).toEqual(seen);
    // Bài kiểm chỉ có nghĩa khi lúc bật xáo thật sự có thứ tự khác thứ tự gốc
    const moved = Object.values(seen)
      .flatMap((byType) => Object.values(byType))
      .filter((order) => order.join() !== ORIGINAL.join());
    expect(moved.length > 0).toBe(shuffle);
  });

  it.each([
    ['bật xáo', true],
    ['tắt xáo', false],
  ])(
    'màn Phúc khảo cho Người ra đề biết thứ tự đã thấy khi khác thứ tự gốc (%s)',
    async (_label, shuffle) => {
      const { live, seen } = await takeAndRelease(shuffle);
      for (const name of NAMES) {
        const taker = live.takers[name] as Taker;
        const result = (await taker.call('GET', `/take/sessions/${live.sessionId}/result`)).json();
        const single = result.items.find((item: { type: string }) => item.type === 'single_choice');
        const sent = await taker.call('POST', `/take/sessions/${live.sessionId}/appeals`, {
          target: 'response',
          no: single.no,
          reason: 'Tôi chọn ô đầu tiên, xin xem lại',
        });
        expect(sent.statusCode, sent.body).toBe(201);
      }
      const list = (await live.api('GET', `/sessions/${live.sessionId}/appeals`)).json();
      expect(list.items).toHaveLength(NAMES.length);
      for (const row of list.items as { id: string }[]) {
        const detail = (
          await live.api('GET', `/sessions/${live.sessionId}/appeals/${row.id}`)
        ).json();
        const name = NAMES.find((n) => live.userIds[n] === detail.user.id) as string;
        const order = seen[name]?.single_choice as string[];
        // Nội dung câu giữ thứ tự gốc (Người ra đề quen thứ tự đó); thứ tự đã thấy gửi kèm, chỉ khi khác
        expect(idsOf(detail.item)).toEqual(ORIGINAL);
        expect(detail.item.seenOptionOrder).toEqual(
          order.join() === ORIGINAL.join() ? null : order,
        );
      }
    },
  );
});
