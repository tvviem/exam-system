import { expect, type Page } from '@playwright/test';
import { ORIGIN } from './take-support';

// Dùng chung cho các bài E2E Ván chơi.

export const rich = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});
export const EXPLANATION = 'Hà Nội là thủ đô từ năm 1010, thời Lý Thái Tổ dời đô về Thăng Long.';
export const empty = { type: 'doc', content: [{ type: 'paragraph' }] };

/**
 * Bộ đề ba Câu chọn một ở hai Chủ đề (Đáp án đúng là Phương án A), Phát hành, qua API của Người ra đề. Chỉ câu đầu có
 * Lời giải (`EXPLANATION`).
 */
export async function seedExam(examiner: Page, tag: string) {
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
  for (const [index, [topicId, level, stem, right, wrong]] of rounds.entries()) {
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
          ...(index === 0 ? { explanation: rich(EXPLANATION) } : {}),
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

export const CLUSTER_LEAD = 'Cho hàm số f(x) = x³ trên tập số thực.';
export const STATEMENTS = ['f đồng biến trên R', 'f có cực trị'];

/** Bộ đề một Câu chùm đúng/sai hai Mệnh đề (đúng, sai), Phát hành, qua API của Người ra đề (G4c). */
export async function seedClusterExam(examiner: Page, tag: string) {
  const headers = { origin: ORIGIN };
  const post = async (url: string, data: unknown) => {
    const res = await examiner.request.post(url, { headers, data });
    expect(res.ok(), await res.text()).toBe(true);
    return res.json();
  };
  const topic = await post('/api/topics', { name: `Giải tích ${tag}` });
  const question = await post('/api/questions', {
    topicId: topic.id,
    tags: [],
    type: 'true_false_cluster',
    stem: rich(`${CLUSTER_LEAD} ${tag}`),
    defaultPoints: 1,
    payload: {
      statements: STATEMENTS.map((content, i) => ({
        id: `s${i + 1}`,
        content: rich(content),
        key: i === 0,
      })),
      scoringRule: 'proportional',
    },
  });
  const exam = await post('/api/exams', { title: `Đề chùm ${tag}` });
  const saved = await examiner.request.put(`/api/exams/${exam.id}`, {
    headers,
    data: {
      title: `Đề chùm ${tag}`,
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

/**
 * Bộ đề hỗn hợp, Phát hành: một Câu chọn một, một Câu chùm đúng/sai hai Mệnh đề và một Câu tự luận (loại không chơi được),
 * cho bài kiểm bộ lọc loại câu của hộp tạo ván. Tên câu: "Câu một <tag>", "Câu chùm <tag>", "Câu tự luận <tag>".
 */
export async function seedMixedExam(examiner: Page, tag: string) {
  const headers = { origin: ORIGIN };
  const post = async (url: string, data: unknown) => {
    const res = await examiner.request.post(url, { headers, data });
    expect(res.ok(), await res.text()).toBe(true);
    return res.json();
  };
  const topic = await post('/api/topics', { name: `Hỗn hợp ${tag}` });
  const base = { topicId: topic.id, tags: [], defaultPoints: 1 };
  const single = await post('/api/questions', {
    ...base,
    type: 'single_choice',
    stem: rich(`Câu một ${tag}`),
    payload: {
      options: [
        { id: 'o1', content: rich('Đúng') },
        { id: 'o2', content: rich('Sai') },
      ],
      key: ['o1'],
      shuffleOptions: false,
    },
  });
  const cluster = await post('/api/questions', {
    ...base,
    type: 'true_false_cluster',
    stem: rich(`Câu chùm ${tag}`),
    payload: {
      statements: STATEMENTS.map((content, i) => ({
        id: `s${i + 1}`,
        content: rich(content),
        key: i === 0,
      })),
      scoringRule: 'proportional',
    },
  });
  const essay = await post('/api/questions', {
    ...base,
    type: 'essay',
    stem: rich(`Câu tự luận ${tag}`),
    payload: { maxLength: 500 },
  });
  const exam = await post('/api/exams', { title: `Đề hỗn hợp ${tag}` });
  const saved = await examiner.request.put(`/api/exams/${exam.id}`, {
    headers,
    data: {
      title: `Đề hỗn hợp ${tag}`,
      instructions: empty,
      version: exam.version,
      sections: [
        {
          id: exam.sections[0].id,
          title: null,
          instructions: empty,
          items: [single, cluster, essay].map((q) => ({ questionId: q.id, points: 1 })),
        },
      ],
    },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  await post(`/api/exams/${exam.id}/publish`, { version: (await saved.json()).version });
  return exam.id as string;
}
