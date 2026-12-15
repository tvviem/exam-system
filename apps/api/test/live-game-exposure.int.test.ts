import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './support/app';
import { publishedExam } from './support/exams';
import { call, login } from './support/http';
import { resetState } from './support/reset';
import { DEFAULT_PASSWORD, seedUser } from './support/users';

// Ván chơi G4a (docs/plan/van-choi-g3-g4.md mục 4.1, ADR-0013): câu đã Hé lộ đáp án trong Ván chơi được đánh dấu để
// Người ra đề không đem nó vào Bộ đề thi; Phát hành Bộ đề có câu như vậy thì cảnh báo, không chặn.

let t: TestApp;
let gv: string;
let gv2: string;
let an: string;
let examId: string;

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.app.close();
});

beforeEach(async () => {
  await resetState();
  t.clock.set(new Date('2026-12-15T08:00:00+07:00'));
  await seedUser({ username: 'gv1', roleTags: ['examiner'] });
  await seedUser({ username: 'gv2', roleTags: ['examiner'] });
  await seedUser({
    username: 'an',
    code: 'SV001',
    fullName: 'Nguyễn Văn An',
    roleTags: ['candidate'],
  });
  gv = (await login(t.app, 'gv1', DEFAULT_PASSWORD)).cookie as string;
  gv2 = (await login(t.app, 'gv2', DEFAULT_PASSWORD)).cookie as string;
  an = (await login(t.app, 'an', DEFAULT_PASSWORD)).cookie as string;
  examId = (await publishedExam(t, gv)).id; // 2 câu chọn một
});

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT';
const api = (cookie: string, method: Method, path: string, body?: unknown) =>
  call(t.app, method, `/api${path}`, { cookie, body });

/** Chơi một ván: `reveal` vòng 1 (và chỉ vòng 1 nếu `all` là sai). */
async function playGame(reveal: 'none' | 'first' | 'all') {
  const game = (await api(gv, 'POST', '/games', { examId, roundSeconds: 20 })).json();
  await api(an, 'POST', '/play/join', { code: game.code });
  const rounds = reveal === 'all' ? 2 : 1;
  for (let i = 0; i < rounds; i++) {
    await api(gv, 'POST', `/games/${game.id}/rounds`);
    if (reveal !== 'none') await api(gv, 'POST', `/games/${game.id}/rounds/current/reveal`);
  }
  return game;
}

const bank = async () => {
  const res = await api(gv, 'GET', '/questions?pageSize=50');
  expect(res.statusCode, res.body).toBe(200);
  return new Map(
    (res.json().items as { preview: string; revealedGames: number }[]).map((q) => [
      q.preview,
      q.revealedGames,
    ]),
  );
};

describe('Nhãn "Đã lộ đáp án" trong ngân hàng', () => {
  it('đếm số ván đã Hé lộ câu đó; chưa Hé lộ thì 0', async () => {
    expect([...(await bank()).values()]).toEqual([0, 0]);
    await playGame('none');
    expect([...(await bank()).values()]).toEqual([0, 0]);

    await playGame('first');
    expect(await bank()).toEqual(
      new Map([
        ['Câu 1', 1],
        ['Câu 2', 0],
      ]),
    );
    await playGame('all');
    expect(await bank()).toEqual(
      new Map([
        ['Câu 1', 2],
        ['Câu 2', 1],
      ]),
    );
  });

  it('chỉ chủ câu thấy số ván của mình; Người ra đề khác không có câu nào', async () => {
    await playGame('all');
    const other = await api(gv2, 'GET', '/questions?pageSize=50');
    expect(other.json().items).toEqual([]);
  });
});

describe('Cảnh báo khi Phát hành', () => {
  it('Bộ đề nháp có câu đã lộ đáp án: cảnh báo kèm mã câu, không chặn Phát hành', async () => {
    await playGame('first');
    const { id } = (await api(gv, 'POST', `/exams/${examId}/duplicate`)).json() as { id: string };
    const draft = (await api(gv, 'GET', `/exams/${id}`)).json() as { id: string; version: number };

    const check = (await api(gv, 'GET', `/exams/${draft.id}/publish-check`)).json();
    expect(check.problems).toEqual([]);
    expect(check.warnings).toEqual([
      expect.objectContaining({ code: 'answers_revealed', games: 1 }),
    ]);

    const published = await api(gv, 'POST', `/exams/${draft.id}/publish`, {
      version: draft.version,
    });
    expect(published.statusCode, published.body).toBe(200);
  });

  it('chưa câu nào Hé lộ thì không cảnh báo', async () => {
    await playGame('none');
    const draft = (await api(gv, 'POST', `/exams/${examId}/duplicate`)).json() as { id: string };
    const check = (await api(gv, 'GET', `/exams/${draft.id}/publish-check`)).json();
    expect(check.warnings).toEqual([]);
  });
});
