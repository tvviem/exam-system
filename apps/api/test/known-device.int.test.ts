import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LoginRateLimiter } from '../src/modules/identity/auth/login-rate-limiter';
import { configureHashGate } from '../src/modules/identity/password/hash-gate';
import { createTestApp, type TestApp } from './support/app';
import { sql } from './support/db';
import { minutes } from './support/fake-clock';
import { call, sessionCookieOf } from './support/http';
import { resetState } from './support/reset';
import { DEFAULT_PASSWORD, seedUser } from './support/users';

// Thiết bị quen (ADR-0010, Q536): trình duyệt đã đăng nhập đúng được đếm riêng, nên người khác gõ sai (từ bao nhiêu địa chỉ, kể cả
// cùng một địa chỉ Wi-Fi) không làm chủ tài khoản mất quyền đăng nhập trên máy đó.

let t: TestApp;
/** Cả trường ra Internet bằng một địa chỉ. */
const SCHOOL = '198.51.100.7';
const HOME = '198.51.100.99';
const DEVICE_COOKIE = 'exam_kd';
const DAY = minutes(24 * 60);

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.app.close();
});
beforeEach(async () => {
  await resetState();
  configureHashGate({ concurrency: 4, maxQueue: 400 });
});

interface Options {
  ip?: string;
  /** Giá trị cookie thiết bị quen mà trình duyệt gửi kèm. */
  device?: string;
  password?: string;
}

async function signIn(identifier: string, options: Options = {}, app = t) {
  const res = await call(app.app, 'POST', '/api/auth/login', {
    body: { identifier, password: options.password ?? DEFAULT_PASSWORD },
    ip: options.ip ?? SCHOOL,
    headers: options.device ? { cookie: `${DEVICE_COOKIE}=${options.device}` } : {},
  });
  const cookie = res.cookies.find((c) => c.name === DEVICE_COOKIE);
  return {
    status: res.statusCode,
    code: res.json().code as string | undefined,
    cookie,
    device: cookie?.value as string,
    session: sessionCookieOf(res),
  };
}
const wrong = (identifier: string, options: Options = {}) =>
  signIn(identifier, { ...options, password: 'sai-mat-khau-roi' });

/** Người ngoài làm cạn trần theo tên đăng nhập (200 lượt mỗi 10 phút) từ 20 địa chỉ. */
async function exhaustName(identifier: string, app = t) {
  const limiter = app.app.get(LoginRateLimiter);
  for (let ip = 1; ip <= 20; ip++) {
    for (let i = 0; i < 10; i++) await limiter.allow(`203.0.113.${ip}`, identifier);
  }
}

/** Một sinh viên đã đăng nhập đúng một lần trên điện thoại của mình. */
async function studentWithDevice(username = 'sv-an') {
  const user = await seedUser({ username, email: `${username}@example.edu.vn` });
  const first = await signIn(username);
  expect(first.status).toBe(200);
  return { ...user, username, device: first.device };
}

describe('ghi nhớ thiết bị', () => {
  it('K1: đăng nhập đúng thì trình duyệt nhận cookie thiết bị: ngẫu nhiên, HttpOnly, Secure, SameSite=Lax, 180 ngày', async () => {
    await seedUser({ username: 'sv-an' });
    const res = await signIn('sv-an');
    expect(res.cookie).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
      path: '/api',
      maxAge: 180 * 24 * 60 * 60,
    });
    expect(res.device).toMatch(/^[A-Za-z0-9_-]{43}$/);
    await seedUser({ username: 'sv-binh' });
    expect((await signIn('sv-binh')).device).not.toBe(res.device);
  });

  it('K2: đăng nhập lại trên cùng trình duyệt giữ nguyên mã thiết bị; hai người dùng chung máy đều được nhớ', async () => {
    const an = await studentWithDevice('sv-an');
    await seedUser({ username: 'sv-binh' });
    expect((await signIn('sv-an', { device: an.device })).device).toBe(an.device);
    expect((await signIn('sv-binh', { device: an.device })).device).toBe(an.device);
    await exhaustName('sv-an');
    await exhaustName('sv-binh');
    expect((await signIn('sv-an', { device: an.device })).status).toBe(200);
    expect((await signIn('sv-binh', { device: an.device })).status).toBe(200);
  });

  it('K3: gõ sai mật khẩu không cấp cookie thiết bị', async () => {
    await seedUser({ username: 'sv-an' });
    const res = await wrong('sv-an');
    expect(res.status).toBe(401);
    expect(res.cookie).toBeUndefined();
  });

  it('K4: Redis chỉ giữ bản băm của mã thiết bị', async () => {
    const an = await studentWithDevice();
    const { Redis } = await import('ioredis');
    const redis = new Redis(process.env.REDIS_URL as string);
    try {
      const keys = await redis.keys('auth:known:*');
      expect(keys).toHaveLength(1);
      const members = await redis.zrange(keys[0] as string, '0', '-1');
      expect(members).toHaveLength(1);
      expect(members[0]).not.toContain(an.device);
      expect(await redis.pttl(keys[0] as string)).toBeGreaterThan(0);
    } finally {
      await redis.quit();
    }
  });
});

describe('người khác gõ sai không khóa được chủ tài khoản trên thiết bị quen', () => {
  it('K5: người ngoài dùng 20 địa chỉ làm cạn lượt theo tên: máy lạ bị từ chối, máy quen vẫn vào được', async () => {
    const an = await studentWithDevice();
    await exhaustName('sv-an');
    expect((await signIn('sv-an', { ip: HOME })).code).toBe('RATE_LIMITED');
    expect((await signIn('sv-an', { device: an.device })).status).toBe(200);
    expect((await signIn('sv-an', { device: an.device, ip: HOME })).status).toBe(200);
  });

  it('K6: bạn cùng Wi-Fi gõ sai 5 lần: địa chỉ đó bị khóa với máy lạ, máy quen của chủ tài khoản vẫn vào được', async () => {
    const an = await studentWithDevice();
    for (let i = 0; i < 5; i++) await wrong('sv-an');
    expect((await signIn('sv-an')).code).toBe('LOGIN_TEMPORARILY_BLOCKED');
    expect((await signIn('sv-an', { device: an.device })).status).toBe(200);
    // Gõ tiếp tới khi cạn lượt theo địa chỉ: máy quen vẫn không bị ảnh hưởng.
    for (let i = 0; i < 10; i++) await wrong('sv-an');
    expect((await signIn('sv-an')).code).toBe('RATE_LIMITED');
    expect((await signIn('sv-an', { device: an.device })).status).toBe(200);
  });

  it('K7: đăng nhập bằng email cũng được nhận ra là cùng người trên thiết bị quen', async () => {
    const an = await studentWithDevice();
    await exhaustName('sv-an@example.edu.vn');
    expect((await signIn('sv-an@example.edu.vn', { device: an.device })).status).toBe(200);
  });

  it('K8: một địa chỉ vượt giới hạn chung (cả trường chung địa chỉ) vẫn để máy quen đăng nhập', async () => {
    const before = process.env.LOGIN_MAX_PER_IP;
    process.env.LOGIN_MAX_PER_IP = '3';
    const strict = await createTestApp();
    try {
      await seedUser({ username: 'sv-an' });
      const { device } = await signIn('sv-an', {}, strict);
      for (let i = 0; i < 5; i++) {
        await signIn(`ke-pha-${i}`, { password: 'x-x-x-x-x-x' }, strict);
      }
      expect((await signIn('sv-an', {}, strict)).code).toBe('RATE_LIMITED');
      expect((await signIn('sv-an', { device }, strict)).status).toBe(200);
    } finally {
      if (before === undefined) delete process.env.LOGIN_MAX_PER_IP;
      else process.env.LOGIN_MAX_PER_IP = before;
      await strict.app.close();
    }
  });
});

describe('thiết bị quen vẫn có giới hạn của riêng nó', () => {
  it('K9: 5 lần sai trên thiết bị quen khóa đúng thiết bị đó 15 phút, không khóa nơi khác', async () => {
    const an = await studentWithDevice();
    for (let i = 0; i < 5; i++) await wrong('sv-an', { device: an.device });
    expect((await signIn('sv-an', { device: an.device })).code).toBe('LOGIN_TEMPORARILY_BLOCKED');
    expect((await signIn('sv-an', { device: an.device, ip: HOME })).code).toBe(
      'LOGIN_TEMPORARILY_BLOCKED',
    );
    expect((await signIn('sv-an', { ip: HOME })).status).toBe(200);
    t.clock.advance(minutes(15));
    expect((await signIn('sv-an', { device: an.device })).status).toBe(200);
  });

  it('K10: tối đa 10 lần thử mỗi 10 phút trên một thiết bị quen, đổi địa chỉ không thêm lượt', async () => {
    const an = await studentWithDevice();
    for (let i = 0; i < 10; i++) {
      expect((await signIn('sv-an', { device: an.device, ip: `192.0.2.${i + 1}` })).status).toBe(
        200,
      );
    }
    expect((await signIn('sv-an', { device: an.device, ip: HOME })).code).toBe('RATE_LIMITED');
    t.clock.advance(minutes(10));
    expect((await signIn('sv-an', { device: an.device })).status).toBe(200);
  });

  it('K11: tài khoản Bị Khóa thì thiết bị quen cũng không vào được', async () => {
    const an = await studentWithDevice();
    await sql("update users set status = 'locked' where id = $1", [an.id]);
    expect((await signIn('sv-an', { device: an.device })).code).toBe('ACCOUNT_LOCKED');
  });
});

describe('không giả được thiết bị quen', () => {
  it('K12: cookie của người khác (đã đăng nhập tài khoản của họ) không giúp gì với tài khoản nạn nhân', async () => {
    await studentWithDevice('sv-an');
    const attacker = await studentWithDevice('ke-pha');
    await exhaustName('sv-an');
    expect((await signIn('sv-an', { device: attacker.device })).code).toBe('RATE_LIMITED');
  });

  it('K13: cookie bịa hoặc sai dạng bị coi là máy lạ, không gây lỗi', async () => {
    await studentWithDevice();
    await exhaustName('sv-an');
    for (const device of ['A'.repeat(43), 'ngan', '%%%', 'x'.repeat(5000)]) {
      expect((await signIn('sv-an', { device })).code, device.slice(0, 10)).toBe('RATE_LIMITED');
    }
  });

  it('K14: tên không tồn tại kèm cookie quen trả cùng lỗi như thường', async () => {
    const an = await studentWithDevice();
    expect((await wrong('khong-co-ai', { device: an.device })).code).toBe('INVALID_CREDENTIALS');
  });

  it('K15: mã bịa gửi kèm khi đăng nhập đúng không được giữ lại: server cấp mã mới', async () => {
    await seedUser({ username: 'sv-an' });
    const planted = 'B'.repeat(43);
    const res = await signIn('sv-an', { device: planted });
    expect(res.status).toBe(200);
    expect(res.device).not.toBe(planted);
  });
});

describe('quên thiết bị', () => {
  it('K16: sau 180 ngày không đăng nhập, thiết bị thành lạ; đăng nhập đều thì được gia hạn', async () => {
    const an = await studentWithDevice();
    t.clock.advance(179 * DAY);
    expect((await signIn('sv-an', { device: an.device })).status).toBe(200);
    t.clock.advance(179 * DAY);
    await exhaustName('sv-an');
    expect((await signIn('sv-an', { device: an.device })).status).toBe(200);
    t.clock.advance(181 * DAY);
    await exhaustName('sv-an');
    expect((await signIn('sv-an', { device: an.device })).code).toBe('RATE_LIMITED');
  });

  it('K17: mỗi người giữ tối đa 10 thiết bị, thiết bị lâu không dùng nhất bị bỏ trước', async () => {
    await seedUser({ username: 'sv-an' });
    const devices: string[] = [];
    for (let i = 0; i < 11; i++) {
      devices.push((await signIn('sv-an', { ip: `192.0.2.${i + 1}` })).device);
      t.clock.advance(minutes(1));
    }
    await exhaustName('sv-an');
    expect((await signIn('sv-an', { device: devices[0] })).code).toBe('RATE_LIMITED');
    expect((await signIn('sv-an', { device: devices[1] })).status).toBe(200);
    expect((await signIn('sv-an', { device: devices[10] })).status).toBe(200);
  });

  it('K18: đổi mật khẩu thì quên mọi thiết bị khác, giữ thiết bị đang dùng', async () => {
    const an = await studentWithDevice();
    const other = (await signIn('sv-an', { ip: HOME })).device;
    const here = await signIn('sv-an', { device: an.device });
    const changed = await call(t.app, 'POST', '/api/auth/change-password', {
      cookie: here.session,
      headers: { cookie: `exam_sid=${here.session}; ${DEVICE_COOKIE}=${an.device}` },
      body: { currentPassword: DEFAULT_PASSWORD, newPassword: 'hoa-sen-no-sang-moi-2026' },
    });
    expect(changed.statusCode, changed.body).toBe(200);
    await exhaustName('sv-an');
    const password = 'hoa-sen-no-sang-moi-2026';
    expect((await signIn('sv-an', { device: other, password })).code).toBe('RATE_LIMITED');
    expect((await signIn('sv-an', { device: an.device, password })).status).toBe(200);
  });

  it('K19: đặt lại mật khẩu bằng liên kết thì quên mọi thiết bị', async () => {
    await seedUser({ username: 'qt', isAdmin: true });
    const an = await studentWithDevice();
    const admin = await signIn('qt', { ip: HOME });
    const created = await call(t.app, 'POST', `/api/account-support/${an.id}/link`, {
      cookie: admin.session,
      body: { reason: 'Quên mật khẩu' },
    });
    expect(created.statusCode, created.body).toBe(201);
    const token = new URL(created.json().link).hash.slice(1);
    const password = 'hoa-sen-no-sang-moi-2026';
    const consumed = await call(t.app, 'POST', '/api/auth/links/consume', {
      body: { purpose: 'password_reset', token, newPassword: password },
    });
    expect(consumed.json().state, consumed.body).toBe('ok');
    await exhaustName('sv-an');
    expect((await signIn('sv-an', { device: an.device, password })).code).toBe('RATE_LIMITED');
  });
});
