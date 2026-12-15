import { expect, test } from '@playwright/test';
import { signIn } from './take-support';
import { seedExam } from './van-choi-support';

// Ván chơi G4b2 (docs/plan/van-choi-g3-g4.md mục 4.2): chế độ đội. Hai người chơi, hai đội: Người ra đề chọn "2 đội" lúc tạo,
// bấm "Chia 2 đội" ở sảnh, mỗi điện thoại thấy đội của mình, sau Hé lộ có bảng điểm đội ở Bảng điều khiển và trên Màn chiếu.

test('ván theo đội: chia đội ở sảnh, điện thoại thấy đội, bảng điểm đội sau Hé lộ', async ({
  browser,
}, testInfo) => {
  const project = testInfo.project.name;
  const examiner = await (await browser.newContext()).newPage();
  const one = await (await browser.newContext()).newPage();
  const two = await (await browser.newContext()).newPage();
  await signIn(examiner, `e2e-vd-gv-${project}`);
  await signIn(one, `e2e-vd-sv1-${project}`);
  await signIn(two, `e2e-vd-sv2-${project}`);
  const examId = await seedExam(examiner, project);

  await examiner.goto(`/examiner/exams/${examId}`);
  await examiner.goto('/examiner/games');
  await examiner.getByRole('button', { name: 'Tạo Ván chơi' }).first().click();
  const dialog = examiner.getByRole('dialog', { name: 'Tạo Ván chơi' });
  await dialog.getByLabel('Tìm Bộ đề đã Phát hành').fill(`de van choi ${project}`);
  await dialog.getByRole('button', { name: new RegExp(`Đề Ván chơi ${project}`) }).click();
  await dialog
    .getByRole('button', { name: `Chọn cả các câu đang hiện của Chủ đề Địa lý ${project}` })
    .click();
  await dialog.getByLabel('Thời gian mỗi câu (giây)').fill('5');
  await expect(dialog.getByLabel('Chế độ đội')).toHaveValue('0');
  await dialog.getByLabel('Chế độ đội').selectOption('2');
  await dialog.getByRole('button', { name: 'Tạo ván' }).click();
  await expect(examiner.getByRole('heading', { name: 'Ván chơi', exact: true })).toBeVisible();
  const code = (await examiner.getByTestId('game-code').textContent())?.replace(/\D/g, '') ?? '';
  expect(code).toMatch(/^\d{6}$/);
  const gameId = /\/games\/([^/?#]+)/.exec(examiner.url())?.[1] ?? '';

  for (const phone of [one, two]) {
    await phone.goto(`/play?code=${code}`);
    await phone.getByRole('button', { name: 'Vào ván' }).click();
    await expect(phone.getByText('Đã vào ván. Chờ Người ra đề bắt đầu…')).toBeVisible();
  }
  await expect(examiner.getByRole('heading', { name: 'Người chơi (2)' })).toBeVisible();

  // Sảnh: chưa chia thì chưa có đội; sau khi chia, hai người ở hai đội khác nhau.
  const split = examiner.getByRole('button', { name: 'Chia 2 đội' });
  await expect(split).toBeEnabled();
  await split.click();
  await expect(examiner.getByRole('button', { name: 'Chia lại 2 đội' })).toBeVisible();
  const teamsOnHost = examiner.locator('section[aria-labelledby="players-heading"] li');
  await expect(teamsOnHost.filter({ hasText: /Đội (Đỏ|Xanh dương)/ })).toHaveCount(2);
  await expect(teamsOnHost.filter({ hasText: 'Đội Đỏ' })).toHaveCount(1);
  await expect(one.getByText(/Bạn thuộc\s*Đội (Đỏ|Xanh dương)/)).toBeVisible();
  await expect(two.getByText(/Bạn thuộc\s*Đội (Đỏ|Xanh dương)/)).toBeVisible();

  const stage = await examiner.context().newPage();
  await stage.goto(`/examiner/games/${gameId}/stage`);

  // Câu 1: người ở đội Đỏ chọn đúng (A), người ở đội Xanh dương chọn sai (B).
  await examiner.getByRole('button', { name: 'Bắt đầu câu 1' }).click();
  for (const phone of [one, two]) {
    const red = await phone.getByText(/Bạn thuộc\s*Đội Đỏ/).count();
    await phone.getByRole('button', { name: red ? /Hà Nội/ : /Huế/ }).click();
    await phone.getByRole('button', { name: 'Chốt' }).click();
  }
  await examiner.getByRole('button', { name: 'Hé lộ' }).click();
  const board = examiner.getByRole('region', { name: 'Bảng điểm đội' });
  await expect(board).toBeVisible();
  await expect(board.getByRole('listitem').first()).toContainText('Đội Đỏ');
  await expect(board.getByRole('listitem').nth(1)).toContainText('Đội Xanh dương');
  await expect(board.getByRole('listitem').nth(1)).toContainText('0 điểm');
  await expect(examiner.getByRole('region', { name: '5 người dẫn đầu' })).toBeVisible();

  // Kết thúc: Màn chiếu hiện bảng điểm đội thay bảng cá nhân.
  await examiner.getByRole('button', { name: 'Kết thúc ván' }).click();
  await examiner
    .getByRole('dialog', { name: 'Kết thúc ván' })
    .getByRole('button', { name: 'Kết thúc ván' })
    .click();
  await expect(stage.getByRole('heading', { name: 'Bảng điểm đội' })).toBeVisible();
  await expect(stage.getByRole('heading', { name: 'Bảng vinh danh' })).toHaveCount(0);
});
