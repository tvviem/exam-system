// Hợp đồng kênh đẩy của Ván chơi giữa api và trình duyệt (ADR-0014, docs/plan/van-choi-g1.md mục 3). Khác kênh của Phiên thi:
// tin **mang dữ liệu** (cùng dạng với REST `GET /games/:id/host` và `GET /play/:gameId`), vì hỏi lại REST sau mỗi lần chạm
// quá chậm. REST vẫn là nguồn sự thật và đường dự phòng khi kênh đứt.

/** Thông điệp trình duyệt gửi lên (có xác nhận). */
export const LIVE_SEND = {
  /** `{gameId, as: 'host' | 'stage' | 'player'}` → `{ok}`: vào phòng Bảng điều khiển hoặc Màn chiếu (chủ ván), hoặc phòng Người chơi. */
  join: 'game.join',
  /** `{gameId, round, option}` → `LiveAck`: Lựa chọn tạm; tới sau `deadline` thì bị từ chối ngay. */
  lean: 'game.lean',
  /** `{gameId, round, option}` → `LiveCommitAck`: Chốt, xác nhận sau khi đã ghi PostgreSQL. */
  commit: 'game.commit',
} as const;

/** Sự kiện server đẩy xuống. */
export const LIVE_EVENT = {
  /** Phòng Bảng điều khiển: trạng thái đầy đủ như `GET /games/:id/host`, gộp tối đa một tin mỗi `LIVE_HOST_COALESCE_MS`. */
  host: 'game.host',
  /** Phòng Màn chiếu (docs/plan/van-choi-g2.md): dữ liệu dành cho Màn chiếu, không có Đáp án đúng trước Hé lộ. */
  stage: 'game.stage',
  /** Từng Người chơi: trạng thái riêng như `GET /play/:gameId`, khi đổi pha (mở vòng, +10 giây, hết giờ, Hé lộ, kết thúc). */
  state: 'game.state',
  /** Riêng người bị Người ra đề Mời ra khỏi ván (G6c): điện thoại về màn nhập mã kèm thông báo. */
  kicked: 'game.kicked',
} as const;

/** Nhịp gộp tin cho Bảng điều khiển: 300 người chạm dồn dập vẫn chỉ 10 tin mỗi giây. */
export const LIVE_HOST_COALESCE_MS = 100;

export type LiveAck = { ok: true } | { ok: false; reason: string };
export type LiveCommitAck =
  | { ok: true; committed: string; auto: boolean }
  | { ok: false; reason: string };

export const gameHostRoom = (gameId: string) => `game:${gameId}:host`;
export const gameStageRoom = (gameId: string) => `game:${gameId}:stage`;
export const gamePlayersRoom = (gameId: string) => `game:${gameId}:players`;

/**
 * Thời gian từ lúc Người ra đề bấm Hé lộ đến mốc "gãy" trên Màn chiếu (sương mù tan, hồi hộp). Điện thoại chờ đúng chừng này
 * khi có Màn chiếu đang mở, để không lộ đáp án trước màn hồi hộp (Q619).
 */
export const LIVE_REVEAL_WAIT_MS = { fog: 1100 + 900, clear: 250 + 900 } as const;

/** Cảnh của Ván chơi (Q594): Bến đảo là mặc định cho mọi môn; bốn Cảnh còn lại theo nhóm môn. */
export const LIVE_SCENES = ['ben-dao', 'tram-vu-tru', 'bang-mach', 'hai-trinh', 'ga-tau'] as const;
export type LiveScene = (typeof LIVE_SCENES)[number];
