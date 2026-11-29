import { expect, test } from '@playwright/test';
import { examinerPage, ORIGIN, signIn } from './take-support';

// Q565: hình trong câu hỏi hiện ở màn xem lại Kết quả (và khi phóng to), khi Phiên thi cho xem lại đề.

const headers = { origin: ORIGIN };
const rich = (value: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: value }] }],
});

test('hình trong câu hiện khi xem lại Kết quả, phóng to cũng hiện', async ({ browser }, info) => {
  test.setTimeout(90_000);
  const project = info.project.name;
  const L = project === 'desktop' ? 'D' : 'M';
  const examiner = await examinerPage(browser, `e2e-hxl-gv-${project}`);
  const post = async (url: string, data: unknown) => {
    const res = await examiner.request.post(url, { headers, data });
    expect(res.ok(), await res.text()).toBe(true);
    return res.json().catch(() => null);
  };
  const png = await examiner.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 480, height: 200 });
    const paint = canvas.getContext('2d') as CanvasRenderingContext2D;
    paint.fillStyle = '#0f6e5c';
    paint.fillRect(0, 0, 480, 200);
    return canvas.toDataURL('image/png').split(',')[1] as string;
  });
  const uploaded = await examiner.request.post('/api/illustrations', {
    headers,
    multipart: {
      file: { name: 'h.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') },
    },
  });
  expect(uploaded.ok(), await uploaded.text()).toBe(true);
  const imageId = (await uploaded.json()).id as string;
  await expect
    .poll(async () => (await examiner.request.get(`/api/media/${imageId}/480`)).status(), {
      timeout: 20_000,
    })
    .toBe(200);

  const topic = await post('/api/topics', { name: `Hình xem lại ${project} ${info.retry}` });
  const question = await post('/api/questions', {
    type: 'single_choice',
    topicId: topic.id,
    tags: [],
    defaultPoints: 1,
    stem: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Xem hình rồi chọn.' }] },
        { type: 'image', attrs: { illustrationId: imageId, alt: 'Hình minh họa' } },
      ],
    },
    payload: {
      options: [
        { id: 'o1', content: rich('Có') },
        { id: 'o2', content: rich('Không') },
      ],
      key: ['o1'],
      shuffleOptions: false,
    },
  });
  const exam = await post('/api/exams', { title: `Đề hình ${project} ${info.retry}` });
  const saved = await examiner.request.put(`/api/exams/${exam.id}`, {
    headers,
    data: {
      title: exam.title,
      instructions: rich('Làm bài'),
      version: exam.version,
      sections: [
        {
          id: exam.sections[0].id,
          title: null,
          instructions: { type: 'doc', content: [{ type: 'paragraph' }] },
          items: [{ questionId: question.id, points: 1 }],
        },
      ],
    },
  });
  await post(`/api/exams/${exam.id}/publish`, { version: (await saved.json()).version });
  const code = `HXL${L}${Date.now() % 100000}`;
  const session = await post('/api/sessions', {
    examId: exam.id,
    title: `Ca hình ${project}`,
    opensAt: new Date(Date.now() - 600_000).toISOString(),
    closesAt: new Date(Date.now() + 3_600_000).toISOString(),
    durationMinutes: 30,
    accessCode: code,
    reviewAfterRelease: true,
  });
  await post(`/api/sessions/${session.id}/roster`, { codes: [`HXL-${L}-001`] });

  const context = await browser.newContext({ ...info.project.use, baseURL: ORIGIN });
  const page = await context.newPage();
  await signIn(page, `e2e-hxl-sv-${project}`);
  expect((await page.request.post('/api/take/join', { headers, data: { code } })).ok()).toBe(true);
  const start = await (
    await page.request.post(`/api/take/sessions/${session.id}/start`, { headers, data: {} })
  ).json();
  await page.request.post(`/api/take/attempts/${start.attempt.id}/submit`, { headers, data: {} });
  await post(`/api/sessions/${session.id}/close-entry`, {});
  await post(`/api/sessions/${session.id}/release`, { appealPeriodDays: 0 });

  await page.goto(`/take/results/${session.id}`);
  const card = page.getByTestId('result-item');
  const loaded = (selector: ReturnType<typeof page.locator>) =>
    expect
      .poll(() => selector.evaluate((image) => (image as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
  await card.locator('figure').scrollIntoViewIfNeeded(); // ảnh tải lười
  const picture = card.getByRole('img', { name: 'Hình minh họa' });
  await loaded(picture);
  await expect(card.getByText('Không hiển thị được hình này')).toHaveCount(0);
  await card.getByRole('button', { name: 'Xem hình lớn: Hình minh họa' }).click();
  await loaded(page.getByRole('dialog').getByRole('img', { name: 'Hình minh họa' }));
});
