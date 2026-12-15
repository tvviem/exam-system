import { LIVE_EVENT, LIVE_SEND, type LiveAck, REALTIME_PATH } from '@exam/shared';
import { io, type Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, ORIGIN, type TestApp } from './support/app';
import { publishedExam } from './support/exams';
import { call, login } from './support/http';
import { leaks } from './support/leaks';
import { resetState } from './support/reset';
import { DEFAULT_PASSWORD, seedUser } from './support/users';

// Ván chơi G2a (docs/plan/van-choi-g2.md mục 3, 7): Màn chiếu chỉ nhận dữ liệu dành cho Màn chiếu. Đáp án đúng chỉ có sau
// Hé lộ (ADR-0013); sương mù che Lựa chọn tạm và số đếm tới Hé lộ (Q586); ẩn danh không có tên (Q587); phòng Màn chiếu
// chỉ chủ ván vào được.

let t: TestApp;
let gv: string;
let gv2: string;
let an: string;
let binh: string;
let examId: string;
const open: Socket[] = [];

beforeAll(async () => {
  t = await createTestApp({ listen: true });
});
afterAll(async () => {
  await t.app.close();
});
afterEach(() => {
  for (const socket of open.splice(0)) socket.disconnect();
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
  await seedUser({
    username: 'binh',
    code: 'SV002',
    fullName: 'Trần Thị Bình',
    roleTags: ['candidate'],
  });
  gv = (await login(t.app, 'gv1', DEFAULT_PASSWORD)).cookie as string;
  gv2 = (await login(t.app, 'gv2', DEFAULT_PASSWORD)).cookie as string;
  an = (await login(t.app, 'an', DEFAULT_PASSWORD)).cookie as string;
  binh = (await login(t.app, 'binh', DEFAULT_PASSWORD)).cookie as string;
  examId = (await publishedExam(t, gv)).id; // 2 Câu chọn một, Đáp án đúng `o2`
});

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT';
const api = (cookie: string, method: Method, path: string, body?: unknown) =>
  call(t.app, method, `/api${path}`, { cookie, body });

/** Ván có An và Bình đã vào, vòng 1 đang mở. */
async function playing(roundSeconds = 20) {
  const game = (await api(gv, 'POST', '/games', { examId, roundSeconds })).json() as {
    id: string;
    code: string;
  };
  for (const cookie of [an, binh]) await api(cookie, 'POST', '/play/join', { code: game.code });
  expect((await api(gv, 'POST', `/games/${game.id}/rounds`)).statusCode).toBe(200);
  return game;
}

const stage = async (id: string, cookie = gv) => {
  const res = await api(cookie, 'GET', `/games/${id}/stage`);
  expect(res.statusCode, res.body).toBe(200);
  return res.json();
};

describe('Thiết lập Màn chiếu', () => {
  it('mặc định bật sương mù và hiện tên gọi; chủ ván đổi được, Bảng điều khiển thấy', async () => {
    const game = (await api(gv, 'POST', '/games', { examId })).json();
    expect((await api(gv, 'GET', `/games/${game.id}/host`)).json()).toMatchObject({
      fog: true,
      anonymous: false,
    });
    const res = await api(gv, 'PATCH', `/games/${game.id}/stage-settings`, { fog: false });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ fog: false, anonymous: false, scene: 'ben-dao' });
    expect((await api(gv, 'GET', `/games/${game.id}/host`)).json()).toMatchObject({ fog: false });
    expect((await stage(game.id)).fog).toBe(false);
  });

  it('chỉ chủ ván đổi; thiết lập lạ hoặc rỗng bị từ chối', async () => {
    const game = (await api(gv, 'POST', '/games', { examId })).json();
    const url = `/games/${game.id}/stage-settings`;
    expect((await api(gv2, 'PATCH', url, { fog: false })).statusCode).toBe(404);
    expect((await api(an, 'PATCH', url, { fog: false })).statusCode).toBe(403);
    expect((await api(gv, 'PATCH', url, {})).statusCode).toBe(400);
    expect((await api(gv, 'PATCH', url, { fog: 'có' })).statusCode).toBe(400);
    expect((await api(gv, 'PATCH', url, { theme: 'x' })).statusCode).toBe(400);
  });
});

describe('Cảnh của ván (Q594)', () => {
  it('mặc định Bến đảo; chọn Cảnh khi tạo hoặc đổi sau; Màn chiếu và Bảng điều khiển cùng thấy', async () => {
    const plain = (await api(gv, 'POST', '/games', { examId })).json();
    expect((await api(gv, 'GET', `/games/${plain.id}/host`)).json().scene).toBe('ben-dao');

    const game = (await api(gv, 'POST', '/games', { examId, scene: 'bang-mach' })).json();
    expect((await stage(game.id)).scene).toBe('bang-mach');

    const res = await api(gv, 'PATCH', `/games/${game.id}/stage-settings`, { scene: 'ga-tau' });
    expect(res.json()).toEqual({ fog: true, anonymous: false, scene: 'ga-tau' });
    expect((await api(gv, 'GET', `/games/${game.id}/host`)).json().scene).toBe('ga-tau');
    expect((await stage(game.id)).scene).toBe('ga-tau');
  });

  it('Cảnh lạ bị từ chối; Tạo lại giữ Cảnh của ván cũ', async () => {
    expect((await api(gv, 'POST', '/games', { examId, scene: 'khong-co' })).statusCode).toBe(400);
    const game = (await api(gv, 'POST', '/games', { examId, scene: 'hai-trinh' })).json();
    expect(
      (await api(gv, 'PATCH', `/games/${game.id}/stage-settings`, { scene: 'x' })).statusCode,
    ).toBe(400);
    const again = (await api(gv, 'POST', `/games/${game.id}/again`)).json();
    expect((await stage(again.id)).scene).toBe('hai-trinh');
  });
});

describe('Màn chiếu biết gì', () => {
  it('sảnh: tên gọi (từ cuối họ tên), số thứ tự vào ván, không có mã người dùng; chỉ chủ ván xem', async () => {
    const game = await playing();
    const view = await stage(game.id);
    expect(view).toMatchObject({ code: game.code, status: 'playing' });
    expect(view.players).toEqual([
      expect.objectContaining({ seat: 1, name: 'An' }),
      expect.objectContaining({ seat: 2, name: 'Bình' }),
    ]);
    expect(JSON.stringify(view)).not.toMatch(/SV00|userId|Nguyễn|Trần/);
    expect((await api(gv2, 'GET', `/games/${game.id}/stage`)).statusCode).toBe(404);
    expect((await api(an, 'GET', `/games/${game.id}/stage`)).statusCode).toBe(403);
  });

  it('ẩn danh: không có tên nào, cả ở bảng xếp hạng', async () => {
    const game = await playing();
    await api(gv, 'PATCH', `/games/${game.id}/stage-settings`, { anonymous: true });
    await api(an, 'POST', `/play/${game.id}/commit`, { round: 1, option: 'o2' });
    await api(gv, 'POST', `/games/${game.id}/rounds/current/reveal`);
    const view = await stage(game.id);
    expect(view.players.map((p: { name: unknown }) => p.name)).toEqual([null, null]);
    expect(view.leaderboard.length).toBeGreaterThan(0);
    expect(JSON.stringify(view)).not.toMatch(/An|Bình/);
  });

  it('sương mù bật: không Lựa chọn tạm, không số đếm, không Đáp án đúng; chỉ ai đã Chốt', async () => {
    const game = await playing();
    await api(an, 'PUT', `/play/${game.id}/lean`, { round: 1, option: 'o3' });
    await api(binh, 'POST', `/play/${game.id}/commit`, { round: 1, option: 'o2' });
    const view = await stage(game.id);
    expect(view.round).toMatchObject({ ordinal: 1, phase: 'thinking', committed: 1, counts: null });
    expect(view.round.answer).toBeNull();
    expect(view.players).toEqual([
      expect.objectContaining({ name: 'An', committed: false, option: null }),
      expect.objectContaining({ name: 'Bình', committed: true, option: null }),
    ]);
    expect(leaks(view)).toEqual([]);
  });

  it('sương mù tắt: thấy Lựa chọn tạm và số đếm nhưng vẫn không có Đáp án đúng', async () => {
    const game = await playing();
    await api(gv, 'PATCH', `/games/${game.id}/stage-settings`, { fog: false });
    await api(an, 'PUT', `/play/${game.id}/lean`, { round: 1, option: 'o3' });
    await api(binh, 'POST', `/play/${game.id}/commit`, { round: 1, option: 'o2' });
    const view = await stage(game.id);
    expect(view.round.counts).toEqual({ o3: 1, o2: 1 });
    expect(view.players.map((p: { option: string | null }) => p.option)).toEqual(['o3', 'o2']);
    expect(view.round.answer).toBeNull();
    expect(leaks(view)).toEqual([]);
  });

  it('hết giờ chưa Hé lộ: sương mù vẫn che; Hé lộ rồi mới có Đáp án đúng, chỗ mỗi người, bảng xếp hạng', async () => {
    const game = await playing();
    await api(an, 'POST', `/play/${game.id}/commit`, { round: 1, option: 'o2' });
    await api(binh, 'PUT', `/play/${game.id}/lean`, { round: 1, option: 'o1' });
    await api(gv, 'POST', `/games/${game.id}/rounds/current/reveal`);
    const view = await stage(game.id);
    expect(view.round).toMatchObject({
      phase: 'revealed',
      answer: 'o2',
      counts: { o2: 1, o1: 1 },
    });
    expect(view.players.map((p: { option: string | null }) => p.option)).toEqual(['o2', 'o1']);
    expect(view.leaderboard[0]).toMatchObject({ seat: 1, name: 'An' });
    expect(view.leaderboard[0].score).toBeGreaterThan(0);
  });

  it('bảng xếp hạng tắt thì Màn chiếu không có hàng nào', async () => {
    const game = (await api(gv, 'POST', '/games', { examId, leaderboard: 'off' })).json();
    await api(an, 'POST', '/play/join', { code: game.code });
    await api(gv, 'POST', `/games/${game.id}/rounds`);
    await api(an, 'POST', `/play/${game.id}/commit`, { round: 1, option: 'o2' });
    await api(gv, 'POST', `/games/${game.id}/rounds/current/reveal`);
    expect((await stage(game.id)).leaderboard).toEqual([]);
  });
});

describe('Bảng điều khiển thấy chỗ của từng người (Cảnh, G2c)', () => {
  it('Lựa chọn tạm và Chốt của từng người, theo thứ tự vào ván, kể cả khi Màn chiếu đang sương mù', async () => {
    const game = await playing();
    await api(an, 'PUT', `/play/${game.id}/lean`, { round: 1, option: 'o3' });
    await api(binh, 'POST', `/play/${game.id}/commit`, { round: 1, option: 'o2' });
    const host = (await api(gv, 'GET', `/games/${game.id}/host`)).json();
    expect(host.players.map((p: { name: string }) => p.name)).toEqual([
      'Nguyễn Văn An',
      'Trần Thị Bình',
    ]);
    expect(host.round.choices).toEqual([
      { userId: host.players[0].userId, option: 'o3', committed: false },
      { userId: host.players[1].userId, option: 'o2', committed: true },
    ]);
    // Người chơi không bao giờ thấy lựa chọn của người khác.
    const mine = await api(an, 'GET', `/play/${game.id}`);
    expect(mine.body).not.toContain('choices');
  });
});

function connect(cookie: string) {
  const socket = io(`http://127.0.0.1:${t.port}`, {
    path: REALTIME_PATH,
    transports: ['websocket'],
    extraHeaders: { cookie: `exam_sid=${cookie}`, origin: ORIGIN },
    reconnection: false,
  });
  open.push(socket);
  return new Promise<Socket>((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

const send = <T>(socket: Socket, event: string, payload: unknown) =>
  socket.timeout(2000).emitWithAck(event, payload) as Promise<T>;

function inbox<T>(socket: Socket, event: string) {
  const got: T[] = [];
  socket.on(event, (body: T) => got.push(body));
  return {
    got,
    async until(match: (body: T) => boolean, within = 1500) {
      const started = performance.now();
      for (;;) {
        const hit = got.find(match);
        if (hit) return hit;
        if (performance.now() - started > within)
          throw new Error(`Không nhận được ${event} hợp lệ`);
        await new Promise((r) => setTimeout(r, 10));
      }
    },
  };
}

describe('Phòng Màn chiếu trên kênh đẩy', () => {
  it('chỉ chủ ván vào được phòng Màn chiếu', async () => {
    const game = await playing();
    const join = (cookie: string) =>
      connect(cookie).then((s) =>
        send<LiveAck>(s, LIVE_SEND.join, { gameId: game.id, as: 'stage' }),
      );
    expect(await join(gv)).toEqual({ ok: true });
    expect(await join(gv2)).toMatchObject({ ok: false, reason: 'NOT_FOUND' });
    expect(await join(an)).toMatchObject({ ok: false });
  });

  it('nhận tin Màn chiếu khi có người chạm: sương mù che Lựa chọn tạm, không có Đáp án đúng', async () => {
    const game = await playing();
    const socket = await connect(gv);
    await send(socket, LIVE_SEND.join, { gameId: game.id, as: 'stage' });
    const tin = inbox<{
      round: { counts: unknown } | null;
      players: { option: string | null }[];
    }>(socket, LIVE_EVENT.stage);
    await api(an, 'PUT', `/play/${game.id}/lean`, { round: 1, option: 'o3' });
    await api(binh, 'POST', `/play/${game.id}/commit`, { round: 1, option: 'o2' });
    const got = await tin.until((v) => (v.round as { committed?: number })?.committed === 1);
    expect(got.round?.counts).toBeNull();
    expect(leaks(got)).toEqual([]);
    for (const message of tin.got) {
      expect(message.players.map((p) => p.option)).toEqual([null, null]);
      expect(leaks(message)).toEqual([]);
    }
  });

  it('điện thoại biết phải chờ Màn chiếu lộ đáp án chỉ khi Màn chiếu đang mở', async () => {
    const game = await playing();
    const phone = await connect(an);
    await send(phone, LIVE_SEND.join, { gameId: game.id, as: 'player' });
    const state = inbox<{ stageWaitMs: number; round: { phase: string } | null }>(
      phone,
      LIVE_EVENT.state,
    );
    expect((await api(an, 'GET', `/play/${game.id}`)).json()).toMatchObject({
      seat: 1,
      stageWaitMs: 0,
    });

    await api(gv, 'POST', `/games/${game.id}/rounds/current/reveal`);
    expect((await state.until((v) => v.round?.phase === 'revealed')).stageWaitMs).toBe(0);

    await api(gv, 'POST', `/games/${game.id}/rounds`);
    const screen = await connect(gv);
    await send(screen, LIVE_SEND.join, { gameId: game.id, as: 'stage' });
    await api(gv, 'POST', `/games/${game.id}/rounds/current/reveal`);
    const withStage = await state.until((v) => v.round?.phase === 'revealed' && v.stageWaitMs > 0);
    expect(withStage.stageWaitMs).toBe(2000); // sương mù bật: 1100 ms sương tan + 900 ms hồi hộp
  });
});
