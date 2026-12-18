import { expect, test } from '@playwright/test';
import { signIn } from './take-support';
import { seedExam } from './van-choi-support';

// Ván chơi G6a (docs/plan/van-choi-xoa-va-bao-ve-ma-van.md mục 3.1): xóa ván đã Kết thúc. Ván chưa Hé lộ Vòng nào bị xóa
// hẳn; ván đã Hé lộ chỉ ẩn khỏi danh sách. Ván đang chơi không có nút Xóa. Đồng hồ thật (vòng 5 giây).

test('xóa ván đã kết thúc: chưa Hé lộ thì xóa hẳn, đã Hé lộ thì ẩn khỏi danh sách', async ({
  browser,
}, testInfo) => {
  const project = testInfo.project.name;
  const examiner = await (await browser.newContext()).newPage();
  const player = await (await browser.newContext()).newPage();
  await signIn(examiner, `e2e-vcx-gv-${project}`);
  await signIn(player, `e2e-vcx-sv-${project}`);
  await seedExam(examiner, `xoa ${project}`);

  // Dòng của ván trong danh sách (mã nằm cả trong nút Xóa nên tìm theo liên kết).
  const row = (code: string) => examiner.getByRole('link', { name: new RegExp(code) });

  const newGame = async () => {
    await examiner.goto('/examiner/games');
    await examiner.getByRole('button', { name: 'Tạo Ván chơi' }).first().click();
    const dialog = examiner.getByRole('dialog', { name: 'Tạo Ván chơi' });
    await dialog.getByLabel('Tìm Bộ đề đã Phát hành').fill(`de van choi xoa ${project}`);
    await dialog.getByRole('button', { name: new RegExp(`Đề Ván chơi xoa ${project}`) }).click();
    await dialog.getByRole('checkbox', { name: /Thủ đô của Việt Nam/ }).check();
    await dialog.getByLabel('Thời gian mỗi câu (giây)').fill('5');
    await dialog.getByRole('button', { name: 'Tạo ván' }).click();
    const code = (await examiner.getByTestId('game-code').textContent())?.replace(/\D/g, '') ?? '';
    expect(code).toMatch(/^\d{6}$/);
    return code;
  };

  // Ván 1: có Người chơi, mở một Vòng rồi Kết thúc, KHÔNG Hé lộ → xóa hẳn.
  const first = await newGame();
  await expect(examiner.getByRole('button', { name: /Xóa ván/ })).toHaveCount(0);
  await player.goto(`/play?code=${first}`);
  await player.getByRole('button', { name: 'Vào ván' }).click();
  await expect(player.getByText('Đã vào ván. Chờ Người ra đề bắt đầu…')).toBeVisible();
  await examiner.getByRole('button', { name: 'Bắt đầu câu 1' }).click();
  await expect(examiner.getByRole('button', { name: /Xóa ván/ })).toHaveCount(0);
  await examiner.getByRole('button', { name: 'Kết thúc ván' }).click();
  await examiner
    .getByRole('dialog', { name: 'Kết thúc ván' })
    .getByRole('button', { name: 'Kết thúc ván' })
    .click();
  await expect(examiner.getByText('Ván đã kết thúc')).toBeVisible();

  // Ván 2: Hé lộ một Vòng rồi Kết thúc → chỉ ẩn.
  const second = await newGame();
  await player.goto(`/play?code=${second}`);
  await player.getByRole('button', { name: 'Vào ván' }).click();
  await expect(player.getByText('Đã vào ván. Chờ Người ra đề bắt đầu…')).toBeVisible();
  await examiner.getByRole('button', { name: 'Bắt đầu câu 1' }).click();
  await examiner.getByRole('button', { name: 'Hé lộ' }).click();
  await examiner.getByRole('button', { name: 'Kết thúc ván' }).click();
  await examiner
    .getByRole('dialog', { name: 'Kết thúc ván' })
    .getByRole('button', { name: 'Kết thúc ván' })
    .click();
  await expect(examiner.getByText('Ván đã kết thúc')).toBeVisible();

  // Danh sách: cả hai ván hiện, mỗi ván đã kết thúc có nút Xóa.
  await examiner.goto('/examiner/games');
  await expect(row(first)).toBeVisible();
  await expect(row(second)).toBeVisible();

  // Xóa ván 1: hộp xác nhận nói số Người chơi và gợi ý Excel; xác nhận → báo "Đã xóa ván."
  await examiner.getByRole('button', { name: new RegExp(`Xóa ván\\s*${first}`) }).click();
  const dialog1 = examiner.getByRole('dialog', { name: `Xóa ván ${first}?` });
  await expect(dialog1.getByText(/Ván có 1 Người chơi/)).toBeVisible();
  await expect(dialog1.getByRole('link', { name: 'Tải Excel tổng kết' })).toBeVisible();
  await dialog1.getByRole('button', { name: 'Xóa ván' }).click();
  await expect(examiner.getByText('Đã xóa ván.', { exact: true })).toBeVisible();
  await expect(row(first)).toHaveCount(0);

  // Xóa ván 2 (đã Hé lộ): thông báo nói là xóa khỏi danh sách, dữ liệu giữ lại.
  await examiner.getByRole('button', { name: new RegExp(`Xóa ván\\s*${second}`) }).click();
  const dialog2 = examiner.getByRole('dialog', { name: `Xóa ván ${second}?` });
  await dialog2.getByRole('button', { name: 'Xóa ván' }).click();
  await expect(examiner.getByText(/Đã xóa ván khỏi danh sách/)).toBeVisible();
  await expect(row(second)).toHaveCount(0);

  // Tải lại: vẫn không còn; ván ẩn không mở được bằng đường dẫn cũ.
  await examiner.reload();
  await expect(row(first)).toHaveCount(0);
  await expect(row(second)).toHaveCount(0);
});
