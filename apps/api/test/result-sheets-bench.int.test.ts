import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AutogradeService } from '../src/modules/grading/autograde.service';
import { createTestApp, type TestApp } from './support/app';
import { sql } from './support/db';
import { publishedDrawExam } from './support/exams';
import { call, login } from './support/http';
import { resetState } from './support/reset';
import { Taker } from './support/take';
import { DEFAULT_PASSWORD, seedUser } from './support/users';

// Đo xuất Phiếu kết quả (docs/plan/xuat-bai-lam-thiet-ke.md mục 7): 500 người, đề 40 câu. Chỉ chạy khi đặt GRADING_BENCH=1:
//   GRADING_BENCH=1 pnpm --filter @exam/api exec vitest run --project integration test/result-sheets-bench.int.test.ts

const N = 500;
let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.app.close();
});

describe.skipIf(!process.env.GRADING_BENCH)('đo xuất Phiếu kết quả', () => {
  it(`${N} người, đề 40 câu: trong ngân sách và không làm yêu cầu khác phải chờ`, {
    timeout: 300_000,
  }, async () => {
    await resetState();
    t.clock.set(new Date('2026-11-02T08:00:00+07:00'));
    const gv = await seedUser({ username: 'gv1', roleTags: ['examiner'] });
    await seedUser({ username: 'mau', code: 'MAU', roleTags: ['candidate'] });
    const cookie = (await login(t.app, 'gv1', DEFAULT_PASSWORD)).cookie as string;
    const api = (method: 'GET' | 'POST', path: string, body?: unknown) =>
      call(t.app, method, `/api${path}`, { cookie, body });
    const exam = await publishedDrawExam(t, cookie, [{ points: Array(40).fill(0.25) }]);
    const session = (
      await api('POST', '/sessions', {
        examId: exam.id,
        title: 'Đo Phiếu',
        opensAt: '2026-11-02T07:00:00+07:00',
        closesAt: '2026-11-02T10:00:00+07:00',
        durationMinutes: 45,
        accessCode: 'AB3K9X',
      })
    ).json();
    await sql(
      `insert into users (id, username, full_name, code)
       select gen_random_uuid(), 'bench' || g, 'Nguyễn Văn Người Thứ ' || g, 'BM' || g from generate_series(1, ${N - 1}) g`,
    );
    await sql(
      `insert into session_roster (session_id, user_id, added_by)
       select $1, id, $2 from users where username like 'bench%' or username = 'mau'`,
      [session.id, gv.id],
    );
    const taker = await Taker.signIn(t, 'mau');
    await taker.join('AB3K9X');
    const started = (await taker.call('POST', `/take/sessions/${session.id}/start`)).json();
    await sql(
      `insert into attempts (id, session_id, user_id, attempt_no, seed, layout, started_at, deadline, status)
       select gen_random_uuid(), $1, u.id, 1, 1, a.layout, a.started_at, a.deadline, 'in_progress'
       from users u, attempts a where u.username like 'bench%' and a.id = $2`,
      [session.id, started.attempt.id],
    );
    await sql(
      `insert into responses (attempt_id, item_id, value, client_seq, saved_at)
       select a.id, ei.id, '{"optionId":"o2"}'::jsonb, 1, a.started_at
       from attempts a join exam_items ei on ei.exam_id = $1 where a.session_id = $2`,
      [exam.id, session.id],
    );
    await sql(
      `update attempts set status = 'submitted', submitted_at = started_at, submit_reason = 'candidate'
       where session_id = $1`,
      [session.id],
    );
    const ids = (await sql<{ id: string }>(`select id from attempts`)).map((row) => row.id);
    expect(ids).toHaveLength(N);
    const autograde = t.app.get(AutogradeService, { strict: false });
    for (let i = 0; i < ids.length; i += 50) await autograde.gradeAttempts(ids.slice(i, i + 50));
    t.clock.set(new Date('2026-11-02T10:30:00+07:00'));
    const released = await api('POST', `/sessions/${session.id}/release`, { appealPeriodDays: 0 });
    expect(released.statusCode, released.body).toBe(200);

    const first50 = (
      await sql<{ user_id: string }>(`select user_id from session_roster limit 50`)
    ).map((row) => row.user_id);
    const measure = async (label: string, body: Record<string, unknown>, limitMs: number) => {
      // Trong lúc xuất, cứ 50 ms hỏi bảng Kết quả của một người: đo yêu cầu khác phải chờ bao lâu.
      let running = true;
      let worst = 0;
      const probe = (async () => {
        while (running) {
          const from = performance.now();
          await new Promise((resolve) => setTimeout(resolve, 50));
          await api('GET', '/auth/me');
          worst = Math.max(worst, performance.now() - from - 50);
        }
      })();
      const from = performance.now();
      const res = await api('POST', `/sessions/${session.id}/results/sheets`, body);
      const ms = performance.now() - from;
      running = false;
      await probe;
      expect(res.statusCode, res.body.slice(0, 200)).toBe(200);
      console.log(
        `[đo] ${label}: ${ms.toFixed(0)} ms, ${(res.rawPayload.length / 1e6).toFixed(2)} MB, yêu cầu khác chậm nhất ${worst.toFixed(0)} ms`,
      );
      expect.soft(ms, label).toBeLessThan(limitMs);
      expect.soft(worst, `${label}: yêu cầu khác`).toBeLessThan(300);
    };
    await measure('Phiếu 50 người, một PDF', { file: 'pdf', userIds: first50 }, 2_000);
    await measure(`Phiếu ${N} người, một PDF`, { file: 'pdf' }, 10_000);
    await measure(`Phiếu ${N} người, zip`, { file: 'zip' }, 40_000);

    // Dữ liệu trang Bản in bài làm cho 10 người (tối đa một lần).
    const from = performance.now();
    const prints = await api('POST', `/sessions/${session.id}/results/attempt-prints`, {
      userIds: first50.slice(0, 10),
    });
    const ms = performance.now() - from;
    expect(prints.statusCode, prints.body.slice(0, 200)).toBe(200);
    console.log(
      `[đo] dữ liệu bản in 10 người: ${ms.toFixed(0)} ms, ${(prints.body.length / 1e6).toFixed(2)} MB`,
    );
    expect(ms).toBeLessThan(500);
  });
});
