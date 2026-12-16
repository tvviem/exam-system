import { expect, test } from '@playwright/test';
import { signIn } from './take-support';
import { CLUSTER_LEAD, STATEMENTS, seedClusterExam } from './van-choi-support';

// Ván chơi G4c2 (docs/plan/van-choi-g3-g4.md mục 4.3): một Câu chùm đúng/sai hai Mệnh đề (đúng, sai) thành hai Vòng, mỗi Vòng
// một Mệnh đề với hai đảo Đúng và Sai. Phần dẫn chung; Mệnh đề của Vòng sau không lộ ở Vòng trước. Đồng hồ thật (vòng 5 giây).

test('Câu chùm đúng/sai: mỗi Mệnh đề một Vòng, Đúng và Sai, Mệnh đề sau không lộ trước', async ({
  browser,
}, testInfo) => {
  const project = testInfo.project.name;
  const examiner = await (await browser.newContext()).newPage();
  const player = await (await browser.newContext()).newPage();
  await signIn(examiner, `e2e-vcc-gv-${project}`);
  await signIn(player, `e2e-vcc-sv-${project}`);
  const examId = await seedClusterExam(examiner, project);
  void examId;

  // Hộp tạo ván: Câu chùm hiện số Mệnh đề; số Vòng là số Mệnh đề; Câu chùm không tính vào "có Lời giải".
  await examiner.goto('/examiner/games');
  await examiner.getByRole('button', { name: 'Tạo Ván chơi' }).first().click();
  const dialog = examiner.getByRole('dialog', { name: 'Tạo Ván chơi' });
  await dialog.getByLabel('Tìm Bộ đề đã Phát hành').fill(`de chum ${project}`);
  await dialog.getByRole('button', { name: new RegExp(`Đề chùm ${project}`) }).click();
  await expect(
    dialog.getByText('Câu chùm đúng/sai: 2 Mệnh đề, mỗi Mệnh đề một Vòng'),
  ).toBeVisible();
  await dialog.getByRole('checkbox', { name: /Cho hàm số/ }).check();
  await expect(dialog.getByText('Đã chọn 1 câu · 2 Vòng · khoảng 1 phút')).toBeVisible();
  await expect(dialog.getByText(/câu đã chọn có Lời giải/)).toHaveCount(0);
  await dialog.getByLabel('Thời gian mỗi câu (giây)').fill('5');
  await dialog.getByRole('button', { name: 'Tạo ván' }).click();
  const code = (await examiner.getByTestId('game-code').textContent())?.replace(/\D/g, '') ?? '';
  expect(code).toMatch(/^\d{6}$/);
  const gameId = /\/games\/([^/?#]+)/.exec(examiner.url())?.[1] ?? '';
  const stage = await examiner.context().newPage();
  await stage.goto(`/examiner/games/${gameId}/stage`);

  await player.goto(`/play?code=${code}`);
  await player.getByRole('button', { name: 'Vào ván' }).click();
  await expect(player.getByText('Đã vào ván. Chờ Người ra đề bắt đầu…')).toBeVisible();
  await expect(stage.getByText('1 người đã vào')).toBeVisible();

  // Vòng 1, Mệnh đề a (đúng): Phần dẫn chung, một Mệnh đề, hai đảo Đúng và Sai; Mệnh đề b chưa lộ.
  await examiner.getByRole('button', { name: 'Bắt đầu câu 1' }).click();
  await expect(player.getByText('Câu 1/2')).toBeVisible();
  const phoneA = player.getByRole('region', { name: 'Mệnh đề a', exact: true });
  await expect(phoneA).toContainText(STATEMENTS[0] as string);
  await expect(player.getByText(CLUSTER_LEAD, { exact: false }).first()).toBeVisible();
  await expect(player.getByRole('button', { name: /Đúng/ })).toBeVisible();
  await expect(player.getByRole('button', { name: /Sai/ })).toBeVisible();
  await expect(player.getByText(STATEMENTS[1] as string)).toHaveCount(0);
  await expect(stage.getByRole('region', { name: 'Mệnh đề a', exact: true })).toContainText(
    STATEMENTS[0] as string,
  );
  await expect(stage.getByText(STATEMENTS[1] as string)).toHaveCount(0);
  await expect(examiner.getByRole('region', { name: 'Mệnh đề a', exact: true })).toContainText(
    STATEMENTS[0] as string,
  );
  await player.getByRole('button', { name: /Đúng/ }).click();
  await player.getByRole('button', { name: 'Chốt' }).click();
  await expect(examiner.getByText('Đã chốt: 1/1')).toBeVisible();
  await examiner.getByRole('button', { name: 'Hé lộ' }).click();
  await expect(player.getByText(/^Đúng! \+1\.\d{3} điểm$/)).toBeVisible();

  // Vòng 2, Mệnh đề b (sai): chọn Đúng nên sai; đáp án là B (Sai).
  await examiner.getByRole('button', { name: 'Bắt đầu câu 2' }).click();
  await expect(player.getByText('Câu 2/2')).toBeVisible();
  await expect(player.getByRole('region', { name: 'Mệnh đề b', exact: true })).toContainText(
    STATEMENTS[1] as string,
  );
  await expect(player.getByRole('region', { name: 'Mệnh đề a', exact: true })).toHaveCount(0);
  await player.getByRole('button', { name: /Đúng/ }).click();
  await player.getByRole('button', { name: 'Chốt' }).click();
  await examiner.getByRole('button', { name: 'Hé lộ' }).click();
  await expect(player.getByText('Chưa đúng. Đáp án: B')).toBeVisible();
});
