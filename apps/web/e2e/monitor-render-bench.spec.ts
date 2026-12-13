import { type CDPSession, expect, type Page, test } from '@playwright/test';
import { examinerPage, seedOpenSession } from './take-support';

// ĐO THỬ React Compiler (ADR-0011, Q599): màn Theo dõi với 300 người, CPU chậm 4 lần. Chỉ chạy khi đặt MONITOR_BENCH=1:
//   MONITOR_BENCH=1 RC=<cấu hình> pnpm exec playwright test monitor-render-bench --project=desktop
// Ảnh chụp phòng thi là dữ liệu hư cấu trả thay api; mỗi lần tải lại chỉ một người đổi (như tin đẩy thật).

test.skip(!process.env.MONITOR_BENCH, 'chỉ chạy khi đo');
test.skip(({ browserName }) => browserName !== 'chromium', 'cần CDP');

const PEOPLE = 300;
const ROUNDS = 20;
const SURNAMES = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Huỳnh', 'Võ', 'Đặng', 'Bùi'];

function snapshot(generation: number) {
  const now = Date.now();
  const iso = (offsetMin: number) => new Date(now + offsetMin * 60_000).toISOString();
  const people = Array.from({ length: PEOPLE }, (_, k) => {
    const changed = k === generation % PEOPLE;
    const state = k % 50 === 0 ? 'submitted' : k % 37 === 0 ? 'disconnected' : 'working';
    return {
      userId: `u${k}`,
      code: `SV${String(k).padStart(4, '0')}`,
      fullName: `${SURNAMES[k % SURNAMES.length]} Văn Thí Sinh ${k}`,
      classLabel: `DH${20 + (k % 4)}TH`,
      variant: null,
      state,
      attemptId: `a${k}`,
      attemptNo: 1,
      startedAt: iso(-20),
      deadline: iso(40),
      submittedAt: state === 'submitted' ? iso(-1) : null,
      submitReason: state === 'submitted' ? 'manual' : null,
      undoUntil: null,
      answered: (k % 40) + (changed ? generation : 0),
      hiddenCount: k % 29 === 0 ? 1 : 0,
      warnings: 0,
      device: 'ok',
      revokedDeviceId: null,
      reasons: state === 'disconnected' ? ['disconnected'] : [],
      waiting: 'none',
    };
  });
  return {
    serverNow: new Date(now).toISOString(),
    entryClosed: false,
    totalItems: 40,
    summary: {
      total: PEOPLE,
      notStarted: 0,
      working: people.filter((p) => p.state === 'working').length,
      disconnected: people.filter((p) => p.state === 'disconnected').length,
      submitted: people.filter((p) => p.state === 'submitted').length,
      suspended: 0,
      attention: people.filter((p) => p.reasons.length > 0).length,
      undoable: 0,
      joined: PEOPLE,
      waitingOnline: 0,
    },
    variants: [],
    people,
  };
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] as number;
};
const p90 = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * 0.9)] as number;
};

/** Thời gian từ lúc đọc xong JSON ảnh chụp mới đến lần đổi DOM đầu tiên sau đó (render + commit của React). */
async function measureUpdate(page: Page) {
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const w = window as unknown as { __t0?: number };
        w.__t0 = undefined;
        const observer = new MutationObserver(() => {
          if (w.__t0 === undefined) return;
          observer.disconnect();
          resolve(performance.now() - w.__t0);
        });
        observer.observe(document.body, {
          subtree: true,
          childList: true,
          characterData: true,
          attributes: true,
        });
        document.dispatchEvent(new Event('visibilitychange'));
      }),
  );
}

/** Thời gian xử lý của các tương tác (Event Timing API, cách tính INP) kể từ lần xóa gần nhất. */
async function takeInteractions(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as { __events: Map<number, number> };
    const values = [...w.__events.values()];
    w.__events.clear();
    return values;
  });
}

async function cpuMetrics(cdp: CDPSession) {
  const { metrics } = await cdp.send('Performance.getMetrics');
  const get = (name: string) => metrics.find((m) => m.name === name)?.value ?? 0;
  return {
    script: get('ScriptDuration'),
    task: get('TaskDuration'),
    layout: get('LayoutDuration'),
  };
}

test('màn Theo dõi 300 người: render khi cập nhật, khi gõ tìm, khi mở chi tiết', async ({
  browser,
}, testInfo) => {
  test.setTimeout(300_000);
  const examiner = await examinerPage(browser, 'e2e-lb-mon-gv-desktop');
  const sessionId = await seedOpenSession(examiner, 'bench-rc', 'BENCHRC', 'MON-D-901');

  let generation = 0;
  await examiner.route(`**/api/sessions/${sessionId}/monitor`, (route) =>
    route.fulfill({ json: snapshot(generation++) }),
  );
  await examiner.routeWebSocket(/\/ws/, () => {}); // không có kênh đẩy: cập nhật chỉ do bài đo gây ra
  await examiner.addInitScript(() => {
    const w = window as unknown as { __t0?: number; __events: Map<number, number> };
    const json = Response.prototype.json;
    Response.prototype.json = async function (this: Response) {
      const data = await json.call(this);
      if (this.url.endsWith('/monitor')) w.__t0 = performance.now();
      return data;
    };
    w.__events = new Map();
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as PerformanceEventTiming[]) {
        if (!e.interactionId) continue;
        w.__events.set(e.interactionId, Math.max(w.__events.get(e.interactionId) ?? 0, e.duration));
      }
    }).observe({ type: 'event', durationThreshold: 16, buffered: true } as PerformanceObserverInit);
  });

  const cdp = await examiner.context().newCDPSession(examiner);
  await cdp.send('Performance.enable');
  await examiner.goto(`/examiner/sessions/${sessionId}?tab=monitor`);
  await expect(examiner.getByRole('heading', { name: 'Theo dõi phòng thi' })).toBeVisible();
  await expect(examiner.getByRole('button', { name: /Thí Sinh 299,/ }).first()).toBeVisible();
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  const result: Record<string, unknown> = { rc: process.env.RC || 'base' };

  for (const view of ['Lưới', 'Bảng'] as const) {
    await examiner.getByRole('button', { name: view, exact: true }).click();
    await examiner.waitForTimeout(500);
    const updates: number[] = [];
    for (let i = 0; i < ROUNDS; i++) {
      updates.push(await measureUpdate(examiner));
      await examiner.waitForTimeout(150);
    }
    result[`update_${view}`] = { median: median(updates), p90: p90(updates) };

    // CPU khi để yên 10 giây (đồng hồ còn lại đếm từng giây).
    const before = await cpuMetrics(cdp);
    await examiner.waitForTimeout(10_000);
    const after = await cpuMetrics(cdp);
    result[`idle10s_${view}_ms`] = {
      script: Math.round((after.script - before.script) * 1000),
      task: Math.round((after.task - before.task) * 1000),
    };
  }

  // Gõ tìm từng ký tự (lọc 300 người), ở chế độ Bảng.
  await takeInteractions(examiner);
  const search = examiner.getByLabel('Tìm người dự thi');
  await search.click();
  await search.pressSequentially('nguyen van', { delay: 120 });
  await examiner.waitForTimeout(500);
  const typing = await takeInteractions(examiner);
  result.typing = { n: typing.length, median: median(typing), max: Math.max(...typing) };
  await search.fill('');
  await examiner.waitForTimeout(500);

  // Mở rồi đóng ngăn chi tiết một người.
  await takeInteractions(examiner);
  for (let i = 1; i <= 10; i++) {
    await examiner
      .getByRole('button', { name: new RegExp(`Thí Sinh ${i * 7}\\b`) })
      .first()
      .click();
    await expect(
      examiner.getByRole('complementary').filter({ hasText: `Thí Sinh ${i * 7}` }),
    ).toBeVisible();
    await examiner.keyboard.press('Escape');
    await examiner.waitForTimeout(200);
  }
  const panel = await takeInteractions(examiner);
  result.openPanel = { n: panel.length, median: median(panel), max: Math.max(...panel) };

  // Đổi chế độ xem.
  for (const view of ['Lưới', 'Thẻ', 'Bảng', 'Lưới', 'Thẻ', 'Bảng'] as const) {
    await examiner.getByRole('button', { name: view, exact: true }).click();
    await examiner.waitForTimeout(400);
  }
  const switching = await takeInteractions(examiner);
  result.switchView = {
    n: switching.length,
    median: median(switching),
    max: Math.max(...switching),
  };

  console.log(`BENCH ${JSON.stringify(result)}`);
  await testInfo.attach('bench.json', {
    body: JSON.stringify(result, null, 2),
    contentType: 'application/json',
  });
});
