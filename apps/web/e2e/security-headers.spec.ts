import { expect, type Page, test } from '@playwright/test';

// Chính sách nội dung (infra/containers/security-headers.conf) không được chặn thứ gì ứng dụng cần. Máy chủ xem trước dùng đúng
// file cấu hình đó, nên các bài E2E khác cũng chạy dưới chính sách này.

const collectViolations = async (page: Page) => {
  const violations: string[] = [];
  await page.exposeFunction('reportViolation', (text: string) => violations.push(text));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      (window as unknown as { reportViolation: (text: string) => void }).reportViolation(
        `${event.violatedDirective} chặn ${event.blockedURI || 'inline'} ở ${location.pathname} (từ ${event.sourceFile}:${event.lineNumber}:${event.columnNumber})`,
      );
    });
  });
  return violations;
};

test('mọi trang có tiêu đề bảo vệ và chính sách không chặn gì của ứng dụng', async ({
  page,
}, testInfo) => {
  const violations = await collectViolations(page);
  const response = await page.goto('/login');
  expect(response?.headers()['content-security-policy']).toContain("default-src 'self'");
  expect(response?.headers()['x-frame-options']).toBe('DENY');

  await page.getByLabel('Tên đăng nhập hoặc email').fill(`e2e-tag-${testInfo.project.name}`);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('mat-khau-on-dinh');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
  // Trình soạn (công thức KaTeX, khối mã) và vài màn chính của Người ra đề.
  for (const path of [
    '/examiner/questions/new',
    '/examiner/questions',
    '/examiner/questions/import',
    '/examiner/sessions',
    '/account',
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await page.waitForLoadState('networkidle');
  }
  expect(violations).toEqual([]);
});

test('đoạn mã chèn không có nonce bị chặn', async ({ page }) => {
  const violations = await collectViolations(page);
  await page.goto('/login');
  const ran = await page.evaluate(async () => {
    const script = document.createElement('script');
    script.textContent = 'window.__chen = true';
    document.body.append(script);
    await new Promise((resolve) => setTimeout(resolve, 50));
    return (window as unknown as { __chen?: boolean }).__chen === true;
  });
  expect(ran).toBe(false);
  expect(violations.some((text) => text.startsWith('script-src'))).toBe(true);
});
