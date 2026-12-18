// Chữ có chân cho câu hỏi, như khu làm bài (Q101): thiếu phông này máy ghép chữ từ phông hệ thống, dấu tiếng Việt bị lệch.
import '@fontsource/noto-serif/latin-400.css';
import '@fontsource/noto-serif/vietnamese-400.css';
import '@fontsource/noto-serif/latin-600.css';
import '@fontsource/noto-serif/vietnamese-600.css';
import { useQuery } from '@tanstack/react-query';
import { Maximize2, Minimize2, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../errors';
import { gamePollMs, remainingMs, type StageView, stageQuery, useGameChannel } from '../games';
import { revealDelayMs } from '../stage/scene-renderer';
import { StageCanvas } from '../stage/stage-canvas';
import { stageInput, stagePhase } from '../stage/stage-input';
import { avatarOfSeat } from '../stage/stage-model';
import { AvatarIcon, Countdown, OptionLegend, percent } from '../stage/stage-parts';
import { useFullscreen } from '../stage/use-fullscreen';
import { useStageSound } from '../stage/use-stage-sound';
import { useNow } from '../use-now';
import { ErrorMessage } from '.';
import { ListSkeleton } from './admin';
import { StageExplanation } from './explanation';
import { RichTextView } from './rich-text-view';
import { StatementBlock } from './statement-block';
import { TeamBadge } from './team-badge';

// Màn chiếu cho cả lớp (docs/plan/van-choi-g2.md): Cảnh Bến đảo, sương mù, Hé lộ có hoạt họa. Nhận dữ liệu dành riêng cho
// Màn chiếu từ server, nên không có Đáp án đúng trước Hé lộ dù chủ ván đang đăng nhập.

export function StageScreen({ gameId }: { gameId: string }) {
  const { t } = useTranslation();
  const live = useGameChannel(gameId, 'stage');
  const stage = useQuery({ ...stageQuery(gameId), refetchInterval: gamePollMs(live) });
  if (stage.isPending) return <ListSkeleton rows={4} />;
  if (stage.isError) return <ErrorMessage>{errorMessage(t, stage.error)}</ErrorMessage>;
  return <StageBody view={stage.data} receivedAt={stage.data.receivedAt} />;
}

/**
 * true khi đã tới mốc lộ đáp án của kịch bản Hé lộ (chờ sương mù tan và màn hồi hộp). Mở trang giữa lúc đã Hé lộ thì coi như
 * đã qua mốc. Suy ra ngay khi render (`doneRound === ordinal`), nên sang vòng mới tự về false mà không cần Effect đặt lại
 * state; Effect chỉ còn việc hẹn giờ.
 */
function useRevealShown(revealed: boolean, ordinal: number, fog: boolean) {
  const [doneRound, setDoneRound] = useState<number | null>(revealed ? ordinal : null);
  const shown = revealed && doneRound === ordinal;
  useEffect(() => {
    if (!revealed || shown) return;
    const timer = setTimeout(() => setDoneRound(ordinal), revealDelayMs(fog));
    return () => clearTimeout(timer);
  }, [revealed, shown, ordinal, fog]);
  return shown;
}

function StageBody({ view, receivedAt }: { view: StageView; receivedAt: number }) {
  const { t } = useTranslation();
  const fs = useFullscreen();
  const sound = useStageSound();
  const [fps, setFps] = useState(0);
  const now = useNow(250);
  const phase = stagePhase(view);
  const round = view.round;
  const revealed = phase === 'revealed';
  const shown = useRevealShown(revealed, round?.ordinal ?? 0, view.fog);
  const input = useMemo(() => stageInput(view), [view]);

  const options = round?.question.options ?? [];
  const keyIndex = shown && round?.answer ? options.findIndex((o) => o.id === round.answer) : null;
  // Số người từng Phương án: có khi sương mù tắt hoặc sau mốc lộ đáp án.
  const showCounts = round?.counts && (revealed ? shown : true);
  const bars = showCounts ? options.map((o) => round?.counts?.[o.id] ?? 0) : undefined;
  const seconds = round ? Math.ceil(remainingMs(round, receivedAt, now) / 1000) : 0;
  const playing = phase !== 'lobby' && phase !== 'ended';
  const rate =
    shown && round?.answer && round.committed > 0
      ? (round.counts?.[round.answer] ?? 0) / round.committed
      : null;

  return (
    <div
      data-fps={fps}
      data-scene={view.scene}
      className={`relative flex h-dvh flex-col overflow-hidden bg-bg text-fg ${fs.idle ? 'cursor-none' : ''}`}
    >
      <header className="flex flex-wrap items-center gap-3 px-4 py-2">
        <p className="mr-auto text-lg font-bold">
          {t('game.stage.title')}
          <span className="ml-3 font-normal text-fg-muted">
            {t('game.stage.code')} <strong className="tabular-nums text-fg">{view.code}</strong>
          </span>
        </p>
        {playing && round && (
          <p role="status" className="text-lg">
            <strong className="tabular-nums">{round.committed}</strong>/{view.players.length}{' '}
            {t('game.stage.committed')}
          </p>
        )}
        {rate !== null && (
          <p className="vc-pop text-lg">
            <strong className="tabular-nums text-success">{percent(rate)}</strong>{' '}
            {t('game.stage.classCorrect')}
          </p>
        )}
        {phase === 'thinking' && round && (
          <Countdown seconds={seconds} total={view.roundSeconds} size={64} />
        )}
        <div
          className={`flex gap-2 transition-opacity duration-300 ${fs.idle ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
        >
          <button
            type="button"
            aria-pressed={sound.on}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-strong px-3 text-sm"
            onClick={sound.toggle}
          >
            {sound.on ? (
              <Volume2 aria-hidden className="size-5" />
            ) : (
              <VolumeX aria-hidden className="size-5" />
            )}
            {t(sound.on ? 'game.stage.soundOn' : 'game.stage.soundOff')}
          </button>
          {fs.supported && (
            <button
              type="button"
              aria-pressed={fs.active}
              title={t('game.stage.fullscreenKey')}
              className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm ${fs.active ? 'bg-primary text-on-primary' : 'border border-border-strong'}`}
              onClick={fs.toggle}
            >
              {fs.active ? (
                <Minimize2 aria-hidden className="size-5" />
              ) : (
                <Maximize2 aria-hidden className="size-5" />
              )}
              {t(fs.active ? 'game.stage.fullscreenExit' : 'game.stage.fullscreen')}
              <kbd className="hidden rounded border border-current/30 px-1 text-xs opacity-70 md:inline">
                F
              </kbd>
            </button>
          )}
        </div>
      </header>
      {fs.hint && (
        <p
          role="status"
          className="vc-pop pointer-events-none absolute inset-x-0 top-16 z-10 mx-auto w-fit rounded-full bg-fg/85 px-4 py-2 text-sm text-bg"
        >
          {t('game.stage.fullscreenHint')}
        </p>
      )}

      {/* Dải nội dung (câu hỏi, Phương án, Lời giải) tối đa 55% chiều cao, dài hơn thì cuộn trong dải: Cảnh luôn còn ít nhất
          khoảng 40% để thấy rõ ai chọn gì, ai sai, nhóm đúng. Phương án xếp một hàng thẳng cột với chỗ đứng của Cảnh. */}
      {(playing && round) || (shown && round?.explanation) ? (
        <div className="flex max-h-[55%] shrink-0 flex-col gap-3 overflow-y-auto">
          {playing && round && (
            <>
              <div className="mx-4 rounded-2xl bg-surface p-4 shadow-sm">
                <span className="mb-2 inline-block rounded-full bg-primary-soft px-2.5 py-0.5 text-sm font-semibold text-on-primary-soft">
                  {t('game.stage.round', { ordinal: round.ordinal, total: round.total })}
                </span>
                <RichTextView
                  doc={round.question.stem}
                  className="font-serif text-xl leading-relaxed lg:text-2xl"
                />
                {round.question.statement && (
                  <div className="mt-3">
                    <StatementBlock statement={round.question.statement} large />
                  </div>
                )}
              </div>
              <OptionLegend options={options} keyIndex={keyIndex} bars={bars} />
            </>
          )}
          {shown && round?.explanation && (
            <StageExplanation key={round.ordinal} doc={round.explanation} />
          )}
        </div>
      ) : null}

      {phase === 'lobby' && <Lobby view={view} />}

      {phase === 'ended' ? (
        <EndBoard view={view} />
      ) : (
        <StageCanvas
          input={input}
          label={t('game.stage.canvasLabel')}
          onFps={setFps}
          onCue={sound.onCue}
          className="mt-2 min-h-0 flex-1"
        />
      )}
    </div>
  );
}

function Lobby({ view }: { view: StageView }) {
  const { t } = useTranslation();
  const href = `${window.location.origin}/play?code=${view.code}`;
  return (
    <div className="px-4 sm:pointer-events-none sm:absolute sm:inset-x-0 sm:top-20 sm:flex sm:justify-center">
      <div className="vc-pop flex flex-wrap items-center justify-center gap-4 rounded-3xl bg-surface/95 px-6 py-4 text-center shadow-lg sm:pointer-events-auto sm:gap-6 sm:px-8 sm:py-6">
        <QrCode href={href} label={t('game.stage.qrLabel', { code: view.code })} />
        <div>
          <p className="text-lg text-fg-muted">{t('game.stage.joinOn')}</p>
          <p className="break-all font-mono text-xl font-bold md:text-2xl">
            {window.location.host}/play
          </p>
          <p className="mt-2 text-lg">
            {t('game.stage.code')}{' '}
            <strong className="text-5xl tabular-nums tracking-widest">{view.code}</strong>
          </p>
          <p role="status" className="mt-2 text-fg-muted">
            {t('game.stage.playersIn', { count: view.players.length })}
          </p>
        </div>
      </div>
    </div>
  );
}

/** Mã QR dựng ngay trong trình duyệt (thư viện chỉ tải ở trang Màn chiếu), dẫn tới trang vào ván có Mã ván điền sẵn (Q620). */
function QrCode({ href, label }: { href: string; label: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void import('qrcode').then(async ({ default: qr }) => {
      const markup = await qr.toString(href, { type: 'svg', margin: 1, width: 192 });
      if (live) setSvg(markup);
    });
    return () => {
      live = false;
    };
  }, [href]);
  return (
    <div
      role="img"
      aria-label={label}
      className="size-36 shrink-0 overflow-hidden rounded-xl bg-white sm:size-48 [&>svg]:size-full"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG do thư viện QR dựng từ địa chỉ của chính trang này
      dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
    />
  );
}

function EndBoard({ view }: { view: StageView }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-1 flex-col items-center gap-4 overflow-auto p-6">
      <h2 className="text-2xl font-bold">{t('game.stage.ended')}</h2>
      {view.teamBoard.length > 0 && (
        <section className="w-full max-w-xl">
          <h3 className="text-xl font-semibold">{t('game.stage.teamBoard')}</h3>
          <ol className="mt-3 flex flex-col gap-2">
            {view.teamBoard.map((row, i) => (
              <li
                key={row.team}
                className="vc-pop flex items-center gap-3 rounded-2xl bg-surface p-3 shadow-sm"
                style={{ animationDelay: `${(view.teamBoard.length - i) * 180}ms` }}
              >
                <span className="w-8 text-2xl font-bold tabular-nums">{i + 1}</span>
                <TeamBadge team={row.team} className="flex-1 text-xl" />
                <span className="text-sm text-fg-muted">
                  {t('game.stage.teamMembers', { count: row.members })}
                </span>
                <span className="text-xl font-semibold tabular-nums">{row.score}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {view.leaderboard.length > 0 && (
        <section className="w-full max-w-xl">
          <h3 className="text-xl font-semibold">{t('game.stage.board')}</h3>
          <ol className="mt-3 flex flex-col gap-2">
            {view.leaderboard.map((row, i) => (
              <li
                key={row.seat}
                className="vc-pop flex items-center gap-3 rounded-2xl bg-surface p-3 shadow-sm"
                style={{ animationDelay: `${(view.leaderboard.length - i) * 180}ms` }}
              >
                <span className="w-8 text-2xl font-bold tabular-nums">{i + 1}</span>
                <AvatarIcon
                  avatar={avatarOfSeat(row.seat)}
                  size={36}
                  className={i === 0 ? 'vc-bob' : ''}
                />
                <span className="flex-1 truncate text-xl">
                  {row.name ?? t('game.stage.character', { seat: row.seat })}
                </span>
                <span className="text-xl font-semibold tabular-nums">{row.score}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
