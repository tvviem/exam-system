import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './support/app';
import { call, login } from './support/http';
import { singleChoice } from './support/question-bank';
import { resetState } from './support/reset';
import { DEFAULT_PASSWORD, seedUser } from './support/users';

// Chọn ngẫu nhiên N câu khi thêm vào Bộ đề (docs/plan/chon-ngau-nhien-thiet-ke.md mục 3 và 5.1).

let t: TestApp;
let cookie: string;
let otherCookie: string;
let candidateCookie: string;
let topicId: string;

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.app.close();
});

const mine = (method: 'GET' | 'POST', url: string, body?: unknown, who = cookie) =>
  call(t.app, method, url, { cookie: who, body });

async function newTopic(name: string, who = cookie) {
  return (await mine('POST', '/api/topics', { name }, who)).json().id as string;
}
async function newQuestion(stem: string, tags: string[], topic = topicId, who = cookie) {
  const res = await mine('POST', '/api/questions', singleChoice(topic, { stem, tags }), who);
  expect(res.statusCode, res.body).toBe(201);
  return res.json().id as string;
}

beforeEach(async () => {
  await resetState();
  await seedUser({ username: 'gv1', roleTags: ['examiner'] });
  await seedUser({ username: 'gv2', roleTags: ['examiner'] });
  await seedUser({ username: 'sv1', roleTags: ['candidate'] });
  cookie = (await login(t.app, 'gv1', DEFAULT_PASSWORD)).cookie as string;
  otherCookie = (await login(t.app, 'gv2', DEFAULT_PASSWORD)).cookie as string;
  candidateCookie = (await login(t.app, 'sv1', DEFAULT_PASSWORD)).cookie as string;
  topicId = await newTopic('Cấu trúc dữ liệu');
});

interface Picked {
  id: string;
  preview: string;
}
async function random(body: Record<string, unknown>) {
  const res = await mine('POST', '/api/questions/random', body);
  expect(res.statusCode, res.body).toBe(200);
  return res.json().items as Picked[];
}
const previews = (items: Picked[]) => items.map((item) => item.preview).sort();

describe('chọn ngẫu nhiên', () => {
  it('trả đúng số câu, không trùng, kèm phần tóm tắt đủ để vẽ dòng trong Bộ đề', async () => {
    const ids = new Set<string>();
    for (const stem of ['A', 'B', 'C', 'D']) ids.add(await newQuestion(stem, ['chương 1']));

    const items = await random({ count: 3 });

    expect(items).toHaveLength(3);
    expect(new Set(items.map((item) => item.id)).size).toBe(3);
    for (const item of items) expect(ids.has(item.id)).toBe(true);
    expect(items[0]).toEqual({
      id: expect.any(String),
      type: 'single_choice',
      topicId,
      topicName: 'Cấu trúc dữ liệu',
      preview: expect.stringMatching(/^[ABCD]$/),
      tags: ['chương 1'],
      defaultPoints: 1,
    });
  });

  it('không trả câu đã loại trừ, câu đã Lưu trữ hay câu của người khác', async () => {
    const a = await newQuestion('A', []);
    await newQuestion('B', []);
    const c = await newQuestion('C', []);
    const d = await newQuestion('D', []);
    expect((await mine('POST', '/api/questions/archive', { ids: [c] })).statusCode).toBe(200);
    const foreignTopic = await newTopic('Của người khác', otherCookie);
    await newQuestion('X', [], foreignTopic, otherCookie);

    expect(previews(await random({ count: 10, excludeIds: [a, d] }))).toEqual(['B']);
    // Chỉ định thẳng Chủ đề của người khác cũng không lấy được câu của họ.
    expect(await random({ count: 10, topicId: foreignTopic })).toEqual([]);
  });

  it('chỉ chọn trong các câu khớp bộ lọc: Chủ đề, Loại, tag hai chế độ, từ khóa', async () => {
    await newQuestion('Ngăn xếp', ['chương 1', 'nhận biết']);
    await newQuestion('Hàng đợi', ['chương 1', 'vận dụng']);
    await newQuestion('Cây nhị phân', ['chương 2', 'vận dụng']);
    const other = await newTopic('Cơ sở dữ liệu');
    await newQuestion('Khóa chính', ['chương 1', 'nhận biết'], other);
    const all = { count: 10, topicId };

    expect(previews(await random(all))).toEqual(['Cây nhị phân', 'Hàng đợi', 'Ngăn xếp']);
    expect(previews(await random({ ...all, tags: ['Chương 1', 'vận dụng'] }))).toEqual([
      'Hàng đợi',
    ]);
    expect(
      previews(await random({ ...all, tags: ['chương 2', 'nhận biết'], tagMatch: 'any' })),
    ).toEqual(['Cây nhị phân', 'Ngăn xếp']);
    expect(previews(await random({ ...all, q: 'hang doi' }))).toEqual(['Hàng đợi']);
    expect(await random({ ...all, type: 'essay' })).toEqual([]);
    expect(previews(await random({ count: 10, tags: ['nhận biết'] }))).toEqual([
      'Khóa chính',
      'Ngăn xếp',
    ]);
  });

  it('từ chối số câu ngoài 1 đến 200, danh sách loại trừ quá 200, trường lạ và người không ra đề', async () => {
    const id = '00000000-0000-4000-8000-000000000000';
    const status = async (body: unknown, who = cookie) =>
      (await mine('POST', '/api/questions/random', body, who)).statusCode;

    expect(await status({ count: 200, excludeIds: Array(200).fill(id) })).toBe(200);
    expect(await status({ count: 0 })).toBe(400);
    expect(await status({ count: 201 })).toBe(400);
    expect(await status({ count: 1.5 })).toBe(400);
    expect(await status({})).toBe(400);
    expect(await status({ count: 1, excludeIds: Array(201).fill(id) })).toBe(400);
    expect(await status({ count: 1, archived: true })).toBe(400);
    expect(await status({ count: 1 }, candidateCookie)).toBe(403);
  });

  it('thật sự ngẫu nhiên: nhiều lần chọn 5 trong 30 câu cho ra các bộ khác nhau', async () => {
    for (let n = 1; n <= 30; n++) await newQuestion(`Câu ${n}`, []);

    const sets = new Set<string>();
    const seen = new Set<string>();
    for (let n = 0; n < 8; n++) {
      const items = await random({ count: 5 });
      sets.add(previews(items).join('|'));
      for (const item of items) seen.add(item.id);
    }

    // Xác suất 8 lần ra cùng một bộ, hay chỉ quanh quẩn 10 câu, nhỏ đến mức coi như không xảy ra.
    expect(sets.size).toBeGreaterThan(1);
    expect(seen.size).toBeGreaterThan(10);
  });
});
