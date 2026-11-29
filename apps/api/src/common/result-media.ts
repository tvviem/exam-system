/**
 * Cổng "ảnh khi xem lại Kết quả" (Q565): `question-bank` phục vụ file ảnh nhưng không biết Công bố hay Lượt được tính; nó hỏi
 * cổng này Người dự thi có được xem ảnh không. `grading` cài đặt, nối ở `AttemptPortsWiringModule`.
 */
export const RESULT_MEDIA = Symbol('RESULT_MEDIA');

export interface ResultMedia {
  /**
   * Được xem khi Phiên thi đã Công bố và cho xem lại đề, người này có trong Danh sách dự thi, và ảnh thuộc một câu trong bố
   * cục Lượt được tính của chính họ. Không đòi Thiết bị dự thi (xem lại được trên mọi thiết bị, như Kết quả).
   */
  canReview(userId: string, sessionId: string, illustrationId: string): Promise<boolean>;
}
