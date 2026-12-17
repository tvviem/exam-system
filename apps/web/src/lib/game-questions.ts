import { type TagMatch, tagGroups } from '@exam/shared';
import type { ExamDetail } from './exams';
import type { TagCount } from './tag-facets';

// Chọn câu cho Ván chơi (docs/plan/van-choi-g1.md mục 10): Câu chọn một và Câu chùm đúng/sai của Bộ đề (G4c: mỗi Mệnh đề
// là một Vòng), nhóm theo Chủ đề, lọc tag như Ngân hàng câu hỏi (cùng loại là "hoặc", khác loại là "và").

export interface GameQuestionChoice {
  questionId: string;
  preview: string;
  topicName: string;
  tags: string[];
  /** Câu chùm đúng/sai: không có Lời giải (Q627 chỉ cho Câu chọn một). */
  cluster: boolean;
  /** Số Vòng câu này sinh ra: 1 với Câu chọn một, số Mệnh đề với Câu chùm. */
  rounds: number;
  /** Bản chụp của câu có Lời giải (Q628); chỉ có nghĩa với Bộ đề đã Phát hành. */
  hasExplanation: boolean;
}

export interface TopicGroup {
  topicName: string;
  questions: GameQuestionChoice[];
}

/** Bộ lọc loại câu của hộp tạo ván: cả hai loại, chỉ Câu chọn một, hoặc chỉ Câu chùm đúng/sai. */
export type KindFilter = 'all' | 'single' | 'cluster';

/** Số câu và số Vòng của từng loại chơi được, cho nhãn của bộ lọc loại câu. */
export function kindCounts(questions: readonly GameQuestionChoice[]) {
  const counts = {
    single: { questions: 0, rounds: 0 },
    cluster: { questions: 0, rounds: 0 },
  };
  for (const question of questions) {
    const bucket = question.cluster ? counts.cluster : counts.single;
    bucket.questions += 1;
    bucket.rounds += question.rounds;
  }
  return counts;
}

/** Số Vòng của các câu đã chọn. */
export const totalRounds = (chosen: readonly GameQuestionChoice[]) =>
  chosen.reduce((sum, q) => sum + q.rounds, 0);

/** Câu chơi được của Bộ đề (chọn một, chùm có Mệnh đề) theo thứ tự trong Bộ đề, số câu loại khác bị bỏ, số câu theo từng tag. */
export function gameQuestions(exam: ExamDetail) {
  const items = exam.sections.flatMap((section) => section.items);
  const questions: GameQuestionChoice[] = items.flatMap(({ questionId, question }) => {
    const cluster = question.type === 'true_false_cluster';
    const rounds = cluster ? (question.statementCount ?? 0) : 1;
    if ((question.type !== 'single_choice' && !cluster) || rounds === 0) return [];
    return [
      {
        questionId,
        preview: question.preview,
        topicName: question.topicName,
        tags: question.tags,
        cluster,
        rounds,
        hasExplanation: question.hasExplanation ?? false,
      },
    ];
  });
  const counts = new Map<string, number>();
  for (const question of questions)
    for (const tag of question.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  const tagCounts: TagCount[] = [...counts].map(([tag, count]) => ({ tag, count }));
  return { questions, skipped: items.length - questions.length, tagCounts };
}

/** Câu khớp bộ lọc loại câu và bộ lọc tag (hai bộ lọc là "và"), gom theo Chủ đề; Chủ đề theo lần xuất hiện đầu tiên, Chủ đề không còn câu thì bỏ. */
export function groupByTopic(
  questions: readonly GameQuestionChoice[],
  tags: readonly string[],
  match: TagMatch,
  kind: KindFilter = 'all',
): TopicGroup[] {
  const groups = tagGroups(tags, match);
  const matches = (question: GameQuestionChoice) =>
    (kind === 'all' || question.cluster === (kind === 'cluster')) &&
    groups.every((group) => group.some((tag) => question.tags.includes(tag)));
  const byTopic = new Map<string, GameQuestionChoice[]>();
  for (const question of questions.filter(matches))
    byTopic.set(question.topicName, [...(byTopic.get(question.topicName) ?? []), question]);
  return [...byTopic].map(([topicName, list]) => ({ topicName, questions: list }));
}
