import { type Browser, expect, type Page, test } from '@playwright/test';
import { examinerPage, ORIGIN, signIn } from './take-support';

// Trang "Bản in bài làm" (docs/plan/xuat-bai-lam-thiet-ke.md mục 3 và 6): đúng đề đã nhận, không tràn lề, hình đã tải,
// nút in chỉ bật khi sẵn sàng.

const headers = { origin: ORIGIN };
const text = (value: string) => ({ type: 'text', text: value });
const rich = (value: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [text(value)] }],
});
const wide = Array.from({ length: 40 }, (_, k) => `a_{${k}}x^{${k}}`).join('+');

async function prepare(browser: Browser, project: string, mark: string, retry: number) {
  const examiner = await examinerPage(browser, `e2e-bil-gv-${project}`);
  const post = async (url: string, data: unknown) => {
    const res = await examiner.request.post(url, { headers, data });
    expect(res.ok(), await res.text()).toBe(true);
    return res.json().catch(() => null);
  };
  const png = await examiner.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1200, height: 500 });
    const paint = canvas.getContext('2d') as CanvasRenderingContext2D;
    paint.fillStyle = '#0f6e5c';
    paint.fillRect(0, 0, 1200, 500);
    return canvas.toDataURL('image/png').split(',')[1] as string;
  });
  const uploaded = await examiner.request.post('/api/illustrations', {
    headers,
    multipart: {
      file: { name: 'h.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') },
    },
  });
  expect(uploaded.ok(), await uploaded.text()).toBe(true);
  const imageId = (await uploaded.json()).id as string;
  await expect
    .poll(async () => (await examiner.request.get(`/api/media/${imageId}/960`)).status(), {
      timeout: 20_000,
    })
    .toBe(200);

  const topic = await post('/api/topics', { name: `Bản in ${project} ${retry}` });
  const add = async (data: Record<string, unknown>) =>
    (await post('/api/questions', { topicId: topic.id, tags: [], defaultPoints: 1, ...data })).id;
  const first = await add({
    type: 'single_choice',
    stem: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [text('Xem hình rồi chọn thủ đô.')] },
        { type: 'image', attrs: { illustrationId: imageId, alt: 'Hình minh họa' } },
      ],
    },
    payload: {
      options: ['Hà Nội', 'Huế', 'Đà Nẵng', 'Cần Thơ'].map((name, i) => ({
        id: `o${i + 1}`,
        content: rich(name),
      })),
      key: ['o1'],
      shuffleOptions: true,
    },
  });
  const second = await add({
    type: 'true_false_cluster',
    stem: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [text('Xét đa thức sau.')] },
        { type: 'paragraph', content: [{ type: 'math', attrs: { latex: wide, display: true } }] },
        {
          type: 'codeBlock',
          content: [text(`const dongRatDai = "${'abcdefghij '.repeat(14)}";`)],
        },
      ],
    },
    payload: {
      statements: [
        { id: 's1', content: rich('Đa thức bậc 39'), key: true },
        { id: 's2', content: rich('Đa thức bậc 2'), key: false },
      ],
      scoringRule: 'ladder',
      ladder: [0, 0.25, 1],
    },
  });
  const third = await add({
    type: 'essay',
    stem: rich('Trình bày định nghĩa giới hạn.'),
    payload: { maxLength: 1000, rubric: rich('Bí mật hướng dẫn chấm') },
  });
  const exam = await post('/api/exams', { title: `Đề bản in ${project} ${retry}` });
  const saved = await examiner.request.put(`/api/exams/${exam.id}`, {
    headers,
    data: {
      title: exam.title,
      instructions: rich('Hướng dẫn chung của đề in'),
      version: exam.version,
      sections: [
        {
          id: exam.sections[0].id,
          title: 'Phần I. Tổng hợp',
          instructions: rich('Hướng dẫn riêng của Phần in'),
          items: [first, second, third].map((questionId) => ({ questionId, points: 1 })),
        },
      ],
    },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  await post(`/api/exams/${exam.id}/publish`, { version: (await saved.json()).version });
  const code = `BIL${mark}${Date.now() % 100000}`;
  const session = await post('/api/sessions', {
    examId: exam.id,
    title: `Ca bản in ${project}`,
    opensAt: new Date(Date.now() - 600_000).toISOString(),
    closesAt: new Date(Date.now() + 3_600_000).toISOString(),
    durationMinutes: 30,
    accessCode: code,
    shuffleOptions: true,
    reviewAfterRelease: false, // chủ Phiên thi in được dù Người dự thi không xem lại đề
  });
  await post(`/api/sessions/${session.id}/roster`, {
    codes: [`BIL-${mark}-001`, `BIL-${mark}-002`],
  });

  /** Chữ cái "Hà Nội" mà người thứ nhất đã thấy. */
  let seenLetter = '';
  for (const n of [1, 2]) {
    const context = await browser.newContext({ baseURL: ORIGIN });
    const page = await context.newPage();
    await signIn(page, `e2e-bil-sv${n}-${project}`);
    expect((await page.request.post('/api/take/join', { headers, data: { code } })).ok()).toBe(
      true,
    );
    const start = await (
      await page.request.post(`/api/take/sessions/${session.id}/start`, { headers, data: {} })
    ).json();
    const view = await (await page.request.get(`/api/take/attempts/${start.attempt.id}`)).json();
    const items = view.sections[0].items as {
      itemId: string;
      type: string;
      payload: { options?: { id: string }[] };
    }[];
    const of = (type: string) => items.find((i) => i.type === type) as (typeof items)[number];
    if (n === 1) {
      const single = of('single_choice');
      seenLetter = 'ABCD'[single.payload.options?.findIndex((o) => o.id === 'o1') ?? -1] as string;
      const done = await page.request.put(`/api/take/attempts/${start.attempt.id}/responses`, {
        headers,
        data: {
          items: [
            { itemId: single.itemId, value: { optionId: 'o1' }, clientSeq: 1 },
            {
              itemId: of('true_false_cluster').itemId,
              value: { answers: { s1: true } },
              clientSeq: 1,
            },
            { itemId: of('essay').itemId, value: { text: 'Bài viết của em Một' }, clientSeq: 1 },
          ],
        },
      });
      expect(done.ok(), await done.text()).toBe(true);
    }
    await page.request.post(`/api/take/attempts/${start.attempt.id}/submit`, { headers, data: {} });
    await context.close();
  }
  await post(`/api/sessions/${session.id}/close-entry`, {});
  await examiner.request.get(`/api/sessions/${session.id}/results`);
  const grading = await (
    await examiner.request.get(`/api/sessions/${session.id}/grading/items`)
  ).json();
  const essay = grading.items[0].itemId as string;
  const queue = await (
    await examiner.request.get(`/api/sessions/${session.id}/grading/items/${essay}/queue`)
  ).json();
  for (const entry of queue.entries as { attemptId: string }[]) {
    await examiner.request.put(
      `/api/sessions/${session.id}/grading/attempts/${entry.attemptId}/items/${essay}`,
      { headers, data: { score: 0.5, feedback: 'Cần nêu rõ lân cận' } },
    );
  }
  await expect
    .poll(async () =>
      (
        await examiner.request.post(`/api/sessions/${session.id}/release`, {
          headers,
          data: { appealPeriodDays: 0 },
        })
      ).status(),
    )
    .toBe(200);
  return { examiner, sessionId: session.id as string, seenLetter, mark };
}

/** Số phần tử trong tờ in rộng hơn tờ (bị cắt mép khi in). */
const overflowing = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-print-sheet]')].flatMap((sheet) => {
      const edge = sheet.getBoundingClientRect().right + 1;
      // `.katex-base` là từng đoạn chữ thật của công thức: khung ngoài vẫn vừa tờ khi chữ bên trong đã tràn
      return [...sheet.querySelectorAll<HTMLElement>('p, pre, img, label, li, h2, h3, .katex-base')]
        .filter((node) => node.getBoundingClientRect().right > edge)
        .map((node) => `${node.tagName} ${node.textContent?.slice(0, 40)}`);
    }),
  );

test('chủ Phiên thi mở Bản in bài làm: đúng đề đã nhận, hình và công thức đủ, không tràn lề, in được', async ({
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'bản in dùng trên máy tính (Chrome, Edge)');
  test.setTimeout(150_000);
  const project = testInfo.project.name;
  const { examiner, sessionId, seenLetter } = await prepare(browser, project, 'D', testInfo.retry);
  await examiner.emulateMedia({ colorScheme: 'dark' });
  await examiner.goto(`/examiner/sessions/${sessionId}?tab=results`);

  // Hộp Xuất: chưa chọn ai thì không mở được bản in
  await examiner.getByRole('button', { name: 'Xuất bài làm' }).click();
  const dialog = examiner.getByRole('dialog', { name: 'Xuất bài làm' });
  await dialog.getByRole('radio', { name: /^Bản in bài làm/ }).check();
  await expect(
    dialog.getByText('Chọn người trong bảng (tối đa 10) rồi mở lại hộp này.'),
  ).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Mở bản in' })).toBeDisabled();
  await expect(dialog.getByRole('radio', { name: 'Một tệp PDF' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Hủy' }).click();

  await examiner.getByRole('checkbox', { name: 'Chọn mọi người đang hiện' }).first().check();
  await examiner.getByRole('button', { name: 'Xuất bài làm' }).click();
  await dialog.getByRole('radio', { name: /^Bản in bài làm/ }).check();
  const popup = examiner.context().waitForEvent('page');
  const started = Date.now();
  await dialog.getByRole('button', { name: 'Mở bản in' }).click();
  const page = await popup;
  const print = page.getByRole('button', { name: 'In / Lưu PDF' });
  await expect(print).toBeEnabled({ timeout: 10_000 });
  console.info(`[${project}] mở bản in 2 người: ${Date.now() - started} ms`);
  expect(Date.now() - started).toBeLessThan(5000);
  await expect(page.getByText('2 người')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  const sheets = page.locator('[data-print-sheet]');
  await expect(sheets).toHaveCount(2);
  const one = sheets.filter({ hasText: 'Trần In Một' });
  for (const wanted of [
    'BIL-D-001',
    'Hướng dẫn chung của đề in',
    'Phần I. Tổng hợp',
    'Hướng dẫn riêng của Phần in',
    'Bài viết của em Một',
    'Nhận xét: Cần nêu rõ lân cận',
    'Người ra đề',
  ]) {
    await expect(one).toContainText(wanted);
  }
  // Đúng chữ cái đã thấy lúc làm bài, có chữ "Đã chọn" chứ không chỉ tô màu
  const chosen = one.locator('[data-chosen="true"]').filter({ hasText: 'Hà Nội' });
  await expect(chosen).toContainText(`${seenLetter}.`);
  await expect(chosen).toContainText('Đã chọn');
  await expect(page.getByText('Bí mật hướng dẫn chấm')).toHaveCount(0);
  await expect(sheets.filter({ hasText: 'Lê In Hai' }).locator('[data-chosen="true"]')).toHaveCount(
    0,
  );

  // Hình đã tải, công thức đã dựng, không phần nào tràn tờ giấy
  for (const image of await page.locator('img[data-print-image]').all()) {
    expect(await image.evaluate((node) => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(
      0,
    );
  }
  await expect(page.locator('[data-math] .katex')).toHaveCount(2);
  await page.emulateMedia({ media: 'print' });
  await page.setViewportSize({ width: 794, height: 1100 });
  await expect(print).toBeHidden();
  expect(await overflowing(page)).toEqual([]);
  // Công thức quá rộng xuống dòng chứ không bị thu đến mức không đọc được
  const formula = await page
    .locator('[data-math] .katex')
    .first()
    .evaluate((node) => ({
      size: Number.parseFloat(getComputedStyle(node).fontSize),
      height: node.getBoundingClientRect().height,
    }));
  expect(formula.size, 'cỡ chữ công thức (px)').toBeGreaterThanOrEqual(10);
  expect(formula.height, 'công thức đã xuống dòng').toBeGreaterThan(formula.size * 2);
  const pdf = await page.pdf({ format: 'A4' });
  expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  await page.emulateMedia({ media: 'screen' });
  await expect(page).toHaveTitle(/ban-in-ca-ban-in-desktop/);

  // Bản Gọn: Phương án ngắn xếp 4 cột; tắt "lựa chọn đã làm" thì không còn dấu nào; vẫn không tràn lề
  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('exam:result-sheets') ?? '{}');
    localStorage.setItem(
      'exam:result-sheets',
      JSON.stringify({
        ...saved,
        compact: true,
        show: { ...saved.show, chosen: false, examinerSignature: false },
      }),
    );
  });
  await page.reload();
  await expect(print).toBeEnabled({ timeout: 10_000 });
  await expect(one.locator('ul.grid-cols-4')).toHaveCount(1);
  await expect(page.locator('[data-chosen="true"]')).toHaveCount(0);
  await expect(page.getByText(/Đã chọn/)).toHaveCount(0);
  await expect(page.getByText('Người ra đề').first()).toBeHidden();
  expect(await overflowing(page)).toEqual([]);

  // Hình lỗi: nêu người và câu, không cho in ra tệp thiếu hình; tải lại thì in được
  await page.route('**/try-media/**', (route) => route.abort());
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Trần In Một');
  await expect(page.getByRole('alert')).toContainText(/câu \d/);
  await expect(print).toBeDisabled();
  await page.unroute('**/try-media/**');
  await page.getByRole('button', { name: 'Tải lại' }).click();
  await expect(print).toBeEnabled({ timeout: 10_000 });
});
