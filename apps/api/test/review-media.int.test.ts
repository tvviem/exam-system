import { textDoc } from '@exam/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './support/app';
import { sql } from './support/db';
import { call, login, upload } from './support/http';
import { jpeg } from './support/images';
import { singleChoice } from './support/question-bank';
import { resetState } from './support/reset';
import { Taker } from './support/take';
import { DEFAULT_PASSWORD, seedUser } from './support/users';

// Q565: sau Công bố, khi Phiên thi cho xem lại đề, Người dự thi tải được hình của đúng những câu trong Lượt được tính của mình
// (docs/plan/xuat-bai-lam-thiet-ke.md, mục 4). Ngoài điều kiện đó mọi yêu cầu nhận 404.

let t: TestApp;
let examiner: string;
let sessionId: string;
/** Hình của từng câu, theo id câu trong Bộ đề. */
let imageOf: Map<string, string>;
let outsideImage: string;
let an: Taker;
let ngoai: Taker;

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.app.close();
});

const api = (method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown) =>
  call(t.app, method, `/api${path}`, { cookie: examiner, body });

async function image(seed: number): Promise<string> {
  const res = await upload(
    t.app,
    '/api/illustrations',
    { filename: 'h.jpg', content: await jpeg(400, 300, seed) },
    { cookie: examiner },
  );
  await t.queue.drain();
  return res.json().id as string;
}

/** Bộ đề 4 câu, mỗi câu một hình; Phiên thi rút 50 % nên mỗi người chỉ nhận 2 câu. */
async function setup(session: Record<string, unknown> = {}) {
  t.clock.set(new Date('2026-11-02T08:00:00+07:00'));
  await seedUser({ username: 'gv1', roleTags: ['examiner'] });
  const anId = (await seedUser({ username: 'an', code: 'SV001', roleTags: ['candidate'] })).id;
  await seedUser({ username: 'ngoai', code: 'SV009', roleTags: ['candidate'] });
  examiner = (await login(t.app, 'gv1', DEFAULT_PASSWORD)).cookie as string;
  const topic = (await api('POST', '/topics', { name: 'Hình' })).json();
  const questions: { questionId: string; image: string }[] = [];
  for (let i = 0; i < 4; i++) {
    const id = await image(i + 1);
    const created = await api('POST', '/questions', {
      ...singleChoice(topic.id),
      stem: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: `Xem hình ${i + 1}` }] },
          { type: 'image', attrs: { illustrationId: id, alt: 'Hình' } },
        ],
      },
    });
    expect(created.statusCode, created.body).toBe(201);
    questions.push({ questionId: created.json().id, image: id });
  }
  outsideImage = await image(99); // hình của người ra đề nhưng không nằm trong Bộ đề
  const exam = (await api('POST', '/exams', { title: 'Có hình' })).json();
  const saved = await api('PUT', `/exams/${exam.id}`, {
    title: 'Có hình',
    instructions: textDoc(''),
    version: exam.version,
    sections: [
      {
        id: exam.sections[0].id,
        title: null,
        instructions: textDoc(''),
        drawPercent: 50,
        items: questions.map(({ questionId }) => ({ questionId, points: 1 })),
      },
    ],
  });
  expect(saved.statusCode, saved.body).toBe(200);
  await api('POST', `/exams/${exam.id}/publish`, { version: saved.json().version });
  const items = await sql<{ id: string; question_id: string }>(
    `select id, question_id from exam_items where exam_id = $1`,
    [exam.id],
  );
  imageOf = new Map(
    items.map((row) => [
      row.id,
      questions.find((q) => q.questionId === row.question_id)?.image as string,
    ]),
  );
  const created = await api('POST', '/sessions', {
    examId: exam.id,
    title: 'Ca 1',
    opensAt: '2026-11-02T07:00:00+07:00',
    closesAt: '2026-11-02T10:00:00+07:00',
    durationMinutes: 45,
    accessCode: 'AB3K9X',
    reviewAfterRelease: true,
    ...session,
  });
  expect(created.statusCode, created.body).toBe(201);
  sessionId = created.json().id;
  await api('POST', `/sessions/${sessionId}/roster`, { userIds: [anId] });
  an = await Taker.signIn(t, 'an');
  ngoai = await Taker.signIn(t, 'ngoai');
  await an.join('AB3K9X');
  const started = (await an.call('POST', `/take/sessions/${sessionId}/start`)).json();
  const view = (await an.call('GET', `/take/attempts/${started.attempt.id}`)).json();
  await an.call('POST', `/take/attempts/${started.attempt.id}/submit`);
  await t.queue.drain();
  const mine = new Set(view.sections[0].items.map((i: { itemId: string }) => i.itemId));
  const of = (received: boolean) =>
    [...imageOf].filter(([item]) => mine.has(item) === received).map(([, id]) => id);
  return { received: of(true), others: of(false) };
}

async function release() {
  t.clock.set(new Date('2026-11-02T10:30:00+07:00'));
  await api('GET', `/sessions/${sessionId}/results`);
  const res = await api('POST', `/sessions/${sessionId}/release`, { appealPeriodDays: 0 });
  expect(res.statusCode, res.body).toBe(200);
}

const fetchImage = (who: Taker, id: string, session = sessionId) =>
  who.call('GET', `/review-media/${session}/${id}/480`, undefined, null);

beforeEach(resetState);

describe('hình khi xem lại Kết quả', () => {
  it('đã Công bố và cho xem lại đề: tải được hình của câu mình đã nhận, trên mọi thiết bị', async () => {
    const { received } = await setup();
    expect(received).toHaveLength(2);
    await release();
    for (const id of received) {
      const res = await fetchImage(an, id);
      expect(res.statusCode, res.body).toBe(200);
      expect(res.headers['content-type']).toBe('image/webp');
      expect(res.headers['cache-control']).toContain('private');
    }
  });

  it('không tải được: hình của câu mình không nhận, hình ngoài Bộ đề, người ngoài Danh sách, Phiên thi khác', async () => {
    const { received, others } = await setup();
    await release();
    expect(others).toHaveLength(2);
    for (const id of [...others, outsideImage]) {
      expect((await fetchImage(an, id)).statusCode).toBe(404);
    }
    const mine = received[0] as string;
    expect((await fetchImage(ngoai, mine)).statusCode).toBe(404);
    expect((await fetchImage(an, mine, '00000000-0000-4000-8000-000000000000')).statusCode).toBe(
      404,
    );
  });

  it('chưa Công bố thì không tải được', async () => {
    const { received } = await setup();
    expect((await fetchImage(an, received[0] as string)).statusCode).toBe(404);
  });

  it('Phiên thi không cho xem lại đề thì không tải được, kể cả sau Công bố', async () => {
    const { received } = await setup({ reviewAfterRelease: false });
    await release();
    expect((await fetchImage(an, received[0] as string)).statusCode).toBe(404);
  });

  it('chỉ Người dự thi dùng đường này', async () => {
    const { received } = await setup();
    await release();
    const res = await api('GET', `/review-media/${sessionId}/${received[0]}/480`);
    expect(res.statusCode).toBe(403);
  });
});
