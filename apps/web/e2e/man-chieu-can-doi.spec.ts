import { expect, type Page, test } from '@playwright/test';
import { ORIGIN, signIn } from './take-support';
import { empty, rich } from './van-choi-support';

// Màn chiếu cân đối (owner báo 18/12): câu hỏi ngắn + bốn Phương án dài từng làm Phương án bị bóp thành cột hẹp, Cảnh chỉ còn
// khoảng 30% chiều cao. Bài này đo hình học ở khung hình máy chiếu thật: Cảnh chiếm ít nhất 38% chiều cao, Phương án nằm MỘT
// hàng thẳng cột với chỗ đứng của Cảnh (mỗi thẻ rộng, chữ không bị xuống dòng quá nhiều), và sau Hé lộ vẫn như vậy.

const OPTIONS = [
  'Triệu chứng là sai DNS hoặc máy chủ sập; nguyên nhân là việc không vào được trang web.',
  'Triệu chứng: không vào được trang web; nguyên nhân: lỗi mạng, sai DNS hoặc máy chủ sập.',
  'Cả hai đều là triệu chứng, còn nguyên nhân duy nhất là do người dùng thao tác sai.',
  'Cả hai đều là nguyên nhân gốc rễ của sự cố và cần được xử lý đồng thời với nhau.',
];
const STEM =
  'Trong tình huống "Không vào được trang web nộp bài", điều gì được xem là triệu chứng, điều gì là nguyên nhân gốc rễ?';

async function seedLongExam(examiner: Page, tag: string) {
  const headers = { origin: ORIGIN };
  const post = async (url: string, data: unknown) => {
    const res = await examiner.request.post(url, { headers, data });
    expect(res.ok(), await res.text()).toBe(true);
    return res.json();
  };
  const topic = await post('/api/topics', { name: `Chiếu ${tag}` });
  const question = await post('/api/questions', {
    topicId: topic.id,
    tags: [],
    type: 'single_choice',
    stem: rich(STEM),
    defaultPoints: 1,
    payload: {
      options: OPTIONS.map((text, i) => ({ id: `o${i + 1}`, content: rich(text) })),
      key: ['o2'],
      shuffleOptions: false,
    },
  });
  const exam = await post('/api/exams', { title: `Đề chiếu ${tag}` });
  const saved = await examiner.request.put(`/api/exams/${exam.id}`, {
    headers,
    data: {
      title: `Đề chiếu ${tag}`,
      instructions: empty,
      version: exam.version,
      sections: [
        {
          id: exam.sections[0].id,
          title: null,
          instructions: empty,
          items: [{ questionId: question.id, points: 1 }],
        },
      ],
    },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  await post(`/api/exams/${exam.id}/publish`, { version: (await saved.json()).version });
  return exam.id as string;
}

const SIZES = [
  { width: 1920, height: 1080 },
  { width: 1366, height: 768 },
];

test('Màn chiếu cân đối: Cảnh đủ cao, Phương án một hàng thẳng cột, cả trước và sau Hé lộ', async ({
  browser,
}, testInfo) => {
  const project = testInfo.project.name;
  const examiner = await (await browser.newContext()).newPage();
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  await signIn(examiner, `e2e-mcc-gv-${project}`);
  await signIn(a, `e2e-mcc-sv1-${project}`);
  await signIn(b, `e2e-mcc-sv2-${project}`);
  const examId = await seedLongExam(examiner, project);
  const headers = { origin: ORIGIN };

  const created = await examiner.request.post('/api/games', {
    headers,
    data: { examId, roundSeconds: 30 },
  });
  expect(created.ok(), await created.text()).toBe(true);
  const game = (await created.json()) as { id: string; code: string };
  for (const page of [a, b]) {
    const joined = await page.request.post('/api/play/join', {
      headers,
      data: { code: game.code },
    });
    expect(joined.ok(), await joined.text()).toBe(true);
  }
  expect((await examiner.request.post(`/api/games/${game.id}/rounds`, { headers })).ok()).toBe(
    true,
  );
  const chosen: [Page, string][] = [
    [a, 'o1'],
    [b, 'o3'],
  ];
  for (const [page, option] of chosen) {
    const res = await page.request.post(`/api/play/${game.id}/commit`, {
      headers,
      data: { round: 1, option },
    });
    expect(res.ok(), await res.text()).toBe(true);
  }

  const stage = await examiner.context().newPage();
  // Tắt âm thanh Hé lộ: bài này chỉ đo hình học. Tạo AudioContext ở nhiều trình duyệt cùng lúc có thể bị xếp hàng và treo hàng chục giây trong
  // môi trường chạy giả lập, làm các bài Màn chiếu khác chạy song song quá hạn.
  await stage.addInitScript(() => localStorage.setItem('van-choi:sound', 'off'));
  await stage.goto(`/examiner/games/${game.id}/stage`);
  await expect(stage.getByText('Câu 1/1')).toBeVisible();

  const measure = () =>
    stage.evaluate(() => {
      const vh = window.innerHeight;
      const canvas = document.querySelector('canvas')?.getBoundingClientRect();
      const cards = [...document.querySelectorAll('ul > li')]
        .filter((li) => li.querySelector('span.rounded-full'))
        .map((li) => li.getBoundingClientRect());
      return {
        vh,
        vw: window.innerWidth,
        canvasTop: canvas?.top ?? 0,
        canvasH: canvas?.height ?? 0,
        scrollW: document.documentElement.scrollWidth,
        cards: cards.map((c) => ({ x: c.x, y: c.y, w: c.width, h: c.height })),
      };
    });

  const check = async (label: string) => {
    const m = await measure();
    // Cảnh chiếm ít nhất 38% chiều cao.
    expect(m.canvasH / m.vh, `${label}: Cảnh`).toBeGreaterThanOrEqual(0.38);
    // Bốn Phương án cùng một hàng, mỗi thẻ rộng ít nhất 18% chiều ngang.
    expect(m.cards).toHaveLength(4);
    const top = m.cards[0]?.y ?? 0;
    for (const c of m.cards) {
      expect(Math.abs(c.y - top), `${label}: cùng hàng`).toBeLessThan(2);
      expect(c.w / m.vw, `${label}: độ rộng thẻ`).toBeGreaterThanOrEqual(0.18);
    }
    // Thẻ nằm hết trên Cảnh, và không tràn ngang trang.
    for (const c of m.cards) expect(c.y + c.h).toBeLessThanOrEqual(m.canvasTop + 1);
    expect(m.scrollW).toBeLessThanOrEqual(m.vw);
    // Thẻ i nằm trong cột thứ i của vùng chỗ đứng (6% lề, chia đều bốn): thẳng cột với Cảnh.
    const slot = (m.vw * 0.88) / 4;
    for (const [i, c] of m.cards.entries()) {
      const centre = c.x + c.w / 2;
      const expected = m.vw * 0.06 + slot * i + slot / 2;
      expect(Math.abs(centre - expected), `${label}: thẳng cột ${i}`).toBeLessThan(slot * 0.12);
    }
  };

  for (const size of SIZES) {
    await stage.setViewportSize(size);
    await stage.waitForTimeout(300);
    await check(`${size.width}x${size.height} trước Hé lộ`);
  }

  expect(
    (await examiner.request.post(`/api/games/${game.id}/rounds/current/reveal`, { headers })).ok(),
  ).toBe(true);
  await expect(stage.locator('[data-key]')).toHaveCount(1, { timeout: 15_000 });
  await stage.waitForTimeout(2500);
  // Một cỡ là đủ sau Hé lộ (lúc này Lời giải/số người đã hiện): chụp và đổi cỡ khung 1080p tốn CPU, làm các bài chạy song song bị đói.
  const small = SIZES[1] as (typeof SIZES)[number];
  await stage.setViewportSize(small);
  await stage.waitForTimeout(400);
  await check(`${small.width}x${small.height} sau Hé lộ`);
});
