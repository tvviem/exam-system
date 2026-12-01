import { z } from 'zod';

// Phiếu kết quả (docs/plan/xuat-bai-lam-thiet-ke.md; Q541–Q550, Q556–Q558).

/** Các phần của Phiếu bật tắt được khi xuất; mặc định bật hết. Họ tên, điểm, kết luận và điểm từng câu luôn có. */
export const RESULT_SHEET_PARTS = [
  'unit',
  'identity',
  'submission',
  'chosen',
  'essay',
  'feedback',
  'penalty',
  'candidateSignature',
  'examinerSignature',
] as const;
export type ResultSheetPart = (typeof RESULT_SHEET_PARTS)[number];
export type ResultSheetShow = Record<ResultSheetPart, boolean>;

const part = z.boolean().default(true);
const showSchema = z.strictObject(
  Object.fromEntries(RESULT_SHEET_PARTS.map((name) => [name, part])) as Record<
    ResultSheetPart,
    typeof part
  >,
);

export const resultSheetsRequestSchema = z.strictObject({
  /** Bỏ trống là cả phòng. Người không có Lượt đã nộp thì không có Phiếu. */
  userIds: z.array(z.uuid()).min(1).max(2000).optional(),
  file: z.enum(['pdf', 'zip']),
  /** Đơn vị ở đầu trang; bỏ trống thì lấy Đơn vị của chủ Phiên thi (Q563). */
  unit: z.string().trim().max(200).optional(),
  show: showSchema.prefault({}),
});
export type ResultSheetsRequest = z.infer<typeof resultSheetsRequestSchema>;

/** Bản in bài làm: mỗi lần tối đa chừng này người (Q557). */
export const ATTEMPT_PRINT_MAX_PEOPLE = 10;

export const attemptPrintsRequestSchema = z.strictObject({
  userIds: z.array(z.uuid()).min(1).max(ATTEMPT_PRINT_MAX_PEOPLE),
  /** Đơn vị ở đầu trang; bỏ trống thì lấy Đơn vị của chủ Phiên thi (Q563). */
  unit: z.string().trim().max(200).optional(),
});
export type AttemptPrintsRequest = z.infer<typeof attemptPrintsRequestSchema>;

/** Một câu trên Bản in bài làm: đúng như đã thấy lúc làm bài, kèm lựa chọn và kết luận; không bao giờ có Đáp án đúng. */
export interface AttemptPrintItem {
  itemId: string;
  no: number;
  type: 'single_choice' | 'multiple_choice' | 'true_false_cluster' | 'essay';
  points: number;
  stem: unknown;
  /** Phương án hay Mệnh đề theo thứ tự đã thấy. */
  payload: unknown;
  /** Câu trả lời đã lưu; `null` nếu bỏ trống. */
  answer: unknown;
  verdict: 'correct' | 'partial' | 'wrong' | 'blank' | 'pending';
  score: number | null;
  /** Nhận xét của người chấm (câu tự luận). */
  feedback: string | null;
}

export interface AttemptPrintPerson {
  userId: string;
  fullName: string;
  code: string | null;
  classLabel: string | null;
  variant: string | null;
  attemptNo: number;
  attemptCount: number;
  submittedAt: string;
  summary: {
    rawScore: number;
    maxScore: number;
    finalScore: number;
    scaledScore: number;
    percent: number;
    penaltyPercent: number;
    voided: boolean;
  };
  penalties: { id: string; reason: string; type: string; percent: number | null }[];
  resolvedAppeals: number;
  /** Hướng dẫn chung của Bộ đề. */
  instructions: unknown;
  sections: {
    id: string;
    title: string | null;
    instructions: unknown;
    items: AttemptPrintItem[];
  }[];
}

export interface AttemptPrintView {
  sessionTitle: string;
  school: string;
  unit: string | null;
  finalized: boolean;
  exportedAt: string;
  /** Gốc đường dẫn hình trong câu: `<mediaBase>/<hình>/<cỡ>`. */
  mediaBase: string;
  people: AttemptPrintPerson[];
}
