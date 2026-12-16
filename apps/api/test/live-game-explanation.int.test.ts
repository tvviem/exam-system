import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './support/app';
import { publishedExam } from './support/exams';
import { call, login } from './support/http';
import { resetState } from './support/reset';
import { DEFAULT_PASSWORD, seedUser } from './support/users';

// Ván chơi E2 (docs/plan/van-choi-loi-giai-thiet-ke.md, Q629): Lời giải chỉ đến Màn chiếu, điện thoại và Bảng điều khiển
// SAU Hé lộ của chính Vòng đó. Câu 1 có Lời giải ("Lời giải kín…"), Câu 2 không có.

let t: TestApp;
let gv: string;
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
  t.clock.set(new Date('2026-12-16T08:00:00+07:00'));
  await seedUser({ username: 'gv1', roleTags: ['examiner'] });
  await seedUser({
    username: 'an',
    code: 'SV001',
    fullName: 'Nguyễn Văn An',
    roleTags: ['candidate'],
  });
  gv = (await login(t.app, 'gv1', DEFAULT_PASSWORD)).cookie as string;
  an = (await login(t.app, 'an', DEFAULT_PASSWORD)).cookie as string;
  examId = (await publishedExam(t, gv, 'Giữa kỳ Giải tích', ['Câu 2'])).id; // Câu 2 không có Lời giải
});

type Method = 'GET' | 'POST';
const api = (cookie: string, method: Method, path: string, body?: unknown) =>
  call(t.app, method, `/api${path}`, { cookie, body });

const SECRET = 'Lời giải kín';

async function views(id: string) {
  return {
    stage: (await api(gv, 'GET', `/games/${id}/stage`)).json(),
    host: (await api(gv, 'GET', `/games/${id}/host`)).json(),
    play: (await api(an, 'GET', `/play/${id}`)).json(),
  };
}

async function started() {
  const game = (await api(gv, 'POST', '/games', { examId, roundSeconds: 20 })).json();
  await api(an, 'POST', '/play/join', { code: game.code });
  await api(gv, 'POST', `/games/${game.id}/rounds`);
  return game as { id: string };
}

describe('Lời giải trong Ván chơi', () => {
  it('trước Hé lộ: không response nào của Màn chiếu, điện thoại, Bảng điều khiển chứa Lời giải', async () => {
    const game = await started();
    const v = await views(game.id);
    for (const [name, body] of Object.entries(v)) {
      expect(JSON.stringify(body), name).not.toContain(SECRET);
    }
    // Màn chiếu không có khóa; Bảng điều khiển có khóa nhưng rỗng (nó đã thấy Đáp án đúng) trước Hé lộ.
    expect(v.stage.round.explanation).toBeUndefined();
    expect(v.host.round.question.explanation).toBeNull();
    expect(v.play.round.result).toBeUndefined();
    await api(an, 'POST', `/play/${game.id}/commit`, { round: 1, option: 'o2' });
    t.clock.advance(25_000);
    const closed = await views(game.id); // đã đóng vòng nhưng chưa Hé lộ
    for (const [name, body] of Object.entries(closed)) {
      expect(JSON.stringify(body), name).not.toContain(SECRET);
    }
  });

  it('sau Hé lộ: cả ba nơi có Lời giải của Vòng đó', async () => {
    const game = await started();
    await api(an, 'POST', `/play/${game.id}/commit`, { round: 1, option: 'o2' });
    await api(gv, 'POST', `/games/${game.id}/rounds/current/reveal`);
    const v = await views(game.id);
    expect(JSON.stringify(v.stage.round.explanation)).toContain(SECRET);
    expect(JSON.stringify(v.play.round.result.explanation)).toContain(SECRET);
    expect(JSON.stringify(v.host.round.question.explanation)).toContain(SECRET);
  });

  it('Vòng sau chưa Hé lộ thì Lời giải của vòng trước không còn; câu không có Lời giải thì rỗng', async () => {
    const game = await started();
    await api(gv, 'POST', `/games/${game.id}/rounds/current/reveal`);
    await api(gv, 'POST', `/games/${game.id}/rounds`);
    const second = await views(game.id);
    for (const [name, body] of Object.entries(second)) {
      expect(JSON.stringify(body), name).not.toContain(SECRET);
    }
    await api(gv, 'POST', `/games/${game.id}/rounds/current/reveal`);
    const revealed = await views(game.id);
    expect(revealed.stage.round.explanation).toBeUndefined();
    expect(revealed.play.round.result.explanation).toBeUndefined();
    expect(revealed.host.round.question.explanation).toBeNull();
  });

  it('chi tiết Bộ đề đã Phát hành báo từng câu có Lời giải hay không (để hộp tạo Ván hiện n/N)', async () => {
    const detail = (await api(gv, 'GET', `/exams/${examId}`)).json();
    const flags = detail.sections[0].items.map(
      (item: { question: { hasExplanation: boolean } }) => item.question.hasExplanation,
    );
    expect(flags).toEqual([true, false]);
  });
});
