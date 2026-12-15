import { textDoc } from '@exam/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { JobRegistry } from '../src/queue/job-queue';
import { createTestApp, type TestApp } from './support/app';
import { sql } from './support/db';
import { publishedExam } from './support/exams';
import { hours, minutes, seconds } from './support/fake-clock';
import { call, login, upload } from './support/http';
import { jpeg } from './support/images';
import { essay, singleChoice } from './support/question-bank';
import { resetState } from './support/reset';
import { DEFAULT_PASSWORD, seedUser } from './support/users';

// Ván chơi G1a (docs/plan/van-choi-g1.md): REST của module `live-game`. Server quyết `deadline` và điểm; Đáp án đúng chỉ tới
// Người chơi sau Hé lộ của đúng vòng đó (ADR-0013); Lựa chọn tạm hay Chốt tới sau hạn bị từ chối (ADR-0014).

let t: TestApp;
let gv: string;
let gv2: string;
let an: string;
let binh: string;
let examId: string;

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.app.close();
});

type Method = 'GET' | 'POST' | 'PUT';
const api = (cookie: string, method: Method, path: string, body?: unknown) =>
  call(t.app, method, `/api${path}`, { cookie, body });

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

async function createGame(body: Record<string, unknown> = {}) {
  const res = await api(gv, 'POST', '/games', { examId, roundSeconds: 20, ...body });
  expect(res.statusCode, res.body).toBe(201);
  return res.json() as { id: string; code: string; rounds: number; skipped: number };
}

async function join(cookie: string, code: string) {
  const res = await api(cookie, 'POST', '/play/join', { code });
  expect(res.statusCode, res.body).toBe(200);
  return res.json() as { gameId: string };
}

const startRound = (id: string) => api(gv, 'POST', `/games/${id}/rounds`);
const reveal = (id: string) => api(gv, 'POST', `/games/${id}/rounds/current/reveal`);
const lean = (cookie: string, id: string, round: number, option: string) =>
  api(cookie, 'PUT', `/play/${id}/lean`, { round, option });
const commit = (cookie: string, id: string, round: number, option: string) =>
  api(cookie, 'POST', `/play/${id}/commit`, { round, option });
const playState = (cookie: string, id: string) => api(cookie, 'GET', `/play/${id}`);
const hostState = (id: string) => api(gv, 'GET', `/games/${id}/host`);

describe('Tạo ván và vào ván', () => {
  it('Người ra đề tạo ván từ Bộ đề đã Phát hành của mình: có Mã ván 6 chữ số, ở sảnh', async () => {
    const game = await createGame();
    expect(game.code).toMatch(/^\d{6}$/);
    expect(game).toMatchObject({ rounds: 2, skipped: 0 });
    const host = (await hostState(game.id)).json();
    expect(host).toMatchObject({ status: 'lobby', code: game.code, players: [], round: null });
  });

  it('chỉ lấy Câu chọn một, báo số câu bị bỏ; không còn câu nào thì từ chối', async () => {
    const topic = (await api(gv, 'POST', '/topics', { name: 'Trộn loại' })).json();
    const ids: string[] = [];
    for (const q of [singleChoice(topic.id), essay(topic.id)]) {
      ids.push((await api(gv, 'POST', '/questions', q)).json().id);
    }
    const mixed = await buildExam(gv, 'Đề trộn', ids);
    expect((await api(gv, 'POST', '/games', { examId: mixed })).json()).toMatchObject({
      rounds: 1,
      skipped: 1,
    });

    const onlyEssay = await buildExam(gv, 'Đề tự luận', [ids[1] as string]);
    const res = await api(gv, 'POST', '/games', { examId: onlyEssay });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: 'INVALID_STATE', reason: 'NO_PLAYABLE_ITEMS' });
  });

  it('không tạo được ván từ Bộ đề của người khác hay Bộ đề chưa Phát hành', async () => {
    expect((await api(gv2, 'POST', '/games', { examId })).statusCode).toBe(404);
    const draft = (await api(gv, 'POST', '/exams', { title: 'Nháp' })).json();
    expect((await api(gv, 'POST', '/games', { examId: draft.id })).statusCode).toBe(409);
  });

  it('Người dự thi vào bằng Mã ván, Bảng điều khiển thấy tên; mã sai thì không vào được', async () => {
    const game = await createGame();
    expect((await join(an, game.code)).gameId).toBe(game.id);
    await join(an, game.code); // vào lại không tạo người chơi thứ hai
    expect((await hostState(game.id)).json().players).toEqual([
      expect.objectContaining({ name: 'Nguyễn Văn An' }),
    ]);
    expect((await api(binh, 'POST', '/play/join', { code: '000000' })).statusCode).toBe(404);
  });

  it('chỉ chủ ván điều khiển; chỉ Người chơi đã vào mới xem được ván', async () => {
    const game = await createGame();
    expect((await api(gv2, 'GET', `/games/${game.id}/host`)).statusCode).toBe(404);
    expect((await api(gv2, 'POST', `/games/${game.id}/rounds`)).statusCode).toBe(404);
    expect((await playState(an, game.id)).statusCode).toBe(404);
  });
});

/** Mã Câu hỏi của Bộ đề theo thứ tự trong Bộ đề, đọc qua API chi tiết Bộ đề (như hộp thoại tạo ván). */
async function questionIdsOf(id: string) {
  const exam = (await api(gv, 'GET', `/exams/${id}`)).json() as {
    sections: { items: { questionId: string }[] }[];
  };
  return exam.sections.flatMap((s) => s.items.map((i) => i.questionId));
}

describe('Chọn câu khi tạo ván và Tạo lại', () => {
  it('chỉ lấy các câu được chọn, theo thứ tự trong Bộ đề; Bảng điều khiển biết mã Câu hỏi của vòng', async () => {
    const [first, second] = await questionIdsOf(examId);
    const game = await createGame({ questionIds: [second, first] });
    expect(game).toMatchObject({ rounds: 2, skipped: 0 });

    const one = await createGame({ questionIds: [second] });
    expect(one).toMatchObject({ rounds: 1, skipped: 0 });
    await startRound(one.id);
    const host = (await hostState(one.id)).json();
    expect(host.round).toMatchObject({ ordinal: 1, total: 1, question: { questionId: second } });
  });

  it('từ chối câu ngoài Bộ đề, câu không phải Câu chọn một, danh sách rỗng hay trùng', async () => {
    const topic = (await api(gv, 'POST', '/topics', { name: 'Trộn loại' })).json();
    const ids: string[] = [];
    for (const q of [singleChoice(topic.id), essay(topic.id)]) {
      ids.push((await api(gv, 'POST', '/questions', q)).json().id);
    }
    const mixed = await buildExam(gv, 'Đề trộn', ids);
    const [first] = await questionIdsOf(examId);

    for (const questionIds of [[ids[1]], [ids[0]], [], [first, first]]) {
      const target = questionIds[0] === ids[1] ? mixed : examId;
      const res = await api(gv, 'POST', '/games', {
        examId: target,
        roundSeconds: 20,
        questionIds,
      });
      expect(res.statusCode, JSON.stringify(questionIds)).toBe(400);
      expect(res.json()).toMatchObject({ code: 'VALIDATION_FAILED' });
    }
  });

  it('Tạo lại: ván mới cùng các câu đã chọn và thời gian mỗi câu; chỉ chủ ván', async () => {
    const [, second] = await questionIdsOf(examId);
    const game = await createGame({ questionIds: [second], roundSeconds: 30 });
    expect((await api(gv2, 'POST', `/games/${game.id}/again`)).statusCode).toBe(404);

    const res = await api(gv, 'POST', `/games/${game.id}/again`);
    expect(res.statusCode, res.body).toBe(201);
    const again = res.json();
    expect(again).toMatchObject({ rounds: 1, skipped: 0 });
    expect(again.id).not.toBe(game.id);
    await startRound(again.id);
    const host = (await hostState(again.id)).json();
    expect(host).toMatchObject({ roundSeconds: 30, round: { question: { questionId: second } } });
  });
});

describe('Vòng: Lựa chọn tạm, Chốt, hết giờ, Hé lộ', () => {
  it('server đặt hạn vòng; Người chơi thấy câu hỏi nhưng không thấy Đáp án đúng trước Hé lộ', async () => {
    const game = await createGame();
    await join(an, game.code);
    const started = await startRound(game.id);
    expect(started.statusCode, started.body).toBe(200);

    const res = await playState(an, game.id);
    expect(res.statusCode, res.body).toBe(200);
    const state = res.json();
    expect(state).toMatchObject({
      status: 'playing',
      round: {
        ordinal: 1,
        total: 2,
        phase: 'thinking',
        deadline: '2026-12-15T01:00:20.000Z',
        serverNow: '2026-12-15T01:00:00.000Z',
        question: { type: 'single_choice', options: [{ id: 'o1' }, { id: 'o2' }, { id: 'o3' }] },
        me: { lean: null, committed: null },
      },
    });
    // ADR-0013: trước Hé lộ không gói tin nào tới Người chơi mang đáp án
    expect(res.body).not.toContain('"key"');
    expect(res.body).not.toContain('"correct"');
    expect(state.round.result).toBeUndefined();
  });

  it('Lựa chọn tạm đổi tự do; Bảng điều khiển thấy số người theo Phương án và ai chưa Chốt', async () => {
    const game = await createGame();
    await join(an, game.code);
    await join(binh, game.code);
    await startRound(game.id);
    expect((await lean(an, game.id, 1, 'o1')).statusCode).toBe(204);
    expect((await lean(an, game.id, 1, 'o3')).statusCode).toBe(204);
    expect((await lean(binh, game.id, 1, 'o3')).statusCode).toBe(204);
    expect((await playState(an, game.id)).json().round.me).toMatchObject({ lean: 'o3' });

    const host = (await hostState(game.id)).json();
    expect(host.round).toMatchObject({ ordinal: 1, phase: 'thinking', counts: { o3: 2 } });
    expect(host.round.waiting).toHaveLength(2);
    expect((await lean(an, game.id, 1, 'o9')).statusCode).toBe(400);
  });

  it('Chốt ghi lại và gửi lại an toàn; Chốt rồi thì không đổi được', async () => {
    const game = await createGame();
    await join(an, game.code);
    await startRound(game.id);
    expect((await commit(an, game.id, 1, 'o2')).statusCode).toBe(200);
    expect((await commit(an, game.id, 1, 'o2')).statusCode).toBe(200);
    const changed = await commit(an, game.id, 1, 'o1');
    expect(changed.statusCode).toBe(409);
    expect(changed.json()).toMatchObject({ reason: 'ALREADY_COMMITTED' });
    expect(await sql(`select option_id, auto from live_game_commits`)).toEqual([
      { option_id: 'o2', auto: false },
    ]);
  });

  it('Lựa chọn tạm hay Chốt tới sau hạn bị từ chối ngay', async () => {
    const game = await createGame();
    await join(an, game.code);
    await startRound(game.id);
    t.clock.advance(seconds(20));
    const late = await lean(an, game.id, 1, 'o2');
    expect(late.statusCode).toBe(409);
    expect(late.json()).toMatchObject({ reason: 'ROUND_CLOSED' });
    expect((await commit(an, game.id, 1, 'o2')).json()).toMatchObject({ reason: 'ROUND_CLOSED' });
  });

  it('+10 giây dời hạn; Người chơi vẫn chọn được trong phần thêm', async () => {
    const game = await createGame();
    await join(an, game.code);
    await startRound(game.id);
    expect((await api(gv, 'POST', `/games/${game.id}/rounds/current/extend`)).statusCode).toBe(200);
    t.clock.advance(seconds(25));
    expect((await lean(an, game.id, 1, 'o2')).statusCode).toBe(204);
    expect((await playState(an, game.id)).json().round.deadline).toBe('2026-12-15T01:00:30.000Z');
  });

  it('hết giờ: server Chốt thay Lựa chọn tạm đang có (đánh dấu chốt khi hết giờ); không chạm thì không có gì', async () => {
    const game = await createGame();
    await join(an, game.code);
    await join(binh, game.code);
    await startRound(game.id);
    await lean(an, game.id, 1, 'o1');
    await lean(an, game.id, 1, 'o2');
    t.clock.advance(seconds(20));

    const closed = (await playState(an, game.id)).json();
    expect(closed.round).toMatchObject({ phase: 'closed', me: { committed: 'o2', auto: true } });
    expect((await playState(binh, game.id)).json().round.me).toMatchObject({ committed: null });
    expect(await sql(`select option_id, auto, changes from live_game_commits`)).toEqual([
      { option_id: 'o2', auto: true, changes: 1 },
    ]);
  });

  it('Hé lộ: chấm và tính điểm; Người chơi lúc này mới thấy Đáp án đúng của vòng đó', async () => {
    const game = await createGame();
    await join(an, game.code);
    await join(binh, game.code);
    await startRound(game.id);
    t.clock.advance(seconds(5));
    await commit(an, game.id, 1, 'o2'); // đúng, sau 5/20 giây
    await lean(binh, game.id, 1, 'o1'); // sai, Chốt thay khi Hé lộ sớm
    expect((await reveal(game.id)).statusCode).toBe(200);

    const mine = (await playState(an, game.id)).json();
    expect(mine.round).toMatchObject({
      phase: 'revealed',
      result: { key: 'o2', correct: true, points: 1225 },
    });
    expect(mine.score).toBe(1225);
    const hers = (await playState(binh, game.id)).json();
    expect(hers.round).toMatchObject({
      me: { committed: 'o1', auto: true },
      result: { key: 'o2', correct: false, points: 0 },
    });

    // Vòng 2 mở: không còn đáp án nào trong gói tin của Người chơi
    await startRound(game.id);
    const next = await playState(an, game.id);
    expect(next.json().round).toMatchObject({ ordinal: 2, phase: 'thinking' });
    expect(next.body).not.toContain('"key"');
  });

  it('chuỗi đúng cộng điểm; Bảng điều khiển có 5 người đầu', async () => {
    const game = await createGame();
    await join(an, game.code);
    await join(binh, game.code);
    for (const round of [1, 2]) {
      await startRound(game.id);
      await commit(an, game.id, round, 'o2');
      await commit(binh, game.id, round, round === 1 ? 'o1' : 'o2');
      await reveal(game.id);
    }
    const host = (await hostState(game.id)).json();
    // An: 1.300 rồi 1.300 + 5% chuỗi; Bình: 0 rồi 1.300
    expect(host.leaderboard).toEqual([
      expect.objectContaining({ name: 'Nguyễn Văn An', score: 2650 }),
      expect.objectContaining({ name: 'Trần Thị Bình', score: 1300 }),
    ]);
  });

  it('không mở vòng mới khi vòng đang chạy chưa Hé lộ, hay khi đã hết câu', async () => {
    const game = await createGame();
    await startRound(game.id);
    expect((await startRound(game.id)).json()).toMatchObject({ reason: 'ROUND_NOT_REVEALED' });
    await reveal(game.id);
    await startRound(game.id);
    await reveal(game.id);
    expect((await startRound(game.id)).json()).toMatchObject({ reason: 'NO_MORE_ROUNDS' });
  });

  it('Kết thúc ván: Mã ván dùng lại được, không ai vào thêm', async () => {
    const game = await createGame();
    expect((await api(gv, 'POST', `/games/${game.id}/end`)).statusCode).toBe(200);
    expect((await hostState(game.id)).json().status).toBe('ended');
    expect((await api(an, 'POST', '/play/join', { code: game.code })).statusCode).toBe(404);
  });
});

async function buildExam(cookie: string, title: string, questionIds: string[]) {
  const created = (await api(cookie, 'POST', '/exams', { title })).json();
  const saved = await api(cookie, 'PUT', `/exams/${created.id}`, {
    title,
    instructions: textDoc(''),
    version: created.version,
    sections: [
      {
        id: created.sections[0].id,
        title: null,
        instructions: textDoc(''),
        items: questionIds.map((questionId) => ({ questionId, points: 1 })),
      },
    ],
  });
  expect(saved.statusCode, saved.body).toBe(200);
  const published = await api(cookie, 'POST', `/exams/${created.id}/publish`, {
    version: saved.json().version,
  });
  expect(published.statusCode, published.body).toBe(200);
  return created.id as string;
}

describe('ván bị bỏ dở (Q607)', () => {
  const sweep = () => t.app.get(JobRegistry).run('live-game.sweep', {});
  const statusOf = async (id: string) => (await hostState(id)).json().status;

  it('không có thao tác nào trong 3 giờ thì tự Kết thúc; còn thao tác thì giữ', async () => {
    const idle = await createGame();
    const busy = await createGame();
    await join(an, busy.code);
    t.clock.advance(hours(2));
    expect((await startRound(busy.id)).statusCode).toBe(200);
    t.clock.advance(minutes(59));
    await sweep();
    expect(await statusOf(idle.id)).toBe('lobby');
    t.clock.advance(minutes(2));
    await sweep();
    expect(await statusOf(idle.id)).toBe('ended');
    expect(await statusOf(busy.id)).toBe('playing');
    t.clock.advance(hours(2));
    await sweep();
    expect(await statusOf(busy.id)).toBe('ended');
  });
});

describe('danh sách ván của Người ra đề', () => {
  it('ván mới nhất trước, kèm tên Bộ đề, số câu và số Người chơi; người khác không thấy', async () => {
    const first = await createGame();
    t.clock.advance(minutes(1));
    const second = await createGame();
    await join(an, second.code);
    const res = await api(gv, 'GET', '/games');
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().items).toEqual([
      expect.objectContaining({
        id: second.id,
        code: second.code,
        status: 'lobby',
        examTitle: expect.any(String),
        rounds: 2,
        players: 1,
      }),
      expect.objectContaining({ id: first.id, players: 0 }),
    ]);
    expect((await api(gv2, 'GET', '/games')).json().items).toEqual([]);
  });
});

describe('Hình minh họa trong Ván chơi', () => {
  it('chủ ván và Người chơi đã vào ván xem được ảnh trong Bộ đề; người khác, ảnh ngoài Bộ đề thì 404', async () => {
    const image = async (seed: number) => {
      const res = await upload(
        t.app,
        '/api/illustrations',
        { filename: 'h.jpg', content: await jpeg(400, 300, seed) },
        { cookie: gv },
      );
      await t.queue.drain();
      return res.json().id as string;
    };
    const inside = await image(1);
    const outside = await image(2);
    const topic = (await api(gv, 'POST', '/topics', { name: 'Hình' })).json();
    const question = await api(gv, 'POST', '/questions', {
      ...singleChoice(topic.id),
      stem: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Xem hình' }] },
          { type: 'image', attrs: { illustrationId: inside, alt: 'Hình' } },
        ],
      },
    });
    const examWithImage = await buildExam(gv, 'Có hình', [question.json().id]);
    const game = (await api(gv, 'POST', '/games', { examId: examWithImage })).json();
    await join(an, game.code);
    const media = (cookie: string, id: string) =>
      api(cookie, 'GET', `/game-media/${game.id}/${id}/480`);
    expect((await media(an, inside)).statusCode).toBe(200);
    expect((await media(gv, inside)).statusCode).toBe(200);
    expect((await media(binh, inside)).statusCode).toBe(404); // chưa vào ván
    expect((await media(gv2, inside)).statusCode).toBe(404);
    expect((await media(an, outside)).statusCode).toBe(404);
  });
});
