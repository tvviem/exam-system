import { type Browser, expect, type Page } from '@playwright/test';

// Dùng chung cho các spec của khu làm bài: dựng Bộ đề và Phiên thi đang mở bằng API của Người ra đề.

const PASSWORD = 'mat-khau-on-dinh';
export const ORIGIN = 'http://localhost:4173'; // server chặn yêu cầu ghi không có Origin

export async function signIn(page: Page, username: string) {
  await page.goto('/login');
  await page.getByLabel('Tên đăng nhập hoặc email').fill(username);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
}

const rich = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

/** Bộ đề đủ bốn Loại câu và một Phiên thi đang mở có sẵn người dự thi, dựng qua API của Người ra đề. */
export async function seedOpenSession(
  examiner: Page,
  tag: string,
  code: string,
  candidateCode: string,
  options: {
    essayLatex?: string;
    opensInMs?: number;
    /** Thay Phần dẫn và hai Phương án của câu chọn một (câu đầu đề). */
    single?: { stem: unknown; options: [unknown, unknown] };
  } = {},
) {
  const headers = { origin: ORIGIN };
  const post = async (url: string, data: unknown) => {
    const res = await examiner.request.post(url, { headers, data });
    expect(res.ok(), await res.text()).toBe(true);
    return res.json();
  };
  const topic = await post('/api/topics', { name: `Chủ đề làm bài ${tag}` });
  const common = { topicId: topic.id, tags: [] as string[] };
  const single = await post('/api/questions', {
    ...common,
    type: 'single_choice',
    stem: options.single?.stem ?? rich(`Thủ đô của Việt Nam ${tag}?`),
    defaultPoints: 1,
    payload: {
      options: [
        { id: 'o1', content: options.single?.options[0] ?? rich('Hà Nội') },
        { id: 'o2', content: options.single?.options[1] ?? rich('Huế') },
      ],
      key: ['o1'],
      shuffleOptions: false,
    },
  });
  const multiple = await post('/api/questions', {
    ...common,
    type: 'multiple_choice',
    stem: rich(`Chọn các số nguyên tố ${tag}`),
    defaultPoints: 2,
    payload: {
      options: [
        { id: 'o1', content: rich('hai') },
        { id: 'o2', content: rich('bốn') },
        { id: 'o3', content: rich('bảy') },
      ],
      key: ['o1', 'o3'],
      scoringRule: 'proportional',
      shuffleOptions: false,
    },
  });
  const cluster = await post('/api/questions', {
    ...common,
    type: 'true_false_cluster',
    stem: rich(`Xét hàm số bậc ba ${tag}`),
    defaultPoints: 1,
    payload: {
      statements: [
        { id: 's1', content: rich('đồng biến trên R'), key: true },
        { id: 's2', content: rich('có cực trị'), key: false },
      ],
      scoringRule: 'ladder',
      ladder: [0, 0.25, 1],
    },
  });
  const essay = await post('/api/questions', {
    ...common,
    type: 'essay',
    stem: options.essayLatex
      ? {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [
                { type: 'text', text: `Trình bày định nghĩa giới hạn ${tag}: ` },
                { type: 'math', attrs: { latex: options.essayLatex, display: false } },
              ],
            },
          ],
        }
      : rich(`Trình bày định nghĩa giới hạn ${tag}`),
    defaultPoints: 5,
    payload: { maxLength: 1000, rubric: rich('Nêu đủ ε-δ') },
  });
  const exam = await post('/api/exams', { title: `Đề làm bài ${tag}` });
  const saved = await examiner.request.put(`/api/exams/${exam.id}`, {
    headers,
    data: {
      title: `Đề làm bài ${tag}`,
      instructions: rich('Làm bài cẩn thận'),
      version: exam.version,
      sections: [
        {
          id: exam.sections[0].id,
          title: null,
          instructions: { type: 'doc', content: [{ type: 'paragraph' }] },
          items: [single, multiple, cluster, essay].map((q, i) => ({
            questionId: q.id,
            points: [1, 2, 1, 5][i],
          })),
        },
      ],
    },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  await post(`/api/exams/${exam.id}/publish`, { version: (await saved.json()).version });
  const now = Date.now();
  const session = await post('/api/sessions', {
    examId: exam.id,
    title: `Ca làm bài ${tag}`,
    opensAt: new Date(now + (options.opensInMs ?? -10 * 60_000)).toISOString(),
    closesAt: new Date(now + 4 * 3_600_000).toISOString(),
    durationMinutes: 30,
    accessCode: code,
  });
  await post(`/api/sessions/${session.id}/roster`, { codes: [candidateCode] });
  return session.id as string;
}

export async function examinerPage(browser: Browser, username: string) {
  const context = await browser.newContext({ baseURL: ORIGIN });
  const page = await context.newPage();
  await signIn(page, username);
  return page;
}

export const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Chọn chế độ xem đề trong bảng "Hiển thị" (nút Aa): "Từng câu" hoặc "Cả đề". */
export async function setViewMode(page: Page, mode: 'Từng câu' | 'Cả đề') {
  await page.getByRole('button', { name: 'Hiển thị' }).click();
  const dialog = page.getByRole('dialog', { name: 'Hiển thị' });
  await dialog.getByText(mode, { exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
}

const doc = (...paragraphs: string[]) => ({
  type: 'doc',
  content: paragraphs.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
});

/** Bộ đề 6 câu, hai Phần có tên và hướng dẫn, Phiên thi dùng chung hai Mã đề (mỗi Mã đề rút một nửa mỗi Phần nếu có). */
export async function seedVariantSession(
  examiner: Page,
  p: string,
  code: string,
  candidateCode: string,
  sessionOverrides: Record<string, unknown> = {},
) {
  const headers = { origin: ORIGIN };
  const post = async (url: string, data: unknown) => {
    const res = await examiner.request.post(url, { headers, data });
    expect(res.ok(), await res.text()).toBe(true);
    return res.json();
  };
  const topic = await post('/api/topics', { name: `Chủ đề từng câu ${p}` });
  const ids: string[] = [];
  for (let n = 1; n <= 6; n++) {
    const q = await post('/api/questions', {
      type: 'single_choice',
      topicId: topic.id,
      stem: doc(
        `Câu hỏi số ${n}: trong các phát biểu sau về hàm số bậc ba trên tập số thực, phát biểu nào là đúng khi xét tính đơn điệu và cực trị của nó trên toàn bộ tập xác định?`,
      ),
      defaultPoints: 1,
      tags: [],
      payload: {
        options: ['a', 'b', 'c', 'd'].map((id, i) => ({
          id,
          content: doc(`Phương án ${'ABCD'[i]} của câu ${n}`),
        })),
        key: ['b'],
        shuffleOptions: false,
      },
    });
    ids.push(q.id);
  }
  const exam = await post('/api/exams', { title: `Đề từng câu ${p}` });
  const items = (from: number, to: number) =>
    ids.slice(from, to).map((questionId) => ({ questionId, points: 1 }));
  const saved = await examiner.request.put(`/api/exams/${exam.id}`, {
    headers,
    data: {
      title: `Đề từng câu ${p}`,
      instructions: doc('Thời gian làm bài ba mươi phút.', 'Không được dùng tài liệu.'),
      version: exam.version,
      sections: [
        {
          id: exam.sections[0].id,
          title: 'Phần I. Trắc nghiệm',
          instructions: doc('Hướng dẫn riêng của Phần một: chọn đáp án đúng nhất.'),
          items: items(0, 4),
        },
        {
          title: 'Phần II. Củng cố',
          instructions: doc('Hướng dẫn riêng của Phần hai: đọc kỹ từng phương án.'),
          items: items(4, 6),
        },
      ],
    },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  await post(`/api/exams/${exam.id}/publish`, { version: (await saved.json()).version });
  const now = Date.now();
  const session = await post('/api/sessions', {
    examId: exam.id,
    title: `Ca từng câu ${p}`,
    opensAt: new Date(now - 10 * 60_000).toISOString(),
    closesAt: new Date(now + 4 * 3_600_000).toISOString(),
    durationMinutes: 30,
    accessCode: code,
    drawScope: 'shared',
    variantCount: 2,
    ...sessionOverrides,
  });
  await post(`/api/sessions/${session.id}/roster`, { codes: [candidateCode] });
  return session.id as string;
}
