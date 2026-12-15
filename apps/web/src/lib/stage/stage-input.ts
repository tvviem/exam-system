import type { StageView } from '../games';
import type { StageInput } from './scene-renderer';
import type { Phase, SceneId } from './stage-model';
import { teamAvatar } from './team-style';

/** Pha của Màn chiếu từ trạng thái server: chưa có Vòng thì là sảnh (hoặc đã kết thúc). */
export function stagePhase(view: StageView): Phase {
  if (view.status === 'ended') return 'ended';
  return view.round?.phase ?? 'lobby';
}

/**
 * Dữ liệu server → đầu vào bộ vẽ. Phương án đổi từ mã sang vị trí theo thứ tự trong câu; Lựa chọn tạm và `answer` đã được
 * server lọc (sương mù, chưa Hé lộ) nên ở đây chỉ chuyển dạng, không quyết định ai được biết gì.
 */
export function stageInput(view: StageView, sceneId: SceneId = view.scene): StageInput {
  const options = view.round?.question.options ?? [];
  const indexOf = (id: string | null) => {
    const index = options.findIndex((o) => o.id === id);
    return index < 0 ? null : index;
  };
  return {
    sceneId,
    phase: stagePhase(view),
    options: Math.max(2, options.length),
    key: indexOf(view.round?.answer ?? null),
    fog: view.fog,
    showNames: !view.anonymous,
    highlightId: null,
    roundIndex: (view.round?.ordinal ?? 1) - 1,
    players: view.players.map((p) => ({
      id: `s${p.seat}`,
      name: p.name ?? '',
      avatar: teamAvatar(p.seat, p.team),
      lean: indexOf(p.option),
      committed: p.committed,
      online: true,
    })),
  };
}
