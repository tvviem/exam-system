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
