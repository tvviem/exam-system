// Chữ có chân cho câu hỏi, như khu làm bài (Q101): thiếu phông này máy ghép chữ từ phông hệ thống, dấu tiếng Việt bị lệch.
import '@fontsource/noto-serif/latin-400.css';
import '@fontsource/noto-serif/vietnamese-400.css';
import '@fontsource/noto-serif/latin-600.css';
import '@fontsource/noto-serif/vietnamese-600.css';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Check, MonitorPlay, RotateCcw, Square, Timer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../errors';
import { examQuery } from '../exams';
import {
  againGame,
  formatPoints,
  GAME_STATUS_TONE,
  gameMediaUrl,
  gamePollMs,
  type HostView,
  hostAction,
  hostQuery,
  optionLetter,
  type Received,
  remainingMs,
  setStageSettings,
  splitTeams,
  stageQuery,
  useGameChannel,
} from '../games';
import { hostStageInput } from '../stage/host-input';
import { StageCanvas } from '../stage/stage-canvas';
import type { SceneId } from '../stage/stage-model';
import { useMediaQuery, WIDE_SCREEN } from '../use-media-query';
import { useNow } from '../use-now';
import { Badge, Button, buttonClass, Dialog, ErrorMessage, PrimaryButton } from '.';
import { ListSkeleton } from './admin';
import { Explanation } from './explanation';
import { DeleteGameButton } from './game-delete';
import { HostSummary } from './game-summary-host';
import { MediaSourceContext } from './illustration-image';
import { PageHeader } from './page-header';
import { RichTextView } from './rich-text-view';
import { SceneSelect } from './scene-select';
import { StatementBlock } from './statement-block';
import { TeamBadge } from './team-badge';

// Bảng điều khiển ván dạng danh sách (docs/plan/van-choi-g1.md mục 1): Mã ván, Người chơi, số người theo từng Phương án, ai
// chưa Chốt, các nút điều nhịp. Màn hình này có thể đang được chiếu nên Đáp án đúng chỉ đánh dấu sau Hé lộ.

export function HostConsole({ gameId }: { gameId: string }) {
  const { t } = useTranslation();
  const live = useGameChannel(gameId, 'host');
  const host = useQuery({ ...hostQuery(gameId), refetchInterval: gamePollMs(live) });
  if (host.isPending) return <ListSkeleton rows={4} />;
  if (host.isError) return <ErrorMessage>{errorMessage(t, host.error)}</ErrorMessage>;
  return (
    <MediaSourceContext.Provider value={(id, side) => gameMediaUrl(gameId, id, side)}>
      <HostBody view={host.data} live={live} />
    </MediaSourceContext.Provider>
  );
}

type StageSettings = { fog?: boolean; anonymous?: boolean; scene?: SceneId };

function HostBody({ view, live }: { view: Received<HostView>; live: boolean }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [confirmEnd, setConfirmEnd] = useState(false);
  const act = useMutation({
    mutationFn: (action: Parameters<typeof hostAction>[1]) => hostAction(view.id, action),
    onSuccess: (next) => queryClient.setQueryData(hostQuery(view.id).queryKey, next),
  });
  // Giá trị vừa bấm, đặt đồng bộ trong hàm xử lý sự kiện: hộp đổi ngay khung hình sau, không đợi mạng hay hàng đợi của kho truy vấn.
  const [pending, setPending] = useState<StageSettings>({});
  const shown = { ...view, ...pending };
  const stageSettings = useMutation({
    mutationFn: (settings: StageSettings) => setStageSettings(view.id, settings),
    // Thành công: ghi đúng giá trị server đã lưu (tin đẩy cũ đến chậm không ghi đè lại). Lỗi: tải lại trạng thái thật.
    onSuccess: (saved) => {
      queryClient.setQueryData(hostQuery(view.id).queryKey, (old) =>
        old ? { ...old, ...saved } : old,
      );
    },
    onError: async () => {
      await queryClient.invalidateQueries({ queryKey: hostQuery(view.id).queryKey });
    },
    onSettled: async (_saved, _error, settings) => {
      // Bỏ giá trị tạm của đúng các khóa vừa lưu, trừ khi người dùng đã bấm lại khóa đó trong lúc chờ.
      setPending((prev) => {
        const next: StageSettings = { ...prev };
        for (const key of Object.keys(settings) as (keyof StageSettings)[]) {
          if (prev[key] === settings[key]) delete next[key];
        }
        return next;
      });
      await queryClient.invalidateQueries({ queryKey: stageQuery(view.id).queryKey });
    },
  });
  const changeSettings = (settings: StageSettings) => {
    setPending((prev) => ({ ...prev, ...settings }));
    stageSettings.mutate(settings);
  };
  const split = useMutation({
    mutationFn: () => splitTeams(view.id),
    onSuccess: (next) => queryClient.setQueryData(hostQuery(view.id).queryKey, next),
  });
  const again = useMutation({
    mutationFn: () => againGame(view.id),
    onSuccess: async (game) => {
      await queryClient.invalidateQueries({ queryKey: ['games', 'list'] });
      await navigate({ to: '/examiner/games/$gameId', params: { gameId: game.id } });
    },
  });
  const round = view.round;
  const ended = view.status === 'ended';
  const canStart =
    !ended && (!round || (round.phase === 'revealed' && round.ordinal < round.total));
  const nextOrdinal = (round?.ordinal ?? 0) + 1;

  return (
    <section className="flex flex-col gap-4">
      <PageHeader
        title={t('game.title')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={GAME_STATUS_TONE[view.status]}>{t(`game.status.${view.status}`)}</Badge>
            <span className="text-sm text-fg-muted">
              {t(live ? 'game.host.live' : 'game.host.polling')}
            </span>
          </div>
        }
      />

      <div className="flex flex-col gap-1 rounded-xl border border-border bg-surface p-4">
        <span className="text-sm text-fg-muted">{t('game.host.code')}</span>
        <span
          data-testid="game-code"
          className="font-mono text-5xl font-bold tracking-[0.2em] tabular-nums"
        >
          {view.code}
        </span>
        <span className="text-sm text-fg-muted">{t('game.host.codeHint')}</span>
      </div>

      <section
        aria-label={t('game.stage.title')}
        className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-4"
      >
        <div className="flex flex-wrap items-center gap-3">
          <a
            href={`/examiner/games/${view.id}/stage`}
            target="_blank"
            rel="noopener"
            className={buttonClass('secondary')}
          >
            <MonitorPlay aria-hidden className="size-5" />
            {t('game.host.stageOpen')}
          </a>
          <span className="text-sm text-fg-muted">{t('game.host.stageHint')}</span>
        </div>
        {(
          [
            ['fog', shown.fog],
            ['anonymous', shown.anonymous],
          ] as const
        ).map(([key, checked]) => (
          <label key={key} className="flex min-h-12 cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              className="size-5"
              checked={checked}
              onChange={(event) => changeSettings({ [key]: event.target.checked })}
            />
            {t(`game.host.${key}`)}
          </label>
        ))}
        <SceneSelect
          id="host-scene"
          value={shown.scene}
          onChange={(scene) => changeSettings({ scene })}
        />
        {stageSettings.isError && (
          <ErrorMessage>{errorMessage(t, stageSettings.error)}</ErrorMessage>
        )}
      </section>

      {act.isError && <ErrorMessage>{errorMessage(t, act.error)}</ErrorMessage>}
      <div className="flex flex-wrap gap-2">
        {canStart && (
          <PrimaryButton loading={act.isPending} onClick={() => act.mutate('rounds')}>
            {t('game.host.start', { ordinal: nextOrdinal })}
          </PrimaryButton>
        )}
        {round?.phase === 'thinking' && !ended && (
          <Button disabled={act.isPending} onClick={() => act.mutate('rounds/current/extend')}>
            <Timer aria-hidden className="size-5" />
            {t('game.host.extend')}
          </Button>
        )}
        {round && round.phase !== 'revealed' && !ended && (
          <PrimaryButton
            loading={act.isPending}
            onClick={() => act.mutate('rounds/current/reveal')}
          >
            {t('game.host.reveal')}
          </PrimaryButton>
        )}
        {!ended && (
          <Button variant="danger-ghost" onClick={() => setConfirmEnd(true)}>
            <Square aria-hidden className="size-5" />
            {t('game.host.end')}
          </Button>
        )}
        {ended && (
          <>
            <Button loading={again.isPending} onClick={() => again.mutate()}>
              <RotateCcw aria-hidden className="size-5" />
              {t('game.host.again')}
            </Button>
            <DeleteGameButton
              gameId={view.id}
              code={view.code}
              players={view.players.length}
              onDeleted={() => void navigate({ to: '/examiner/games' })}
            />
          </>
        )}
      </div>

      {ended && <p role="status">{t('game.host.ended')}</p>}
      <SceneView view={view} />
      {(ended || round?.phase === 'revealed') && (
        <HostSummary
          gameId={view.id}
          scene={view.scene}
          version={`${view.status}:${round?.ordinal ?? 0}:${round?.phase ?? ''}`}
        />
      )}
      {round && <HostRound view={view} round={round} />}

      {view.teamBoard.length > 0 && (round?.phase === 'revealed' || ended) && (
        <section aria-labelledby="team-board-heading" className="flex flex-col gap-2">
          <h2 id="team-board-heading" className="text-base font-semibold">
            {t('game.host.teamBoard')}
          </h2>
          <ol className="flex flex-col gap-1">
            {view.teamBoard.map((row, index) => (
              <li
                key={row.team}
                className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2"
              >
                <span className="flex items-center gap-1.5">
                  {index + 1}. <TeamBadge team={row.team} />
                  <span className="text-sm text-fg-muted">
                    {t('game.stage.teamMembers', { count: row.members })}
                  </span>
                </span>
                <span className="tabular-nums">
                  {t('game.host.points', { points: formatPoints(row.score) })}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {view.leaderboard.length > 0 && (round?.phase === 'revealed' || ended) && (
        <section aria-labelledby="leaderboard-heading" className="flex flex-col gap-2">
          <h2 id="leaderboard-heading" className="text-base font-semibold">
            {t('game.host.leaderboard')}
          </h2>
          <ol className="flex flex-col gap-1">
            {view.leaderboard.map((row, index) => (
              <li
                key={row.userId}
                className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2"
              >
                <span>
                  {index + 1}. {row.name}
                </span>
                <span className="tabular-nums">
                  {t('game.host.points', { points: formatPoints(row.score) })}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section aria-labelledby="players-heading" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="players-heading" className="text-base font-semibold">
            {t('game.host.players', { count: view.players.length })}
          </h2>
          {view.teams && view.status === 'lobby' && (
            <Button
              loading={split.isPending}
              disabled={view.players.length < view.teams}
              onClick={() => split.mutate()}
            >
              {t(view.players.some((p) => p.team) ? 'game.host.resplit' : 'game.host.split', {
                count: view.teams,
              })}
            </Button>
          )}
        </div>
        {view.teams && view.status === 'lobby' && (
          <p className="text-sm text-fg-muted">{t('game.host.splitHint')}</p>
        )}
        {view.players.length === 0 ? (
          <p className="text-fg-muted">{t('game.host.noPlayers')}</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {view.players.map((p) => (
              <li
                key={p.userId}
                className="flex items-center gap-2 rounded-full border border-border px-3 py-1 text-sm"
              >
                {p.name}
                {p.team && <TeamBadge team={p.team} className="text-fg-muted" />}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog
        open={confirmEnd}
        onClose={() => setConfirmEnd(false)}
        title={t('game.host.end')}
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <Button onClick={() => setConfirmEnd(false)}>{t('common.cancel')}</Button>
            <Button
              variant="danger"
              disabled={act.isPending}
              onClick={() => {
                setConfirmEnd(false);
                act.mutate('end');
              }}
            >
              {t('game.host.end')}
            </Button>
          </div>
        }
      >
        <p>{t('game.host.endConfirm')}</p>
      </Dialog>
    </section>
  );
}

function HostRound({
  view,
  round,
}: {
  view: Received<HostView>;
  round: NonNullable<HostView['round']>;
}) {
  const { t } = useTranslation();
  const now = useNow(250);
  const left = Math.ceil(remainingMs(round, view.receivedAt, now) / 1000);
  const total = view.players.length;
  const revealed = round.phase === 'revealed';
  // Chủ đề của câu đang chiếu, từ chi tiết Bộ đề (đã có trong bộ nhớ đệm nếu vừa tạo ván).
  const exam = useQuery(examQuery(view.examId));
  const topic = exam.data?.sections
    .flatMap((section) => section.items)
    .find((item) => item.questionId === round.question.questionId)?.question.topicName;
  return (
    <section
      aria-labelledby="round-heading"
      className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="round-heading" className="text-lg font-semibold">
          {t('game.host.round', { ordinal: round.ordinal, total: round.total })}
          {topic && <span className="font-normal text-fg-muted"> · {topic}</span>}
        </h2>
        <span className="flex items-center gap-2">
          {round.phase === 'thinking' && (
            <span className="tabular-nums font-semibold" aria-live="off">
              {t('game.host.remaining', { seconds: left })}
            </span>
          )}
          <Badge tone={round.phase === 'thinking' ? 'primary' : 'neutral'}>
            {t(`game.host.phase.${round.phase}`)}
          </Badge>
        </span>
      </div>
      <RichTextView doc={round.question.stem} className="font-serif text-lg" />
      {round.question.statement && <StatementBlock statement={round.question.statement} />}
      <ul className="flex flex-col gap-2">
        {round.question.options.map((option, index) => {
          const count = round.counts[option.id] ?? 0;
          const isKey = revealed && option.id === round.question.key;
          return (
            <li
              key={option.id}
              className={`relative overflow-hidden rounded-lg border px-3 py-2 ${isKey ? 'border-success' : 'border-border'}`}
            >
              <span
                aria-hidden
                className={`absolute inset-y-0 left-0 ${isKey ? 'bg-success-soft' : 'bg-primary-soft'}`}
                style={{ width: total > 0 ? `${(count / total) * 100}%` : 0 }}
              />
              <span className="relative flex items-start justify-between gap-3">
                <span className="flex min-w-0 items-start gap-2">
                  <span className="font-semibold">{optionLetter(index)}.</span>
                  <RichTextView doc={option.content} className="font-serif" />
                  {isKey && (
                    <span className="flex items-center gap-1 text-success">
                      <Check aria-hidden className="size-5" />
                      {t('game.host.key')}
                    </span>
                  )}
                </span>
                <span className="shrink-0 tabular-nums">{t('game.host.count', { count })}</span>
              </span>
            </li>
          );
        })}
      </ul>
      {!revealed && <p className="text-sm text-fg-muted">{t('game.host.keyHidden')}</p>}
      {revealed && round.question.explanation && (
        <Explanation doc={round.question.explanation} label={t('game.host.explanation')} />
      )}
      <p className="font-medium">{t('game.host.committed', { count: round.committed, total })}</p>
      {round.phase === 'thinking' && round.waiting.length > 0 && (
        <p className="text-sm text-fg-muted">
          {t('game.host.waiting', { names: round.waiting.map((w) => w.name).join(', ') })}
        </p>
      )}
    </section>
  );
}

/**
 * Cảnh trên Bảng điều khiển (G2c): nhân vật với tên đầy đủ, Lựa chọn tạm trực tiếp. Màn rộng mặc định xem Cảnh, điện thoại
 * mặc định Danh sách; chọn tay thì theo lựa chọn đó.
 */
function SceneView({ view }: { view: Received<HostView> }) {
  const { t } = useTranslation();
  const wide = useMediaQuery(WIDE_SCREEN);
  const [picked, setPicked] = useState<'scene' | 'list' | null>(null);
  const mode = picked ?? (wide ? 'scene' : 'list');
  const input = useMemo(() => hostStageInput(view), [view]);
  return (
    <section aria-label={t('game.host.viewLabel')} className="flex flex-col gap-2">
      <div className="flex gap-2">
        {(['scene', 'list'] as const).map((m) => (
          <Button
            key={m}
            variant={mode === m ? 'primary' : 'secondary'}
            aria-pressed={mode === m}
            onClick={() => setPicked(m)}
          >
            {t(m === 'scene' ? 'game.host.viewScene' : 'game.host.viewList')}
          </Button>
        ))}
      </div>
      {mode === 'scene' && (
        <StageCanvas
          input={input}
          label={t('game.host.sceneLabel')}
          className="h-[60vh] min-h-80 overflow-hidden rounded-xl border border-border"
        />
      )}
    </section>
  );
}
