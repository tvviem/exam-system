import { expect, type Page, test } from '@playwright/test';

// Thiết bị quen (ADR-0010): cả phòng chung một địa chỉ mạng, bạn bên cạnh gõ sai mật khẩu của mình vẫn không chặn được mình trên
// máy đã từng đăng nhập.

const attempt = async (page: Page, username: string, password: string) => {
  await page.goto('/login');
  await page.getByLabel('Tên đăng nhập hoặc email').fill(username);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
};
const signedIn = (page: Page) => page.waitForURL((url) => !url.pathname.startsWith('/login'));

test('người khác gõ sai 5 lần cùng địa chỉ: máy lạ bị tạm chặn, máy quen vẫn đăng nhập được', async ({
  browser,
}, testInfo) => {
  // Chạy lại phải dùng tài khoản chưa bị khóa tạm: lần thử lại bỏ qua bước đã làm bẩn bộ đếm của máy lạ.
  test.skip(testInfo.retry > 0, 'khóa tạm 15 phút còn từ lần chạy trước');
  const username = `e2e-quen-${testInfo.project.name}`;
  const own = await browser.newContext();
  const mine = await own.newPage();
  await attempt(mine, username, 'mat-khau-on-dinh');
  await signedIn(mine);
  const device = (await own.cookies()).find((cookie) => cookie.name === 'exam_kd');
  expect(device).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/api' });
  // Hết phiên (không phải xóa cả trình duyệt): cookie thiết bị còn.
  await own.clearCookies({ name: 'exam_sid' });

  const stranger = await (await browser.newContext()).newPage();
  for (let i = 0; i < 5; i++) {
    await attempt(stranger, username, 'doan-mo-mat-khau');
    await expect(stranger.getByRole('alert')).toContainText('không đúng');
  }
  await attempt(stranger, username, 'mat-khau-on-dinh');
  await expect(stranger.getByRole('alert')).toContainText('Tạm thời không đăng nhập được');

  await attempt(mine, username, 'mat-khau-on-dinh');
  await signedIn(mine);
  await stranger.context().close();
  await own.close();
});
