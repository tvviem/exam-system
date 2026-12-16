import { type TagMatch, tagGroups } from '@exam/shared';
import type { ExamDetail } from './exams';
import type { TagCount } from './tag-facets';

// Chọn câu cho Ván chơi (docs/plan/van-choi-g1.md mục 10): Câu chọn một của Bộ đề, nhóm theo Chủ đề, lọc tag như Ngân
// hàng câu hỏi (cùng loại là "hoặc", khác loại là "và").

export interface GameQuestionChoice {
  questionId: string;
  preview: string;
  topicName: string;
  tags: string[];
  /** Bản chụp của câu có Lời giải (Q628); chỉ có nghĩa với Bộ đề đã Phát hành. */
  hasExplanation: boolean;
}

export interface TopicGroup {
  topicName: string;
  questions: GameQuestionChoice[];
}

/** Câu chọn một của Bộ đề theo thứ tự trong Bộ đề, số câu loại khác bị bỏ, số câu theo từng tag. */
export function gameQuestions(exam: ExamDetail) {
  const items = exam.sections.flatMap((section) => section.items);
  const questions: GameQuestionChoice[] = items
    .filter((item) => item.question.type === 'single_choice')
    .map(({ questionId, question }) => ({
      questionId,
      preview: question.preview,
      topicName: question.topicName,
      tags: question.tags,
      hasExplanation: question.hasExplanation ?? false,
    }));
  const counts = new Map<string, number>();
  for (const question of questions)
    for (const tag of question.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  const tagCounts: TagCount[] = [...counts].map(([tag, count]) => ({ tag, count }));
  return { questions, skipped: items.length - questions.length, tagCounts };
}

/** Câu khớp bộ lọc tag, gom theo Chủ đề; Chủ đề theo lần xuất hiện đầu tiên, Chủ đề không còn câu thì bỏ. */
export function groupByTopic(
  questions: readonly GameQuestionChoice[],
  tags: readonly string[],
  match: TagMatch,
): TopicGroup[] {
  const groups = tagGroups(tags, match);
  const matches = (question: GameQuestionChoice) =>
    groups.every((group) => group.some((tag) => question.tags.includes(tag)));
  const byTopic = new Map<string, GameQuestionChoice[]>();
  for (const question of questions.filter(matches))
    byTopic.set(question.topicName, [...(byTopic.get(question.topicName) ?? []), question]);
  return [...byTopic].map(([topicName, list]) => ({ topicName, questions: list }));
}
