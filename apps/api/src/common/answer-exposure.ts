/**
 * Cổng "Câu hỏi nào đã lộ đáp án trong Ván chơi" (ADR-0013, docs/plan/van-choi-g3-g4.md mục 4.1): `question-bank` và
 * `exam` cần nhãn "Đã lộ đáp án (n Ván chơi)" nhưng không đọc bảng của `live-game`. `live-game` cài đặt, nối ở
 * `AnswerExposureWiringModule`.
 */
export const ANSWER_EXPOSURE = Symbol('ANSWER_EXPOSURE');

export interface AnswerExposure {
  /**
   * Số ván của `ownerId` đã Hé lộ ít nhất một vòng của từng Câu hỏi. Mọi câu được hỏi đều có khóa; câu chưa lộ là 0.
   * Chỉ Hé lộ mới tính: vòng đang mở chưa gửi đáp án tới ai.
   */
  revealedGamesOf(ownerId: string, questionIds: string[]): Promise<Map<string, number>>;
}
