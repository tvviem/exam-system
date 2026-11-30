import { type Browser, expect, type Page, type TestInfo, test } from '@playwright/test';
import { examinerPage, overflow, seedOpenSession, signIn } from './take-support';

// Đổi cách xem đề trên màn làm bài (docs/ui-design.md 4.1, Q567): màn rộng từ 900 px có nút gạt "Từng câu | Cả đề" ngay ở
// thanh đầu; nút "Aa" mở bảng "Hiển thị" và nói rõ còn tùy chọn nào khi rê chuột hay đi bằng bàn phím.

const HINT = 'Tùy chọn hiển thị: cỡ chữ, kiểu chữ, sáng/tối';

async function enter(browser: Browser, page: Page, testInfo: TestInfo, letter: string) {
  const project = testInfo.project.name;
  const mark = project === 'desktop' ? 'D' : 'M';
  const code = `XCD${mark}${letter}${testInfo.repeatEachIndex}${testInfo.retry}`;
  const examiner = await examinerPage(browser, `e2e-xcd-gv-${project}`);
  await seedOpenSession(examiner, `${code}`, code, `XCD-${mark}-001`);
  await signIn(page, `e2e-xcd-sv-${project}`);
  await page.goto('/take');
  await page.getByLabel('Mã vào thi').fill(code);
  await page.getByRole('button', { name: 'Vào thi' }).click();
  await page.getByRole('button', { name: 'Bắt đầu làm bài' }).click();
  await page.waitForURL(/\/take\/attempts\//);
}

const header = (page: Page) => page.locator('header').first();
const toggle = (page: Page, name: 'Từng câu' | 'Cả đề') =>
  header(page).getByRole('button', { name, exact: true });
const questions = (page: Page) => page.getByRole('heading', { name: /^Câu \d/ });

/** Khoảng cách từ đáy thanh đầu tới đỉnh tiêu đề "Câu n" (px). */
async function below(page: Page, no: number) {
  const bar = await header(page).boundingBox();
  const box = await page.getByRole('heading', { name: new RegExp(`^Câu ${no}`) }).boundingBox();
  return (box?.y ?? -9999) - ((bar?.y ?? 0) + (bar?.height ?? 0));
}

test('màn rộng: nút gạt ở thanh đầu đổi cách xem bằng một lần bấm, giữ đúng câu đang xem, nhớ sau khi tải lại', async ({
  browser,
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'nút gạt chỉ có ở màn rộng');
  await page.setViewportSize({ width: 1280, height: 520 });
  await enter(browser, page, testInfo, 'A');

  await expect(toggle(page, 'Cả đề')).toHaveAttribute('aria-pressed', 'true');
  await expect(toggle(page, 'Từng câu')).toHaveAttribute('aria-pressed', 'false');
  await expect(questions(page)).toHaveCount(4);

  // Cuộn tới Câu 3 rồi đổi: Từng câu phải mở đúng Câu 3
  await page.getByRole('heading', { name: /^Câu 3/ }).evaluate((node) => {
    node.closest('[id^="item-"]')?.scrollIntoView({ block: 'start' });
    if (!node.closest('[id^="item-"]')) node.scrollIntoView({ block: 'start' });
  });
  const started = performance.now();
  await toggle(page, 'Từng câu').click();
  await expect(questions(page)).toHaveCount(1);
  await expect(page.getByRole('heading', { name: /^Câu 3/ })).toBeVisible();
  expect(performance.now() - started, 'đổi cách xem tức thì').toBeLessThan(1000);
  await expect(toggle(page, 'Từng câu')).toHaveAttribute('aria-pressed', 'true');

  // Sang Câu 4 rồi đổi lại Cả đề: Câu 4 nằm trong tầm nhìn, ngay dưới thanh đầu hoặc thấp hơn nếu đã hết trang
  await page.getByRole('button', { name: 'Câu tiếp' }).click();
  await toggle(page, 'Cả đề').click();
  await expect(questions(page)).toHaveCount(4);
  await expect(page.getByRole('heading', { name: /^Câu 4/ })).toBeInViewport();
  expect(await below(page, 4), 'Câu 4 không bị thanh đầu che').toBeGreaterThanOrEqual(0);
  await expect(page.getByRole('heading', { name: /^Câu 1/ })).not.toBeInViewport();

  await toggle(page, 'Từng câu').click();
  await page.reload();
  await expect(toggle(page, 'Từng câu')).toHaveAttribute('aria-pressed', 'true');
  await expect(questions(page)).toHaveCount(1);
});

test('màn rộng 900 px, đang mất kết nối: thanh đầu vẫn một hàng, không tràn ngang; hẹp hơn thì không có nút gạt', async ({
  browser,
  context,
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'nút gạt chỉ có ở màn rộng');
  await page.setViewportSize({ width: 900, height: 700 });
  await enter(browser, page, testInfo, 'B');
  await expect(questions(page)).toHaveCount(4); // đề đã tải xong rồi mới ngắt mạng
  await context.setOffline(true);
  await page.getByRole('radio', { name: 'Hà Nội' }).check();
  await expect(header(page)).toContainText(/Mất kết nối \(1 câu chưa lưu\)/, { timeout: 20_000 });
  await expect(toggle(page, 'Cả đề')).toBeVisible();
  expect(await overflow(page), 'không tràn ngang').toBe(0);
  // Một hàng: nút Nộp bài và nút gạt cùng độ cao, còn chỗ cho chip Mã đề (rộng tối đa 96 px)
  const submit = await header(page).getByRole('button', { name: 'Nộp bài' }).boundingBox();
  const one = await toggle(page, 'Từng câu').boundingBox();
  expect(Math.abs((submit?.y ?? 0) - (one?.y ?? 999))).toBeLessThan(8);
  const spare = await header(page).evaluate((node) => {
    const row = node.firstElementChild as HTMLElement;
    const style = getComputedStyle(row);
    const inner = row.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const parts = [...row.children] as HTMLElement[];
    const gaps = parseFloat(style.columnGap) * (parts.length - 1);
    // Khối bên phải đẩy bằng lề tự động nên đo theo bề rộng thật của từng khối
    return inner - gaps - parts.reduce((sum, part) => sum + part.getBoundingClientRect().width, 0);
  });
  expect(spare, 'còn chỗ cho chip Mã đề').toBeGreaterThanOrEqual(104);
  await context.setOffline(false);
  await page.setViewportSize({ width: 899, height: 700 });
  await expect(toggle(page, 'Từng câu')).toHaveCount(0);
});

test('nút Aa: ghi chú nói rõ còn tùy chọn gì, hiện khi rê chuột hay đi bằng bàn phím, Escape thì ẩn', async ({
  browser,
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'ghi chú chỉ dành cho chuột và bàn phím');
  await enter(browser, page, testInfo, 'C');
  const button = page.getByRole('button', { name: 'Hiển thị' });
  const tip = page.getByRole('tooltip');
  await expect(button).toHaveText('Aa');
  await expect(button).toHaveAccessibleDescription(HINT);
  await expect(tip).toBeHidden();

  await button.hover();
  await expect(tip).toBeVisible();
  await expect(tip).toHaveText(HINT);
  expect(await overflow(page), 'ghi chú không làm tràn ngang').toBe(0);
  await page.keyboard.press('Escape');
  await expect(tip).toBeHidden();
  await page.mouse.move(0, 400);
  await button.hover();
  await expect(tip).toBeVisible();
  await page.mouse.move(0, 400);
  await expect(tip).toBeHidden();

  // Bàn phím: Tab từ nút gạt sang nút Aa
  await toggle(page, 'Cả đề').focus();
  await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  await expect(tip).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(tip).toBeHidden();

  // Bấm vẫn mở bảng như cũ; đóng bảng bằng chuột thì ghi chú không dính lại
  await button.click();
  const dialog = page.getByRole('dialog', { name: 'Hiển thị' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await page.mouse.move(0, 400);
  await expect(tip).toBeHidden();
});

test('điện thoại: không có nút gạt ở thanh đầu, đổi trong bảng Aa như trước; chạm không để ghi chú dính lại', async ({
  browser,
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'chỉ điện thoại');
  await enter(browser, page, testInfo, 'D');
  await expect(questions(page)).toHaveCount(1);
  await expect(toggle(page, 'Từng câu')).toHaveCount(0);
  const button = page.getByRole('button', { name: 'Hiển thị' });
  await expect(button).toHaveText('Aa');
  await button.tap();
  const dialog = page.getByRole('dialog', { name: 'Hiển thị' });
  await dialog.getByText('Cả đề', { exact: true }).tap();
  await dialog.getByRole('button', { name: 'Đóng' }).tap();
  await expect(questions(page)).toHaveCount(4);
  await expect(page.getByRole('tooltip')).toBeHidden();
  expect(await overflow(page)).toBe(0);
});
