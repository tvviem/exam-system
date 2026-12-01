import { expect, test } from '@playwright/test';
import { examinerPage, ORIGIN, overflow, seedVariantSession, signIn } from './take-support';

// Xem lại sau Công bố hiện Mã đề, hướng dẫn chung, tên và hướng dẫn của Phần đúng chỗ như lúc làm bài (Q566).

const headers = { origin: ORIGIN };

test('Kết quả: Mã đề của bạn, hướng dẫn làm bài, tên Phần và hướng dẫn Phần ở câu đầu của Phần', async ({
  browser,
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const project = testInfo.project.name;
  const L = project === 'desktop' ? 'D' : 'M';
  const code = `RVF${L}${Date.now() % 100000}`;
  const examiner = await examinerPage(browser, `e2e-rvf-gv-${project}`);
  const sessionId = await seedVariantSession(examiner, `rvf-${project}`, code, `RVF-${L}-001`, {
    reviewAfterRelease: true,
  });
  await signIn(page, `e2e-rvf-sv-${project}`);
  expect((await page.request.post('/api/take/join', { headers, data: { code } })).ok()).toBe(true);
  const start = await (
    await page.request.post(`/api/take/sessions/${sessionId}/start`, { headers, data: {} })
  ).json();
  await page.request.post(`/api/take/attempts/${start.attempt.id}/submit`, { headers, data: {} });
  await examiner.request.post(`/api/sessions/${sessionId}/close-entry`, { headers, data: {} });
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

  await page.goto(`/take/results/${sessionId}`);
  await expect(page.getByText(/^Mã đề của bạn: Đề [12]$/)).toBeVisible();
  const guide = page.getByText('Thời gian làm bài ba mươi phút.');
  await expect(guide).toBeHidden();
  await page.getByText('Hướng dẫn làm bài', { exact: true }).click();
  await expect(guide).toBeVisible();

  const card = page.getByTestId('result-item');
  await expect(card.getByText('Phần I. Trắc nghiệm')).toBeVisible();
  await expect(card.getByText('Hướng dẫn riêng của Phần một')).toBeVisible();
  const next = page.getByRole('button', { name: 'Câu sau' }).filter({ visible: true });
  await next.click();
  await expect(card.getByText('Phần I. Trắc nghiệm')).toBeVisible();
  await expect(card.getByText('Hướng dẫn riêng của Phần một')).toHaveCount(0);
  expect(await overflow(page)).toBe(0);
});
