import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './support/app';
import { sql } from './support/db';
import { publishedExam } from './support/exams';
import { minutes, seconds } from './support/fake-clock';
import { call, login } from './support/http';
import { resetState } from './support/reset';
import { DEFAULT_PASSWORD, seedUser } from './support/users';

// Ván chơi G6c (docs/plan/van-choi-xoa-va-bao-ve-ma-van.md mục 3.2, Q637–Q639): Khóa ván (tự khóa khi bắt đầu Vòng 1), Mời ra
// (xóa Người chơi cùng Chốt và đường đi của họ trong ván, cấm vào lại), nhóm "vào sau khi ván đã bắt đầu".

let t: TestApp;
let gv: string;
let gv2: string;
let an: string;
let binh: string;
let cuong: string;
let examId: string;
let anId: string;

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.app.close();
});

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const api = (cookie: string, method: Method, path: string, body?: unknown) =>
  call(t.app, method, `/api${path}`, { cookie, body });

async function candidate(username: string, code: string, fullName: string) {
  const user = await seedUser({ username, code, fullName, roleTags: ['candidate'] });
  const cookie = (await login(t.app, username, DEFAULT_PASSWORD)).cookie as string;
  return { id: (user as { id: string }).id, cookie };
}

beforeEach(async () => {
  await resetState();
  t.clock.set(new Date('2026-12-18T08:00:00+07:00'));
  await seedUser({ username: 'gv1', roleTags: ['examiner'] });
  await seedUser({ username: 'gv2', roleTags: ['examiner'] });
  const a = await candidate('an', 'SV001', 'Nguyễn Văn An');
  an = a.cookie;
  anId = a.id;
  binh = (await candidate('binh', 'SV002', 'Trần Thị Bình')).cookie;
  cuong = (await candidate('cuong', 'SV003', 'Lê Văn Cường')).cookie;
  gv = (await login(t.app, 'gv1', DEFAULT_PASSWORD)).cookie as string;
  gv2 = (await login(t.app, 'gv2', DEFAULT_PASSWORD)).cookie as string;
  examId = (await publishedExam(t, gv)).id; // 2 Câu chọn một, Đáp án đúng `o2`
});

async function createGame(extra: Record<string, unknown> = {}) {
  const res = await api(gv, 'POST', '/games', { examId, roundSeconds: 20, ...extra });
  expect(res.statusCode, res.body).toBe(201);
  return res.json() as { id: string; code: string };
}
const join = (cookie: string, code: string) => api(cookie, 'POST', '/play/join', { code });
const host = async (id: string) => (await api(gv, 'GET', `/games/${id}/host`)).json();
const lock = (cookie: string, id: string, locked: boolean) =>
  api(cookie, 'PATCH', `/games/${id}/lock`, { locked });
const kick = (cookie: string, id: string, userId: string) =>
  api(cookie, 'DELETE', `/games/${id}/players/${userId}`);
const startRound = (id: string) => api(gv, 'POST', `/games/${id}/rounds`);
const reveal = (id: string) => api(gv, 'POST', `/games/${id}/rounds/current/reveal`);
const commit = (cookie: string, id: string, round: number, option: string) =>
  api(cookie, 'POST', `/play/${id}/commit`, { round, option });
const count = async (table: string) =>
  Number((await sql<{ n: string }>(`select count(*)::int as n from ${table}`))[0]?.n);

describe('Khóa ván', () => {
  it('ván mới: mặc định chưa khóa, sẽ tự khóa khi bắt đầu Vòng 1', async () => {
    const game = await createGame();
    expect(await host(game.id)).toMatchObject({ locked: false, lockOnStart: true });
    const off = await createGame({ lockOnStart: false });
    expect(await host(off.id)).toMatchObject({ locked: false, lockOnStart: false });
  });

  it('lockOnStart không phải boolean thì 400', async () => {
    const res = await api(gv, 'POST', '/games', { examId, roundSeconds: 20, lockOnStart: 'có' });
    expect(res.statusCode).toBe(400);
  });

  it('khóa tay: người mới bị từ chối GAME_LOCKED, người đã vào vào lại được, mở khóa thì vào được', async () => {
    const game = await createGame();
    expect((await join(an, game.code)).statusCode).toBe(200);
    const locked = await lock(gv, game.id, true);
    expect(locked.statusCode, locked.body).toBe(200);
    expect(locked.json()).toMatchObject({ locked: true });

    const refused = await join(binh, game.code);
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ code: 'INVALID_STATE', reason: 'GAME_LOCKED' });
    expect((await join(an, game.code)).statusCode).toBe(200);
    expect((await host(game.id)).players).toHaveLength(1);

    expect((await lock(gv, game.id, false)).json()).toMatchObject({ locked: false });
    expect((await join(binh, game.code)).statusCode).toBe(200);
    expect((await host(game.id)).players).toHaveLength(2);
  });

  it('bị từ chối vì ván khóa không bị tính là nhập sai Mã ván', async () => {
    const game = await createGame();
    await lock(gv, game.id, true);
    for (let i = 0; i < 8; i++) {
      expect((await join(binh, game.code)).statusCode).toBe(409);
    }
    await lock(gv, game.id, false);
    expect((await join(binh, game.code)).statusCode).toBe(200);
  });

  it('tự khóa khi bắt đầu Vòng 1; mở khóa tay được', async () => {
    const game = await createGame();
    await join(an, game.code);
    expect((await join(binh, game.code)).statusCode).toBe(200);
    expect((await startRound(game.id)).statusCode).toBe(200);
    expect(await host(game.id)).toMatchObject({ locked: true });
    expect((await join(cuong, game.code)).json()).toMatchObject({ reason: 'GAME_LOCKED' });
    await lock(gv, game.id, false);
    expect((await join(cuong, game.code)).statusCode).toBe(200);
  });

  it('lockOnStart=false: bắt đầu Vòng 1 không khóa, vào muộn được', async () => {
    const game = await createGame({ lockOnStart: false });
    await join(an, game.code);
    await startRound(game.id);
    expect(await host(game.id)).toMatchObject({ locked: false });
    expect((await join(binh, game.code)).statusCode).toBe(200);
  });

  it('Tạo lại giữ lockOnStart và ván mới chưa khóa', async () => {
    const game = await createGame({ lockOnStart: false });
    await lock(gv, game.id, true);
    await api(gv, 'POST', `/games/${game.id}/end`);
    const again = (await api(gv, 'POST', `/games/${game.id}/again`)).json();
    expect(await host(again.id)).toMatchObject({ locked: false, lockOnStart: false });
  });

  it('chỉ chủ ván khóa được; ván đã kết thúc không đổi khóa nữa', async () => {
    const game = await createGame();
    expect((await lock(gv2, game.id, true)).statusCode).toBe(404);
    expect((await lock(an, game.id, true)).statusCode).toBe(403);
    expect((await api(gv, 'PATCH', `/games/${game.id}/lock`, { locked: 'x' })).statusCode).toBe(
      400,
    );
    await api(gv, 'POST', `/games/${game.id}/end`);
    const ended = await lock(gv, game.id, true);
    expect(ended.statusCode).toBe(409);
    expect(ended.json()).toMatchObject({ reason: 'GAME_ENDED' });
  });
});

describe('Giờ vào ván (nhóm "vào sau khi ván đã bắt đầu")', () => {
  it('đánh dấu late cho người vào sau khi Vòng 1 mở, kèm giờ vào', async () => {
    const game = await createGame({ lockOnStart: false });
    await join(an, game.code);
    t.clock.advance(seconds(30));
    await startRound(game.id);
    t.clock.advance(seconds(5));
    await join(binh, game.code);
    const players = (await host(game.id)).players as {
      name: string;
      late: boolean;
      joinedAt: string;
    }[];
    expect(players.map((p) => [p.name, p.late])).toEqual([
      ['Nguyễn Văn An', false],
      ['Trần Thị Bình', true],
    ]);
    expect(players[1]?.joinedAt).toBe(new Date(t.clock.now()).toISOString());
  });

  it('chưa Vòng nào mở thì không ai là người vào muộn', async () => {
    const game = await createGame();
    await join(an, game.code);
    expect(((await host(game.id)).players as { late: boolean }[]).map((p) => p.late)).toEqual([
      false,
    ]);
  });
});

describe('Mời ra', () => {
  it('người bị mời không còn trong ván: Bảng điều khiển, trạng thái, Chốt, Lựa chọn tạm đều bị chặn', async () => {
    const game = await createGame({ lockOnStart: false });
    await join(an, game.code);
    await join(binh, game.code);
    await startRound(game.id);
    const res = await kick(gv, game.id, anId);
    expect(res.statusCode, res.body).toBe(200);
    expect(((await host(game.id)).players as { name: string }[]).map((p) => p.name)).toEqual([
      'Trần Thị Bình',
    ]);
    expect((await api(an, 'GET', `/play/${game.id}`)).statusCode).toBe(404);
    expect((await commit(an, game.id, 1, 'o2')).statusCode).toBe(404);
    expect(
      (await api(an, 'PUT', `/play/${game.id}/lean`, { round: 1, option: 'o2' })).statusCode,
    ).toBe(404);
  });

  it('không vào lại được, kể cả gõ đúng mã; vẫn vào được ván khác', async () => {
    const game = await createGame({ lockOnStart: false });
    await join(an, game.code);
    await kick(gv, game.id, anId);
    const again = await join(an, game.code);
    expect(again.statusCode).toBe(404);
    // Cùng phản hồi như mã không tồn tại: không lộ "bạn bị mời ra" cho người chưa ở trong ván.
    expect(again.json()).toEqual((await join(an, '000000')).json());
    const other = await createGame();
    expect((await join(an, other.code)).statusCode).toBe(200);
  });

  it('xóa Chốt và đường đi của người bị mời: xếp hạng, tổng kết và dữ liệu đều tính lại', async () => {
    const game = await createGame({ lockOnStart: false });
    await join(an, game.code);
    await join(binh, game.code);
    await startRound(game.id);
    await commit(an, game.id, 1, 'o2'); // đúng
    await commit(binh, game.id, 1, 'o1'); // sai
    await reveal(game.id);
    expect(await count('live_game_commits')).toBe(2);

    await kick(gv, game.id, anId);
    expect(await count('live_game_commits')).toBe(1);
    expect(await sql(`select 1 from live_game_commits where user_id = '${anId}'`)).toHaveLength(0);
    expect(await sql(`select 1 from live_game_players where user_id = '${anId}'`)).toHaveLength(0);
    const view = await host(game.id);
    expect(view.leaderboard.map((p: { name: string }) => p.name)).toEqual(['Trần Thị Bình']);
    const summary = (await api(gv, 'GET', `/games/${game.id}/summary`)).json();
    expect(summary.players.map((p: { name: string }) => p.name)).toEqual(['Trần Thị Bình']);
    expect(summary.rounds[0]).toMatchObject({ committed: 1 });
  });

  it('người bị mời giữa Vòng đang mở, mới chỉ chạm: đóng vòng không Chốt thay cho họ', async () => {
    const game = await createGame({ lockOnStart: false });
    await join(an, game.code);
    await join(binh, game.code);
    await startRound(game.id);
    await api(an, 'PUT', `/play/${game.id}/lean`, { round: 1, option: 'o2' });
    await api(binh, 'PUT', `/play/${game.id}/lean`, { round: 1, option: 'o2' });
    await kick(gv, game.id, anId);
    t.clock.advance(seconds(25)); // quá hạn: Vòng đóng, Chốt thay Lựa chọn tạm của người còn lại
    await reveal(game.id);
    const owners = await sql<{ user_id: string }>(`select user_id from live_game_commits`);
    expect(owners).toHaveLength(1);
    expect(owners.some((r) => r.user_id === anId)).toBe(false);
    expect(await sql(`select 1 from live_game_moves where user_id = '${anId}'`)).toHaveLength(0);
  });

  it('chỉ chủ ván mời ra được; người không có trong ván 404; ván đã kết thúc không mời nữa', async () => {
    const game = await createGame();
    await join(an, game.code);
    expect((await kick(gv2, game.id, anId)).statusCode).toBe(404);
    expect((await kick(binh, game.id, anId)).statusCode).toBe(403);
    expect((await kick(gv, game.id, '00000000-0000-4000-8000-000000000000')).statusCode).toBe(404);
    expect((await kick(gv, game.id, 'không-phải-uuid')).statusCode).toBe(400);
    expect(((await host(game.id)).players as unknown[]).length).toBe(1);
    await api(gv, 'POST', `/games/${game.id}/end`);
    const ended = await kick(gv, game.id, anId);
    expect(ended.statusCode).toBe(409);
    expect(ended.json()).toMatchObject({ reason: 'GAME_ENDED' });
  });

  it('chế độ đội: mời một người thì điểm đội tính lại theo người còn lại', async () => {
    const game = await createGame({ lockOnStart: false, teams: 2 });
    await join(an, game.code);
    await join(binh, game.code);
    await api(gv, 'POST', `/games/${game.id}/teams/split`);
    await startRound(game.id);
    await commit(an, game.id, 1, 'o2');
    await commit(binh, game.id, 1, 'o2');
    await reveal(game.id);
    await kick(gv, game.id, anId);
    const view = await host(game.id);
    const members = (view.teamBoard as { members: number }[]).reduce((n, tm) => n + tm.members, 0);
    expect(members).toBe(1);
  });

  it('ghi nhật ký thao tác: ai mời ai ra khỏi ván nào, không ghi đáp án', async () => {
    const game = await createGame();
    await join(an, game.code);
    await kick(gv, game.id, anId);
    const rows = await sql<{ action: string; entity_id: string; after: { userId: string } }>(
      `select action, entity_id, after from audit_logs where action = 'live_game.player_removed'`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.entity_id).toBe(game.id);
    expect(rows[0]?.after.userId).toBe(anId);
  });
});

describe('Vào đúng không xóa bộ đếm nhập sai (chặn dùng mã đúng để dò tiếp)', () => {
  it('xen mã đúng giữa các lần sai vẫn bị khóa khi đủ hạn mức', async () => {
    const game = await createGame({ lockOnStart: false });
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 2; i++) await join(cuong, '000000');
      expect((await join(cuong, game.code)).statusCode).toBe(200);
    }
    // Lần sai thứ 5 trong 1 phút dù đã vào đúng hai lần xen giữa: bị khóa.
    expect((await join(cuong, '000000')).statusCode).toBe(404);
    expect((await join(cuong, game.code)).statusCode).toBe(429);
    t.clock.advance(minutes(6));
    expect((await join(cuong, game.code)).statusCode).toBe(200);
  });
});
