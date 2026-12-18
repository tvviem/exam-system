import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { JOIN_ACCOUNT_LIMIT, JOIN_IP_LIMIT } from '../src/modules/live-game/join-rate-limiter';
import { createTestApp, type TestApp } from './support/app';
import { publishedExam } from './support/exams';
import { minutes, seconds } from './support/fake-clock';
import { call, login } from './support/http';
import { resetState } from './support/reset';
import { DEFAULT_PASSWORD, seedUser } from './support/users';

// Ván chơi G6b (docs/plan/van-choi-xoa-va-bao-ve-ma-van.md mục 3.2, Q636): giới hạn nhập sai Mã ván để tài khoản Người dự thi
// "ảo" không dò được mã ván của lớp khác. Đếm theo tài khoản và theo địa chỉ IP; khi đang bị khóa thì ngay cả mã ĐÚNG cũng bị
// từ chối bằng cùng một lỗi, để không thử mã qua trạng thái khóa.

let t: TestApp;
let gv: string;
let code: string;
let an: string;

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.app.close();
});

type Method = 'GET' | 'POST';
const api = (cookie: string, method: Method, path: string, body?: unknown, ip?: string) =>
  call(t.app, method, `/api${path}`, { cookie, body, ip });
const join = (cookie: string, joinCode: string, ip?: string) =>
  api(cookie, 'POST', '/play/join', { code: joinCode }, ip);

const WRONG = '000000';

beforeEach(async () => {
  await resetState();
  t.clock.set(new Date('2026-12-18T08:00:00+07:00'));
  await seedUser({ username: 'gv1', roleTags: ['examiner'] });
  await seedUser({
    username: 'an',
    code: 'SV001',
    fullName: 'Nguyễn Văn An',
    roleTags: ['candidate'],
  });
  gv = (await login(t.app, 'gv1', DEFAULT_PASSWORD)).cookie as string;
  an = (await login(t.app, 'an', DEFAULT_PASSWORD)).cookie as string;
  const examId = (await publishedExam(t, gv)).id;
  const game = await api(gv, 'POST', '/games', { examId, roundSeconds: 20 });
  expect(game.statusCode, game.body).toBe(201);
  code = game.json().code;
});

// Mỗi tài khoản đăng nhập từ một IP riêng (đăng nhập cũng có giới hạn theo IP); phiên không gắn với IP nên sau đó gọi từ IP nào cũng được.
let loginIp = 0;
async function candidate(username: string) {
  await seedUser({
    username,
    code: username.toUpperCase(),
    fullName: username,
    roleTags: ['candidate'],
  });
  loginIp += 1;
  return (
    await login(
      t.app,
      username,
      DEFAULT_PASSWORD,
      `10.20.${Math.floor(loginIp / 250)}.${(loginIp % 250) + 1}`,
    )
  ).cookie as string;
}

async function fail(cookie: string, times: number, ip?: string) {
  for (let i = 0; i < times; i++) {
    const res = await join(cookie, WRONG, ip);
    expect(res.statusCode, `lần sai ${i + 1}: ${res.body}`).toBe(404);
  }
}

describe('Giới hạn theo tài khoản', () => {
  it('nhập sai quá hạn mức trong một phút thì bị khóa, kể cả khi gõ đúng mã', async () => {
    await fail(an, JOIN_ACCOUNT_LIMIT.max);
    const blocked = await join(an, WRONG);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toMatchObject({ code: 'RATE_LIMITED' });
    expect(blocked.json().retryAfterMs).toBeGreaterThan(0);
    expect(blocked.json().retryAfterMs).toBeLessThanOrEqual(JOIN_ACCOUNT_LIMIT.lockMs);

    // Mã đúng trong lúc khóa: cùng lỗi, không cho biết mã đúng hay sai.
    const rightButBlocked = await join(an, code);
    expect(rightButBlocked.statusCode).toBe(429);
    expect(rightButBlocked.json()).toEqual(blocked.json());
  });

  it('hết thời gian khóa thì vào được bằng mã đúng', async () => {
    await fail(an, JOIN_ACCOUNT_LIMIT.max);
    expect((await join(an, code)).statusCode).toBe(429);
    t.clock.advance(JOIN_ACCOUNT_LIMIT.lockMs - seconds(1));
    expect((await join(an, code)).statusCode).toBe(429);
    t.clock.advance(seconds(2));
    const ok = await join(an, code);
    expect(ok.statusCode, ok.body).toBe(200);
  });

  it('nhập sai rải ra, mỗi lần cách nhau quá một phút, thì không bị khóa', async () => {
    for (let i = 0; i < JOIN_ACCOUNT_LIMIT.max + 3; i++) {
      expect((await join(an, WRONG)).statusCode).toBe(404);
      t.clock.advance(JOIN_ACCOUNT_LIMIT.windowMs + seconds(1));
    }
    expect((await join(an, code)).statusCode).toBe(200);
  });

  it('vào đúng KHÔNG xóa bộ đếm: xen một mã đúng đã biết giữa các lần sai không giúp dò tiếp mãi', async () => {
    await fail(an, JOIN_ACCOUNT_LIMIT.max - 1);
    expect((await join(an, code)).statusCode).toBe(200);
    expect((await join(an, WRONG)).statusCode).toBe(404); // lần sai thứ max trong cửa sổ
    expect((await join(an, code)).statusCode).toBe(429);
  });

  it('tài khoản khác không bị ảnh hưởng bởi khóa của một tài khoản', async () => {
    const binh = await candidate('binh');
    await fail(an, JOIN_ACCOUNT_LIMIT.max);
    expect((await join(an, code)).statusCode).toBe(429);
    expect((await join(binh, code)).statusCode).toBe(200);
  });

  it('mã sai định dạng (không phải 6 chữ số) bị từ chối 400 và không tính là lần dò', async () => {
    for (let i = 0; i < JOIN_ACCOUNT_LIMIT.max + 2; i++) {
      expect((await join(an, 'abc')).statusCode).toBe(400);
    }
    expect((await join(an, code)).statusCode).toBe(200);
  });
});

describe('Không lộ ván nào đang tồn tại', () => {
  it('mã của ván đã kết thúc và mã không có ván trả đúng cùng một phản hồi', async () => {
    const examId = (await api(gv, 'GET', '/games')).json().items[0].examId as string;
    const ended = (await api(gv, 'POST', '/games', { examId, roundSeconds: 20 })).json();
    await api(gv, 'POST', `/games/${ended.id}/end`);
    const endedRes = await join(an, ended.code);
    const noneRes = await join(an, WRONG === ended.code ? '111111' : WRONG);
    expect(endedRes.statusCode).toBe(404);
    expect(endedRes.json()).toEqual(noneRes.json());
  });

  it('nhập mã của ván đã kết thúc cũng tính là một lần sai', async () => {
    const examId = (await api(gv, 'GET', '/games')).json().items[0].examId as string;
    const ended = (await api(gv, 'POST', '/games', { examId, roundSeconds: 20 })).json();
    await api(gv, 'POST', `/games/${ended.id}/end`);
    for (let i = 0; i < JOIN_ACCOUNT_LIMIT.max; i++) {
      expect((await join(an, ended.code)).statusCode).toBe(404);
    }
    expect((await join(an, code)).statusCode).toBe(429);
  });
});

describe('Giới hạn theo địa chỉ IP (cả lớp dùng chung một Wi-Fi nên hạn mức cao)', () => {
  const ATTACKER = '203.0.113.50';
  const PER_ACCOUNT = JOIN_ACCOUNT_LIMIT.max - 1;

  it('nhiều tài khoản cùng một IP dò mã: tới hạn mức thì cả IP bị khóa, IP khác vẫn vào được', async () => {
    const accounts = Math.ceil(JOIN_IP_LIMIT.max / PER_ACCOUNT);
    for (let i = 0; i < accounts; i++) {
      const cookie = await candidate(`ao${i}`);
      await fail(cookie, Math.min(PER_ACCOUNT, JOIN_IP_LIMIT.max - i * PER_ACCOUNT), ATTACKER);
    }
    const fresh = await candidate('moi');
    const blocked = await join(fresh, code, ATTACKER);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toMatchObject({ code: 'RATE_LIMITED' });
    // Cùng tài khoản sạch nhưng từ IP khác thì vào được.
    expect((await join(fresh, code, '198.51.100.7')).statusCode).toBe(200);
  });

  it('một lớp dùng chung IP, mỗi người gõ nhầm vài lần, không bị khóa oan', async () => {
    for (let i = 0; i < 20; i++) {
      const cookie = await candidate(`sv${i}`);
      await fail(cookie, 2, ATTACKER);
    }
    const late = await candidate('muon');
    expect((await join(late, code, ATTACKER)).statusCode).toBe(200);
  });

  it('hết cửa sổ thời gian thì IP được dùng lại', async () => {
    const accounts = Math.ceil(JOIN_IP_LIMIT.max / PER_ACCOUNT);
    for (let i = 0; i < accounts; i++) {
      const cookie = await candidate(`ao${i}`);
      await fail(cookie, Math.min(PER_ACCOUNT, JOIN_IP_LIMIT.max - i * PER_ACCOUNT), ATTACKER);
    }
    const fresh = await candidate('moi');
    expect((await join(fresh, code, ATTACKER)).statusCode).toBe(429);
    t.clock.advance(JOIN_IP_LIMIT.lockMs + minutes(1));
    expect((await join(fresh, code, ATTACKER)).statusCode).toBe(200);
  });
});

describe('Chỉ Người dự thi đã đăng nhập mới dùng được', () => {
  it('chưa đăng nhập 401; Người ra đề 403; hai trường hợp đó không làm tăng bộ đếm', async () => {
    expect(
      (await call(t.app, 'POST', '/api/play/join', { body: { code: WRONG } })).statusCode,
    ).toBe(401);
    expect((await join(gv, WRONG)).statusCode).toBe(403);
    await fail(an, JOIN_ACCOUNT_LIMIT.max - 1);
    expect((await join(an, code)).statusCode).toBe(200);
  });
});
