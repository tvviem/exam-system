import { expect, test } from '@playwright/test';
import { signIn } from './take-support';

// Ván chơi G6b (docs/plan/van-choi-xoa-va-bao-ve-ma-van.md mục 3.2, Q636): nhập sai Mã ván năm lần thì điện thoại báo phải
// chờ, kể cả khi sau đó gõ đúng mã. Dùng tài khoản riêng vì tài khoản bị khóa 5 phút (chạy lại cục bộ trong 5 phút thì xóa Redis dev trước).

test('nhập sai Mã ván quá nhiều lần: báo thử lại sau vài phút', async ({ browser }, testInfo) => {
  const player = await (await browser.newContext()).newPage();
  await signIn(player, `e2e-vcn-sv-${testInfo.project.name}`);
  await player.goto('/play');
  const field = player.getByLabel('Mã ván');
  const join = player.getByRole('button', { name: 'Vào ván' });

  // Bốn lần sai đầu: báo không tìm thấy, chưa bị khóa.
  for (let i = 0; i < 4; i++) {
    await field.fill(`00000${i}`);
    await join.click();
    await expect(player.getByText('Không tìm thấy dữ liệu.')).toBeVisible();
  }
  // Lần sai thứ năm vẫn báo không tìm thấy, và từ lần sau là bị khóa.
  await field.fill('000005');
  await join.click();
  await expect(player.getByText('Không tìm thấy dữ liệu.')).toBeVisible();
  await field.fill('000006');
  await join.click();
  await expect(
    player.getByText('Bạn nhập sai Mã ván quá nhiều lần. Hãy thử lại sau 5 phút.'),
  ).toBeVisible();
});
