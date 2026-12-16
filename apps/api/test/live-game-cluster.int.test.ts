import { textDoc } from '@exam/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './support/app';
import { call, login } from './support/http';
import { leaks } from './support/leaks';
import { cluster, essay, singleChoice } from './support/question-bank';
import { resetState } from './support/reset';
import { DEFAULT_PASSWORD, seedUser } from './support/users';

// Ván chơi G4c (docs/plan/van-choi-g3-g4.md mục 4.3, Q623): mỗi Mệnh đề của Câu chùm đúng/sai là một Vòng có hai đảo
// Đúng và Sai. Bộ đề: Câu 1 (chọn một), Chùm 3 Mệnh đề (đúng, sai, đúng), một Câu tự luận (không chơi được).

let t: TestApp;
let gv: string;
let an: string;
let examId: string;
let clusterQuestionId: string;

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.app.close();
});

type Method = 'GET' | 'POST' | 'PUT';
const api = (cookie: string, method: Method, path: string, body?: unknown) =>
  call(t.app, method, `/api${path}`, { cookie, body });

const STATEMENTS = ['f đồng biến trên R', 'f có cực trị', 'f liên tục trên R'];
const KEYS = [true, false, true];

beforeEach(async () => {
  await resetState();
  t.clock.set(new Date('2026-12-17T08:00:00+07:00'));
  await seedUser({ username: 'gv1', roleTags: ['examiner'] });
  await seedUser({
    username: 'an',
    code: 'SV001',
    fullName: 'Nguyễn Văn An',
    roleTags: ['candidate'],
  });
  gv = (await login(t.app, 'gv1', DEFAULT_PASSWORD)).cookie as string;
  an = (await login(t.app, 'an', DEFAULT_PASSWORD)).cookie as string;

  const topic = (await api(gv, 'POST', '/topics', { name: 'Chùm' })).json();
  const chum = cluster(topic.id);
  chum.payload = {
    statements: STATEMENTS.map((content, i) => ({
      id: `s${i + 1}`,
      content: textDoc(content),
      key: KEYS[i] as boolean,
    })),
    scoringRule: 'proportional',
  } as typeof chum.payload;
  const questionIds: string[] = [];
  for (const input of [singleChoice(topic.id, { stem: 'Câu 1' }), chum, essay(topic.id)]) {
    const created = await api(gv, 'POST', '/questions', input);
    expect(created.statusCode, created.body).toBe(201);
    questionIds.push(created.json().id);
  }
  clusterQuestionId = questionIds[1] as string;
  const exam = (await api(gv, 'POST', '/exams', { title: 'Giữa kỳ' })).json();
  const saved = await api(gv, 'PUT', `/exams/${exam.id}`, {
    title: 'Giữa kỳ',
    instructions: textDoc(''),
    version: exam.version,
    sections: [
      {
        id: exam.sections[0].id,
        title: null,
        instructions: textDoc(''),
        items: questionIds.map((questionId) => ({ questionId, points: 1 })),
      },
    ],
  });
  expect(saved.statusCode, saved.body).toBe(200);
  const published = await api(gv, 'POST', `/exams/${exam.id}/publish`, {
    version: saved.json().version,
  });
  expect(published.statusCode, published.body).toBe(200);
  examId = exam.id;
});

async function create(extra: Record<string, unknown> = {}) {
  const res = await api(gv, 'POST', '/games', { examId, roundSeconds: 20, ...extra });
  expect(res.statusCode, res.body).toBe(201);
  return res.json() as { id: string; code: string; rounds: number; skipped: number };
}

async function views(id: string) {
  return {
    stage: (await api(gv, 'GET', `/games/${id}/stage`)).json(),
    host: (await api(gv, 'GET', `/games/${id}/host`)).json(),
    play: (await api(an, 'GET', `/play/${id}`)).json(),
  };
}

/** Mở vòng tiếp theo (người chơi `an` đã vào ván). */
async function nextRound(id: string) {
  const res = await api(gv, 'POST', `/games/${id}/rounds`);
  expect(res.statusCode, res.body).toBeLessThan(300);
}

describe('Câu chùm đúng/sai trong Ván chơi', () => {
  it('mỗi Mệnh đề là một Vòng; Câu tự luận vẫn bị bỏ qua', async () => {
    const game = await create();
    expect(game).toMatchObject({ rounds: 1 + STATEMENTS.length, skipped: 1 });
  });

  it('chọn riêng Câu chùm thì ra đủ các Mệnh đề của nó', async () => {
    const game = await create({ questionIds: [clusterQuestionId] });
    expect(game).toMatchObject({ rounds: STATEMENTS.length, skipped: 0 });
  });

  it('Vòng của Mệnh đề: Phần dẫn chung, một Mệnh đề, hai đảo Đúng và Sai', async () => {
    const game = await create();
    await api(an, 'POST', '/play/join', { code: game.code });
    await nextRound(game.id); // vòng 1: Câu chọn một
    await api(gv, 'POST', `/games/${game.id}/rounds/current/reveal`);
    await nextRound(game.id); // vòng 2: Mệnh đề thứ nhất
    const v = await views(game.id);
    for (const view of [v.host.round.question, v.stage.round.question, v.play.round.question]) {
      expect(view.options.map((o: { id: string }) => o.id)).toEqual(['true', 'false']);
      expect(JSON.stringify(view.stem)).toContain('Xét hàm số');
      expect(view.statement.index).toBe(0);
      expect(JSON.stringify(view.statement.content)).toContain(STATEMENTS[0]);
    }
    // Vòng chọn một không có Mệnh đề.
    expect(v.host.round.total).toBe(4);
    expect(v.host.round.ordinal).toBe(2);
  });

  it('chỉ Mệnh đề của Vòng hiện tại được gửi; không lộ Mệnh đề khác hay đáp án trước Hé lộ', async () => {
    const game = await create({ questionIds: [clusterQuestionId] });
    await api(an, 'POST', '/play/join', { code: game.code });
    await nextRound(game.id);
    const v = await views(game.id);
    for (const [name, body] of [
      ['stage', v.stage],
      ['play', v.play],
    ] as const) {
      expect(leaks(body), name).toEqual([]);
      expect(JSON.stringify(body), name).not.toContain(STATEMENTS[1]);
      expect(JSON.stringify(body), name).not.toContain(STATEMENTS[2]);
    }
    expect(v.stage.round.answer).toBeNull();
    expect(v.play.round.result).toBeUndefined();
  });

  it('chấm từng Mệnh đề theo khóa của nó, mỗi Mệnh đề một Vòng', async () => {
    const game = await create({ questionIds: [clusterQuestionId] });
    await api(an, 'POST', '/play/join', { code: game.code });
    const results: { key: string; correct: boolean; points: number }[] = [];
    for (let k = 0; k < STATEMENTS.length; k++) {
      await nextRound(game.id);
      // An luôn chọn "Đúng": đúng ở Mệnh đề 1 và 3, sai ở Mệnh đề 2.
      const committed = await api(an, 'POST', `/play/${game.id}/commit`, {
        round: k + 1,
        option: 'true',
      });
      expect(committed.statusCode, committed.body).toBeLessThan(300);
      await api(gv, 'POST', `/games/${game.id}/rounds/current/reveal`);
      const state = (await api(an, 'GET', `/play/${game.id}`)).json();
      results.push(state.round.result);
    }
    expect(results.map((r) => r.key)).toEqual(['true', 'false', 'true']);
    expect(results.map((r) => r.correct)).toEqual([true, false, true]);
    expect(results.map((r) => r.points > 0)).toEqual([true, false, true]);
  });

  it('chi tiết Bộ đề đã Phát hành báo số Mệnh đề của từng câu (để hộp tạo Ván hiện số Vòng)', async () => {
    const detail = (await api(gv, 'GET', `/exams/${examId}`)).json();
    const counts = detail.sections[0].items.map(
      (item: { question: { statementCount: number } }) => item.question.statementCount,
    );
    expect(counts).toEqual([0, STATEMENTS.length, 0]);
  });

  it('Tạo lại giữ nguyên các Vòng của Mệnh đề', async () => {
    const game = await create();
    const again = (await api(gv, 'POST', `/games/${game.id}/again`)).json();
    expect(again).toMatchObject({ rounds: 1 + STATEMENTS.length });
    const list = (await api(gv, 'GET', '/games')).json();
    expect(list.items.find((g: { id: string }) => g.id === again.id)).toMatchObject({
      rounds: 1 + STATEMENTS.length,
    });
  });
});
