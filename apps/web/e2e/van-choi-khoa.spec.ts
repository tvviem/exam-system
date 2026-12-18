import { expect, test } from '@playwright/test';
import { signIn } from './take-support';
import { seedExam } from './van-choi-support';

// Ván chơi G6c (docs/plan/van-choi-xoa-va-bao-ve-ma-van.md mục 3.2, Q637–Q639): ván tự khóa khi bắt đầu câu 1 nên người mới bị
// từ chối; Người ra đề mở khóa thì người đó vào được và hiện ở nhóm "Vào sau khi ván đã bắt đầu"; Mời ra thì điện thoại của
// người đó báo không còn trong ván và gõ lại mã cũng không vào được. Đồng hồ thật.

test('Khóa ván, vào muộn và Mời ra', async ({ browser }, testInfo) => {
  const project = testInfo.project.name;
  const examiner = await (await browser.newContext()).newPage();
  const first = await (await browser.newContext()).newPage();
  const late = await (await browser.newContext()).newPage();
  await signIn(examiner, `e2e-vck-gv-${project}`);
  await signIn(first, `e2e-vck-sv1-${project}`);
  await signIn(late, `e2e-vck-sv2-${project}`);
  await seedExam(examiner, `khoa ${project}`);

  await examiner.goto('/examiner/games');
  await examiner.getByRole('button', { name: 'Tạo Ván chơi' }).first().click();
  const dialog = examiner.getByRole('dialog', { name: 'Tạo Ván chơi' });
  await dialog.getByLabel('Tìm Bộ đề đã Phát hành').fill(`de van choi khoa ${project}`);
  await dialog.getByRole('button', { name: new RegExp(`Đề Ván chơi khoa ${project}`) }).click();
  await dialog.getByRole('checkbox', { name: /Thủ đô của Việt Nam/ }).check();
  // Mặc định bật "Tự khóa khi bắt đầu câu 1".
  await expect(dialog.getByRole('checkbox', { name: /Tự khóa khi bắt đầu câu 1/ })).toBeChecked();
  await dialog.getByLabel('Thời gian mỗi câu (giây)').fill('30');
  await dialog.getByRole('button', { name: 'Tạo ván' }).click();
  const code = (await examiner.getByTestId('game-code').textContent())?.replace(/\D/g, '') ?? '';
  expect(code).toMatch(/^\d{6}$/);

  const joinWith = async (page: typeof first) => {
    await page.goto(`/play?code=${code}`);
    await page.getByRole('button', { name: 'Vào ván' }).click();
  };

  // Người đầu vào ở sảnh; bắt đầu câu 1 thì ván tự khóa.
  await joinWith(first);
  await expect(first.getByText('Đã vào ván. Chờ Người ra đề bắt đầu…')).toBeVisible();
  const lock = examiner.getByRole('checkbox', { name: /Khóa ván/ });
  await expect(lock).not.toBeChecked();
  await examiner.getByRole('button', { name: 'Bắt đầu câu 1' }).click();
  await expect(lock).toBeChecked();

  // Người mới bị từ chối vì ván khóa.
  await joinWith(late);
  await expect(late.getByText(/Ván này đã khóa, không nhận thêm người chơi/)).toBeVisible();

  // Mở khóa: người đó vào được, hiện ở nhóm "Vào sau khi ván đã bắt đầu".
  await lock.uncheck();
  await expect(lock).not.toBeChecked();
  await joinWith(late);
  await expect(late.getByText('Câu 1/1')).toBeVisible();
  await expect(
    examiner.getByRole('heading', { name: 'Vào sau khi ván đã bắt đầu (1)' }),
  ).toBeVisible();

  // Mời ra: điện thoại của người đó báo không còn trong ván; gõ lại mã cũng không vào được.
  await examiner.getByRole('button', { name: /Mời Người Chơi Khóa 2 .* ra khỏi ván/ }).click();
  const confirm = examiner.getByRole('dialog', { name: /Mời Người Chơi Khóa 2 .* ra khỏi ván\?/ });
  await confirm.getByRole('button', { name: 'Mời ra' }).click();
  await expect(late.getByText(/Bạn không còn trong ván này/)).toBeVisible();
  await expect(examiner.getByRole('heading', { name: /Vào sau khi ván đã bắt đầu/ })).toHaveCount(
    0,
  );
  await late.getByRole('link', { name: 'Nhập mã ván khác' }).click();
  await late.getByLabel('Mã ván').fill(code);
  await late.getByRole('button', { name: 'Vào ván' }).click();
  await expect(late.getByText('Không tìm thấy dữ liệu.')).toBeVisible();

  // Người đầu vẫn ở trong ván.
  await expect(first.getByText('Câu 1/1')).toBeVisible();
});
