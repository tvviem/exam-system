import { expect, test } from '@playwright/test';
import { ORIGIN, signIn } from './take-support';

// Chữ tiếng Việt trong công thức (\text{…} hay gõ thẳng): giữ nguyên từng chữ, không bị tách thành chữ trơn cộng dấu vẽ rời,
// và cả cụm chữ cùng một phông.

const para = (...content: unknown[]) => ({ type: 'paragraph', content });
const doc = (...content: unknown[]) => ({ type: 'doc', content });
const math = (latex: string, display = false) => ({ type: 'math', attrs: { latex, display } });
const text = (value: string) => ({ type: 'text', text: value });

const STEM = 'P(\\text{trúng thưởng}) = \\dfrac{\\text{số vé trúng}}{\\text{tổng số vé}}';

test('Chữ Việt trong công thức hiện đúng dấu và cùng một phông', async ({ page }, info) => {
  await signIn(page, `e2e-chu-viet-${info.project.name}`);
  const post = async (url: string, data: unknown) => {
    const res = await page.request.post(url, { headers: { origin: ORIGIN }, data });
    expect(res.ok(), await res.text()).toBe(true);
    return res.json();
  };
  const topic = await post('/api/topics', {
    name: `Chữ Việt trong công thức ${info.project.name} ${info.retry}`,
  });
  const question = await post('/api/questions', {
    type: 'single_choice',
    topicId: topic.id,
    stem: doc(para(text('Cho '), math(STEM, true))),
    defaultPoints: 1,
    tags: [],
    payload: {
      options: [
        { id: 'o1', content: doc(para(math('v_{số} = \\text{vận tốc ở vị trí thứ ba}'))) },
        { id: 'o2', content: doc(para(math('\\text{Ấn Độ, Ề, ế, ắ, ậ, ở}'))) },
      ],
      key: ['o1'],
      shuffleOptions: false,
    },
  });
  await page.goto(`/examiner/questions/${question.id}`);
  const tab = page.getByRole('tab', { name: 'Xem thử', exact: true });
  await expect(page.getByRole('heading', { name: 'Sửa câu hỏi', level: 1 })).toBeVisible();
  if (await tab.isVisible()) await tab.click();
  const preview = page.getByTestId('question-preview');
  await expect(preview.locator('.katex')).toHaveCount(3);

  // Không chữ nào bị dựng thành chữ trơn cộng dấu rời
  await expect(preview.locator('.katex-html [class*="accent"]')).toHaveCount(0);
  const shown = (await preview.locator('.katex-html').allTextContents())
    .join(' ')
    .replace(/\u00a0/g, ' ')
    .replace(/\u200b/g, '');
  for (const phrase of [
    'trúng thưởng',
    'số vé trúng',
    'tổng số vé',
    'vận tốc ở vị trí thứ ba',
    'Ấn Độ, Ề, ế, ắ, ậ, ở',
  ]) {
    expect(shown).toContain(phrase);
  }

  // Cả cụm chữ dùng phông nội dung đề, đã tải xong (không rơi về phông máy cho riêng vài chữ)
  const font = await preview
    .locator('.katex-html .text')
    .first()
    .evaluate(async (el) => {
      await document.fonts.ready;
      return {
        family: getComputedStyle(el).fontFamily,
        loaded: [...document.fonts].some(
          (f) => f.family.includes('Noto Serif') && f.status === 'loaded',
        ),
      };
    });
  expect(font.family).toMatch(/^"?Noto Serif/);
  expect(font.loaded).toBe(true);
});
