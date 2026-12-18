import { describe, expect, it } from 'vitest';
import { ApiError } from './api';
import { joinBlockedMinutes } from './games';

// G6b: nhập sai Mã ván quá hạn mức thì máy chủ trả RATE_LIMITED kèm retryAfterMs; điện thoại báo "thử lại sau n phút".
describe('joinBlockedMinutes', () => {
  const limited = (details: Record<string, unknown>) => new ApiError(429, 'RATE_LIMITED', details);

  it('làm tròn lên theo phút, tối thiểu 1', () => {
    expect(joinBlockedMinutes(limited({ retryAfterMs: 300_000 }))).toBe(5);
    expect(joinBlockedMinutes(limited({ retryAfterMs: 61_000 }))).toBe(2);
    expect(joinBlockedMinutes(limited({ retryAfterMs: 1 }))).toBe(1);
  });

  it('lỗi khác, hoặc RATE_LIMITED thiếu thời gian chờ, không phải trạng thái bị khóa', () => {
    expect(joinBlockedMinutes(new ApiError(404, 'NOT_FOUND'))).toBeNull();
    expect(joinBlockedMinutes(limited({}))).toBeNull();
    expect(joinBlockedMinutes(new Error('mạng'))).toBeNull();
    expect(joinBlockedMinutes(null)).toBeNull();
  });
});
