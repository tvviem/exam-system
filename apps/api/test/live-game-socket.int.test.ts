import {
  LIVE_EVENT,
  LIVE_HOST_COALESCE_MS,
  LIVE_SEND,
  type LiveAck,
  type LiveCommitAck,
  REALTIME_PATH,
  textDoc,
} from '@exam/shared';
import { io, type Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, ORIGIN, type TestApp } from './support/app';
import { sql } from './support/db';
import { publishedExam } from './support/exams';
import { seconds } from './support/fake-clock';
import { call, login } from './support/http';
import { resetState } from './support/reset';
import { DEFAULT_PASSWORD, seedUser } from './support/users';

// Ván chơi G1b (docs/plan/van-choi-g1.md mục 5, seam 3; ADR-0014): kênh Socket.IO thật. Lựa chọn tạm tới Bảng điều khiển
// trong nhịp gộp, tới sau hạn bị từ chối ngay; Chốt xác nhận sau khi ghi; tin đổi pha tới từng Người chơi, tin Hé lộ chỉ mang
// đáp án của vòng đó.

let t: TestApp;
let gv: string;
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
  examId = (await publishedExam(t, gv)).id; // 2 Câu chọn một, Đáp án đúng `o2`
});

const api = (cookie: string, method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown) =>
  call(t.app, method, `/api${path}`, { cookie, body });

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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const send = <T>(socket: Socket, event: string, payload: unknown) =>
  socket.timeout(2000).emitWithAck(event, payload) as Promise<T>;

/** Ghi lại mọi tin của một sự kiện để test đợi tin thỏa điều kiện. */
function inbox<T>(socket: Socket, event: string) {
  const got: { at: number; body: T }[] = [];
  socket.on(event, (body: T) => got.push({ at: performance.now(), body }));
  return {
    got,
    async until(match: (body: T) => boolean, within = 1500) {
      const started = performance.now();
      for (;;) {
        const hit = got.find((m) => match(m.body));
        if (hit) return { body: hit.body, ms: hit.at - started };
        if (performance.now() - started > within)
          throw new Error(`Không nhận được ${event} hợp lệ`);
        await new Promise((r) => setTimeout(r, 10));
      }
    },
  };
}

interface HostView {
  round: {
    ordinal: number;
    phase: string;
    counts: Record<string, number>;
    committed: number;
  } | null;
}

/** Ván có Người ra đề và An đã vào phòng của mình qua socket, vòng 1 đang mở. */
async function playing() {
  const game = (await api(gv, 'POST', '/games', { examId, roundSeconds: 20 })).json() as {
    id: string;
    code: string;
  };
  for (const cookie of [an, binh]) await api(cookie, 'POST', '/play/join', { code: game.code });
  const host = await connect(gv);
  expect(await send<LiveAck>(host, LIVE_SEND.join, { gameId: game.id, as: 'host' })).toEqual({
    ok: true,
  });
  const player = await connect(an);
  expect(await send<LiveAck>(player, LIVE_SEND.join, { gameId: game.id, as: 'player' })).toEqual({
    ok: true,
  });
  expect((await api(gv, 'POST', `/games/${game.id}/rounds`)).statusCode).toBe(200);
  return { gameId: game.id, host, player };
}

describe('Lựa chọn tạm qua socket', () => {
  it('tới Bảng điều khiển trong nhịp gộp, dưới 300 ms', async () => {
    const { gameId, host, player } = await playing();
    const hostInbox = inbox<HostView>(host, LIVE_EVENT.host);
    expect(await send<LiveAck>(player, LIVE_SEND.lean, { gameId, round: 1, option: 'o3' })).toEqual(
      {
        ok: true,
      },
    );
    const { body, ms } = await hostInbox.until((v) => v.round?.counts.o3 === 1);
    expect(body.round).toMatchObject({ ordinal: 1, phase: 'thinking', committed: 0 });
    expect(ms).toBeLessThan(300);
  });
});

interface PlayerView {
  status: string;
  score: number;
  round: {
    ordinal: number;
    phase: string;
    deadline: string;
    me: { lean: string | null; committed: string | null; auto: boolean };
    result?: { key: string; correct: boolean; points: number };
  } | null;
}

describe('tin đổi pha tới từng Người chơi', () => {
  it('mở vòng và +10 giây: có hạn mới, không có đáp án', async () => {
    const { gameId, player } = await playing();
    const states = inbox<PlayerView>(player, LIVE_EVENT.state);
    expect((await api(gv, 'POST', `/games/${gameId}/rounds/current/extend`)).statusCode).toBe(200);
    const { body, ms } = await states.until(
      (s) => s.round?.deadline === '2026-12-15T01:00:30.000Z',
    );
    expect(body.round).toMatchObject({ ordinal: 1, phase: 'thinking' });
    expect(body.round).not.toHaveProperty('result');
    expect(JSON.stringify(body)).not.toContain('"key"');
    expect(ms).toBeLessThan(300);
  });

  it('hết giờ: job hẹn giờ đóng vòng, Chốt thay Lựa chọn tạm và báo ngay, chưa có đáp án', async () => {
    const { gameId, host, player } = await playing();
    const hostInbox = inbox<HostView>(host, LIVE_EVENT.host);
    const states = inbox<PlayerView>(player, LIVE_EVENT.state);
    await send<LiveAck>(player, LIVE_SEND.lean, { gameId, round: 1, option: 'o3' });
    await hostInbox.until((v) => v.round?.counts.o3 === 1);
    await sleep(LIVE_HOST_COALESCE_MS + 50); // nhịp gộp xong, không còn lần đọc nào đóng vòng thay job
    t.clock.advance(seconds(20));
    await sleep(200);
    expect(states.got.some((m) => m.body.round?.phase === 'closed')).toBe(false);
    await t.queue.drain();
    const { body } = await states.until((s) => s.round?.phase === 'closed');
    expect(body.round?.me).toEqual({ lean: null, committed: 'o3', auto: true });
    expect(JSON.stringify(body)).not.toContain('"key"');
  });
});

describe('hẹn giờ đóng vòng theo hạn mới nhất', () => {
  it('+10 giây: job của hạn cũ không đóng vòng, vòng đóng đúng hạn mới', async () => {
    const { gameId, player } = await playing();
    const states = inbox<PlayerView>(player, LIVE_EVENT.state);
    t.clock.advance(seconds(15));
    await api(gv, 'POST', `/games/${gameId}/rounds/current/extend`);
    t.clock.advance(seconds(5)); // qua hạn cũ (20 giây), chưa tới hạn mới (30 giây)
    await t.queue.drain();
    await sleep(200);
    expect(states.got.some((m) => m.body.round?.phase === 'closed')).toBe(false);
    t.clock.advance(seconds(10));
    await t.queue.drain();
    await states.until((s) => s.round?.phase === 'closed');
  });
});

describe('Lựa chọn tạm và Chốt tới sau hạn', () => {
  it('Lựa chọn tạm tới sau hạn bị từ chối ngay, kể cả khi job đóng vòng chưa chạy', async () => {
    const { gameId, player } = await playing();
    t.clock.advance(seconds(20));
    expect(await send<LiveAck>(player, LIVE_SEND.lean, { gameId, round: 1, option: 'o1' })).toEqual(
      {
        ok: false,
        reason: 'ROUND_CLOSED',
      },
    );
  });

  it('Chốt có xác nhận sau khi ghi; gửi lại cùng Phương án vẫn được, khác Phương án bị từ chối; sau hạn bị từ chối', async () => {
    const { gameId, player } = await playing();
    const choice = { gameId, round: 1, option: 'o2' };
    const ack = await send<LiveCommitAck>(player, LIVE_SEND.commit, choice);
    expect(ack).toEqual({ ok: true, committed: 'o2', auto: false });
    // Đã ghi PostgreSQL khi xác nhận: REST thấy ngay.
    expect((await api(an, 'GET', `/play/${gameId}`)).json().round.me).toMatchObject({
      committed: 'o2',
    });
    expect(await send<LiveCommitAck>(player, LIVE_SEND.commit, choice)).toEqual(ack);
    expect(
      await send<LiveCommitAck>(player, LIVE_SEND.commit, { ...choice, option: 'o1' }),
    ).toEqual({
      ok: false,
      reason: 'ALREADY_COMMITTED',
    });
    const binhSocket = await connect(binh);
    t.clock.advance(seconds(20));
    expect(await send<LiveCommitAck>(binhSocket, LIVE_SEND.commit, choice)).toEqual({
      ok: false,
      reason: 'ROUND_CLOSED',
    });
  });

  it('thông điệp sai dạng bị từ chối, không làm hỏng kết nối', async () => {
    const { gameId, player } = await playing();
    for (const bad of [null, { gameId, round: 1 }, { gameId, round: 1, option: 'o1', x: 1 }]) {
      expect(await send<LiveAck>(player, LIVE_SEND.lean, bad)).toEqual({
        ok: false,
        reason: 'VALIDATION_FAILED',
      });
    }
    expect(await send<LiveAck>(player, LIVE_SEND.lean, { gameId, round: 1, option: 'o9' })).toEqual(
      {
        ok: false,
        reason: 'VALIDATION_FAILED',
      },
    );
    expect(await send<LiveAck>(player, LIVE_SEND.lean, { gameId, round: 1, option: 'o1' })).toEqual(
      {
        ok: true,
      },
    );
  });
});

describe('Hé lộ qua socket', () => {
  it('tin Hé lộ mang đáp án và điểm của vòng đó; vòng kế mở ra không mang gì của vòng trước', async () => {
    const { gameId, player } = await playing();
    const states = inbox<PlayerView>(player, LIVE_EVENT.state);
    await send<LiveCommitAck>(player, LIVE_SEND.commit, { gameId, round: 1, option: 'o2' });
    await api(gv, 'POST', `/games/${gameId}/rounds/current/reveal`);
    const { body: revealed } = await states.until((s) => s.round?.phase === 'revealed');
    expect(revealed.round?.result).toEqual({
      key: 'o2',
      explanation: textDoc('Lời giải kín: đạo hàm của x² là 2x'),
      correct: true,
      points: 1300,
      rank: { before: 1, now: 1, of: 2 },
    });
    expect(revealed.score).toBe(1300);

    await api(gv, 'POST', `/games/${gameId}/rounds`);
    const { body: next } = await states.until((s) => s.round?.ordinal === 2);
    expect(next.round).toMatchObject({ phase: 'thinking', me: { lean: null, committed: null } });
    expect(next.round).not.toHaveProperty('result');
    expect(JSON.stringify(next)).not.toContain('"key"');
  });

  it('Kết thúc ván báo tới Người chơi', async () => {
    const { gameId, player } = await playing();
    const states = inbox<PlayerView>(player, LIVE_EVENT.state);
    await api(gv, 'POST', `/games/${gameId}/end`);
    await states.until((s) => s.status === 'ended');
  });
});

describe('vào phòng chỉ khi có quyền', () => {
  it('Người chơi không vào được phòng Bảng điều khiển; người chưa vào ván không vào được phòng Người chơi', async () => {
    const { gameId, player } = await playing();
    expect(await send<LiveAck>(player, LIVE_SEND.join, { gameId, as: 'host' })).toEqual({
      ok: false,
      reason: 'NOT_FOUND',
    });
    await seedUser({
      username: 'cuong',
      code: 'SV003',
      fullName: 'Lê Cường',
      roleTags: ['candidate'],
    });
    const outsider = await connect(
      (await login(t.app, 'cuong', DEFAULT_PASSWORD)).cookie as string,
    );
    expect(await send<LiveAck>(outsider, LIVE_SEND.join, { gameId, as: 'player' })).toEqual({
      ok: false,
      reason: 'NOT_FOUND',
    });
    // Người ngoài không lén nhận tin của phòng, và không chạm hay Chốt được.
    const heard = inbox<PlayerView>(outsider, LIVE_EVENT.state);
    expect(
      await send<LiveAck>(outsider, LIVE_SEND.lean, { gameId, round: 1, option: 'o1' }),
    ).toEqual({
      ok: false,
      reason: 'NOT_FOUND',
    });
    await api(gv, 'POST', `/games/${gameId}/rounds/current/reveal`);
    await sleep(300);
    expect(heard.got).toEqual([]);
  });
});

describe('Mời ra qua socket (G6c)', () => {
  it('người bị mời nhận game.kicked, rời phòng Người chơi và không nhận tin đổi pha nữa; người còn lại vẫn nhận', async () => {
    const { gameId, player } = await playing();
    const stay = await connect(binh);
    expect(await send<LiveAck>(stay, LIVE_SEND.join, { gameId, as: 'player' })).toEqual({
      ok: true,
    });
    const kicked = inbox<{ gameId: string }>(player, LIVE_EVENT.kicked);
    const gone = inbox<PlayerView>(player, LIVE_EVENT.state);
    const kept = inbox<PlayerView>(stay, LIVE_EVENT.state);
    const anId = (await sql<{ id: string }>(`select id from users where username = 'an'`))[0]
      ?.id as string;

    expect((await api(gv, 'DELETE', `/games/${gameId}/players/${anId}`)).statusCode).toBe(200);
    expect((await kicked.until(() => true)).body).toEqual({ gameId });

    // Tin đổi pha kế tiếp (Hé lộ) tới người ở lại, không tới người bị mời.
    gone.got.length = 0;
    kept.got.length = 0;
    await api(gv, 'POST', `/games/${gameId}/rounds/current/reveal`);
    await kept.until((state) => state.round?.phase === 'revealed');
    await sleep(200);
    expect(gone.got).toEqual([]);
  });
});
