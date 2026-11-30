import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './support/app';
import { publishedDrawExam } from './support/exams';
import { call, login } from './support/http';
import { resetState } from './support/reset';
import { Taker } from './support/take';
import { DEFAULT_PASSWORD, seedUser } from './support/users';

// Xem lại sau Công bố phải giống hệt đề Người dự thi đã nhận ở Lượt được tính: đúng bộ câu (Mã đề hay rút riêng), đúng thứ tự
// và số câu, đúng thứ tự Phương án, đúng nội dung (docs/plan/xuat-bai-lam-thiet-ke.md, mục 4).

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.app.close();
});
beforeEach(resetState);

const NAMES = ['an', 'binh', 'chi', 'dung'];
type ViewItem = {
  itemId: string;
  no: number;
  type: string;
  points: number;
  stem: unknown;
  payload: unknown;
};
type View = {
  exam: { instructions: unknown };
  variant: { label: string } | string | null;
  sections: { id: string; title: string | null; instructions: unknown; items: ViewItem[] }[];
};
/** Mã đề, hướng dẫn chung, tên và hướng dẫn của Phần cùng các câu thuộc Phần (Q566). */
const frameOf = (view: View) => ({
  variant: typeof view.variant === 'string' ? view.variant : (view.variant?.label ?? null),
  instructions: view.exam.instructions,
  sections: view.sections.map((section) => ({
    title: section.title,
    instructions: section.instructions,
    nos: section.items.map((item) => item.no),
  })),
});
/** Phần của một câu mà Người dự thi nhìn thấy. */
const shownOf = (
  item: { no: number; type: string; points: number },
  content: { stem: unknown; payload: unknown },
) => ({
  no: item.no,
  type: item.type,
  points: item.points,
  stem: content.stem,
  payload: content.payload,
});

async function runSession(session: Record<string, unknown>) {
  t.clock.set(new Date('2026-11-02T08:00:00+07:00'));
  await seedUser({ username: 'gv1', roleTags: ['examiner'] });
  const userIds: string[] = [];
  for (const [index, username] of NAMES.entries()) {
    const user = await seedUser({ username, code: `SV00${index + 1}`, roleTags: ['candidate'] });
    userIds.push(user.id);
  }
  const examiner = (await login(t.app, 'gv1', DEFAULT_PASSWORD)).cookie as string;
  const api = (method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown) =>
    call(t.app, method, `/api${path}`, { cookie: examiner, body });
  const exam = await publishedDrawExam(t, examiner, [
    { drawPercent: 50, points: Array(8).fill(1) },
    { points: [2, 2, 2, 2] },
    { kind: 'essay', points: [3] },
  ]);
  const created = await api('POST', '/sessions', {
    examId: exam.id,
    title: 'Đối chiếu đề',
    opensAt: '2026-11-02T07:00:00+07:00',
    closesAt: '2026-11-02T10:00:00+07:00',
    durationMinutes: 45,
    accessCode: 'AB3K9X',
    maxAttempts: 2,
    shuffleItems: true,
    shuffleOptions: true,
    reviewAfterRelease: true,
    ...session,
  });
  expect(created.statusCode, created.body).toBe(201);
  const sessionId = created.json().id as string;
  await api('POST', `/sessions/${sessionId}/roster`, { userIds });

  /** Đề đã nhận của từng người theo số Lượt. */
  const received: Record<string, ReturnType<typeof shownOf>[][]> = {};
  const takers: Record<string, Taker> = {};
  const frames: Record<string, ReturnType<typeof frameOf>[]> = {};
  for (const [index, name] of NAMES.entries()) {
    const taker = await Taker.signIn(t, name);
    takers[name] = taker;
    await taker.join('AB3K9X');
    received[name] = [];
    frames[name] = [];
    for (const attemptNo of [1, 2]) {
      const started = await taker.call('POST', `/take/sessions/${sessionId}/start`);
      expect(started.statusCode, started.body).toBe(200);
      const view = (
        await taker.call('GET', `/take/attempts/${started.json().attempt.id}`)
      ).json() as View;
      const items = view.sections.flatMap((section) => section.items);
      received[name]?.push(items.map((item) => shownOf(item, item)));
      frames[name]?.push(frameOf(view));
      // Hai người đầu đạt điểm ở Lượt 1, hai người sau ở Lượt 2, để cả hai trường hợp Lượt được tính đều xảy ra
      if (attemptNo === (index < 2 ? 1 : 2)) {
        await taker.call('PUT', `/take/attempts/${started.json().attempt.id}/responses`, {
          items: items
            .filter((item) => item.type === 'single_choice')
            .map((item) => ({ itemId: item.itemId, value: { optionId: 'o2' }, clientSeq: 1 })),
        });
      }
      await taker.call('POST', `/take/attempts/${started.json().attempt.id}/submit`);
    }
  }
  await t.queue.drain();
  t.clock.set(new Date('2026-11-02T10:30:00+07:00'));
  await api('GET', `/sessions/${sessionId}/results`);
  const released = await api('POST', `/sessions/${sessionId}/release`, { appealPeriodDays: 0 });
  expect(released.statusCode, released.body).toBe(200);
  return { sessionId, received, takers, frames };
}

describe('xem lại giống hệt đề đã nhận', () => {
  it.each([
    ['dùng chung 2 Mã đề', { drawScope: 'shared', variantCount: 2 }],
    ['mỗi người một đề rút riêng', {}],
  ])(
    '%s: đúng bộ câu, số câu, thứ tự, Phương án và nội dung của Lượt được tính',
    async (_label, session) => {
      const { sessionId, received, takers, frames } = await runSession(session);
      const counted: number[] = [];
      for (const name of NAMES) {
        const result = (
          await (takers[name] as Taker).call('GET', `/take/sessions/${sessionId}/result`)
        ).json();
        counted.push(result.countedAttemptNo);
        const reviewed = result.items.map(
          (item: {
            no: number;
            type: string;
            points: number;
            review: { stem: unknown; payload: unknown };
          }) => shownOf(item, item.review),
        );
        expect(reviewed, name).toEqual(received[name]?.[result.countedAttemptNo - 1]);
        const frame = frames[name]?.[result.countedAttemptNo - 1];
        expect(
          {
            variant: result.variant,
            instructions: result.guide.instructions,
            sections: result.guide.sections.map(
              (section: { id: string; title: string | null; instructions: unknown }) => ({
                title: section.title,
                instructions: section.instructions,
                nos: result.items
                  .filter(
                    (item: { review: { sectionId: string } }) =>
                      item.review.sectionId === section.id,
                  )
                  .map((item: { no: number }) => item.no),
              }),
            ),
          },
          name,
        ).toEqual(frame);
      }
      expect(counted).toEqual([1, 1, 2, 2]);
      // Bài kiểm chỉ có nghĩa khi đề thật sự khác nhau giữa người này với người kia
      expect(
        new Set(NAMES.map((name) => JSON.stringify(received[name]?.[0]))).size,
      ).toBeGreaterThan(1);
    },
  );
});
