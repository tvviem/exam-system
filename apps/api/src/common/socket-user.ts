import { REALTIME_PATH } from '@exam/shared';

/**
 * Máy chủ Socket.IO dùng chung (ADR-0014): mọi cổng `@WebSocketGateway` cùng `path` dùng một máy chủ, nên bước bắt tay của
 * `RealtimeGateway` (cookie đăng nhập, `Origin`, giới hạn kết nối) áp cho cả các cổng khác như của Ván chơi.
 */
export const REALTIME_GATEWAY_OPTIONS = {
  path: REALTIME_PATH,
  serveClient: false,
  transports: ['websocket', 'polling'],
  // Thông điệp lên chỉ là lệnh nhỏ (vào phòng, chạm, Chốt); chặn gói lớn từ máy khách.
  maxHttpBufferSize: 4096,
};

/** Dữ liệu bước bắt tay gắn vào mỗi kết nối đã xác thực. */
export interface SocketUser {
  userId: string;
  deviceKey: string | undefined;
}

export const socketUser = (socket: { data: unknown }): SocketUser => socket.data as SocketUser;
