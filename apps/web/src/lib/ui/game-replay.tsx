import { useQuery } from '@tanstack/react-query';
import { Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../errors';
import { replayQuery } from '../games';
import { replayAt } from '../replay';
import { StageCanvas } from '../stage/stage-canvas';
import type { SceneId } from '../stage/stage-model';
import { OPTION_LABELS } from '../stage/stage-model';
import { ErrorMessage, SelectField } from '.';
import { ListSkeleton } from './admin';

// Phát lại dòng suy nghĩ của một câu (docs/plan/van-choi-g3-g4.md mục 3.3): tải đường đi một lần, tua trên máy bằng bộ vẽ Cảnh.

const STEP_MS = 100;

export function ReplayPanel({
  gameId,
  ordinals,
  scene,
}: {
  gameId: string;
  ordinals: number[];
  scene: SceneId;
}) {
  const { t } = useTranslation();
  const [ordinal, setOrdinal] = useState(ordinals[0] ?? 1);
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-semibold">{t('game.replay.heading')}</h3>
      <p className="text-sm text-fg-muted">{t('game.replay.hint')}</p>
      <SelectField
        id={`replay-round-${gameId}`}
        label={t('game.replay.pick')}
        value={ordinal}
        onChange={(e) => setOrdinal(Number(e.target.value))}
      >
        {ordinals.map((n) => (
          <option key={n} value={n}>
            {t('game.replay.option', { n })}
          </option>
        ))}
      </SelectField>
      {/* key: đổi câu thì dựng lại, thời điểm và nút phát về đầu mà không cần Effect đặt lại state. */}
      <Player key={ordinal} gameId={gameId} ordinal={ordinal} scene={scene} />
    </div>
  );
}

function Player({ gameId, ordinal, scene }: { gameId: string; ordinal: number; scene: SceneId }) {
  const { t, i18n } = useTranslation();
  const replay = useQuery(replayQuery(gameId, ordinal));
  const [ms, setMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const max = replay.data?.roundMs ?? 0;
  const running = playing && ms < max;
  const frame = useMemo(
    () => (replay.data ? replayAt(replay.data, ms, scene) : null),
    [replay.data, ms, scene],
  );

  // Hẹn giờ là hệ thống ngoài React: đúng chỗ dùng Effect. Dừng tự nhiên khi chạm cuối vì `running` suy ra từ `ms`.
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setMs((m) => Math.min(max, m + STEP_MS)), STEP_MS);
    return () => clearInterval(timer);
  }, [running, max]);

  if (replay.isPending) return <ListSkeleton rows={2} />;
  if (replay.isError) return <ErrorMessage>{errorMessage(t, replay.error)}</ErrorMessage>;
  const data = replay.data;
  const seconds = (value: number) =>
    new Intl.NumberFormat(i18n.language, {
      maximumFractionDigits: 1,
      minimumFractionDigits: 1,
    }).format(value / 1000);
  const toggle = () => {
    if (running) {
      setPlaying(false);
      return;
    }
    if (ms >= max) setMs(0);
    setPlaying(true);
  };
  return (
    <div className="flex flex-col gap-2">
      {!data.hasMoves && (
        <p className="rounded-lg bg-warning-soft p-3 text-sm">{t('game.replay.noMoves')}</p>
      )}
      <StageCanvas
        input={frame?.input ?? null}
        label={t('game.replay.canvasLabel', { n: ordinal })}
        className="aspect-video w-full rounded-xl border border-border"
      />
      <div className="flex items-center gap-3">
        <button
          type="button"
          className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-border-strong bg-surface pointer-fine:min-h-9 pointer-fine:min-w-9"
          aria-label={t(running ? 'game.replay.pause' : 'game.replay.play')}
          onClick={toggle}
        >
          {running ? (
            <Pause aria-hidden className="size-5" />
          ) : (
            <Play aria-hidden className="size-5" />
          )}
        </button>
        <input
          type="range"
          className="min-h-12 flex-1 pointer-fine:min-h-6"
          aria-label={t('game.replay.time')}
          aria-valuetext={t('game.replay.timeOf', { at: seconds(ms), total: seconds(max) })}
          min={0}
          max={max}
          step={STEP_MS}
          value={ms}
          onChange={(e) => {
            setPlaying(false);
            setMs(Number(e.target.value));
          }}
        />
        <span className="w-28 text-right text-sm tabular-nums text-fg-muted">
          {t('game.replay.timeOf', { at: seconds(ms), total: seconds(max) })}
        </span>
      </div>
      {frame && (
        <p className="text-sm text-fg-muted" role="status">
          {t('game.replay.committed', { count: frame.committed, total: data.players.length })}
          {' · '}
          {frame.counts.map((n, index) => `${OPTION_LABELS[index] ?? index + 1}: ${n}`).join(' · ')}
        </p>
      )}
    </div>
  );
}
