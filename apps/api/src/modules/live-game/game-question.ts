import { type RichText, textDoc } from '@exam/shared';
import { ApiError } from '../../common/api-error';
import type { ContentSnapshot } from '../../common/exam-content';
import type { RoundPlan } from './live-game.schema';

/**
 * Một Vòng như Ván chơi cần, đọc từ bản chụp; `key` chỉ dùng ở server và Bảng điều khiển. Câu chọn một và Mệnh đề của Câu
 * chùm đúng/sai có cùng hình dạng: Câu chùm cho `statement` và hai Phương án cố định `true`/`false` (G4c, Q623).
 */
export interface GameQuestion {
  /** Câu hỏi gốc, để Bảng điều khiển ghi Chủ đề; màn Người chơi không gửi trường này. */
  questionId: string;
  /** Câu chọn một: đề bài. Câu chùm: Phần dẫn chung của các Mệnh đề. */
  stem: RichText;
  options: { id: string; content: RichText }[];
  key: string;
  /** Lời giải (Q627): chỉ đi tiếp tới Người chơi, Màn chiếu và Bảng điều khiển sau Hé lộ của Vòng. */
  explanation: RichText | null;
  /** Mệnh đề của Vòng (số thứ tự từ 0 và nội dung) khi là Câu chùm; rỗng với Câu chọn một. */
  statement: { index: number; content: RichText } | null;
}

/** Hai đảo của Mệnh đề; `id` cũng là cách Chốt gửi lên và cách `key` được so. */
export const TRUE_FALSE_OPTIONS: GameQuestion['options'] = [
  { id: 'true', content: textDoc('Đúng') },
  { id: 'false', content: textDoc('Sai') },
];

interface ClusterStatement {
  content: RichText;
  key: boolean;
}

const statementsOf = (snapshot: ContentSnapshot) =>
  (snapshot.payload.statements as ClusterStatement[] | undefined) ?? [];

/** Các Vòng một câu của Bộ đề sinh ra: chọn một là một Vòng, Câu chùm là một Vòng mỗi Mệnh đề, loại khác không chơi được. */
export function roundsOf(itemId: string, snapshot: ContentSnapshot): RoundPlan[] {
  if (snapshot.type === 'single_choice') return [{ itemId }];
  if (snapshot.type === 'true_false_cluster') {
    return statementsOf(snapshot).map((_, statement) => ({ itemId, statement }));
  }
  return [];
}

/** Nội dung Vòng từ bản chụp; `statement` là số thứ tự Mệnh đề (bỏ trống với Câu chọn một). */
export function gameQuestionOf(snapshot: ContentSnapshot, statement: number | null): GameQuestion {
  if (snapshot.type === 'single_choice' && statement === null) {
    const payload = snapshot.payload as {
      options: { id: string; content: RichText }[];
      key: string[];
      explanation?: RichText;
    };
    return {
      questionId: snapshot.questionId,
      stem: snapshot.stem as RichText,
      options: payload.options.map(({ id, content }) => ({ id, content })),
      key: payload.key[0] as string,
      explanation: payload.explanation ?? null,
      statement: null,
    };
  }
  const picked =
    snapshot.type === 'true_false_cluster' && statement !== null
      ? statementsOf(snapshot)[statement]
      : undefined;
  if (!picked || statement === null) throw new ApiError('NOT_FOUND');
  return {
    questionId: snapshot.questionId,
    stem: snapshot.stem as RichText,
    options: TRUE_FALSE_OPTIONS,
    key: picked.key ? 'true' : 'false',
    explanation: null,
    statement: { index: statement, content: picked.content },
  };
}

/** Chữ cái của Mệnh đề (a, b, c...) theo số thứ tự từ 0. */
export const statementLabel = (index: number) => String.fromCharCode(97 + index);

/**
 * Đề bài đầy đủ của Vòng cho nơi chỉ hiện một khối `stem` (tổng kết, Excel): Câu chùm thì Phần dẫn rồi "Mệnh đề a:" và nội
 * dung Mệnh đề, để các Vòng của cùng một Câu chùm không giống hệt nhau.
 */
export function fullStemOf(question: GameQuestion): RichText {
  if (!question.statement) return question.stem;
  const { index, content } = question.statement;
  return {
    ...question.stem,
    content: [
      ...question.stem.content,
      ...textDoc(`Mệnh đề ${statementLabel(index)}:`).content,
      ...content.content,
    ],
  };
}
