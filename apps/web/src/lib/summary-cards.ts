import type { PlayerSummary } from './games';

// Thẻ tổng kết trên điện thoại (docs/plan/van-choi-g3-g4.md mục 3.3): chọn thẻ nào hiện và dựng số liệu cho thẻ "Cả lớp".

export type CardKind = 'total' | 'titles' | 'best' | 'class' | 'review';

/** Thứ tự thẻ; thẻ không có gì để nói thì bỏ (không để thẻ trống). */
export function cardsOf(summary: PlayerSummary): CardKind[] {
  const cards: CardKind[] = ['total', 'titles'];
  if (summary.me.bestMoment) cards.push('best');
  if (summary.rounds.length > 0) cards.push('class');
  if (summary.review.length > 0) cards.push('review');
  return cards;
}

export interface ClassBar {
  ordinal: number;
  /** 0 đến 100, làm tròn; null khi vòng đó chưa ai Chốt. */
  percent: number | null;
  mine: 'right' | 'wrong' | 'none';
  hardest: boolean;
}

/** Cột "tỷ lệ đúng cả lớp" của từng câu, kèm mình đúng hay sai và câu lớp thấy khó nhất. */
export function classBars(summary: PlayerSummary): ClassBar[] {
  return summary.rounds.map((r) => ({
    ordinal: r.ordinal,
    percent: r.classRate === null ? null : Math.round(r.classRate * 100),
    mine: r.mine === null ? 'none' : r.mine.correct ? 'right' : 'wrong',
    hardest: r.ordinal === summary.hardest,
  }));
}
