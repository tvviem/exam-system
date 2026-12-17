import { describe, expect, it } from 'vitest';
import type { ExamDetail } from './exams';
import { gameQuestions, groupByTopic, kindCounts, totalRounds } from './game-questions';

type Item = ExamDetail['sections'][number]['items'][number];
const item = (
  questionId: string,
  topicName: string,
  tags: string[],
  type: Item['question']['type'] = 'single_choice',
): Item => ({
  questionId,
  points: 1,
  question: {
    type,
    preview: `Câu ${questionId}`,
    topicName,
    tags,
    defaultPoints: 1,
    archived: false,
  },
});
const exam = (...sections: Item[][]) =>
  ({ sections: sections.map((items, i) => ({ id: `s${i}`, items })) }) as unknown as ExamDetail;

describe('gameQuestions', () => {
  it('chỉ giữ Câu chọn một theo thứ tự trong Bộ đề, đếm số câu bị bỏ và số câu theo tag', () => {
    const result = gameQuestions(
      exam(
        [item('a', 'Kiểm thử', ['chương 3', 'nhận biết']), item('b', 'Kiểm thử', [], 'essay')],
        [
          item('c', 'Quy trình', ['chương 3']),
          item('d', 'Quy trình', ['vận dụng'], 'multiple_choice'),
        ],
      ),
    );
    expect(result.questions.map((q) => q.questionId)).toEqual(['a', 'c']);
    expect(result.skipped).toBe(2);
    expect(result.tagCounts).toEqual(
      expect.arrayContaining([
        { tag: 'chương 3', count: 2 },
        { tag: 'nhận biết', count: 1 },
      ]),
    );
    expect(result.tagCounts).toHaveLength(2);
  });
});

describe('Câu chùm đúng/sai (G4c)', () => {
  const chum = (id: string, statements: number) => {
    const c = item(id, 'Giải tích', [], 'true_false_cluster');
    c.question.statementCount = statements;
    return c;
  };

  it('chơi được: mỗi Mệnh đề là một Vòng; không có Lời giải', () => {
    const { questions, skipped } = gameQuestions(exam([item('a', 'Giải tích', []), chum('b', 3)]));
    expect(questions.map((q) => [q.questionId, q.cluster, q.rounds])).toEqual([
      ['a', false, 1],
      ['b', true, 3],
    ]);
    expect(skipped).toBe(0);
  });

  it('Câu chùm không có Mệnh đề nào (bản chụp cũ) bị bỏ qua như loại không chơi được', () => {
    const { questions, skipped } = gameQuestions(exam([chum('b', 0)]));
    expect(questions).toEqual([]);
    expect(skipped).toBe(1);
  });

  it('totalRounds cộng số Vòng của các câu đã chọn', () => {
    const { questions } = gameQuestions(exam([item('a', 'Giải tích', []), chum('b', 3)]));
    expect(totalRounds(questions)).toBe(4);
    expect(totalRounds([])).toBe(0);
  });
});

describe('Lời giải của câu (Q628)', () => {
  it('đọc cờ hasExplanation từ chi tiết Bộ đề; thiếu cờ là không có', () => {
    const withIt = item('a', 'Quy trình', []);
    withIt.question.hasExplanation = true;
    const { questions } = gameQuestions(exam([withIt, item('b', 'Quy trình', [])]));
    expect(questions.map((q) => q.hasExplanation)).toEqual([true, false]);
  });
});

describe('groupByTopic', () => {
  const { questions } = gameQuestions(
    exam(
      [
        item('a', 'Quy trình', ['chương 3', 'nhận biết']),
        item('b', 'Kiểm thử', ['chương 4', 'nhận biết']),
      ],
      [item('c', 'Quy trình', ['chương 4', 'vận dụng']), item('d', 'Kiểm thử', [])],
    ),
  );
  const ids = (groups: ReturnType<typeof groupByTopic>) =>
    groups.map((g) => [g.topicName, g.questions.map((q) => q.questionId)]);

  it('nhóm theo Chủ đề, Chủ đề theo lần xuất hiện đầu tiên trong Bộ đề', () => {
    expect(ids(groupByTopic(questions, [], 'all'))).toEqual([
      ['Quy trình', ['a', 'c']],
      ['Kiểm thử', ['b', 'd']],
    ]);
  });

  it('lọc tag: cùng loại là "hoặc", khác loại là "và"; Chủ đề không còn câu thì ẩn', () => {
    expect(ids(groupByTopic(questions, ['chương 3', 'chương 4'], 'all'))).toEqual([
      ['Quy trình', ['a', 'c']],
      ['Kiểm thử', ['b']],
    ]);
    expect(ids(groupByTopic(questions, ['chương 4', 'nhận biết'], 'all'))).toEqual([
      ['Kiểm thử', ['b']],
    ]);
    expect(ids(groupByTopic(questions, ['chương 3', 'vận dụng'], 'any'))).toEqual([
      ['Quy trình', ['a', 'c']],
    ]);
  });
});

describe('lọc theo loại câu', () => {
  const chum = (id: string, topic: string, statements: number, tags: string[] = []) => {
    const c = item(id, topic, tags, 'true_false_cluster');
    c.question.statementCount = statements;
    return c;
  };
  const { questions } = gameQuestions(
    exam(
      [item('a', 'Quy trình', ['chương 3']), chum('b', 'Quy trình', 3, ['chương 3'])],
      [item('c', 'Kiểm thử', []), chum('d', 'Kiểm thử', 2), chum('e', 'Giải tích', 4)],
    ),
  );
  const ids = (groups: ReturnType<typeof groupByTopic>) =>
    groups.map((g) => [g.topicName, g.questions.map((q) => q.questionId)]);

  it('mặc định (hoặc "all") giữ cả hai loại', () => {
    expect(ids(groupByTopic(questions, [], 'all'))).toEqual(
      ids(groupByTopic(questions, [], 'all', 'all')),
    );
    expect(ids(groupByTopic(questions, [], 'all', 'all'))).toEqual([
      ['Quy trình', ['a', 'b']],
      ['Kiểm thử', ['c', 'd']],
      ['Giải tích', ['e']],
    ]);
  });

  it('"single" chỉ Câu chọn một; Chủ đề không còn câu thì ẩn', () => {
    expect(ids(groupByTopic(questions, [], 'all', 'single'))).toEqual([
      ['Quy trình', ['a']],
      ['Kiểm thử', ['c']],
    ]);
  });

  it('"cluster" chỉ Câu chùm đúng/sai', () => {
    expect(ids(groupByTopic(questions, [], 'all', 'cluster'))).toEqual([
      ['Quy trình', ['b']],
      ['Kiểm thử', ['d']],
      ['Giải tích', ['e']],
    ]);
  });

  it('kết hợp với tag theo "và"', () => {
    expect(ids(groupByTopic(questions, ['chương 3'], 'all', 'cluster'))).toEqual([
      ['Quy trình', ['b']],
    ]);
    expect(ids(groupByTopic(questions, ['chương 3'], 'all', 'single'))).toEqual([
      ['Quy trình', ['a']],
    ]);
  });

  it('kindCounts đếm số câu và số Vòng của từng loại', () => {
    expect(kindCounts(questions)).toEqual({
      single: { questions: 2, rounds: 2 },
      cluster: { questions: 3, rounds: 9 },
    });
    expect(kindCounts([])).toEqual({
      single: { questions: 0, rounds: 0 },
      cluster: { questions: 0, rounds: 0 },
    });
  });
});
