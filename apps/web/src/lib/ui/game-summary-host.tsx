import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type ConfusionRow, confusionRows, type MapOrder } from '../confusion-map';
import { errorMessage } from '../errors';
import { hostSummaryQuery } from '../games';
import type { SceneId } from '../stage/stage-model';
import { Badge, buttonClass, ErrorMessage } from '.';
import { ListSkeleton } from './admin';
import { ReplayPanel } from './game-replay';

// Tổng kết cho Người ra đề trên Bảng điều khiển (docs/plan/van-choi-g3-g4.md mục 3.3): Bản đồ phân vân, người cần kèm, Excel.

export function HostSummary({
  gameId,
  version,
  scene,
}: {
  gameId: string;
  version: string;
  scene: SceneId;
}) {
  const { t } = useTranslation();
  const summary = useQuery(hostSummaryQuery(gameId, version));
  const [order, setOrder] = useState<MapOrder>('ordinal');
  if (summary.isPending) return <ListSkeleton rows={2} />;
  if (summary.isError) return <ErrorMessage>{errorMessage(t, summary.error)}</ErrorMessage>;
  const rows = confusionRows(summary.data, order);
  return (
    <section
      aria-label={t('game.hostSummary.title')}
      className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col">
          <h2 className="text-lg font-semibold">{t('game.hostSummary.title')}</h2>
          <p className="text-sm text-fg-muted">{t('game.hostSummary.hint')}</p>
        </div>
        {rows.length > 0 && (
          <a
            href={`/api/games/${gameId}/summary.xlsx`}
            className={buttonClass('secondary')}
            download
          >
            <Download aria-hidden className="size-5" />
            {t('game.hostSummary.download')}
          </a>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="text-fg-muted">{t('game.hostSummary.empty')}</p>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <h3 className="font-semibold">{t('game.hostSummary.mapHeading')}</h3>
            <p className="text-sm text-fg-muted">{t('game.hostSummary.mapHint')}</p>
            <div
              className="flex gap-2"
              role="radiogroup"
              aria-label={t('game.hostSummary.orderLabel')}
            >
              {(['ordinal', 'review'] as const).map((value) => (
                <label
                  key={value}
                  className={`flex min-h-12 cursor-pointer items-center rounded-lg border px-3 pointer-fine:min-h-9 ${order === value ? 'border-primary bg-primary-soft' : 'border-border-strong bg-surface'}`}
                >
                  <input
                    type="radio"
                    name={`order-${gameId}`}
                    className="sr-only"
                    checked={order === value}
                    onChange={() => setOrder(value)}
                  />
                  {t(
                    value === 'ordinal'
                      ? 'game.hostSummary.orderOrdinal'
                      : 'game.hostSummary.orderReview',
                  )}
                </label>
              ))}
            </div>
            <MapTable rows={rows} />
          </div>
          <ReplayPanel
            gameId={gameId}
            ordinals={summary.data.rounds.map((r) => r.ordinal)}
            scene={scene}
          />
          <NeedHelp needHelp={summary.data.needHelp} />
        </>
      )}
    </section>
  );
}

function MapTable({ rows }: { rows: ConfusionRow[] }) {
  const { t } = useTranslation();
  return (
    // Vùng cuộn ngang trên điện thoại: phải focus được bằng bàn phím để cuộn (WCAG 2.1.1; axe scrollable-region-focusable).
    // biome-ignore lint/a11y/noNoninteractiveTabindex: khung cuộn được cần focus để người dùng bàn phím cuộn bảng
    <section aria-label={t('game.hostSummary.mapHeading')} tabIndex={0} className="overflow-x-auto">
      <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
        <caption className="sr-only">{t('game.hostSummary.mapHeading')}</caption>
        <thead className="text-fg-muted">
          <tr className="border-b border-border">
            <th scope="col" className="py-2 pr-3 font-medium">
              {t('game.hostSummary.columnQuestion')}
            </th>
            <th scope="col" className="px-2 font-medium">
              {t('game.hostSummary.columnCorrect')}
            </th>
            <th scope="col" className="px-2 font-medium">
              {t('game.hostSummary.columnCommitted')}
            </th>
            <th scope="col" className="px-2 font-medium">
              {t('game.hostSummary.columnMedian')}
            </th>
            <th scope="col" className="px-2 font-medium">
              {t('game.hostSummary.columnChanges')}
            </th>
            <th scope="col" className="px-2 font-medium">
              {t('game.hostSummary.columnFlip')}
            </th>
            <th scope="col" className="px-2 font-medium">
              {t('game.hostSummary.columnDistractor')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.ordinal} className="border-b border-border align-top">
              <th scope="row" className="py-2 pr-3 font-normal">
                <span className="font-semibold">{row.ordinal}.</span>{' '}
                <span className="wrap-anywhere">{row.preview}</span>
              </th>
              <td className="px-2 py-2 tabular-nums">
                {row.correctPercent === null
                  ? '–'
                  : t('game.hostSummary.percent', { value: row.correctPercent })}
              </td>
              <td className="px-2 py-2 tabular-nums">{row.committed}</td>
              <td className="px-2 py-2 tabular-nums">
                {row.medianSeconds === null
                  ? '–'
                  : t('game.hostSummary.seconds', { value: row.medianSeconds })}
              </td>
              <td className="px-2 py-2 tabular-nums">{row.avgChanges ?? '–'}</td>
              <td className="px-2 py-2">
                {row.flips === 0 ? (
                  '–'
                ) : (
                  <span className="flex flex-col items-start gap-1">
                    <span className="tabular-nums">
                      {t('game.hostSummary.flipCell', {
                        count: row.flips,
                        percent: row.flipPercent,
                      })}
                    </span>
                    {row.review && <Badge tone="warning">{t('game.hostSummary.review')}</Badge>}
                  </span>
                )}
              </td>
              <td className="px-2 py-2">
                {row.distractor ? t('game.hostSummary.distractorCell', row.distractor) : '–'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function NeedHelp({
  needHelp,
}: {
  needHelp: { userId: string; name: string; correct: number; answered: number }[];
}) {
  const { t } = useTranslation();
  return (
    // Thu gọn mặc định: Bảng điều khiển có thể đang được chiếu cho cả lớp, tên người yếu không nên hiện sẵn.
    <details className="flex flex-col gap-2">
      <summary className="min-h-12 cursor-pointer font-semibold pointer-fine:min-h-9">
        {t('game.hostSummary.needHelpHeading', { count: needHelp.length })}
      </summary>
      <p className="text-sm text-fg-muted">{t('game.hostSummary.needHelpHint')}</p>
      {needHelp.length === 0 ? (
        <p className="text-fg-muted">{t('game.hostSummary.needHelpEmpty')}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {needHelp.map((p) => (
            <li
              key={p.userId}
              className="rounded-full border border-border bg-bg px-3 py-1 text-sm"
            >
              <span className="font-medium">{p.name}</span>{' '}
              <span className="text-fg-muted">
                {t('game.hostSummary.needHelpRow', { correct: p.correct, answered: p.answered })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
