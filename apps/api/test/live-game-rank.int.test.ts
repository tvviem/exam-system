import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './support/app';
import { publishedExam } from './support/exams';
import { call, login } from './support/http';
import { resetState } from './support/reset';
import { DEFAULT_PASSWORD, seedUser } from './support/users';

// Ván chơi G4b1 (docs/plan/van-choi-g3-g4.md mục 4.2): thứ hạng trước và sau vòng cho "bạn đã tiến n bậc"; ván tắt bảng xếp
// hạng thì không có. Đề có 2 Câu chọn một, Đáp án đúng luôn là `o2`.

let t: TestApp;
let gv: string;
let an: string;
let binh: string;
let examId: string;

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.app.close();
});

beforeEach(async () => {
  await resetState();
  t.clock.set(new Date('2026-12-16T08:00:00+07:00'));
  await seedUser({ username: 'gv1', roleTags: ['examiner'] });
  await seedUser({
    username: 'an',
    code: 'SV001',
    fullName: 'Nguyễn Văn An',
    roleTags: ['candidate'],
  });
  await seedUser({
    username: 'binh',
    code: 'SV002',
    fullName: 'Trần Thị Bình',
    roleTags: ['candidate'],
  });
  gv = (await login(t.app, 'gv1', DEFAULT_PASSWORD)).cookie as string;
  an = (await login(t.app, 'an', DEFAULT_PASSWORD)).cookie as string;
  binh = (await login(t.app, 'binh', DEFAULT_PASSWORD)).cookie as string;
  examId = (await publishedExam(t, gv)).id;
});

type Method = 'GET' | 'POST' | 'PUT';
const api = (cookie: string, method: Method, path: string, body?: unknown) =>
  call(t.app, method, `/api${path}`, { cookie, body });

async function playRound(leaderboard: 'off' | 'top5' | 'full') {
  const game = (await api(gv, 'POST', '/games', { examId, roundSeconds: 20, leaderboard })).json();
  for (const cookie of [an, binh]) await api(cookie, 'POST', '/play/join', { code: game.code });
  await api(gv, 'POST', `/games/${game.id}/rounds`);
  await api(an, 'POST', `/play/${game.id}/commit`, { round: 1, option: 'o2' });
  t.clock.advance(3000);
  await api(binh, 'POST', `/play/${game.id}/commit`, { round: 1, option: 'o1' });
  await api(gv, 'POST', `/games/${game.id}/rounds/current/reveal`);
  return game as { id: string };
}

const state = async (cookie: string, id: string) =>
  (await api(cookie, 'GET', `/play/${id}`)).json();

describe('Thứ hạng sau Hé lộ', () => {
  it('vòng đầu: ai cũng 0 điểm nên cùng hạng 1; sau vòng người đúng hạng 1, người sai hạng 2', async () => {
    const game = await playRound('top5');
    const mine = (await state(an, game.id)).round.result.rank;
    expect(mine).toEqual({ before: 1, now: 1, of: 2 });
    const theirs = (await state(binh, game.id)).round.result.rank;
    expect(theirs).toEqual({ before: 1, now: 2, of: 2 });
  });

  it('bảng xếp hạng "Tắt": không báo thứ hạng', async () => {
    const game = await playRound('off');
    const result = (await state(binh, game.id)).round.result;
    expect(result).toMatchObject({ key: 'o2', correct: false });
    expect(result.rank).toBeUndefined();
  });

  it('chưa Hé lộ thì không có kết quả và không có hạng', async () => {
    const game = (await api(gv, 'POST', '/games', { examId, roundSeconds: 20 })).json();
    await api(an, 'POST', '/play/join', { code: game.code });
    await api(gv, 'POST', `/games/${game.id}/rounds`);
    expect((await state(an, game.id)).round.result).toBeUndefined();
  });
});
