import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './support/app';
import { sql } from './support/db';
import { publishedExam } from './support/exams';
import { call, login } from './support/http';
import { resetState } from './support/reset';
import { DEFAULT_PASSWORD, seedUser } from './support/users';

// Ván chơi G6a (docs/plan/van-choi-xoa-va-bao-ve-ma-van.md mục 3.1, Q633–Q635): xóa ván. Ván chưa Hé lộ Vòng nào thì xóa
// cứng (cascade); ván đã Hé lộ chỉ ẩn khỏi danh sách để nhãn "Đã lộ đáp án" (ADR-0013) còn đúng.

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

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
const api = (cookie: string, method: Method, path: string, body?: unknown) =>
  call(t.app, method, `/api${path}`, { cookie, body });

beforeEach(async () => {
  await resetState();
  t.clock.set(new Date('2026-12-18T08:00:00+07:00'));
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
  examId = (await publishedExam(t, gv)).id; // 2 Câu chọn một
});

async function createGame() {
  const res = await api(gv, 'POST', '/games', { examId, roundSeconds: 20 });
  expect(res.statusCode, res.body).toBe(201);
  return res.json() as { id: string; code: string };
}

/** Ván có Người chơi `an`, mở `rounds` Vòng, Hé lộ `revealed` Vòng đầu, rồi Kết thúc nếu `end`. */
async function playedGame({
  rounds = 0,
  revealed = 0,
  end = true,
}: {
  rounds?: number;
  revealed?: number;
  end?: boolean;
}) {
  const game = await createGame();
  await api(an, 'POST', '/play/join', { code: game.code });
  for (let i = 1; i <= rounds; i++) {
    await api(gv, 'POST', `/games/${game.id}/rounds`);
    await api(an, 'POST', `/play/${game.id}/commit`, { round: i, option: 'o1' });
    if (i <= revealed) await api(gv, 'POST', `/games/${game.id}/rounds/current/reveal`);
  }
  if (end) expect((await api(gv, 'POST', `/games/${game.id}/end`)).statusCode).toBe(200);
  return game;
}

const remove = (cookie: string, id: string) => api(cookie, 'DELETE', `/games/${id}`);
const listed = async (cookie = gv) =>
  ((await api(cookie, 'GET', '/games')).json().items as { id: string }[]).map((g) => g.id);
const count = async (table: string) =>
  Number((await sql<{ n: string }>(`select count(*)::int as n from ${table}`))[0]?.n);
const revealedGames = async () => {
  const res = await api(gv, 'GET', '/questions?pageSize=50');
  return (res.json().items as { revealedGames: number }[]).map((q) => q.revealedGames);
};

describe('Xóa ván: điều kiện', () => {
  it('ván ở sảnh hoặc đang chơi bị từ chối: phải Kết thúc trước', async () => {
    const lobby = await createGame();
    const refused = await remove(gv, lobby.id);
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ code: 'INVALID_STATE', reason: 'GAME_NOT_ENDED' });

    const playing = await playedGame({ rounds: 1, end: false });
    expect((await remove(gv, playing.id)).json()).toMatchObject({ reason: 'GAME_NOT_ENDED' });
    expect(await listed()).toEqual(expect.arrayContaining([lobby.id, playing.id]));
  });

  it('chỉ chủ ván được xóa: người khác nhận NOT_FOUND, Người dự thi bị chặn', async () => {
    const game = await playedGame({});
    expect((await remove(gv2, game.id)).statusCode).toBe(404);
    expect((await remove(an, game.id)).statusCode).toBe(403);
    expect((await api(gv2, 'DELETE', `/games/${game.id}`)).json()).toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(await listed()).toContain(game.id);
  });

  it('chưa đăng nhập thì bị từ chối, id sai định dạng thì 400', async () => {
    const game = await playedGame({});
    const anonymous = await call(t.app, 'DELETE', `/api/games/${game.id}`);
    expect(anonymous.statusCode).toBe(401);
    expect((await remove(gv, 'khong-phai-uuid')).statusCode).toBe(400);
  });

  it('xóa rồi thì xóa lại hay xem tiếp đều NOT_FOUND', async () => {
    const game = await playedGame({});
    expect((await remove(gv, game.id)).statusCode).toBe(200);
    expect((await remove(gv, game.id)).statusCode).toBe(404);
    expect((await api(gv, 'GET', `/games/${game.id}/host`)).statusCode).toBe(404);
  });
});

describe('Xóa cứng: ván chưa Hé lộ Vòng nào', () => {
  it('ván trống không Người chơi: xóa sạch', async () => {
    const game = await createGame();
    await api(gv, 'POST', `/games/${game.id}/end`);
    const res = await remove(gv, game.id);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ result: 'deleted' });
    expect(await listed()).not.toContain(game.id);
    expect(await count('live_games')).toBe(0);
  });

  it('có Người chơi và Vòng đã đóng chưa Hé lộ: vẫn xóa cứng, mọi bảng con sạch', async () => {
    const game = await playedGame({ rounds: 1, revealed: 0 });
    expect(await count('live_game_players')).toBe(1);
    expect(await count('live_game_rounds')).toBe(1);
    expect(await count('live_game_commits')).toBe(1);

    const res = await remove(gv, game.id);
    expect(res.json()).toEqual({ result: 'deleted' });
    for (const table of [
      'live_games',
      'live_game_players',
      'live_game_rounds',
      'live_game_commits',
      'live_game_moves',
    ]) {
      expect(await count(table), table).toBe(0);
    }
    // Người chơi vào lại bằng Mã ván cũ không được: ván không còn.
    expect((await api(an, 'GET', `/play/${game.id}`)).statusCode).toBe(404);
  });

  it('chỉ xóa đúng ván được chọn, ván khác nguyên vẹn', async () => {
    const keep = await playedGame({ rounds: 1, revealed: 1 });
    const drop = await playedGame({ rounds: 1, revealed: 0 });
    await remove(gv, drop.id);
    expect(await listed()).toEqual([keep.id]);
    expect(await count('live_game_rounds')).toBe(1);
  });
});

describe('Ẩn: ván đã Hé lộ ít nhất một Vòng', () => {
  it('ẩn khỏi danh sách và mọi route của chủ ván, dữ liệu còn nguyên', async () => {
    const game = await playedGame({ rounds: 2, revealed: 1 });
    const res = await remove(gv, game.id);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ result: 'hidden' });

    expect(await listed()).not.toContain(game.id);
    for (const path of ['host', 'stage', 'summary', 'summary.xlsx']) {
      expect((await api(gv, 'GET', `/games/${game.id}/${path}`)).statusCode, path).toBe(404);
    }
    expect((await api(gv, 'POST', `/games/${game.id}/again`)).statusCode).toBe(404);
    expect(await count('live_games')).toBe(1);
    expect(await count('live_game_rounds')).toBe(2);
    expect(await count('live_game_commits')).toBe(2);
  });

  it('nhãn "Đã lộ đáp án" vẫn đúng sau khi ẩn (ADR-0013)', async () => {
    const game = await playedGame({ rounds: 2, revealed: 1 });
    // Thứ tự câu trong ngân hàng không cố định: so theo số đếm đã sắp.
    const sorted = async () => (await revealedGames()).sort();
    expect(await sorted()).toEqual([0, 1]);
    await remove(gv, game.id);
    expect(await sorted()).toEqual([0, 1]);
  });

  it('ẩn rồi thì xóa lại NOT_FOUND và không đổi dữ liệu', async () => {
    const game = await playedGame({ rounds: 1, revealed: 1 });
    await remove(gv, game.id);
    expect((await remove(gv, game.id)).statusCode).toBe(404);
    expect(await count('live_games')).toBe(1);
  });

  it('Người chơi vẫn xem được thẻ tổng kết của mình (ván ẩn chỉ ẩn với Người ra đề)', async () => {
    const game = await playedGame({ rounds: 1, revealed: 1 });
    await remove(gv, game.id);
    const summary = await api(an, 'GET', `/play/${game.id}/summary`);
    expect(summary.statusCode, summary.body).toBe(200);
  });
});

describe('Danh sách sau khi xóa (Q635)', () => {
  it('ván ẩn hay xóa không chiếm chỗ trong giới hạn 50: ván cũ hơn hiện lên', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 52; i++) {
      const game = await createGame();
      await api(gv, 'POST', `/games/${game.id}/end`);
      ids.push(game.id);
      t.clock.advance(1000);
    }
    // 52 ván, mới nhất trước, chỉ thấy 50: hai ván cũ nhất chưa hiện.
    const before = await listed();
    expect(before).toHaveLength(50);
    expect(before).not.toContain(ids[0]);
    expect(before).not.toContain(ids[1]);

    await remove(gv, ids[51] as string);
    await remove(gv, ids[50] as string);
    const after = await listed();
    expect(after).toHaveLength(50);
    expect(after).toContain(ids[0]);
    expect(after).toContain(ids[1]);
  });
});

describe('Nhật ký thao tác', () => {
  it('ghi người xóa, mã ván và kết quả; không ghi nội dung câu hay đáp án', async () => {
    const hard = await playedGame({ rounds: 1, revealed: 0 });
    const soft = await playedGame({ rounds: 1, revealed: 1 });
    await remove(gv, hard.id);
    await remove(gv, soft.id);
    const rows = await sql<{ action: string; entity_id: string; after: { result: string } }>(
      `select action, entity_id, after from audit_logs where action = 'live_game.deleted' order by at, id`,
    );
    expect(rows.map((r) => [r.entity_id, r.after.result])).toEqual([
      [hard.id, 'deleted'],
      [soft.id, 'hidden'],
    ]);
  });
});
