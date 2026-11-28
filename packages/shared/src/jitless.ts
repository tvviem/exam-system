import { z } from 'zod';

/**
 * Trong trình duyệt, tắt việc Zod sinh mã bằng `Function`: chính sách nội dung cấm `eval`
 * (infra/containers/security-headers.conf). Là import ĐẦU TIÊN của `index.ts` vì schema đọc cấu hình ngay lúc được tạo.
 * Server (không có `document`) giữ bộ kiểm sinh mã cho nhanh.
 */
if ('document' in globalThis) z.config({ jitless: true });
