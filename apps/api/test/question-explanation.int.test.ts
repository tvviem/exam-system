import { textDoc } from '@exam/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './support/app';
import { sql } from './support/db';
import { publishedDrawExam } from './support/exams';
import { call, login } from './support/http';
import { singleChoice } from './support/question-bank';
import { resetState } from './support/reset';
import { DEFAULT_PASSWORD, seedUser } from './support/users';

// Lời giải (Q627–Q630): lưu ở payload.explanation, đi theo bản chụp khi Phát hành, từ chối ảnh.
let t: TestApp;
let cookie: string;
let topicId: string;

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.app.close();
});
beforeEach(async () => {
  await resetState();
  await seedUser({ username: 'gv1', roleTags: ['examiner'] });
  cookie = (await login(t.app, 'gv1', DEFAULT_PASSWORD)).cookie as string;
  topicId = (await call(t.app, 'POST', '/api/topics', { cookie, body: { name: 'Tập hợp' } })).json()
    .id;
});

const explanationOf = (value: unknown) => (value as { payload: { explanation?: unknown } }).payload;

describe('Lời giải của Câu chọn một', () => {
  it('lưu rồi đọc lại đúng nguyên văn; sửa thành trống thì bỏ đi', async () => {
    const explanation = textDoc('Mỗi phần tử thuộc hoặc không thuộc tập con, nên có 2ⁿ tập con.');
    const input = singleChoice(topicId);
    const created = await call(t.app, 'POST', '/api/questions', {
      cookie,
      body: { ...input, payload: { ...input.payload, explanation } },
    });
    expect(created.statusCode, created.body).toBe(201);
    const read = await call(t.app, 'GET', `/api/questions/${created.json().id}`, { cookie });
    expect(explanationOf(read.json()).explanation).toEqual(explanation);

    const { explanation: _dropped, ...withoutIt } = (input as { payload: object }).payload as {
      explanation?: unknown;
    };
    const cleared = await call(t.app, 'PUT', `/api/questions/${created.json().id}`, {
      cookie,
      body: { ...input, payload: withoutIt, version: created.json().version },
    });
    expect(cleared.statusCode, cleared.body).toBe(200);
    expect(explanationOf(cleared.json())).not.toHaveProperty('explanation');
  });

  it('từ chối Lời giải có hình hoặc quá 4.000 ký tự', async () => {
    const input = singleChoice(topicId);
    const post = (explanation: unknown) =>
      call(t.app, 'POST', '/api/questions', {
        cookie,
        body: { ...input, payload: { ...input.payload, explanation } },
      });
    const withImage = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Xem hình' }] },
        {
          type: 'image',
          attrs: { illustrationId: '0b9f2c5e-3f43-4c8e-9a35-5f4f3b0d1a11', alt: 'Hình' },
        },
      ],
    };
    expect((await post(withImage)).statusCode).toBe(400);
    expect((await post(textDoc('x'.repeat(4001)))).statusCode).toBe(400);
  });

  it('Phát hành chép Lời giải vào bản chụp exam_items.snapshot (ADR-0005)', async () => {
    const exam = await publishedDrawExam(t, cookie, [{ points: [1] }]);
    const rows = await sql<{ snapshot: { payload: { explanation?: { content: unknown[] } } } }>(
      `select snapshot from exam_items where id = $1`,
      [exam.itemIds[0]],
    );
    expect(rows[0]?.snapshot.payload.explanation?.content).toBeDefined();
    expect(JSON.stringify(rows[0]?.snapshot.payload.explanation)).toContain('Lời giải kín');
  });
});
