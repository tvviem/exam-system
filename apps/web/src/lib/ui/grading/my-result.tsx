import { resultBandOf } from '@exam/shared';
import { useQuery } from '@tanstack/react-query';
import { CircleAlert, Gauge, ThumbsUp, Trophy } from 'lucide-react';
import { type ComponentType, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { myAppealsQuery } from '../../appeals';
import { errorMessage } from '../../errors';
import { formatDateTime } from '../../format';
import { type MyResult, myResultQuery } from '../../grading';
import { reviewMediaUrl } from '../../illustrations';
import { hasRichText } from '../../take/one-mode';
import { ErrorMessage } from '..';
import { ListSkeleton } from '../admin';
import { MediaSourceContext } from '../illustration-image';
import { RichTextView } from '../rich-text-view';
import { AppealBox, AppealSummary, MyAppealsList } from './appeal-box';
import { BAND_STYLE } from './result-band';
import { ResultReview } from './result-review';

// Màn "Kết quả của tôi" (PR 5c; Q297): khối điểm tô màu theo mức đạt, rồi duyệt từng câu theo thứ tự Người dự thi đã thấy (Q318).

const fmt = (n: number | null | undefined, digits = 2) =>
  n === null || n === undefined
    ? '—'
    : n.toLocaleString('vi-VN', { maximumFractionDigits: digits });

const BAND_ICON: Record<
  ReturnType<typeof resultBandOf>,
  ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
> = {
  low: CircleAlert,
  fair: Gauge,
  good: ThumbsUp,
  excellent: Trophy,
};

export function MyResultScreen({
  sessionId,
  currentNo,
  onCurrentNo,
}: {
  sessionId: string;
  /** Câu đang xem, lấy từ địa chỉ (`?cau=`); không truyền thì giữ trong bộ nhớ của màn. */
  currentNo?: number;
  onCurrentNo?: (no: number) => void;
}) {
  const { t } = useTranslation();
  const result = useQuery(myResultQuery(sessionId));
  if (result.isPending) return <ListSkeleton rows={4} />;
  if (result.isError) return <ErrorMessage>{errorMessage(t, result.error)}</ErrorMessage>;
  return <ResultView data={result.data} currentNo={currentNo} onCurrentNo={onCurrentNo} />;
}

export function ResultView({
  data,
  currentNo,
  onCurrentNo,
}: {
  data: MyResult;
  currentNo?: number;
  onCurrentNo?: (no: number) => void;
}) {
  const { t } = useTranslation();
  const [localNo, setLocalNo] = useState<number | undefined>(currentNo);
  const sessionId = data.session.sessionId;
  const appeals = useQuery(myAppealsQuery(sessionId));
  const appealed = new Set(
    (appeals.data?.appeals ?? []).flatMap((appeal) => (appeal.no === null ? [] : [appeal.no])),
  );
  const { summary } = data;
  const band = resultBandOf(summary.percent);
  const style = BAND_STYLE[band];
  const Icon = BAND_ICON[band];
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-3">
      <section
        data-testid="result-hero"
        data-band={band}
        aria-label={t('myResult.heroLabel')}
        className={`flex items-center gap-4 rounded-2xl border border-t-4 border-border bg-surface-raised p-4 shadow-sm ${style.accent}`}
      >
        <ScoreRing percent={summary.percent} style={style}>
          <span className="text-3xl leading-none font-bold text-fg tabular-nums">
            {fmt(summary.scaledScore, 1)}
          </span>
          <span className="text-xs text-fg-muted">{t('myResult.scaleShort')}</span>
        </ScoreRing>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <h1 className="text-lg leading-tight font-semibold">{data.session.title}</h1>
          <p className="text-sm text-fg-muted">
            {t('myResult.releasedAt', { time: formatDateTime(data.releasedAt) })}
            {data.attemptCount > 1 && data.countedAttemptNo
              ? ` · ${t('myResult.countedAttempt', { no: data.countedAttemptNo })}`
              : ''}
          </p>
          <p
            className={`inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${style.pill}`}
          >
            <Icon aria-hidden className="size-4" />
            {t(`myResult.band.${band}`)}
          </p>
          {data.variant && (
            <p className="text-sm font-medium">
              {t('take.variant.yours', { label: data.variant })}
            </p>
          )}
          <dl className="flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-fg-muted">
            <div className="flex gap-1.5">
              <dt>{t('myResult.raw')}</dt>
              <dd className="font-semibold text-fg tabular-nums">
                {fmt(summary.rawScore)}/{fmt(summary.maxScore)}
              </dd>
            </div>
            {(summary.penaltyPercent > 0 || summary.voided) && (
              <div className="flex gap-1.5">
                <dt>{t('myResult.afterPenalty')}</dt>
                <dd className="font-semibold text-fg tabular-nums">{fmt(summary.finalScore)}</dd>
              </div>
            )}
            <div className="flex gap-1.5">
              <dt>{t('myResult.percent')}</dt>
              <dd className="font-semibold text-fg tabular-nums">{fmt(summary.percent, 1)}%</dd>
            </div>
          </dl>
        </div>
      </section>

      <AppealSummary sessionId={sessionId} />

      {data.penalties.length > 0 && (
        <section className="flex flex-col gap-1 rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm text-danger">
          <h2 className="font-semibold">{t('myResult.penaltyTitle')}</h2>
          <ul className="flex flex-col gap-1">
            {data.penalties.map((p) => (
              <li key={p.id} className="flex flex-col gap-2">
                <span>
                  {t(`grading.violation.${p.action}`)}: {p.reason} ·{' '}
                  {p.type === 'void'
                    ? t('grading.penalty.void')
                    : t('grading.penalty.percent', { percent: fmt(p.percent) })}
                </span>
                <AppealBox
                  sessionId={sessionId}
                  subject={{ kind: 'penalty', violationId: p.id }}
                  label={t('appeal.penaltyLabel')}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Hình trong câu đi qua đường của Kết quả (Q565): đường của Người ra đề từ chối Người dự thi. */}
      <MediaSourceContext.Provider value={(id, side) => reviewMediaUrl(sessionId, id, side)}>
        {data.guide && hasRichText(data.guide.instructions) && (
          <details className="rounded-xl border border-border bg-surface px-3">
            <summary className="flex min-h-12 cursor-pointer items-center text-sm font-semibold">
              {t('take.instructions')}
            </summary>
            <div className="pb-3 text-sm">
              <RichTextView doc={data.guide.instructions} />
            </div>
          </details>
        )}
        <ResultReview
          guide={data.guide}
          items={data.items}
          currentNo={onCurrentNo ? currentNo : localNo}
          onCurrentNo={onCurrentNo ?? setLocalNo}
          marked={appealed}
          extra={(item) => (
            <AppealBox
              sessionId={sessionId}
              subject={{ kind: 'response', no: item.no }}
              label={t('grading.person.item', { no: item.no })}
            />
          )}
        />
      </MediaSourceContext.Provider>

      <MyAppealsList sessionId={sessionId} />

      <p className="text-sm text-fg-muted">
        {data.appealUntil
          ? t('myResult.appealUntil', { time: formatDateTime(data.appealUntil) })
          : t('myResult.noAppeal')}
      </p>
    </div>
  );
}

/** Vòng điểm: nét đầy theo phần trăm đạt, màu theo dải. */
function ScoreRing({
  percent,
  style,
  children,
}: {
  percent: number;
  style: (typeof BAND_STYLE)[keyof typeof BAND_STYLE];
  children: React.ReactNode;
}) {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const filled = (Math.min(100, Math.max(0, percent)) / 100) * circumference;
  return (
    <div className="relative size-24 shrink-0">
      <svg viewBox="0 0 128 128" className="size-full -rotate-90" aria-hidden>
        <circle cx="64" cy="64" r={radius} fill="none" strokeWidth="10" className="stroke-border" />
        <circle
          cx="64"
          cy="64"
          r={radius}
          fill="none"
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={`${filled} ${circumference}`}
          className={`${style.stroke} motion-safe:transition-[stroke-dasharray] motion-safe:duration-700`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
      <span className="sr-only">{`${fmt(percent, 1)}%`}</span>
    </div>
  );
}
