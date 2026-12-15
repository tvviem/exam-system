import './summary.css';
import { useQuery } from '@tanstack/react-query';
import { Award, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { type CSSProperties, type ReactNode, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../errors';
import { formatPoints, optionLetter, type PlayerSummary, playSummaryQuery } from '../games';
import { type CardKind, cardsOf, classBars } from '../summary-cards';
import { ErrorMessage } from '.';
import { ListSkeleton } from './admin';
import { RichTextView } from './rich-text-view';

// Thẻ tổng kết trên điện thoại (docs/plan/van-choi-g3-g4.md mục 3.3): vuốt ngang như "câu chuyện", có nút Trước / Sau cho
// bàn phím và người không vuốt được. Chỉ phần của chính mình và số liệu cả lớp, không tên hay điểm người khác.

export function PlayerSummaryCards({ gameId }: { gameId: string }) {
  const { t } = useTranslation();
  const summary = useQuery(playSummaryQuery(gameId));
  if (summary.isPending) return <ListSkeleton rows={2} />;
  if (summary.isError) return <ErrorMessage>{errorMessage(t, summary.error)}</ErrorMessage>;
  return <Cards summary={summary.data} />;
}

function Cards({ summary }: { summary: PlayerSummary }) {
  const { t } = useTranslation();
  const cards = cardsOf(summary);
  const [index, setIndex] = useState(0);
  const swipeFrom = useRef<number | null>(null);
  const go = (to: number) => setIndex(Math.max(0, Math.min(cards.length - 1, to)));
  const kind = cards[index] ?? 'total';
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{t('game.summary.title')}</h2>
      {/* Vuốt ngang để chuyển thẻ; nút Trước / Sau là đường chính cho bàn phím và người không vuốt được. Mỗi lần đổi thẻ
          là một phần tử mới (key) nên hoạt họa của thẻ chạy lại. */}
      <div
        className="touch-pan-y"
        onPointerDown={(event) => {
          swipeFrom.current = event.clientX;
        }}
        onPointerUp={(event) => {
          const from = swipeFrom.current;
          swipeFrom.current = null;
          if (from === null) return;
          const dx = event.clientX - from;
          if (Math.abs(dx) > 50) go(index + (dx < 0 ? 1 : -1));
        }}
      >
        <Card key={kind} kind={kind} summary={summary} />
      </div>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-border-strong bg-surface disabled:opacity-50"
          aria-label={t('game.summary.prev')}
          disabled={index === 0}
          onClick={() => go(index - 1)}
        >
          <ChevronLeft aria-hidden className="size-5" />
        </button>
        <span className="text-sm text-fg-muted" aria-live="polite">
          {t('game.summary.cardOf', { n: index + 1, total: cards.length })}
        </span>
        <button
          type="button"
          className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-border-strong bg-surface disabled:opacity-50"
          aria-label={t('game.summary.next')}
          disabled={index >= cards.length - 1}
          onClick={() => go(index + 1)}
        >
          <ChevronRight aria-hidden className="size-5" />
        </button>
      </div>
    </div>
  );
}

function CardFrame({ children, label }: { children: ReactNode; label: string }) {
  return (
    <article
      aria-label={label}
      className="flex min-h-72 w-full flex-col gap-3 rounded-2xl border border-border bg-surface p-5"
    >
      {children}
    </article>
  );
}

/** Số mọc dần bằng CSS; chữ thật ở phần tử ẩn để trình đọc màn hình và bản in đọc đúng. */
function CountUp({ value, className = '' }: { value: number; className?: string }) {
  return (
    <span className={className}>
      <span className="sr-only">{value}</span>
      <span
        aria-hidden
        className="sm-count tabular-nums"
        style={{ '--sm-to': value } as CSSProperties}
      />
    </span>
  );
}

function Card({ kind, summary }: { kind: CardKind; summary: PlayerSummary }) {
  const { t } = useTranslation();
  const { me } = summary;
  switch (kind) {
    case 'total':
      return (
        <CardFrame label={t('game.summary.totalHeading')}>
          <p className="text-fg-muted">{t('game.summary.totalHeading')}</p>
          <p className="flex items-baseline gap-2 text-6xl font-bold text-primary">
            <CountUp value={me.correct} />
            <span className="text-2xl font-medium text-fg-muted">
              {t('game.summary.totalOf', { answered: me.answered, rounds: me.rounds })}
            </span>
          </p>
          <p className="sm-rise text-2xl font-semibold" style={{ '--sm-i': 4 } as CSSProperties}>
            {t('game.summary.score', { score: formatPoints(me.score) })}
          </p>
          <p className="sm-rise text-lg" style={{ '--sm-i': 6 } as CSSProperties}>
            {t('game.summary.rank', { rank: me.rank, players: me.players })}
          </p>
        </CardFrame>
      );
    case 'titles':
      return (
        <CardFrame label={t('game.summary.titlesHeading')}>
          <p className="flex items-center gap-2 text-fg-muted">
            <Award aria-hidden className="size-5" />
            {t('game.summary.titlesHeading')}
          </p>
          <ul className="flex flex-col gap-3">
            {me.titles.map((title, i) => (
              <li
                key={title}
                className="sm-badge flex flex-col rounded-xl border border-primary bg-primary-soft p-3"
                style={{ '--sm-i': i } as CSSProperties}
              >
                <span className="text-xl font-semibold">
                  {t(`game.summary.titleName.${title}`)}
                </span>
                <span className="text-sm text-fg-muted">
                  {t(`game.summary.titleHint.${title}`)}
                </span>
              </li>
            ))}
          </ul>
        </CardFrame>
      );
    case 'best':
      return (
        <CardFrame label={t('game.summary.bestHeading')}>
          <p className="flex items-center gap-2 text-fg-muted">
            <Sparkles aria-hidden className="size-5" />
            {t('game.summary.bestHeading')}
          </p>
          {me.bestMoment && (
            <p className="sm-rise text-2xl font-semibold">
              {t(`game.summary.best.${me.bestMoment.kind}`, { n: me.bestMoment.ordinal })}
            </p>
          )}
        </CardFrame>
      );
    case 'class':
      return <ClassCard summary={summary} />;
    case 'review':
      return <ReviewCard summary={summary} />;
  }
}

function ClassCard({ summary }: { summary: PlayerSummary }) {
  const { t } = useTranslation();
  const bars = classBars(summary);
  return (
    <CardFrame label={t('game.summary.classHeading')}>
      <p className="text-fg-muted">{t('game.summary.classHint')}</p>
      <ul className="flex h-44 items-end gap-2">
        {bars.map((bar, i) => (
          <li
            key={bar.ordinal}
            className="flex h-full min-w-0 flex-1 flex-col justify-end gap-1 text-center text-xs"
          >
            <div
              role="img"
              aria-label={
                bar.percent === null
                  ? t('game.summary.barNone', { n: bar.ordinal })
                  : `${t('game.summary.bar', { n: bar.ordinal, percent: bar.percent })}. ${t(`game.summary.mine.${bar.mine}`)}${bar.hardest ? `. ${t('game.summary.hardest')}` : ''}`
              }
              className={`sm-bar w-full rounded-t-md ${bar.mine === 'right' ? 'bg-success' : bar.mine === 'wrong' ? 'bg-danger' : 'bg-border-strong'}`}
              style={{ height: `${Math.max(4, bar.percent ?? 0)}%`, '--sm-i': i } as CSSProperties}
            />
            <span className="font-semibold">{bar.ordinal}</span>
            <span className="text-fg-muted" aria-hidden>
              {bar.percent === null ? '–' : `${bar.percent}%`}
            </span>
            {bar.hardest && (
              <span className="font-semibold text-warning">{t('game.summary.hardest')}</span>
            )}
          </li>
        ))}
      </ul>
    </CardFrame>
  );
}

function ReviewCard({ summary }: { summary: PlayerSummary }) {
  const { t } = useTranslation();
  const letter = (item: PlayerSummary['review'][number], id: string | null) => {
    const at = item.options.findIndex((o) => o.id === id);
    return at < 0 ? '?' : optionLetter(at);
  };
  return (
    <CardFrame label={t('game.summary.reviewHeading', { count: summary.review.length })}>
      <p className="text-fg-muted">
        {t('game.summary.reviewHeading', { count: summary.review.length })}
      </p>
      <ul className="flex max-h-96 flex-col gap-3 overflow-y-auto">
        {summary.review.map((item) => (
          <li
            key={item.ordinal}
            className="flex flex-col gap-1 rounded-xl border border-border p-3"
          >
            <span className="text-sm font-semibold text-fg-muted">
              {t('game.summary.reviewQuestion', { n: item.ordinal })}
            </span>
            <RichTextView doc={item.stem} className="font-serif" />
            <span className="text-sm">
              {item.mine === null
                ? t('game.summary.reviewNone')
                : t('game.summary.reviewMine', { option: letter(item, item.mine) })}
            </span>
            <span className="text-sm font-semibold text-success">
              {t('game.summary.reviewAnswer', { option: letter(item, item.answer) })}
            </span>
          </li>
        ))}
      </ul>
    </CardFrame>
  );
}
