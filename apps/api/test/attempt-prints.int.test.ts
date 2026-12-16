import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './support/app';
import { sql } from './support/db';
import { call, login } from './support/http';
import { openLiveSession } from './support/live-session';
import { resetState } from './support/reset';
import type { Taker } from './support/take';
import { DEFAULT_PASSWORD, seedUser } from './support/users';

// E2 (docs/plan/xuat-bai-lam-thiet-ke.md): dữ liệu cho trang "Bản in bài làm". Đề phải giống hệt đề Người dự thi đã nhận.

let t: TestApp;
let live: Awaited<ReturnType<typeof openLiveSession>>;
type Item = {
  itemId: string;
  no: number;
  type: string;
  points: number;
  stem: unknown;
  payload: unknown;
};
type Section = { id: string; title: string | null; instructions: unknown; items: Item[] };
/** Đề đã nhận lúc làm bài. */
let received: Record<string, { exam: unknown; sections: Section[] }>;
const paperOf = (name: string) => received[name] as { exam: unknown; sections: Section[] };

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.app.close();
});

const api = (method: 'GET' | 'PUT' | 'POST', path: string, body?: unknown, who?: string) =>
  call(t.app, method, `/api${path}`, { cookie: who ?? live.examiner, body });
const base = () => `/sessions/${live.sessionId}`;
const prints = (body: Record<string, unknown>, who?: string) =>
  api('POST', `${base()}/results/attempt-prints`, body, who);
const release = async () => {
  const res = await api('POST', `${base()}/release`, { appealPeriodDays: 3 });
  expect(res.statusCode, res.body).toBe(200);
};
const shown = (sections: Section[]) =>
  sections.map(({ id, title, instructions, items }) => ({
    id,
    title,
    instructions,
    items: items.map(({ itemId, no, type, points, stem, payload }) => ({
      itemId,
      no,
      type,
      points,
      stem,
      payload,
    })),
  }));

beforeEach(async () => {
  await resetState();
  received = {};
  live = await openLiveSession(t, ['an', 'binh'], { shuffleOptions: true, shuffleItems: true });
  for (const [username, fullName] of [
    ['an', 'Trần Thị An'],
    ['binh', 'Lê Văn Bình'],
  ]) {
    await sql('update users set full_name = $1 where username = $2', [fullName, username]);
  }
  for (const name of ['an', 'binh']) {
    const taker = live.takers[name] as Taker;
    const id = live.attemptIds[name];
    const view = (await taker.call('GET', `/take/attempts/${id}`)).json();
    received[name] = view;
    const itemOf = (type: string) =>
      (view.sections[0].items as Item[]).find((item) => item.type === type)?.itemId;
    if (name === 'an') {
      await taker.call('PUT', `/take/attempts/${id}/responses`, {
        items: [
          { itemId: itemOf('single_choice'), value: { optionId: 'o2' }, clientSeq: 1 },
          { itemId: itemOf('essay'), value: { text: 'Bài tự luận của An' }, clientSeq: 1 },
        ],
      });
    }
    await taker.call('POST', `/take/attempts/${id}/submit`);
  }
  await t.queue.drain();
  t.clock.set(new Date('2026-11-02T10:30:00+07:00'));
  await api('GET', `${base()}/results`);
  const essay = (
    paperOf('an')
      .sections.flatMap((s) => s.items)
      .find((i) => i.type === 'essay') as Item
  ).itemId;
  const graded = await api(
    'PUT',
    `${base()}/grading/attempts/${live.attemptIds.an}/items/${essay}`,
    { score: 0.5, feedback: 'Khá tốt' },
  );
  expect(graded.statusCode, graded.body).toBe(200);
});

describe('dữ liệu Bản in bài làm', () => {
  it('đúng đề đã nhận (thứ tự câu, Phương án), kèm lựa chọn, kết luận, điểm; xếp theo tên gọi', async () => {
    await release();
    const res = await prints({ userIds: [live.userIds.binh, live.userIds.an, live.userIds.dung] });
    expect(res.statusCode, res.body).toBe(200);
    const data = res.json();
    expect(data).toMatchObject({
      school: 'Trường Đại học Bạc Liêu',
      sessionTitle: 'Giữa kỳ - ca 1',
      finalized: false,
      mediaBase: `/api/sessions/${live.sessionId}/try-media`,
    });
    // Dũng không vào thi nên không có bản in
    expect(data.people.map((p: { fullName: string }) => p.fullName)).toEqual([
      'Trần Thị An',
      'Lê Văn Bình',
    ]);
    const [an, binh] = data.people;
    expect(shown(an.sections)).toEqual(shown(paperOf('an').sections));
    expect(shown(binh.sections)).toEqual(shown(paperOf('binh').sections));
    expect(an.instructions).toEqual((paperOf('an').exam as { instructions: unknown }).instructions);
    expect(an).toMatchObject({ code: 'SV001', attemptNo: 1, attemptCount: 1, resolvedAppeals: 0 });
    const result = (
      await (live.takers.an as Taker).call('GET', `/take/sessions/${live.sessionId}/result`)
    ).json();
    expect(an.summary).toEqual(result.summary);
    const itemsOfAn = an.sections.flatMap((s: { items: Record<string, unknown>[] }) => s.items);
    const by = (type: string) => itemsOfAn.find((i: { type: string }) => i.type === type);
    expect(by('single_choice')).toMatchObject({
      answer: { optionId: 'o2' },
      verdict: 'correct',
      score: 1,
    });
    expect(by('multiple_choice')).toMatchObject({ answer: null, verdict: 'blank', score: 0 });
    expect(by('essay')).toMatchObject({
      answer: { text: 'Bài tự luận của An' },
      feedback: 'Khá tốt',
      score: 0.5,
    });
  });

  it('không có Đáp án đúng, Hướng dẫn chấm hay bậc thang', async () => {
    await release();
    const body = (await prints({ userIds: [live.userIds.an] })).body;
    for (const secret of [
      '"key"',
      'rubric',
      'ε-δ',
      'ladder',
      'scoringRule',
      'explanation',
      'Lời giải kín',
    ]) {
      expect(body).not.toContain(secret);
    }
  });

  it('chỉ chủ Phiên thi, sau Công bố, 1 đến 10 người; ghi Nhật ký thao tác', async () => {
    const early = await prints({ userIds: [live.userIds.an] });
    expect([early.statusCode, early.json().reason]).toEqual([409, 'NOT_RELEASED']);
    await seedUser({ username: 'qt', isAdmin: true, roleTags: ['examiner'] });
    const admin = (await login(t.app, 'qt', DEFAULT_PASSWORD)).cookie as string;
    const gv2 = (await sql<{ id: string }>(`select id from users where username = 'gv2'`))[0]?.id;
    expect((await api('PUT', `${base()}/grading-delegate`, { userId: gv2 })).statusCode).toBe(200);
    await release();

    const body = { userIds: [live.userIds.an] };
    expect((await prints(body, live.other)).statusCode).toBe(404);
    expect((await prints(body, admin)).statusCode).toBe(404);
    expect((await prints(body, (live.takers.an as Taker).cookie)).statusCode).toBe(403);
    expect((await prints({ userIds: [] })).statusCode).toBe(400);
    const eleven = Array.from({ length: 11 }, () => crypto.randomUUID());
    expect((await prints({ userIds: eleven })).statusCode).toBe(400);
    const none = await prints({ userIds: [live.userIds.dung] });
    expect([none.statusCode, none.json().reason]).toEqual([409, 'NO_RESULTS']);

    expect((await prints(body)).statusCode).toBe(200);
    const logs = await sql<{ action: string; entity_id: string; after: unknown }>(
      `select action, entity_id, after from audit_logs where action like 'session.export%'`,
    );
    expect(logs).toEqual([
      {
        action: 'session.export_attempt_prints',
        entity_id: live.sessionId,
        after: { people: 1 },
      },
    ]);
  });
});
