#!/usr/bin/env node
// Đo tải Ván chơi (ADR-0014, docs/plan/van-choi-tai-lop-thiet-ke.md mục 8.5). Không chạy trong CI. Cần: `pnpm build`, pod dev-exam.
//   pnpm --filter @exam/api load:game                 (mặc định 300 Người chơi, 5 vòng 10 giây)
//   LOAD_PLAYERS=50 LOAD_ROUNDS=2 pnpm --filter @exam/api load:game
//   LOAD_EXPLANATION_CHARS=0 ...                      (không kèm Lời giải; mặc định mỗi Câu có Lời giải 4.000 ký tự)
// Mỗi Người chơi: đăng nhập, vào ván bằng Mã ván, nối Socket.IO, mỗi vòng chạm 3–5 Phương án rồi Chốt (một phần để hết giờ
// cho server Chốt thay). Người ra đề nghe Bảng điều khiển qua socket, chờ job đóng vòng đúng hạn rồi Hé lộ.
// Tạo cơ sở dữ liệu tạm `exam_load_game_tmp`, chạy api và worker đã build ở cổng 3111, đo rồi xóa. Thoát mã 1 nếu vượt ngưỡng.
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Client } = require('pg');
const { Redis } = require('ioredis');
const { io } = require('socket.io-client');
const { runMigrations } = require('../dist/db/run-migrations.js');
const { readProc, summarize } = require('./proc-usage.cjs');
const { hashPassword } = require('../dist/modules/identity/password/password-hasher.js');

const N = Number(process.env.LOAD_PLAYERS ?? 300);
const ROUNDS = Number(process.env.LOAD_ROUNDS ?? 5);
const ROUND_SECONDS = Number(process.env.LOAD_ROUND_SECONDS ?? 10);
/** Tỉ lệ Người chơi tự Chốt; còn lại để hết giờ, server Chốt thay Lựa chọn tạm. */
const COMMIT_RATIO = 0.8;
/** Độ dài Lời giải của mỗi Câu (ký tự); mặc định là mức tối đa (EXPLANATION_MAX_CHARS) để đo tin Hé lộ nặng nhất. 0 = không có Lời giải. */
const EXPLANATION_CHARS = Number(process.env.LOAD_EXPLANATION_CHARS ?? 4000);
const POOL_MAX = process.env.LOAD_DB_POOL_MAX ?? '10';
const DB = 'exam_load_game_tmp';
const BASE = process.env.LOAD_PG_BASE ?? 'postgres://exam:exam@127.0.0.1:5434';
const REDIS = process.env.LOAD_REDIS_URL ?? 'redis://127.0.0.1:6381/12';
const PORT = 3111;
const ORIGIN = 'http://localhost:4173';
const PASSWORD = 'MatKhau-Thu-123';
// Ngân sách mục 8.5 (p95, mili giây). `closed`: từ `deadline` tới khi điện thoại nhận tin hết giờ (job hẹn giờ ở worker).
const LIMITS = { leanToHost: 300, commit: 300, reveal: 1000, opened: 1000, closed: 1000, lean: 300 };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pct = (list, p) => {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : Number.NaN;
};
/** `closed` theo từng vòng, để thấy vòng nào trễ (chẩn đoán đóng Vòng chậm). */
const closedByRound = new Map();
/** Kích thước lớn nhất của tin Hé lộ tới một điện thoại (byte). */
const revealBytes = { max: 0 };
/** Độ lệch giữa giờ treo tường và đồng hồ đơn điệu từ lúc script bắt đầu. WSL2/Hyper-V có thể nhảy giờ treo tường tới ~1 s. */
const clockOrigin = { wall: Date.now(), mono: performance.now() };
const wallSkew = () => Date.now() - clockOrigin.wall - (performance.now() - clockOrigin.mono);
const samples = { login: [], join: [], connect: [], lean: [], leanToHost: [], commit: [], opened: [], closed: [], reveal: [] };
const errors = [];
const children = [];
const resource = [];
const loopLag = require('node:perf_hooks').monitorEventLoopDelay({ resolution: 10 });
loopLag.enable();
/** Lần chạm đang chờ Bảng điều khiển thấy: mốc gửi và mốc xác nhận. */
const pendingLeans = [];
const host = { messages: 0, bytes: 0, maxBytes: 0 };
let shared;

class Client_ {
  constructor() {
    this.cookies = new Map();
  }
  get cookie() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }
  async call(label, method, url, body) {
    const started = performance.now();
    const headers = { origin: ORIGIN };
    if (body) headers['content-type'] = 'application/json';
    if (this.cookies.size) headers.cookie = this.cookie;
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/api${url}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
      for (const line of res.headers.getSetCookie?.() ?? []) {
        const [pair] = line.split(';');
        const [k, ...v] = pair.split('=');
        this.cookies.set(k, v.join('='));
      }
      const text = await res.text();
      if (res.ok) samples[label]?.push(performance.now() - started);
      else errors.push(`${label} ${res.status} ${text.slice(0, 120)}`);
      return res.ok ? (text ? JSON.parse(text) : {}) : null;
    } catch (error) {
      errors.push(`${label} ${error.cause?.code ?? error.message}`);
      return null;
    }
  }
  socket() {
    const started = performance.now();
    const socket = io(`http://127.0.0.1:${PORT}`, {
      path: '/ws',
      transports: ['websocket'],
      extraHeaders: { cookie: this.cookie, origin: ORIGIN },
      reconnection: false,
    });
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        errors.push('socket không nối được sau 15 giây');
        resolve(socket);
      }, 15_000);
      socket.once('connect', () => {
        clearTimeout(timer);
        samples.connect.push(performance.now() - started);
        resolve(socket);
      });
    });
  }
}

/** Mốc theo vòng, do Người ra đề đặt: lúc bấm mở vòng và lúc bấm Hé lộ (performance.now), `deadlineEpoch` (giờ treo tường). */
const marks = new Map();
const markOf = (ordinal) => {
  if (!marks.has(ordinal)) marks.set(ordinal, {});
  return marks.get(ordinal);
};

async function player(i, gameCode) {
  const c = new Client_();
  await sleep(Math.random() * 5000);
  if (!(await c.call('login', 'POST', '/auth/login', { identifier: `sv${i}`, password: PASSWORD }))) return null;
  const joined = await c.call('join', 'POST', '/play/join', { code: gameCode });
  if (!joined) return null;
  const socket = await c.socket();
  const ack = await socket.timeout(5000).emitWithAck(shared.LIVE_SEND.join, { gameId: joined.gameId, as: 'player' }).catch(() => null);
  if (!ack?.ok) errors.push(`vào phòng Người chơi: ${JSON.stringify(ack)}`);
  const seen = new Set();
  let ended = false;
  const done = new Promise((resolve) => {
    socket.on(shared.LIVE_EVENT.state, (state) => {
      const at = performance.now();
      const round = state.round;
      if (state.status === 'ended') {
        ended = true;
        resolve();
        return;
      }
      if (!round) return;
      const key = `${round.ordinal}:${round.phase}`;
      if (seen.has(key)) return; // +10 giây hay tin lặp: chỉ đo lần đầu của mỗi pha
      seen.add(key);
      const mark = markOf(round.ordinal);
      if (round.phase === 'thinking' && mark.opened) {
        samples.opened.push(at - mark.opened);
        void playRound(socket, joined.gameId, round, i);
      }
      if (round.phase === 'closed' && mark.deadlineEpoch) {
        // Cả hai đầu theo giờ treo tường: `deadline` do server đặt và tin tới điện thoại. Không quy qua `performance.now`
        // (xem `wallSkew`: đồng hồ treo tường nhảy giữa vòng sẽ cộng sai cho cả phòng).
        const late = Math.max(0, Date.now() - mark.deadlineEpoch);
        samples.closed.push(late);
        (closedByRound.get(round.ordinal) ?? closedByRound.set(round.ordinal, []).get(round.ordinal)).push(late);
      }
      if (round.phase === 'revealed' && mark.revealed) {
        samples.reveal.push(at - mark.revealed);
        if (!round.result) errors.push('tin Hé lộ không có kết quả');
        else if (EXPLANATION_CHARS > 0 && !round.result.explanation) errors.push('tin Hé lộ thiếu Lời giải');
        revealBytes.max = Math.max(revealBytes.max, Buffer.byteLength(JSON.stringify(state)));
      }
      if (round.phase !== 'revealed' && JSON.stringify(state).includes('"key"')) errors.push('LỘ ĐÁP ÁN trước Hé lộ');
    });
  });
  return { socket, done, isEnded: () => ended };
}

/** Một vòng của Người chơi: chạm 3–5 lần cách nhau 0,3–1,5 giây, rồi Chốt (80%) hoặc để hết giờ. */
async function playRound(socket, gameId, round, i) {
  const options = round.question.options.map((o) => o.id);
  const taps = 3 + Math.floor(Math.random() * 3);
  let option = options[0];
  for (let k = 0; k < taps; k++) {
    await sleep(300 + Math.random() * 1200);
    option = options[Math.floor(Math.random() * options.length)];
    const sent = performance.now();
    const ack = await socket.timeout(5000).emitWithAck(shared.LIVE_SEND.lean, { gameId, round: round.ordinal, option }).catch(() => null);
    const acked = performance.now();
    if (ack?.ok) {
      samples.lean.push(acked - sent);
      pendingLeans.push({ sent, acked });
    } else if (ack?.reason !== 'ROUND_CLOSED') errors.push(`chạm: ${JSON.stringify(ack)}`);
  }
  if ((i * 7 + round.ordinal) % 10 >= COMMIT_RATIO * 10) return;
  const sent = performance.now();
  const ack = await socket.timeout(5000).emitWithAck(shared.LIVE_SEND.commit, { gameId, round: round.ordinal, option }).catch(() => null);
  if (ack?.ok) samples.commit.push(performance.now() - sent);
  else if (ack?.reason !== 'ROUND_CLOSED') errors.push(`Chốt: ${JSON.stringify(ack)}`);
}

async function main() {
  shared = await import('@exam/shared');
  const { textDoc } = shared;
  const admin = new Client({ connectionString: `${BASE}/postgres` });
  await admin.connect();
  await admin.query(`drop database if exists ${DB} with (force)`);
  await admin.query(`create database ${DB}`);
  await admin.end();
  await runMigrations(`${BASE}/${DB}`, path.resolve(__dirname, '../drizzle'));

  const db = new Client({ connectionString: `${BASE}/${DB}` });
  await db.connect();
  const hash = await hashPassword(PASSWORD);
  const makeUser = async (username, code, tag) => {
    const { rows } = await db.query(
      `insert into users (id, username, full_name, password_hash, is_admin, must_change_password, code, class_label)
       values (gen_random_uuid(), $1, $2, $3, false, false, $4, 'K65') returning id`,
      [username, `Người ${username}`, hash, code],
    );
    await db.query(`insert into user_role_tags (user_id, tag) values ($1, $2)`, [rows[0].id, tag]);
  };
  await makeUser('gv-game', null, 'examiner');
  for (let i = 0; i < N; i++) await makeUser(`sv${i}`, `SV${String(i).padStart(4, '0')}`, 'candidate');
  await db.end();
  const redis = new Redis(REDIS);
  await redis.flushdb();
  await redis.quit();

  const env = {
    ...process.env,
    NODE_ENV: 'production',
    LOG_LEVEL: 'warn',
    DATABASE_URL: `${BASE}/${DB}`,
    REDIS_URL: REDIS,
    APP_ORIGINS: ORIGIN,
    LOGIN_MAX_PER_IP: '1000000',
    DB_POOL_MAX: POOL_MAX,
    MEDIA_DIR: '/tmp/exam-load-media',
  };
  const cwd = path.resolve(__dirname, '..');
  children.push(spawn('node', ['dist/main.js'], { cwd, env: { ...env, PORT: String(PORT) }, stdio: ['ignore', 'inherit', 'inherit'] }));
  // Worker thật: job hẹn giờ đóng vòng chạy ở đây, như production.
  children.push(spawn('node', ['dist/worker/main.js'], { cwd, env, stdio: ['ignore', 'inherit', 'inherit'] }));
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok) break;
    } catch {}
    await sleep(500);
  }

  // Người ra đề: Bộ đề ROUNDS Câu chọn một (Đáp án đúng 'a'), Phát hành, tạo Ván chơi.
  const teacher = new Client_();
  const ok = async (label, ...args) => {
    const result = await teacher.call(label, ...args);
    if (!result) throw new Error(`Dựng dữ liệu thất bại: ${errors.at(-1)}`);
    return result;
  };
  await ok('setup', 'POST', '/auth/login', { identifier: 'gv-game', password: PASSWORD });
  const topic = await ok('setup', 'POST', '/topics', { name: 'Ván chơi' });
  const options = ['a', 'b', 'c', 'd'].map((id) => ({ id, content: textDoc(`Phương án ${id}`) }));
  const items = [];
  for (let k = 0; k < ROUNDS; k++) {
    const q = await ok('setup', 'POST', '/questions', {
      type: 'single_choice',
      topicId: topic.id,
      stem: textDoc(`Câu ${k + 1}`),
      defaultPoints: 1,
      tags: [],
      payload: {
        options,
        key: ['a'],
        shuffleOptions: false,
        ...(EXPLANATION_CHARS > 0 ? { explanation: textDoc('Lời giải. '.repeat(Math.ceil(EXPLANATION_CHARS / 10)).slice(0, EXPLANATION_CHARS)) } : {}),
      },
    });
    items.push({ questionId: q.id, points: 1 });
  }
  const exam = await ok('setup', 'POST', '/exams', { title: 'Đề Ván chơi' });
  const saved = await ok('setup', 'PUT', `/exams/${exam.id}`, {
    title: 'Đề Ván chơi',
    instructions: textDoc(''),
    version: exam.version,
    sections: [{ id: exam.sections[0].id, title: null, instructions: textDoc(''), items }],
  });
  await ok('setup', 'POST', `/exams/${exam.id}/publish`, { version: saved.version });
  const game = await ok('setup', 'POST', '/games', { examId: exam.id, roundSeconds: ROUND_SECONDS });

  const hostSocket = await teacher.socket();
  const hostAck = await hostSocket.timeout(5000).emitWithAck(shared.LIVE_SEND.join, { gameId: game.id, as: 'host' });
  if (!hostAck?.ok) throw new Error(`Người ra đề không vào được phòng: ${JSON.stringify(hostAck)}`);
  let lastHost = null;
  hostSocket.on(shared.LIVE_EVENT.host, (view) => {
    const at = performance.now();
    const bytes = Buffer.byteLength(JSON.stringify(view));
    host.messages++;
    host.bytes += bytes;
    host.maxBytes = Math.max(host.maxBytes, bytes);
    lastHost = view;
    // Tin này dựng sau mọi lần chạm đã được xác nhận trước lúc nhận (xấp xỉ: tin đang trên đường có thể dựng sớm hơn chút).
    for (let k = pendingLeans.length - 1; k >= 0; k--) {
      if (pendingLeans[k].acked <= at) {
        samples.leanToHost.push(at - pendingLeans[k].sent);
        pendingLeans.splice(k, 1);
      }
    }
  });

  console.log(`Bắt đầu: ${N} Người chơi, ${ROUNDS} vòng ${ROUND_SECONDS} giây, DB_POOL_MAX=${POOL_MAX}`);
  const sample = () => ({
    ...children.map((c) => readProc(c.pid)).reduce((a, b) => ({ cpuSeconds: a.cpuSeconds + b.cpuSeconds, rss: a.rss + b.rss })),
    atMs: performance.now(),
  });
  resource.push(sample());
  const timer = setInterval(() => resource.push(sample()), 1000);
  const players = (await Promise.all(Array.from({ length: N }, (_, i) => player(i, game.code)))).filter(Boolean);
  console.log(`${players.length}/${N} Người chơi đã vào ván`);
  for (const key of ['login', 'join', 'connect']) console.log(row(key));
  for (const key of ['login', 'join', 'connect']) samples[key].length = 0;
  host.messages = 0;
  host.bytes = 0;
  const playStarted = performance.now();

  for (let ordinal = 1; ordinal <= ROUNDS; ordinal++) {
    const mark = markOf(ordinal);
    mark.opened = performance.now();
    const opened = await teacher.call('setup', 'POST', `/games/${game.id}/rounds`);
    if (!opened) break;
    // `deadline` của server là mốc giờ treo tường; cùng máy nên đồng hồ của script và server trùng nhau.
    mark.deadlineEpoch = Date.parse(opened.round.deadline);
    // Chờ job hẹn giờ đóng vòng (không Hé lộ sớm, để đo được tin hết giờ).
    const until = performance.now() + ROUND_SECONDS * 1000 + 5000;
    while (lastHost?.round?.ordinal !== ordinal || lastHost.round.phase === 'thinking') {
      if (performance.now() > until) {
        errors.push(`vòng ${ordinal}: không thấy đóng vòng trong 5 giây sau hạn`);
        break;
      }
      await sleep(20);
    }
    const committed = lastHost?.round?.committed ?? 0;
    mark.revealed = performance.now();
    await teacher.call('setup', 'POST', `/games/${game.id}/rounds/current/reveal`);
    console.log(`Vòng ${ordinal}: ${committed}/${players.length} đã Chốt (gồm Chốt thay)`);
    await sleep(2000);
  }
  const playSeconds = (performance.now() - playStarted) / 1000;
  await teacher.call('setup', 'POST', `/games/${game.id}/end`);
  await Promise.race([Promise.all(players.map((p) => p.done)), sleep(5000)]);
  const notEnded = players.filter((p) => !p.isEnded()).length;
  if (notEnded) errors.push(`${notEnded} Người chơi không nhận tin Kết thúc ván`);
  for (const p of players) p.socket.disconnect();
  hostSocket.disconnect();
  clearInterval(timer);

  console.log(`\nĐộ trễ vòng lặp của chính script đo: p99 ${(loopLag.percentile(99) / 1e6).toFixed(0)} ms, tối đa ${(loopLag.max / 1e6).toFixed(0)} ms (cao thì số đo bị phóng đại)`);
  console.log(Object.keys(samples).filter((k) => samples[k].length).map(row).join('\n'));
  for (const [ordinal, list] of [...closedByRound].sort((a, b) => a[0] - b[0])) {
    console.log(`  đóng vòng ${ordinal}: ${list.length} tin  p50=${pct(list, 0.5).toFixed(0)}ms  p95=${pct(list, 0.95).toFixed(0)}ms  max=${Math.max(...list).toFixed(0)}ms`);
  }
  const skew = wallSkew();
  if (Math.abs(skew) > 50) {
    console.log(`CẢNH BÁO: giờ treo tường của máy lệch ${skew.toFixed(0)} ms so với đồng hồ đơn điệu trong lúc đo (đồng hồ máy nhảy giờ; vòng nào bị nhảy sẽ dài hoặc ngắn hơn thế).`);
  }
  console.log(`Tin Hé lộ tới một điện thoại: lớn nhất ${(revealBytes.max / 1024).toFixed(1)} KB (Lời giải ${EXPLANATION_CHARS} ký tự)`);
  console.log(`Bảng điều khiển: ${(host.messages / playSeconds).toFixed(1)} tin/giây, trung bình ${(host.bytes / Math.max(1, host.messages) / 1024).toFixed(1)} KB, lớn nhất ${(host.maxBytes / 1024).toFixed(1)} KB, ${(host.bytes / playSeconds / 1024).toFixed(0)} KB/giây`);
  const usage = summarize(resource);
  console.log(`api + worker: CPU trung bình ${usage.averagePct.toFixed(0)}% / đỉnh ${usage.peakPct.toFixed(0)}% của 1 lõi, RAM đỉnh ${(usage.peakRss / 1048576).toFixed(0)} MB`);
  console.log(`Lỗi: ${errors.length}${errors.length ? '\n  ' + [...new Set(errors)].slice(0, 8).join('\n  ') : ''}`);

  const failures = [];
  if (errors.length) failures.push(`có ${errors.length} lỗi`);
  for (const [name, limit] of Object.entries(LIMITS)) {
    const p95 = pct(samples[name], 0.95);
    if (!(p95 < limit)) failures.push(`${name} p95 ${p95.toFixed(0)}ms ≥ ${limit}ms`);
  }
  console.log(failures.length ? `\nKHÔNG ĐẠT: ${failures.join('; ')}` : '\nĐẠT: 0 lỗi, mọi p95 dưới ngưỡng mục 8.5');
  return failures.length ? 1 : 0;
}

function row(name) {
  const list = samples[name];
  return `${name.padEnd(10)} ${String(list.length).padStart(6)} lần  p50=${pct(list, 0.5).toFixed(0)}ms  p95=${pct(list, 0.95).toFixed(0)}ms  p99=${pct(list, 0.99).toFixed(0)}ms  max=${Math.max(...list, 0).toFixed(0)}ms`;
}

main()
  .then(async (code) => {
    for (const c of children) c.kill('SIGTERM');
    await sleep(1500);
    const admin = new Client({ connectionString: `${BASE}/postgres` });
    await admin.connect();
    await admin.query(`drop database if exists ${DB} with (force)`);
    await admin.end();
    process.exit(code);
  })
  .catch(async (error) => {
    console.error(error);
    for (const c of children) c.kill('SIGTERM');
    process.exit(2);
  });
