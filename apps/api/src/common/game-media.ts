/**
 * Cổng "ảnh trong Ván chơi" (docs/plan/van-choi-g1.md mục 7): `question-bank` phục vụ file ảnh nhưng không biết Ván chơi; nó
 * hỏi cổng này. `live-game` cài đặt, nối ở `LiveGamePortsWiringModule`.
 */
export const GAME_MEDIA = Symbol('GAME_MEDIA');

export interface GameMedia {
  /** Được xem khi người này là chủ ván hoặc Người chơi đã vào ván, và ảnh nằm trong Bộ đề của ván. */
  canView(userId: string, gameId: string, illustrationId: string): Promise<boolean>;
}
