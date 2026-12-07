import { expect, type Page, test } from '@playwright/test';
import { ORIGIN, signIn } from './take-support';
import { choosePickerTopic } from './topic-support';

// Nút Back của máy (trên iPhone là cử chỉ vuốt về) là một bước lùi trong lịch sử trình duyệt: Safari iOS không đổi nó thành
// lệnh đóng hộp như Chrome trên Android. Hộp đang mở phải nhận Back trước, trang phía sau không bị rời đi.
// `history.back()` đi lùi đúng bước lịch sử đó (không đợi trang tải xong như `page.goBack()`, vì Back bị chặn thì không có trang nào tải)
// nên tái hiện được lỗi trên Chromium.

const headers = { origin: ORIGIN };
const rich = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

/** Chủ đề với 4 câu một lựa chọn và một Bộ đề trống. */
async function seed(page: Page, tag: string) {
  const post = async (url: string, data: unknown) => {
    const res = await page.request.post(url, { headers, data });
    expect(res.ok(), await res.text()).toBe(true);
    return res.json();
  };
  const topicName = `Back ${tag}`;
  const topic = await post('/api/topics', { name: topicName });
  for (let k = 1; k <= 4; k++) {
    await post('/api/questions', {
      type: 'single_choice',
      topicId: topic.id,
      stem: rich(`Câu Back ${k}`),
      defaultPoints: 1,
      tags: ['kiểm tra'],
      payload: {
        options: [
          { id: 'o1', content: rich('a') },
          { id: 'o2', content: rich('b') },
        ],
        key: ['o1'],
        shuffleOptions: false,
      },
    });
  }
  const examTitle = `Đề Back ${tag}`;
  const exam = await post('/api/exams', { title: examTitle });
  return { topicName, examTitle, examId: exam.id as string };
}

async function openPicker(page: Page, project: string) {
  await signIn(page, `e2e-back-${project}`);
  const data = await seed(page, `${project[0]}${Date.now() % 1_000_000}`);
  const examUrl = `/examiner/exams/${data.examId}`;
  // Vào trang soạn bằng cách bấm trong danh sách (chuyển trang trong ứng dụng): bước Back nhờ vậy là một bước lùi cùng trang web.
  // Mở thẳng địa chỉ thì bước trước là một trang web khác, `popstate` không chặn được.
  await page.goto('/examiner/exams');
  await page.getByRole('link', { name: data.examTitle }).click();
  await expect(page).toHaveURL(new RegExp(`${examUrl}$`));
  await page.getByRole('button', { name: 'Thêm câu hỏi' }).click();
  const dialog = page.getByRole('dialog', { name: 'Thêm câu hỏi vào Bộ đề' });
  await choosePickerTopic(dialog, data.topicName);
  const boxes = dialog.getByRole('checkbox', { name: /^Chọn câu:/ });
  await expect(boxes).toHaveCount(4);
  return { ...data, examUrl, dialog, boxes };
}

/** Bước lùi lịch sử trình duyệt, như cử chỉ vuốt về hay nút Back của máy. */
const back = (page: Page) => page.evaluate(() => window.history.back());

/** Ghi lại các hộp xác nhận của trình duyệt (`window.confirm`) và đóng chúng lại (ở lại trang). */
function watchConfirms(page: Page) {
  const messages: string[] = [];
  page.on('dialog', (d) => {
    messages.push(d.message());
    void d.dismiss();
  });
  return messages;
}

test('Back khi đang xem câu đã chọn về danh sách, giữ các câu đã tick; Back nữa mới đóng hộp, vẫn ở trang soạn Bộ đề', async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  const { dialog, boxes, examUrl } = await openPicker(page, testInfo.project.name);
  const review = dialog.getByTestId('picker-chosen');
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  await dialog.getByTestId('picker-footer').getByRole('button', { name: 'Đã chọn 2 câu' }).click();
  await expect(review).toBeVisible();

  await back(page);
  await expect(review).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(boxes.nth(0)).toBeChecked();
  await expect(boxes.nth(1)).toBeChecked();
  await expect(page).toHaveURL(new RegExp(`${examUrl}$`));

  await back(page);
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`${examUrl}$`));
  await expect(page.getByRole('button', { name: 'Thêm câu hỏi' })).toBeVisible();

  // Hết hộp thì Back lại là việc của trình duyệt: rời trang như thường.
  await back(page);
  await expect(page).toHaveURL(/\/examiner\/exams$/);
});

test('Back đóng hộp chi tiết câu nằm trên hộp chọn câu, hộp chọn câu còn nguyên', async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  const { dialog, boxes, examUrl } = await openPicker(page, testInfo.project.name);
  await boxes.nth(0).check();
  await dialog
    .getByRole('button', { name: /^Xem chi tiết/ })
    .first()
    .click();
  const detail = page.getByRole('dialog', { name: 'Chi tiết câu hỏi' });
  await expect(detail).toBeVisible();

  await back(page);
  await expect(detail).toBeHidden();
  await expect(dialog).toBeVisible();
  await expect(boxes.nth(0)).toBeChecked();
  await expect(page).toHaveURL(new RegExp(`${examUrl}$`));
});

test('Bộ đề có thay đổi chưa lưu: Back đóng hộp trước, không hỏi rời trang; hết hộp mới hỏi', async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  const confirms = watchConfirms(page);
  const { dialog, boxes, examUrl } = await openPicker(page, testInfo.project.name);
  // Thêm một câu vào Bộ đề để bản nháp có thay đổi chưa lưu.
  await boxes.nth(0).check();
  await dialog.getByRole('button', { name: /^Thêm 1 câu/ }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: 'Thêm câu hỏi' }).click();
  await expect(dialog).toBeVisible();
  await back(page);
  await expect(dialog).toBeHidden();
  expect(confirms, 'đóng hộp bằng Back không được hỏi rời trang').toEqual([]);
  await expect(page).toHaveURL(new RegExp(`${examUrl}$`));

  // Không còn hộp: Back hỏi rời trang vì còn thay đổi chưa lưu; đóng hộp hỏi (ở lại) thì vẫn ở trang.
  await back(page);
  await expect.poll(() => confirms.length).toBe(1);
  await expect(page).toHaveURL(new RegExp(`${examUrl}$`));
});
