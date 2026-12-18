import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './support/app';
import { publishedExam } from './support/exams';
import { call, login } from './support/http';
import { resetState } from './support/reset';
import { DEFAULT_PASSWORD, seedUser } from './support/users';

// Ván chơi G4b2 (docs/plan/van-choi-g3-g4.md mục 4.2, Q622): chế độ đội. Chia ngẫu nhiên cân bằng ở sảnh, người vào muộn
// vào đội ít người nhất, điểm đội là trung bình điểm thành viên. Đề có 2 Câu chọn một, Đáp án đúng luôn là `o2`.

let t: TestApp;
let gv: string;
let examId: string;
const players: Record<string, string> = {};
const NAMES = ['an', 'binh', 'cuong', 'dung', 'em'];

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
  for (const [i, name] of NAMES.entries()) {
    await seedUser({
      username: name,
      code: `SV00${i + 1}`,
      fullName: `Người ${name}`,
      roleTags: ['candidate'],
    });
    players[name] = (await login(t.app, name, DEFAULT_PASSWORD)).cookie as string;
  }
  gv = (await login(t.app, 'gv1', DEFAULT_PASSWORD)).cookie as string;
  examId = (await publishedExam(t, gv)).id;
});

type Method = 'GET' | 'POST' | 'PUT';
const api = (cookie: string, method: Method, path: string, body?: unknown) =>
  call(t.app, method, `/api${path}`, { cookie, body });

const newGame = async (teams?: number, lockOnStart = true) => {
  const res = await api(gv, 'POST', '/games', { examId, roundSeconds: 20, teams, lockOnStart });
  expect(res.statusCode, res.body).toBe(201);
  return res.json() as { id: string; code: string };
};
const join = (name: string, code: string) =>
  api(players[name] as string, 'POST', '/play/join', { code });
const host = async (id: string) => (await api(gv, 'GET', `/games/${id}/host`)).json();
const teamsOf = (view: { players: { name: string; team: number | null }[] }) =>
  Object.fromEntries(view.players.map((p) => [p.name, p.team]));

describe('Tạo ván theo đội', () => {
  it('số đội từ 2 đến 6; ván cá nhân không có đội; Tạo lại giữ số đội', async () => {
    expect((await api(gv, 'POST', '/games', { examId, teams: 1 })).statusCode).toBe(400);
    expect((await api(gv, 'POST', '/games', { examId, teams: 7 })).statusCode).toBe(400);
    const solo = await newGame();
    expect((await host(solo.id)).teams).toBeNull();
    const game = await newGame(3);
    expect((await host(game.id)).teams).toBe(3);
    const again = (await api(gv, 'POST', `/games/${game.id}/again`)).json();
    expect((await host(again.id)).teams).toBe(3);
  });
});

describe('Chia đội', () => {
  it('ở sảnh người chơi chưa có đội; "Chia đội" chia cân bằng, chia lại được', async () => {
    const game = await newGame(2);
    for (const name of NAMES.slice(0, 4)) await join(name, game.code);
    expect(Object.values(teamsOf(await host(game.id)))).toEqual([null, null, null, null]);

    const res = await api(gv, 'POST', `/games/${game.id}/teams/split`);
    expect(res.statusCode, res.body).toBe(200);
    const sizes = [1, 2].map(
      (team) => Object.values(teamsOf(res.json())).filter((x) => x === team).length,
    );
    expect(sizes).toEqual([2, 2]);
    expect((await api(gv, 'POST', `/games/${game.id}/teams/split`)).statusCode).toBe(200);
  });

  it('Người chơi thấy đội của mình, Màn chiếu thấy đội theo chỗ ngồi; không dùng được khi ván không theo đội hoặc đã bắt đầu', async () => {
    const game = await newGame(2);
    for (const name of NAMES.slice(0, 4)) await join(name, game.code);
    await api(gv, 'POST', `/games/${game.id}/teams/split`);
    const mine = (await api(players.an as string, 'GET', `/play/${game.id}`)).json();
    expect([1, 2]).toContain(mine.team);
    const stage = (await api(gv, 'GET', `/games/${game.id}/stage`)).json();
    expect(stage.players.map((p: { team: number }) => p.team).every((x: number) => x >= 1)).toBe(
      true,
    );
    expect(stage.teams).toBe(2);

    const solo = await newGame();
    expect((await api(gv, 'POST', `/games/${solo.id}/teams/split`)).statusCode).toBe(409);

    await api(gv, 'POST', `/games/${game.id}/rounds`);
    expect((await api(gv, 'POST', `/games/${game.id}/teams/split`)).statusCode).toBe(409);
  });

  it('bắt đầu vòng 1 mà chưa chia thì tự chia; người vào muộn vào đội ít người nhất', async () => {
    // Cho vào muộn (không tự khóa khi bắt đầu Vòng 1, G6c).
    const game = await newGame(2, false);
    for (const name of ['an', 'binh', 'cuong']) await join(name, game.code);
    await api(gv, 'POST', `/games/${game.id}/rounds`);
    const before = teamsOf(await host(game.id));
    expect(Object.values(before).every((x) => x === 1 || x === 2)).toBe(true);
    const counts = [1, 2].map((team) => Object.values(before).filter((x) => x === team).length);
    const smaller = (counts[0] ?? 0) < (counts[1] ?? 0) ? 1 : 2;
    await join('dung', game.code);
    expect(teamsOf(await host(game.id))['Người dung']).toBe(smaller);
  });
});

describe('Bảng điểm đội', () => {
  it('điểm đội là trung bình điểm thành viên; Màn chiếu hiện bảng đội thay bảng cá nhân', async () => {
    const game = await newGame(2);
    for (const name of NAMES.slice(0, 4)) await join(name, game.code);
    await api(gv, 'POST', `/games/${game.id}/teams/split`);
    await api(gv, 'POST', `/games/${game.id}/rounds`);
    const view = await host(game.id);
    const team = teamsOf(view);
    // Hai người đúng cùng đội 1 (nếu đủ), còn lại sai: chỉ cần so trung bình với tổng điểm cá nhân.
    for (const name of NAMES.slice(0, 4)) {
      await api(players[name] as string, 'POST', `/play/${game.id}/commit`, {
        round: 1,
        option: team[`Người ${name}`] === 1 ? 'o2' : 'o1',
      });
    }
    await api(gv, 'POST', `/games/${game.id}/rounds/current/reveal`);
    const after = await host(game.id);
    const points = Object.fromEntries(
      after.leaderboard.map((p: { name: string; score: number }) => [p.name, p.score]),
    );
    const members = (n: number) =>
      Object.entries(team)
        .filter(([, x]) => x === n)
        .map(([name]) => name);
    const avg = (n: number) =>
      Math.round(members(n).reduce((s, name) => s + (points[name] ?? 0), 0) / members(n).length);
    expect(after.teamBoard).toEqual([
      { team: 1, score: avg(1), members: 2 },
      { team: 2, score: 0, members: 2 },
    ]);
    expect(avg(1)).toBeGreaterThan(0);

    const stage = (await api(gv, 'GET', `/games/${game.id}/stage`)).json();
    expect(stage.teamBoard).toEqual(after.teamBoard);
    expect(stage.leaderboard).toEqual([]);
  });
});
