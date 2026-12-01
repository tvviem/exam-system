import { expect, test } from '@playwright/test';
import { signIn } from './take-support';

// Đo thời gian mở trang Bản in bài làm (docs/plan/xuat-bai-lam-thiet-ke.md mục 7). Chỉ chạy khi đặt PRINT_BENCH=1:
//   PRINT_BENCH=1 pnpm exec playwright test attempt-print-bench --project=desktop
// Dữ liệu hư cấu trả thay cho api (phần máy chủ đo riêng ở result-sheets-bench.int.test.ts), hình thật 960 px.

const text = (value: string) => ({ type: 'text', text: value });
const paragraph = (...content: unknown[]) => ({ type: 'paragraph', content });
const rich = (...content: unknown[]) => ({ type: 'doc', content });
const math = (latex: string, display = false) => ({ type: 'math', attrs: { latex, display } });

/** Đề 40 câu: 8 câu có hình, 12 câu có công thức, 2 câu mã lệnh, 4 chùm đúng/sai, 2 tự luận. */
function questions(imageIds: string[]) {
  return Array.from({ length: 40 }, (_, k) => {
    const no = k + 1;
    const blocks: unknown[] = [
      paragraph(
        text(
          `Câu hỏi số ${no}: trong các phát biểu sau về cấu trúc dữ liệu và giải thuật, hãy chọn phát biểu đúng khi xét độ phức tạp trong trường hợp xấu nhất.`,
        ),
      ),
    ];
    if (no % 5 === 0) {
      blocks.push({
        type: 'image',
        attrs: { illustrationId: imageIds[(no / 5 - 1) % imageIds.length], alt: `Hình ${no}` },
      });
    }
    if (no % 3 === 0) {
      blocks.push(paragraph(math(`\\sum_{i=1}^{n} i^{${no % 4}} = \\int_0^{n} x\\,dx`, true)));
    }
    if (no % 17 === 0) {
      blocks.push({
        type: 'codeBlock',
        content: [text('for (int i = 0; i < n; i++) {\n  total += a[i];\n}')],
      });
    }
    const base = { itemId: `i${no}`, no, points: 0.25, score: 0.25, feedback: null };
    if (no % 20 === 0) {
      return {
        ...base,
        type: 'essay',
        stem: rich(...blocks),
        payload: { maxLength: 2000 },
        answer: { text: 'Em trình bày ý chính về độ phức tạp của thuật toán sắp xếp. '.repeat(12) },
        verdict: 'partial',
        feedback: 'Cần nêu rõ trường hợp trung bình.',
      };
    }
    if (no % 10 === 0 || no % 13 === 0) {
      return {
        ...base,
        type: 'true_false_cluster',
        stem: rich(...blocks),
        payload: {
          statements: ['a', 'b', 'c', 'd'].map((id) => ({
            id,
            content: rich(paragraph(text(`Mệnh đề ${id} về thời gian chạy `), math('O(n\\log n)'))),
          })),
        },
        answer: { answers: { a: true, b: false } },
        verdict: 'partial',
      };
    }
    return {
      ...base,
      type: 'single_choice',
      stem: rich(...blocks),
      payload: {
        options: ['a', 'b', 'c', 'd'].map((id, i) => ({
          id,
          content: rich(paragraph(text(`Phương án ${i + 1} có độ phức tạp `), math(`O(n^{${i}})`))),
        })),
      },
      answer: { optionId: 'b' },
      verdict: 'correct',
    };
  });
}

function viewOf(people: number, imageIds: string[]) {
  return {
    sessionTitle: 'Đo bản in',
    school: 'Trường Đại học Bạc Liêu',
    unit: 'Khoa Công nghệ',
    finalized: true,
    exportedAt: new Date().toISOString(),
    mediaBase: '/api/sessions/bench/try-media',
    people: Array.from({ length: people }, (_, p) => ({
      userId: `u${p}`,
      fullName: `Người Dự Thi Hư Cấu ${p + 1}`,
      code: `BM${p + 1}`,
      classLabel: 'LOP-1',
      variant: null,
      attemptNo: 1,
      attemptCount: 1,
      submittedAt: new Date().toISOString(),
      summary: {
        rawScore: 8,
        maxScore: 10,
        finalScore: 8,
        scaledScore: 8,
        percent: 80,
        penaltyPercent: 0,
        voided: false,
      },
      penalties: [],
      resolvedAppeals: 0,
      instructions: rich(paragraph(text('Làm bài trong 60 phút.'))),
      sections: [{ id: 's', title: 'Phần I', instructions: rich(), items: questions(imageIds) }],
    })),
  };
}

test.skip(!process.env.PRINT_BENCH, 'chỉ đo khi đặt PRINT_BENCH=1');

for (const [people, budget] of [
  [1, 2_000],
  [10, 10_000],
] as const) {
  test(`mở bản in ${people} người, đề 40 câu: dưới ${budget / 1000} giây`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop');
    test.setTimeout(180_000);
    await signIn(page, 'e2e-bil-gv-desktop');
    // 8 hình khác nhau 960 × 540 có nội dung, để trình duyệt thật sự phải giải mã
    const pictures = await page.evaluate(() =>
      Array.from({ length: 8 }, (_, n) => {
        const canvas = Object.assign(document.createElement('canvas'), { width: 960, height: 540 });
        const paint = canvas.getContext('2d') as CanvasRenderingContext2D;
        for (let i = 0; i < 600; i++) {
          paint.fillStyle = `hsl(${(i * 37 + n * 45) % 360} 60% 50%)`;
          paint.fillRect((i * 83) % 960, (i * 47) % 540, 90, 60);
        }
        return canvas.toDataURL('image/webp', 0.8).split(',')[1] as string;
      }),
    );
    const ids = pictures.map((_, n) => `h${n}`);
    await page.route('**/api/sessions/bench/try-media/**', (route) => {
      const n = Number(
        route
          .request()
          .url()
          .match(/try-media\/h(\d+)\//)?.[1] ?? 0,
      );
      return route.fulfill({
        contentType: 'image/webp',
        body: Buffer.from(pictures[n] as string, 'base64'),
      });
    });
    await page.route('**/results/attempt-prints', (route) =>
      route.fulfill({ json: viewOf(people, ids) }),
    );
    // performance.now(): đồng hồ máy (WSL) có lúc bị chỉnh giữa chừng, Date.now() từng cho số âm
    const started = performance.now();
    await page.goto('/examiner/sessions/bench/print?users=u0');
    await expect(page.getByRole('button', { name: 'In / Lưu PDF' })).toBeEnabled({
      timeout: 120_000,
    });
    const opened = Math.round(performance.now() - started);
    const from = performance.now();
    const pdf = await page.pdf({ preferCSSPageSize: true });
    const pages = pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length ?? 0;
    console.info(
      `[đo] bản in ${people} người: mở ${opened} ms; in ra PDF ${Math.round(performance.now() - from)} ms, ${pages} trang, ${(pdf.length / 1e6).toFixed(1)} MB`,
    );
    expect(opened).toBeLessThan(budget);
  });
}
