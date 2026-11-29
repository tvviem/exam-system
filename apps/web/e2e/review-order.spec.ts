import { expect, test } from '@playwright/test';
import { examinerPage, ORIGIN, signIn } from './take-support';

// Xem lại sau Công bố xếp Phương án đúng thứ tự đã thấy lúc làm bài; màn Phúc khảo của Người ra đề ghi chữ cái Người dự thi
// đã thấy (docs/plan/xuat-bai-lam-thiet-ke.md, mục 4).

const headers = { origin: ORIGIN };
const rich = (value: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: value }] }],
});
const CITIES = ['Hà Nội', 'Huế', 'Đà Nẵng', 'Cần Thơ'];
const LETTERS = 'ABCD';

test('chữ cái Phương án khớp giữa lúc làm bài, xem lại và màn Phúc khảo', async ({
  browser,
}, info) => {
  test.setTimeout(120_000);
  const project = info.project.name;
  const examiner = await examinerPage(browser, `e2e-tt-gv-${project}`);
  const post = async (url: string, data: unknown) => {
    const res = await examiner.request.post(url, { headers, data });
    expect(res.ok(), await res.text()).toBe(true);
    return res.json().catch(() => null);
  };
  const topic = await post('/api/topics', { name: `Thứ tự ${project} ${info.retry}` });
  const question = await post('/api/questions', {
    type: 'single_choice',
    topicId: topic.id,
    tags: [],
    defaultPoints: 1,
    stem: rich('Thủ đô của Việt Nam?'),
    payload: {
      options: CITIES.map((city, i) => ({ id: `o${i + 1}`, content: rich(city) })),
      key: ['o1'],
      shuffleOptions: true,
    },
  });
  const exam = await post('/api/exams', { title: `Đề thứ tự ${project} ${info.retry}` });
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

  const context = await browser.newContext({ ...info.project.use, baseURL: ORIGIN });
  const page = await context.newPage();
  await signIn(page, `e2e-tt-sv-${project}`);

  // Mở Phiên thi mới tới khi Phương án đầu tiên Người dự thi thấy khác Phương án đầu của đề (mỗi lần trùng 1/4).
  let sessionId = '';
  let attemptId = '';
  let seen: string[] = [];
  for (let i = 0; i < 10; i++) {
    const code = `TT${project === 'desktop' ? 'D' : 'M'}${(Date.now() % 100000) + i}`;
    const session = await post('/api/sessions', {
      examId: exam.id,
      title: `Ca thứ tự ${project} ${i}`,
      opensAt: new Date(Date.now() - 600_000).toISOString(),
      closesAt: new Date(Date.now() + 3_600_000).toISOString(),
      durationMinutes: 30,
      accessCode: code,
      shuffleOptions: true,
      reviewAfterRelease: true,
    });
    sessionId = session.id;
    await post(`/api/sessions/${sessionId}/roster`, {
      codes: [`TT-${project === 'desktop' ? 'D' : 'M'}-001`],
    });
    await context.clearCookies({ name: 'exam_did' });
    expect((await page.request.post('/api/take/join', { headers, data: { code } })).ok()).toBe(
      true,
    );
    const start = await (
      await page.request.post(`/api/take/sessions/${sessionId}/start`, { headers, data: {} })
    ).json();
    attemptId = start.attempt.id;
    const view = await (await page.request.get(`/api/take/attempts/${attemptId}`)).json();
    seen = view.sections[0].items[0].payload.options.map(
      (option: { id: string }) => CITIES[Number(option.id.slice(1)) - 1],
    );
    if (seen[0] !== CITIES[0]) break;
    await page.request.post(`/api/take/attempts/${attemptId}/submit`, { headers, data: {} });
  }
  expect(seen[0]).not.toBe(CITIES[0]);

  // Lúc làm bài: bấm ô A đang hiện trên màn hình.
  await page.goto(`/take/attempts/${attemptId}`);
  await expect(page.getByRole('radio')).toHaveCount(4);
  await page.getByRole('radio').first().check({ force: true });
  await expect
    .poll(async () => {
      const view = await (await page.request.get(`/api/take/attempts/${attemptId}`)).json();
      return view.sections[0].items[0].response?.value?.optionId ?? null;
    })
    .not.toBeNull();
  await page.request.post(`/api/take/attempts/${attemptId}/submit`, { headers, data: {} });
  await post(`/api/sessions/${sessionId}/close-entry`, {});
  await post(`/api/sessions/${sessionId}/release`, { appealPeriodDays: 3 });

  // Xem lại: bốn Phương án đúng thứ tự đã thấy, ô A được đánh dấu "Bạn đã chọn".
  await page.goto(`/take/results/${sessionId}`);
  const options = page.getByTestId('result-item').locator('li');
  await expect(options).toHaveCount(4);
  for (const [index, city] of seen.entries()) {
    await expect(options.nth(index)).toContainText(city);
    await expect(options.nth(index)).toContainText(LETTERS[index] as string);
  }
  await expect(options.first()).toHaveAttribute('data-chosen', 'true');

  // Người ra đề xử lý Phúc khảo: thấy Người dự thi đã thấy Phương án đó là ô A.
  const appeal = await page.request.post(`/api/take/sessions/${sessionId}/appeals`, {
    headers,
    data: { target: 'response', no: 1, reason: 'Em chọn câu A, xin xem lại' },
  });
  expect(appeal.ok(), await appeal.text()).toBe(true);
  const list = await (await examiner.request.get(`/api/sessions/${sessionId}/appeals`)).json();
  await examiner.goto(`/examiner/sessions/${sessionId}/appeals?appeal=${list.items[0].id}`);
  const answer = examiner.getByTestId('appeal-answer');
  await expect(answer).toContainText(seen[0] as string);
  await expect(answer).toContainText('Người dự thi thấy: A');
});
