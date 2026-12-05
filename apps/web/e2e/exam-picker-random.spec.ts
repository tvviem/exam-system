import { expect, type Locator, type Page, test } from '@playwright/test';
import { choosePickerTopic } from './topic-support';

// Chọn ngẫu nhiên N câu trong hộp "Thêm câu hỏi vào Bộ đề". Thiết kế: docs/plan/chon-ngau-nhien-thiet-ke.md.

const PASSWORD = 'mat-khau-on-dinh';
const ORIGIN = 'http://localhost:4173'; // server chặn yêu cầu ghi không có Origin

async function signIn(page: Page, username: string) {
  await page.goto('/login');
  await page.getByLabel('Tên đăng nhập hoặc email').fill(username);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
}

const rich = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

/** 25 câu trong một Chủ đề: 8 câu "chương 1", 17 câu "chương 2" (trang 1 của danh sách có 20 câu), và một Bộ đề trống. */
async function seed(page: Page, tag: string) {
  const headers = { origin: ORIGIN };
  const post = async (url: string, data: unknown) => {
    const res = await page.request.post(url, { headers, data });
    expect(res.ok(), await res.text()).toBe(true);
    return res.json();
  };
  const topicName = `Ngẫu nhiên ${tag}`;
  const topic = await post('/api/topics', { name: topicName });
  await Promise.all(
    Array.from({ length: 25 }, (_, k) =>
      post('/api/questions', {
        type: 'single_choice',
        topicId: topic.id,
        stem: rich(`Câu NN ${String(k + 1).padStart(2, '0')}`),
        defaultPoints: 1,
        tags: [k < 8 ? 'chương 1' : 'chương 2'],
        payload: {
          options: [
            { id: 'o1', content: rich('a') },
            { id: 'o2', content: rich('b') },
          ],
          key: ['o1'],
          shuffleOptions: true,
        },
      }),
    ),
  );
  const exam = await post('/api/exams', { title: `Đề ngẫu nhiên ${tag}` });
  return { topicName, examId: exam.id as string };
}

async function openPicker(page: Page, project: string) {
  await signIn(page, `e2e-nn-${project}`);
  const data = await seed(page, `${project[0]}${Date.now() % 1_000_000}`);
  await page.goto(`/examiner/exams/${data.examId}`);
  await page.getByRole('button', { name: 'Thêm câu hỏi' }).click();
  const dialog = page.getByRole('dialog', { name: 'Thêm câu hỏi vào Bộ đề' });
  await choosePickerTopic(dialog, data.topicName);
  await expect(boxes(dialog)).toHaveCount(20);
  return { ...data, dialog };
}

const boxes = (dialog: Locator) => dialog.getByRole('checkbox', { name: /^Chọn câu:/ });
const chosen = (dialog: Locator, n: number) => dialog.getByText(new RegExp(`^Đã chọn ${n} câu`));
const trigger = (dialog: Locator) =>
  dialog.getByRole('button', { name: 'Chọn ngẫu nhiên', exact: true });
const countBox = (dialog: Locator) => dialog.getByRole('textbox', { name: 'Số câu' });
const note = (dialog: Locator) => dialog.getByTestId('picker-random-note');

async function pickRandom(dialog: Locator, count: string) {
  await trigger(dialog).click();
  await countBox(dialog).fill(count);
  await countBox(dialog).press('Enter');
}

/** Lọc theo đúng một tag chương (bỏ tag chương đang lọc nếu có). */
async function filterTag(dialog: Locator, project: string, tag: string, previous?: string) {
  if (project === 'mobile') await dialog.getByRole('button', { name: /^Bộ lọc/ }).click();
  if (previous)
    await dialog.getByRole('checkbox', { name: new RegExp(`^${previous}, `) }).uncheck();
  await dialog.getByRole('checkbox', { name: new RegExp(`^${tag}, `) }).check();
  if (project === 'mobile') await dialog.getByRole('button', { name: /^Xem \d+ câu$/ }).click();
}

const tickedStems = async (dialog: Locator) =>
  (
    await boxes(dialog).evaluateAll((all) =>
      (all as HTMLInputElement[])
        .filter((box) => box.checked)
        .map((box) => box.getAttribute('aria-label') ?? ''),
    )
  ).sort();

test('lọc rồi chọn ngẫu nhiên, cộng dồn qua bộ lọc, Chọn lại và Bỏ chỉ đụng lượt cuối, rồi thêm vào Bộ đề', async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  const p = testInfo.project.name;
  const { dialog } = await openPicker(page, p);

  // Một câu tick tay, không thuộc lượt nào.
  await filterTag(dialog, p, 'chương 1');
  await expect(boxes(dialog)).toHaveCount(8);
  await boxes(dialog).first().check();
  const manual = (await boxes(dialog).first().getAttribute('aria-label')) ?? '';

  const started = performance.now();
  await pickRandom(dialog, '3');
  await expect(note(dialog)).toContainText('Đã chọn ngẫu nhiên 3 câu.');
  const ms = performance.now() - started;
  console.log(`[đo] chọn ngẫu nhiên 3 câu: ${ms.toFixed(0)} ms`);
  expect(ms).toBeLessThan(1000);
  await expect(chosen(dialog, 4)).toBeVisible();
  expect(await tickedStems(dialog)).toHaveLength(4);
  await expect(countBox(dialog)).toHaveCount(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/nn-sau-${p}.png` });
  await trigger(dialog).click();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/nn-nhap-${p}.png` });
  await countBox(dialog).press('Escape');

  // Đổi bộ lọc: nút của lượt cũ mất, lựa chọn giữ; lượt mới chỉ lấy câu chương 2.
  await filterTag(dialog, p, 'chương 2', 'chương 1');
  await expect(boxes(dialog)).toHaveCount(17);
  await expect(note(dialog)).toBeEmpty();
  await pickRandom(dialog, '2');
  await expect(chosen(dialog, 6)).toBeVisible();
  await expect(note(dialog)).toContainText('Đã chọn ngẫu nhiên 2 câu.');
  expect(await tickedStems(dialog)).toHaveLength(2);

  // Chọn lại nhiều lần: vẫn đúng 2 câu của lượt này, tổng không đổi, và bộ câu có đổi.
  const seen = new Set<string>();
  for (let n = 0; n < 4; n++) {
    const response = page.waitForResponse((res) => res.url().endsWith('/api/questions/random'));
    await dialog.getByRole('button', { name: 'Chọn lại' }).click();
    await response;
    await expect(dialog.getByRole('button', { name: 'Chọn lại' })).toBeEnabled();
    await expect(chosen(dialog, 6)).toBeVisible();
    const stems = await tickedStems(dialog);
    expect(stems).toHaveLength(2);
    seen.add(stems.join('|'));
  }
  expect(seen.size).toBeGreaterThan(1);

  // Bỏ: chỉ lượt cuối bị bỏ tick.
  await dialog.getByRole('button', { name: 'Bỏ', exact: true }).click();
  await expect(chosen(dialog, 4)).toBeVisible();
  await expect(note(dialog)).toBeEmpty();
  await filterTag(dialog, p, 'chương 1', 'chương 2');
  await expect(dialog.getByRole('checkbox', { name: manual })).toBeChecked();
  expect(await tickedStems(dialog)).toHaveLength(4);

  await dialog.getByRole('button', { name: 'Thêm 4 câu vào Phần 1' }).click();
  await expect(page.getByText('4 câu · 4 điểm')).toBeVisible();
});

test('số sai, thiếu câu, hết câu, lỗi mạng, Esc và từ khóa gõ dở', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const p = testInfo.project.name;
  const { dialog } = await openPicker(page, p);

  await trigger(dialog).click();
  await expect(countBox(dialog)).toBeFocused();
  await expect(countBox(dialog)).toHaveAttribute('inputmode', 'numeric');
  for (const bad of ['', '0', '201', 'ba']) {
    await countBox(dialog).fill(bad);
    await countBox(dialog).press('Enter');
    await expect(dialog.getByText('Nhập số từ 1 đến 200.')).toBeVisible();
  }
  await expect(chosen(dialog, 0)).toBeVisible();

  // Esc chỉ đóng dòng nhập, hộp vẫn mở.
  await countBox(dialog).press('Escape');
  await expect(countBox(dialog)).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(trigger(dialog)).toBeFocused();

  // Lỗi mạng: lựa chọn giữ nguyên, dòng nhập vẫn mở.
  await boxes(dialog).first().check();
  await page.route('**/api/questions/random', (route) => route.abort());
  await pickRandom(dialog, '3');
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(chosen(dialog, 1)).toBeVisible();
  await expect(countBox(dialog)).toBeVisible();
  await page.unroute('**/api/questions/random');
  await countBox(dialog).press('Escape');

  // Thiếu câu: còn 7 câu chương 1 chưa tick (nếu câu tick tay thuộc chương 1) hoặc 8.
  await dialog.getByRole('button', { name: 'Bỏ chọn tất cả' }).click();
  await filterTag(dialog, p, 'chương 1');
  await expect(boxes(dialog)).toHaveCount(8);
  await pickRandom(dialog, '20');
  await expect(note(dialog)).toContainText('Chỉ còn 8 câu khớp chưa chọn, đã chọn cả 8.');
  await expect(chosen(dialog, 8)).toBeVisible();
  await pickRandom(dialog, '1');
  await expect(note(dialog)).toContainText('Không còn câu khớp nào chưa chọn.');
  await expect(chosen(dialog, 8)).toBeVisible();

  // Từ khóa vừa gõ, chưa qua nhịp chờ, vẫn được tính.
  await dialog.getByRole('button', { name: 'Bỏ chọn tất cả' }).click();
  await trigger(dialog).click();
  await countBox(dialog).fill('5');
  const sent = page.waitForRequest('**/api/questions/random');
  await dialog.getByLabel('Tìm câu hỏi').fill('Câu NN 03');
  await countBox(dialog).press('Enter');
  expect((await sent).postDataJSON().q).toBe('Câu NN 03');
  await expect(chosen(dialog, 1)).toBeVisible();

  // Điện thoại 390 px: ô chọn cả trang, nút Chọn ngẫu nhiên và phân trang vẫn trọn một hàng như trước khi có nút.
  // (Ở 360 px hàng này vốn đã xuống dòng; chỉ kiểm vùng bấm và không tràn ngang.)
  if (p === 'mobile') {
    await dialog.getByLabel('Tìm câu hỏi').fill('');
    await expect(boxes(dialog)).toHaveCount(8);
    await dialog.getByRole('button', { name: 'Bỏ lọc: chương 1' }).click();
    await expect(boxes(dialog)).toHaveCount(20);
    await page.setViewportSize({ width: 390, height: 844 });
    const row = await dialog.getByTestId('picker-toolbar').boundingBox();
    expect(row?.height ?? 0, 'hàng đầu danh sách').toBeLessThanOrEqual(52);
    const button = await trigger(dialog).boundingBox();
    expect(Math.min(button?.width ?? 0, button?.height ?? 0), 'vùng bấm').toBeGreaterThanOrEqual(
      48,
    );
    await page.setViewportSize({ width: 360, height: 740 });
    await trigger(dialog).click();
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth), 'hộp tràn ngang').toBe(
      0,
    );
  }
});
