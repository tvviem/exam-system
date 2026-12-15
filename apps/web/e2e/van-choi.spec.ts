import { expect, type Page, test } from '@playwright/test';
import { ORIGIN, signIn } from './take-support';

// Ván chơi G1c (docs/plan/van-choi-g1.md mục 5, seam 4): một ván hai câu từ đầu đến cuối với hai trình duyệt. Câu 1 Người chơi
// chạm rồi Chốt; câu 2 chỉ chạm, không Chốt, và thấy "Hết giờ: đã chốt…" do server Chốt thay. Đồng hồ thật (vòng 5 giây).

const rich = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});
const empty = { type: 'doc', content: [{ type: 'paragraph' }] };

/**
 * Câu hỏi hiện bằng phông nội dung đề Noto Serif đã tải xong. Thiếu phông thì máy ghép chữ từ phông hệ thống,
 * dấu tiếng Việt bị lệch (owner báo 15/12).
 */
async function expectQuestionFont(page: Page, stem: string) {
  const font = await page
    .getByText(stem)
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
}

/** Bộ đề ba Câu chọn một ở hai Chủ đề (Đáp án đúng là Phương án A), Phát hành, qua API của Người ra đề. */
async function seedExam(examiner: Page, tag: string) {
  const headers = { origin: ORIGIN };
  const post = async (url: string, data: unknown) => {
    const res = await examiner.request.post(url, { headers, data });
    expect(res.ok(), await res.text()).toBe(true);
    return res.json();
  };
  const geo = await post('/api/topics', { name: `Địa lý ${tag}` });
  const math = await post('/api/topics', { name: `Toán ${tag}` });
  const questions = [];
  // Hai câu Địa lý "nhận biết" là hai vòng của ván; câu Toán "vận dụng" bị loại khi lọc tag.
  const rounds: [string, string, string, string, string][] = [
    [geo.id, 'nhận biết', 'Thủ đô của Việt Nam?', 'Hà Nội', 'Huế'],
    [geo.id, 'nhận biết', 'Sông dài nhất Việt Nam?', 'Sông Đồng Nai', 'Sông Hồng'],
    [math.id, 'vận dụng', 'Hai cộng hai bằng mấy?', 'Bốn', 'Năm'],
  ];
  for (const [topicId, level, stem, right, wrong] of rounds) {
    questions.push(
      await post('/api/questions', {
        topicId,
        tags: [level],
        type: 'single_choice',
        stem: rich(`${stem} ${tag}`),
        defaultPoints: 1,
        payload: {
          options: [
            { id: 'o1', content: rich(right) },
            { id: 'o2', content: rich(wrong) },
          ],
          key: ['o1'],
          shuffleOptions: false,
        },
      }),
    );
  }
  const exam = await post('/api/exams', { title: `Đề Ván chơi ${tag}` });
  const saved = await examiner.request.put(`/api/exams/${exam.id}`, {
    headers,
    data: {
      title: `Đề Ván chơi ${tag}`,
      instructions: empty,
      version: exam.version,
      sections: [
        {
          id: exam.sections[0].id,
          title: null,
          instructions: empty,
          items: questions.map((q) => ({ questionId: q.id, points: 1 })),
        },
      ],
    },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  await post(`/api/exams/${exam.id}/publish`, { version: (await saved.json()).version });
  return exam.id as string;
}

test('một ván hai câu: Chốt câu 1, câu 2 chỉ chạm thì hết giờ được Chốt thay; Hé lộ, Kết thúc', async ({
  browser,
}, testInfo) => {
  const project = testInfo.project.name;
  const examiner = await (await browser.newContext()).newPage();
  const player = await (await browser.newContext()).newPage();
  await signIn(examiner, `e2e-vc-gv-${project}`);
  await signIn(player, `e2e-vc-sv-${project}`);
  const examId = await seedExam(examiner, project);

  // Trang Bộ đề không còn nút tạo ván; Người ra đề tạo ở trang Ván chơi: tìm Bộ đề, lọc tag, chọn câu theo Chủ đề.
  await examiner.goto(`/examiner/exams/${examId}`);
  await expect(examiner.getByRole('heading', { name: `Đề Ván chơi ${project}` })).toBeVisible();
  await expect(examiner.getByRole('button', { name: 'Tạo Ván chơi' })).toHaveCount(0);
  await examiner.goto('/examiner/games');
  await examiner.getByRole('button', { name: 'Tạo Ván chơi' }).first().click();
  const dialog = examiner.getByRole('dialog', { name: 'Tạo Ván chơi' });
  await dialog.getByLabel('Tìm Bộ đề đã Phát hành').fill(`de van choi ${project}`);
  await dialog.getByRole('button', { name: new RegExp(`Đề Ván chơi ${project}`) }).click();
  await expect(dialog.getByRole('group', { name: `Toán ${project}` })).toBeVisible();
  await dialog.getByRole('checkbox', { name: /^nhận biết/ }).check();
  await expect(dialog.getByRole('group', { name: `Toán ${project}` })).toBeHidden();
  await dialog
    .getByRole('button', { name: `Chọn cả các câu đang hiện của Chủ đề Địa lý ${project}` })
    .click();
  await expect(dialog.getByText('Đã chọn 2 câu · khoảng 1 phút')).toBeVisible();
  await dialog.getByLabel('Thời gian mỗi câu (giây)').fill('5');
  await expect(dialog.getByLabel('Cảnh')).toHaveValue('ben-dao');
  await dialog.getByLabel('Cảnh').selectOption('tram-vu-tru');
  // Bảng xếp hạng: mặc định 5 người đầu; chọn đầy đủ (server lưu, điện thoại báo hạng khi có từ hai người chơi).
  await expect(dialog.getByLabel('Bảng xếp hạng')).toHaveValue('top5');
  await dialog.getByLabel('Bảng xếp hạng').selectOption('full');
  await dialog.getByRole('button', { name: 'Tạo ván' }).click();
  await expect(examiner.getByRole('heading', { name: 'Ván chơi', exact: true })).toBeVisible();
  const code = (await examiner.getByTestId('game-code').textContent())?.replace(/\D/g, '') ?? '';
  expect(code).toMatch(/^\d{6}$/);

  // Màn chiếu mở ở cửa sổ riêng bằng phiên của Người ra đề: sảnh có mã QR và Mã ván.
  const gameId = /\/games\/([^/?#]+)/.exec(examiner.url())?.[1] ?? '';
  const stage = await examiner.context().newPage();
  await stage.goto(`/examiner/games/${gameId}/stage`);
  await expect(stage.getByRole('img', { name: `Mã QR vào ván, Mã ván ${code}` })).toBeVisible();
  await expect(stage.getByText('0 người đã vào')).toBeVisible();
  // Cảnh chọn lúc tạo ván hiện trên Màn chiếu; đổi trên Bảng điều khiển thì Màn chiếu đổi theo ngay.
  await expect(stage.locator('[data-scene="tram-vu-tru"]')).toBeVisible();
  await examiner.getByLabel('Cảnh', { exact: true }).selectOption('hai-trinh');
  await expect(stage.locator('[data-scene="hai-trinh"]')).toBeVisible();

  // Người chơi vào bằng Mã ván từ mục menu; quét QR thì Mã ván điền sẵn.
  await player.goto(`/play?code=${code}`);
  await expect(player.getByLabel('Mã ván')).toHaveValue(code);
  await player.getByRole('button', { name: 'Vào ván' }).click();
  await expect(player.getByText('Đã vào ván. Chờ Người ra đề bắt đầu…')).toBeVisible();
  await expect(examiner.getByText(`Nguyễn Người Chơi ${project}`)).toBeVisible();
  await expect(stage.getByText('1 người đã vào')).toBeVisible();

  // Câu 1: chạm Huế rồi đổi sang Hà Nội, Chốt.
  await examiner.getByRole('button', { name: 'Bắt đầu câu 1' }).click();
  await expect(player.getByText('Câu 1/2')).toBeVisible();
  await expect(
    examiner.getByRole('heading', { name: `Câu 1/2 · Địa lý ${project}` }),
  ).toBeVisible();
  await expectQuestionFont(player, 'Thủ đô của Việt Nam?');
  await expectQuestionFont(examiner, 'Thủ đô của Việt Nam?');
  await expectQuestionFont(stage, 'Thủ đô của Việt Nam?');
  // Bảng điều khiển có Cảnh (G2c): chọn tay "Cảnh" thì hiện Canvas, "Danh sách" thì ẩn.
  const scene = examiner.getByRole('img', { name: /^Cảnh của ván/ });
  await examiner.getByRole('button', { name: 'Cảnh', exact: true }).click();
  await expect(scene).toBeVisible();
  await examiner.getByRole('button', { name: 'Danh sách', exact: true }).click();
  await expect(scene).toBeHidden();
  await examiner.getByRole('button', { name: 'Cảnh', exact: true }).click();
  await expect(scene).toBeVisible();
  await expect(stage.getByText('Câu 1/2')).toBeVisible();
  // Cảnh đang chạy (Canvas có khung hình) và chưa có Đáp án đúng nào trên Màn chiếu trước Hé lộ.
  await expect
    .poll(async () => Number(await stage.locator('[data-fps]').getAttribute('data-fps')))
    .toBeGreaterThan(0);
  await expect(stage.locator('[data-key]')).toHaveCount(0);
  await player.getByRole('button', { name: /Huế/ }).click();
  await player.getByRole('button', { name: /Hà Nội/ }).click();
  await expect(player.getByRole('button', { name: /Hà Nội/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await player.getByRole('button', { name: 'Chốt' }).click();
  await expect(player.getByText('Đã chốt phương án A. Chờ Hé lộ…')).toBeVisible();
  await expect(examiner.getByText('Đã chốt: 1/1')).toBeVisible();
  await expect(stage.getByRole('status').filter({ hasText: 'đã chốt' })).toContainText('1/1');
  await expect(stage.locator('[data-key]')).toHaveCount(0);
  await examiner.getByRole('button', { name: 'Hé lộ' }).click();
  // Có Màn chiếu đang mở: điện thoại chờ Màn chiếu lộ đáp án (sương mù + hồi hộp) rồi mới báo kết quả.
  await expect(player.getByText(/^Đúng! \+1\.\d{3} điểm$/)).toBeVisible();
  await expect(stage.locator('[data-key]')).toHaveCount(1);
  await expect(stage.getByText('✓ Đúng')).toBeVisible();

  // Câu 2: chỉ chạm Sông Hồng, không Chốt; hết giờ server Chốt thay.
  await examiner.getByRole('button', { name: 'Bắt đầu câu 2' }).click();
  await expect(player.getByText('Câu 2/2')).toBeVisible();
  await player.getByRole('button', { name: /Sông Hồng/ }).click();
  await expect(player.getByText('Hết giờ: đã chốt phương án B thay bạn.')).toBeVisible({
    timeout: 10_000,
  });
  await expect(examiner.getByText('Hết giờ')).toBeVisible();
  await examiner.getByRole('button', { name: 'Hé lộ' }).click();
  await expect(player.getByText('Chưa đúng. Đáp án: A')).toBeVisible();

  // Tổng kết cho Người ra đề (G3c): Bản đồ phân vân của các vòng đã Hé lộ, danh sách cần kèm thu gọn, tải Excel.
  const summaryPanel = examiner.getByRole('region', { name: 'Tổng kết', exact: true });
  await expect(summaryPanel.getByRole('table', { name: 'Bản đồ phân vân' })).toBeVisible();
  await expect(summaryPanel.getByRole('row', { name: /Sông dài nhất Việt Nam/ })).toContainText(
    '0 %',
  );
  // Người chơi đúng 1/2 câu (50 %) nên chưa thuộc nhóm cần kèm; danh sách thu gọn mặc định.
  await expect(summaryPanel.getByText('Chưa ai dưới 50 %.')).toBeHidden();
  await summaryPanel.getByText(/^Người cần kèm thêm \(0\)/).click();
  await expect(summaryPanel.getByText('Chưa ai dưới 50 %.')).toBeVisible();
  // Phát lại (G3d): kéo thanh thời gian thì số người đã Chốt và số người nghiêng về từng Phương án đổi theo.
  await expect(summaryPanel.getByRole('img', { name: 'Phát lại câu 1' })).toBeVisible();
  const slider = summaryPanel.getByRole('slider', { name: 'Thời điểm trong câu' });
  await slider.fill('0');
  await expect(summaryPanel.getByRole('status').filter({ hasText: 'Đã Chốt' })).toContainText(
    /Đã Chốt 0\/1 · A: 0/,
  );
  await slider.press('End');
  await expect(summaryPanel.getByRole('status').filter({ hasText: 'Đã Chốt' })).toContainText(
    /Đã Chốt 1\/1 · A: 1/,
  );
  const download = examiner.waitForEvent('download');
  await summaryPanel.getByRole('link', { name: 'Tải Excel' }).click();
  expect((await download).suggestedFilename()).toMatch(/^tong-ket-van-choi-\d{6}\.xlsx$/);

  // Ẩn danh: Màn chiếu chỉ hiện nhân vật khi kết thúc, không có tên.
  await examiner.getByRole('checkbox', { name: /^Ẩn danh/ }).check();
  await examiner.getByRole('button', { name: 'Kết thúc ván' }).click();
  await examiner
    .getByRole('dialog', { name: 'Kết thúc ván' })
    .getByRole('button', { name: 'Kết thúc ván' })
    .click();
  await expect(player.getByText(/^Ván đã kết thúc\. Tổng điểm của bạn: 1\.\d{3}$/)).toBeVisible();
  // Tổng kết (G3b): thẻ lướt trên điện thoại, chỉ phần của chính mình; Câu 1 đúng sau khi đổi ý, Câu 2 sai.
  await expect(player.getByRole('heading', { name: 'Tổng kết ván' })).toBeVisible();
  await expect(player.getByText('Hạng 1 trong 1 người')).toBeVisible();
  const next = player.getByRole('button', { name: 'Thẻ sau' });
  await next.click();
  await expect(player.getByText('Dám đổi ý', { exact: true })).toBeVisible();
  await next.click();
  await expect(
    player.getByText('Câu 1: bạn đã đổi ý từ sai sang đúng.', { exact: false }),
  ).toBeVisible();
  await next.click();
  await expect(
    player.getByRole('img', { name: /^Câu 1: 100 % cả lớp đúng\. Bạn đúng/ }),
  ).toBeVisible();
  await expect(
    player.getByRole('img', { name: /^Câu 2: 0 % cả lớp đúng\. Bạn sai\. Khó nhất/ }),
  ).toBeVisible();
  await next.click();
  await expect(player.getByText('Ôn lại 1 câu')).toBeVisible();
  await expect(player.getByText('Đáp án: A')).toBeVisible();
  await expect(next).toBeDisabled();
  await expect(stage.getByRole('heading', { name: 'Bảng vinh danh' })).toBeVisible();
  await expect(stage.getByText('Nhân vật 1')).toBeVisible();
  await expect(stage.getByText(project, { exact: true })).toHaveCount(0);

  // ADR-0013: câu đã Hé lộ trong ván mang nhãn trong Ngân hàng câu hỏi; câu chưa Hé lộ thì không.
  await examiner.goto('/examiner/questions');
  await expect(
    examiner.getByText('Đã lộ đáp án (1 Ván chơi)').filter({ visible: true }).first(),
  ).toBeVisible();
});
