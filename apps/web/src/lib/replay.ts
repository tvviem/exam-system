import type { RoundReplay } from './games';
import type { StageInput } from './stage/scene-renderer';
import { avatarOfSeat, type SceneId } from './stage/stage-model';

// Phát lại một câu (docs/plan/van-choi-g3-g4.md mục 3.3): dựng khung hình của Cảnh ở thời điểm `ms` từ đường đi đã ghi. Hàm thuần,
// không giữ trạng thái: tua đến đâu cũng chỉ là tính lại từ đầu vào, nên kéo thanh thời gian lùi hay tiến đều đúng.

export interface ReplayFrame {
  input: StageInput;
  /** Số người đang nghiêng về từng Phương án (gồm cả người đã Chốt). */
  counts: number[];
  committed: number;
}

export function replayAt(
  replay: RoundReplay,
  ms: number,
  sceneId: SceneId = 'ben-dao',
): ReplayFrame {
  const at = Math.max(0, Math.min(replay.roundMs, ms));
  const lean = new Map<number, number>();
  // Lần chạm sau ghi đè lần trước: duyệt theo thời gian (danh sách từ server đã sắp xếp, nhưng không dựa vào đó).
  for (const move of [...replay.moves].sort((a, b) => a.atMs - b.atMs)) {
    if (move.atMs <= at) lean.set(move.seat, move.option);
  }
  const committedSeats = new Set<number>();
  for (const commit of replay.commits) {
    if (commit.atMs > at) continue;
    committedSeats.add(commit.seat);
    if (commit.option !== null) lean.set(commit.seat, commit.option);
  }
  const counts = Array.from({ length: Math.max(2, replay.options) }, () => 0);
  for (const option of lean.values()) counts[option] = (counts[option] ?? 0) + 1;
  return {
    counts: counts.slice(0, replay.options),
    committed: committedSeats.size,
    input: {
      sceneId,
      phase: at >= replay.roundMs ? 'closed' : 'thinking',
      options: Math.max(2, replay.options),
      key: null,
      fog: false,
      showNames: true,
      highlightId: null,
      roundIndex: replay.ordinal - 1,
      players: replay.players.map((p) => ({
        id: `s${p.seat}`,
        name: p.name,
        avatar: avatarOfSeat(p.seat),
        lean: lean.get(p.seat) ?? null,
        committed: committedSeats.has(p.seat),
        online: true,
      })),
    },
  };
}
