import type { HostView } from '../games';
import type { StageInput } from './scene-renderer';
import { avatarOfSeat, type Phase, type SceneId } from './stage-model';

/**
 * Trạng thái Bảng điều khiển → đầu vào bộ vẽ (G2c). Khác Màn chiếu: tên thật đầy đủ, thấy Lựa chọn tạm của mọi người
 * (không sương mù); nhưng Đáp án đúng vẫn chỉ đánh dấu sau Hé lộ vì màn hình này hay được chiếu lên cho cả lớp.
 * Nhân vật theo số thứ tự vào ván, trùng với Màn chiếu và điện thoại.
 */
export function hostStageInput(view: HostView, sceneId: SceneId = view.scene): StageInput {
  const round = view.round;
  const options = round?.question.options ?? [];
  const indexOf = (id: string | null | undefined) => {
    const index = options.findIndex((o) => o.id === id);
    return index < 0 ? null : index;
  };
  const phase: Phase = view.status === 'ended' ? 'ended' : (round?.phase ?? 'lobby');
  const choices = new Map(round?.choices.map((c) => [c.userId, c]));
  return {
    sceneId,
    phase,
    options: Math.max(2, options.length),
    key: round?.phase === 'revealed' ? indexOf(round.question.key) : null,
    fog: false,
    showNames: true,
    highlightId: null,
    roundIndex: (round?.ordinal ?? 1) - 1,
    players: view.players.map((p, i) => ({
      id: `s${i + 1}`,
      name: p.name,
      avatar: avatarOfSeat(i + 1),
      lean: indexOf(choices.get(p.userId)?.option),
      committed: choices.get(p.userId)?.committed ?? false,
      online: true,
    })),
  };
}
