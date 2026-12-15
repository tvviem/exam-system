import { plainTextOf } from '@exam/shared';
import { type HostSummary, optionLetter } from './games';

// Bản đồ phân vân (docs/plan/van-choi-tai-lop-thiet-ke.md mục 7): mỗi câu một dòng. Dấu hiệu đáng xem nhất là người đã chạm
// đáp án đúng rồi lại Chốt sai: Phương án nhiễu quá mạnh hoặc câu viết mơ hồ.

export type MapOrder = 'ordinal' | 'review';

export interface ConfusionRow {
  ordinal: number;
  preview: string;
  committed: number;
  /** 0 đến 100; null khi chưa ai Chốt. */
  correctPercent: number | null;
  avgChanges: number | null;
  medianSeconds: number | null;
  flips: number;
  /** Tỷ lệ đổi từ đúng sang sai trên số người Chốt, 0 đến 100. */
  flipPercent: number;
  /** Chữ cái của Phương án nhiễu hút nhiều người nhất và số người; null khi không ai chọn sai. */
  distractor: { letter: string; count: number } | null;
  /** Nên xem lại câu: từ 20 % người Chốt đã đổi từ đúng sang sai. */
  review: boolean;
}

const REVIEW_FLIP_PERCENT = 20;
const PREVIEW_CHARS = 90;

export function confusionRows(summary: HostSummary, order: MapOrder): ConfusionRow[] {
  const rows = summary.rounds.map((r): ConfusionRow => {
    const options = r.question?.options ?? [];
    const letterOf = (id: string) =>
      optionLetter(
        Math.max(
          0,
          options.findIndex((o) => o.id === id),
        ),
      );
    const flipPercent = r.committed === 0 ? 0 : Math.round((r.flipsToWrong / r.committed) * 100);
    return {
      ordinal: r.ordinal,
      preview: r.question ? plainTextOf(r.question.stem).slice(0, PREVIEW_CHARS) : '',
      committed: r.committed,
      correctPercent: r.correctRate === null ? null : Math.round(r.correctRate * 100),
      avgChanges: r.avgChanges === null ? null : Math.round(r.avgChanges * 10) / 10,
      medianSeconds: r.medianCommitMs === null ? null : Math.round(r.medianCommitMs / 100) / 10,
      flips: r.flipsToWrong,
      flipPercent,
      distractor: r.topDistractor
        ? { letter: letterOf(r.topDistractor.optionId), count: r.topDistractor.count }
        : null,
      review: r.flipsToWrong > 0 && flipPercent >= REVIEW_FLIP_PERCENT,
    };
  });
  if (order === 'ordinal') return rows;
  // Cần xem lại trước: nhiều người đổi đúng→sai nhất, rồi tỷ lệ đúng thấp, rồi thứ tự câu.
  return [...rows].sort(
    (a, b) =>
      b.flipPercent - a.flipPercent ||
      (a.correctPercent ?? 101) - (b.correctPercent ?? 101) ||
      a.ordinal - b.ordinal,
  );
}
