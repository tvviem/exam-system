import { readFile } from 'node:fs/promises';
import { type Download, expect, type Page, test } from '@playwright/test';
import { examinerPage, ORIGIN, overflow, seedOpenSession, signIn } from './take-support';

// Hộp "Xuất bài làm" (loại Phiếu kết quả) ở trang Kết quả (docs/plan/xuat-bai-lam-thiet-ke.md mục 3).

const headers = { origin: ORIGIN };

async function bytes(download: Download) {
  return readFile((await download.path()) as string);
}

async function downloadFrom(page: Page, action: () => Promise<void>) {
  const waiting = page.waitForEvent('download');
  await action();
  return waiting;
}

test('chủ Phiên thi tải Phiếu kết quả sau Công bố: cả phòng, người đã chọn, zip; nhớ lựa chọn', async ({
  browser,
}, testInfo) => {
  test.setTimeout(150_000);
  const project = testInfo.project.name;
  const L = project === 'desktop' ? 'D' : 'M';
  const code = `PKQ${L}${Date.now() % 100000}`;
  const examiner = await examinerPage(browser, `e2e-pkq-gv-${project}`);
  const sessionId = await seedOpenSession(examiner, `pkq-${project}`, code, `PKQ-${L}-001`);
  const post = async (url: string, data: unknown = {}) => {
    const res = await examiner.request.post(url, { headers, data });
    expect(res.ok(), await res.text()).toBe(true);
    return res;
  };
  await post(`/api/sessions/${sessionId}/roster`, { codes: [`PKQ-${L}-002`] });

  // Người thứ nhất làm câu chọn một rồi nộp; người thứ hai không vào thi.
  const context = await browser.newContext({ baseURL: ORIGIN });
  const candidate = await context.newPage();
  await signIn(candidate, `e2e-pkq-sv1-${project}`);
  expect((await candidate.request.post('/api/take/join', { headers, data: { code } })).ok()).toBe(
    true,
  );
  const start = await (
    await candidate.request.post(`/api/take/sessions/${sessionId}/start`, { headers, data: {} })
  ).json();
  await candidate.request.post(`/api/take/attempts/${start.attempt.id}/submit`, {
    headers,
    data: {},
  });
  await context.close();
  await post(`/api/sessions/${sessionId}/close-entry`);

  // Chưa Công bố: nút vô hiệu và nói vì sao
  await examiner.goto(`/examiner/sessions/${sessionId}?tab=results`);
  const open = examiner.getByRole('button', { name: 'Xuất bài làm' });
  await expect(open).toBeDisabled();
  await expect(examiner.getByText('Xuất bài làm được sau khi Công bố kết quả.')).toBeVisible();
  await expect(examiner.getByRole('checkbox', { name: /^Chọn / })).toHaveCount(0);

  await examiner.request.get(`/api/sessions/${sessionId}/results`);
  await expect
    .poll(async () =>
      (
        await examiner.request.post(`/api/sessions/${sessionId}/release`, {
          headers,
          data: { appealPeriodDays: 0 },
        })
      ).status(),
    )
    .toBe(200);
  await examiner.reload();
  await expect(open).toBeEnabled();
  expect(await overflow(examiner), 'trang Kết quả').toBe(0);

  // Cả phòng, một PDF
  await open.click();
  const dialog = examiner.getByRole('dialog', { name: 'Xuất bài làm' });
  await expect(dialog.getByRole('radio', { name: /^Phiếu kết quả/ })).toBeChecked();
  await expect(dialog.getByRole('radio', { name: 'Cả phòng (1 có bài, 1 không)' })).toBeChecked();
  await expect(dialog.getByRole('radio', { name: 'Đã chọn trong bảng (0)' })).toBeDisabled();
  await expect(dialog.getByRole('radio', { name: 'Một tệp PDF' })).toBeChecked();
  await expect(dialog.locator('summary')).toHaveText('Phần hiển thị (đang bật hết)');
  expect(await overflow(examiner), 'hộp Xuất').toBe(0);
  const started = performance.now();
  const pdf = await downloadFrom(examiner, () =>
    dialog.getByRole('button', { name: 'Tải Phiếu về' }).click(),
  );
  console.info(`[${project}] tải Phiếu: ${(performance.now() - started).toFixed(0)} ms`);
  expect(performance.now() - started).toBeLessThan(2000);
  expect(pdf.suggestedFilename()).toMatch(/^phieu-ket-qua-.*\.pdf$/);
  expect((await bytes(pdf)).subarray(0, 5).toString()).toBe('%PDF-');
  await expect(dialog).toBeHidden();

  // Chỉ người không làm bài: báo rõ, giữ nguyên lựa chọn
  const choose = (name: RegExp) => examiner.getByRole('checkbox', { name }).first();
  await choose(/^Chọn Lê Vắng Mặt/).check();
  await open.click();
  await expect(dialog.getByRole('radio', { name: 'Đã chọn trong bảng (1)' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Tải Phiếu về' }).click();
  await expect(dialog.getByRole('alert')).toContainText(
    'Chưa có ai trong số đã chọn có bài đã nộp',
  );
  await expect(dialog.getByRole('radio', { name: 'Đã chọn trong bảng (1)' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Hủy' }).click();

  // Thêm người có bài, zip, tắt một phần
  await choose(/^Chọn Trần Làm Bài/).check();
  await open.click();
  await dialog.getByRole('radio', { name: 'Zip, mỗi người một tệp (kèm Excel)' }).check();
  await dialog.locator('summary').click();
  await dialog.getByRole('checkbox', { name: 'Chỗ ký Người dự thi' }).uncheck();
  const request = examiner.waitForRequest((r) => r.url().endsWith('/results/sheets'));
  const zip = await downloadFrom(examiner, () =>
    dialog.getByRole('button', { name: 'Tải Phiếu về' }).click(),
  );
  const body = (await request).postDataJSON();
  expect(body.userIds).toHaveLength(2);
  expect(body).toMatchObject({ file: 'zip', show: { candidateSignature: false, chosen: true } });
  expect(zip.suggestedFilename()).toMatch(/\.zip$/);
  expect((await bytes(zip)).subarray(0, 2).toString()).toBe('PK');

  await examiner.reload();
  await open.click();
  await expect(
    dialog.getByRole('radio', { name: 'Zip, mỗi người một tệp (kèm Excel)' }),
  ).toBeChecked();
  await expect(dialog.locator('summary')).toHaveText('Phần hiển thị (đang tắt 1)');
});
