import ExcelJS from 'exceljs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './support/app';
import { publishedExam } from './support/exams';
import { call, login } from './support/http';
import { resetState } from './support/reset';
import { DEFAULT_PASSWORD, seedUser } from './support/users';

// Ván chơi G3a (docs/plan/van-choi-g3-g4.md mục 3): tổng kết cho Người ra đề và cho từng Người chơi; đường đi của
// Lựa chọn tạm được ghi lúc đóng vòng. Đề có 2 Câu chọn một, Đáp án đúng luôn là `o2`.

let t: TestApp;
let gv: string;
let gv2: string;
let an: string;
let binh: string;
let khach: string;
let examId: string;

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.app.close();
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
  await seedUser({
    username: 'khach',
    code: 'SV003',
    fullName: 'Lê Văn Khách',
    roleTags: ['candidate'],
  });
  gv = (await login(t.app, 'gv1', DEFAULT_PASSWORD)).cookie as string;
  gv2 = (await login(t.app, 'gv2', DEFAULT_PASSWORD)).cookie as string;
  an = (await login(t.app, 'an', DEFAULT_PASSWORD)).cookie as string;
  binh = (await login(t.app, 'binh', DEFAULT_PASSWORD)).cookie as string;
  khach = (await login(t.app, 'khach', DEFAULT_PASSWORD)).cookie as string;
  examId = (await publishedExam(t, gv)).id;
});

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT';
const api = (cookie: string, method: Method, path: string, body?: unknown) =>
  call(t.app, method, `/api${path}`, { cookie, body });
const ms = (n: number) => t.clock.advance(n);

const lean = (cookie: string, id: string, round: number, option: string) =>
  api(cookie, 'PUT', `/play/${id}/lean`, { round, option });
const commit = (cookie: string, id: string, round: number, option: string) =>
  api(cookie, 'POST', `/play/${id}/commit`, { round, option });

/**
 * Vòng 1: An chạm o1 rồi o2, Chốt o2 sau 4 s (đúng, đổi ý). Bình chạm o2 (đúng) rồi Chốt o1 sau 9 s (đổi từ đúng sang sai).
 * Vòng 2: An Chốt o2 sau 5 s; Bình không làm gì (không Chốt).
 */
async function playOut() {
  const game = (await api(gv, 'POST', '/games', { examId, roundSeconds: 20 })).json();
  for (const cookie of [an, binh]) await api(cookie, 'POST', '/play/join', { code: game.code });

  await api(gv, 'POST', `/games/${game.id}/rounds`);
  await lean(an, game.id, 1, 'o1');
  await lean(binh, game.id, 1, 'o2');
  ms(1500);
  await lean(an, game.id, 1, 'o2');
  ms(2500);
  await commit(an, game.id, 1, 'o2');
  ms(5000);
  await lean(binh, game.id, 1, 'o1');
  await commit(binh, game.id, 1, 'o1');
  await api(gv, 'POST', `/games/${game.id}/rounds/current/reveal`);

  await api(gv, 'POST', `/games/${game.id}/rounds`);
  ms(5000);
  await commit(an, game.id, 2, 'o2');
  ms(20_000);
  await api(gv, 'POST', `/games/${game.id}/rounds/current/reveal`);
  return game as { id: string; code: string };
}

describe('Tổng kết của Người ra đề', () => {
  it('từng câu: tỷ lệ đúng, thời gian Chốt, đổi đúng→sai, phương án nhiễu; người cần kèm', async () => {
    const game = await playOut();
    const res = await api(gv, 'GET', `/games/${game.id}/summary`);
    expect(res.statusCode, res.body).toBe(200);
    const summary = res.json();
    expect(summary.rounds[0]).toMatchObject({
      ordinal: 1,
      committed: 2,
      correctRate: 0.5,
      flipsToWrong: 1,
      topDistractor: { optionId: 'o1', count: 1 },
      medianCommitMs: 6500, // 4000 (An) và 9000 (Bình)
    });
    // Vòng 2: Bình không Chốt nên chỉ An; An không Chốt thay.
    expect(summary.rounds[1]).toMatchObject({ ordinal: 2, committed: 1, correctRate: 1 });
    expect(summary.hardest).toBe(1);
    expect(summary.needHelp.map((p: { name: string }) => p.name)).toEqual(['Trần Thị Bình']);
    expect(summary.players.find((p: { name: string }) => p.name === 'Nguyễn Văn An')).toMatchObject(
      {
        correct: 2,
        answered: 2,
        titles: expect.arrayContaining(['dam-doi-y', 'ben-bi', 'tham-tu']),
      },
    );
  });

  it('chỉ tính các vòng đã Hé lộ: vòng đang mở không lộ đáp án hay số liệu', async () => {
    const game = (await api(gv, 'POST', '/games', { examId, roundSeconds: 20 })).json();
    await api(an, 'POST', '/play/join', { code: game.code });
    await api(gv, 'POST', `/games/${game.id}/rounds`);
    await commit(an, game.id, 1, 'o2');
    const summary = (await api(gv, 'GET', `/games/${game.id}/summary`)).json();
    expect(summary.rounds).toEqual([]);
    expect(summary.hardest).toBeNull();
  });

  it('chỉ chủ ván xem', async () => {
    const game = await playOut();
    expect((await api(gv2, 'GET', `/games/${game.id}/summary`)).statusCode).toBe(404);
    expect((await api(an, 'GET', `/games/${game.id}/summary`)).statusCode).toBe(403);
  });
});

describe('Tổng kết của Người chơi', () => {
  it('chưa kết thúc ván thì chưa có; kết thúc rồi thì chỉ phần của chính mình và số liệu cả lớp', async () => {
    const game = await playOut();
    const early = await api(an, 'GET', `/play/${game.id}/summary`);
    expect(early.statusCode).toBe(409);

    await api(gv, 'POST', `/games/${game.id}/end`);
    const res = await api(binh, 'GET', `/play/${game.id}/summary`);
    expect(res.statusCode, res.body).toBe(200);
    const mine = res.json();
    expect(mine.me).toMatchObject({
      name: 'Trần Thị Bình',
      correct: 0,
      answered: 1,
      rank: 2,
      players: 2,
    });
    expect(mine.me.titles.length).toBeGreaterThan(0);
    expect(mine.rounds).toEqual([
      expect.objectContaining({
        ordinal: 1,
        classRate: 0.5,
        mine: { option: 'o1', correct: false },
      }),
      expect.objectContaining({ ordinal: 2, classRate: 1, mine: null }),
    ]);
    // Ôn tập: các câu mình sai hoặc bỏ qua, kèm đáp án (đã Hé lộ trong ván nên được xem).
    expect(mine.review.map((r: { ordinal: number }) => r.ordinal)).toEqual([1, 2]);
    expect(mine.review[0]).toMatchObject({ answer: 'o2' });
    // Không có tên hay điểm của người khác.
    expect(res.body).not.toContain('Nguyễn Văn An');
  });

  it('người ngoài ván không xem được', async () => {
    const game = await playOut();
    await api(gv, 'POST', `/games/${game.id}/end`);
    expect((await api(khach, 'GET', `/play/${game.id}/summary`)).statusCode).toBe(404);
  });

  it('vòng chưa Hé lộ khi ván kết thúc không có trong tổng kết: không lộ đáp án hay nội dung câu', async () => {
    const game = (await api(gv, 'POST', '/games', { examId, roundSeconds: 20 })).json();
    await api(an, 'POST', '/play/join', { code: game.code });
    await api(gv, 'POST', `/games/${game.id}/rounds`);
    await commit(an, game.id, 1, 'o1');
    await api(gv, 'POST', `/games/${game.id}/rounds/current/reveal`);
    await api(gv, 'POST', `/games/${game.id}/rounds`);
    await commit(an, game.id, 2, 'o2');
    await api(gv, 'POST', `/games/${game.id}/end`);
    const res = await api(an, 'GET', `/play/${game.id}/summary`);
    const mine = res.json();
    expect(mine.rounds.map((r: { ordinal: number }) => r.ordinal)).toEqual([1]);
    expect(mine.review.map((r: { ordinal: number }) => r.ordinal)).toEqual([1]);
    expect(res.body).not.toContain('Câu 2');
  });
});

describe('Xuất Excel tổng kết', () => {
  async function sheets(id: string, cookie = gv) {
    const res = await api(cookie, 'GET', `/games/${id}/summary.xlsx`);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="[a-z0-9-]+\.xlsx"$/);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.rawPayload as unknown as ArrayBuffer);
    const rows = (name: string) => {
      const sheet = workbook.getWorksheet(name);
      expect(sheet, name).toBeDefined();
      const out: string[][] = [];
      sheet?.eachRow((row) => {
        out.push((row.values as unknown[]).slice(1).map((v) => String(v ?? '')));
      });
      return out;
    };
    return { workbook, rows };
  }

  it('Người chơi: điểm, số câu đúng, danh hiệu, đúng/sai từng câu; Từng câu: thống kê', async () => {
    const game = await playOut();
    const { rows } = await sheets(game.id);
    const people = rows('Người chơi');
    expect(people[0]).toEqual([
      'Họ và tên',
      'Điểm',
      'Đúng',
      'Đã Chốt',
      'Danh hiệu',
      'Câu 1',
      'Câu 2',
    ]);
    const an = people.find((r) => r[0] === 'Nguyễn Văn An');
    expect(an?.slice(2, 4)).toEqual(['2', '2']);
    expect(an?.[4]).toContain('Dám đổi ý');
    expect(an?.slice(5)).toEqual(['Đúng', 'Đúng']);
    const binh = people.find((r) => r[0] === 'Trần Thị Bình');
    expect(binh?.slice(5)).toEqual(['Sai', 'Chưa Chốt']);

    const perQuestion = rows('Từng câu');
    expect(perQuestion[0]?.slice(0, 3)).toEqual(['Câu', 'Nội dung', 'Đáp án']);
    expect(perQuestion[1]?.[0]).toBe('1');
    expect(perQuestion[1]?.join('|')).toContain('50');
  });

  it('chỉ chủ ván tải', async () => {
    const game = await playOut();
    expect((await api(gv2, 'GET', `/games/${game.id}/summary.xlsx`)).statusCode).toBe(404);
    expect((await api(an, 'GET', `/games/${game.id}/summary.xlsx`)).statusCode).toBe(403);
  });
});

describe('Phát lại một câu', () => {
  const replay = (id: string, ordinal: number, cookie = gv) =>
    api(cookie, 'GET', `/games/${id}/rounds/${ordinal}/replay`);

  it('trả đường đi theo vị trí chỗ ngồi và vị trí phương án; không có mã người dùng', async () => {
    const game = await playOut();
    const res = await replay(game.id, 1);
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({
      ordinal: 1,
      roundMs: 20_000,
      options: 3,
      key: 1,
      hasMoves: true,
      players: [
        { seat: 1, name: 'Nguyễn Văn An' },
        { seat: 2, name: 'Trần Thị Bình' },
      ],
    });
    const of = (seat: number) =>
      body.moves.filter((m: { seat: number }) => m.seat === seat) as {
        atMs: number;
        option: number;
      }[];
    expect(of(1).map((m) => m.option)).toEqual([0, 1]);
    expect((of(1)[1]?.atMs ?? 0) - (of(1)[0]?.atMs ?? 0)).toBe(1500);
    expect(of(2).map((m) => m.option)).toEqual([1, 0]);
    expect(body.commits).toEqual([
      { seat: 1, atMs: 4000, option: 1, correct: true, auto: false },
      { seat: 2, atMs: 9000, option: 0, correct: false, auto: false },
    ]);
    expect(res.body).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
  });

  it('vòng chưa Hé lộ hoặc không có thì 404; chỉ chủ ván xem', async () => {
    const game = await playOut();
    expect((await replay(game.id, 3)).statusCode).toBe(404);
    expect((await replay(game.id, 1, gv2)).statusCode).toBe(404);
    expect((await replay(game.id, 1, an)).statusCode).toBe(403);
  });
});
