import type { Database, Transaction } from '../db/db.module';
import type { ExamContentData } from './exam-content';

/**
 * Cổng "Lượt đã nộp để chấm" (Q285): `grading` đọc bài làm qua cổng này, không đọc bảng của `attempt`. `attempt` cài đặt, nối
 * ở `AttemptPortsWiringModule`.
 */
export const GRADING_SOURCE = Symbol('GRADING_SOURCE');

export type GradingExecutor = Database | Transaction;

export interface GradableAttempt {
  attemptId: string;
  sessionId: string;
  examId: string;
  userId: string;
  attemptNo: number;
  /**
   * Các câu nằm trong bố cục của Lượt (đã rút, nếu Phiên thi rút câu): chỉ chấm và tính điểm những câu này. `null` là Lượt không
   * có bố cục hợp lệ (coi như mọi câu của Bộ đề).
   */
  itemIds: string[] | null;
  /** Thứ tự Phương án Người dự thi đã thấy, theo `itemId`; câu không xáo thì vắng (giữ thứ tự gốc). */
  optionOrders: Map<string, string[]>;
  /** `value` của từng Câu trả lời đã lưu, theo `itemId`; câu không trả lời thì vắng. */
  responses: Map<string, unknown>;
}

/** Đề của một Lượt đúng như Người dự thi đã nhận: thứ tự Phần và câu, hoán vị Phương án; không có Đáp án đúng. */
export interface AttemptPaperSection {
  id: string;
  title: string | null;
  instructions: unknown;
  items: {
    itemId: string;
    no: number;
    points: number;
    type: 'single_choice' | 'multiple_choice' | 'true_false_cluster' | 'essay';
    stem: unknown;
    payload: unknown;
  }[];
}

export interface GradingSource {
  /**
   * Dựng đề của các Lượt đã nộp bằng **cùng hàm với màn làm bài** từ nội dung Bộ đề `content`. Lượt không có bố cục hợp lệ
   * vắng trong kết quả.
   */
  papersOf(
    attemptIds: string[],
    content: ExamContentData,
  ): Promise<Map<string, AttemptPaperSection[]>>;
  /**
   * Chỉ trả các Lượt đã nộp (id không tồn tại hoặc còn đang làm thì vắng). `lock: true` (trong giao dịch) khóa các dòng Lượt
   * `FOR SHARE` theo thứ tự `id`: Hoàn tác Buộc nộp phải chờ giao dịch chấm xong, nên không có điểm cũ đè lên bài đã mở lại.
   */
  loadSubmitted(
    attemptIds: string[],
    executor?: GradingExecutor,
    options?: { lock?: boolean },
  ): Promise<GradableAttempt[]>;
  /** Mọi Lượt đã nộp của Phiên thi (để dựng danh sách Lượt có thể được tính). */
  attemptsOfSession(
    sessionId: string,
    executor?: GradingExecutor,
  ): Promise<{ attemptId: string; userId: string; attemptNo: number; submittedAt: Date }[]>;
  /**
   * Số thứ tự "Câu N" mà Người dự thi đã thấy trong từng Lượt (theo bố cục đã chốt lúc bắt đầu, đánh số từ 1 qua mọi Phần):
   * `attemptId` → `itemId` → số. Lượt không có bố cục hợp lệ vắng trong kết quả.
   */
  displayNumbers(attemptIds: string[]): Promise<Map<string, Map<string, number>>>;
  /** Các câu nằm trong bố cục của từng Lượt: `attemptId` → tập `itemId`. Lượt không có bố cục hợp lệ vắng trong kết quả. */
  itemIdsOf(attemptIds: string[], executor?: GradingExecutor): Promise<Map<string, Set<string>>>;
  /** Các Lượt đã nộp của MỘT người trong Phiên thi (Kết quả của tôi không cần tải cả Phiên thi). */
  attemptsOfUser(
    sessionId: string,
    userId: string,
    executor?: GradingExecutor,
  ): Promise<{ attemptId: string; userId: string; attemptNo: number; submittedAt: Date }[]>;
  /** Số Lượt đang làm của Phiên thi (Công bố đòi bằng 0). */
  inProgressCount(sessionId: string, executor?: GradingExecutor): Promise<number>;
  /** Phiên thi của từng Lượt: `attemptId` → `sessionId`. */
  sessionIdsOf(attemptIds: string[], executor?: GradingExecutor): Promise<Map<string, string>>;
  /** Id các Lượt nộp từ `since`, mới nhất trước; phân trang bằng `offset`. */
  submittedSince(since: Date, limit: number, offset: number): Promise<string[]>;
}
