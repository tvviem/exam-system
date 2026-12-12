/** PROTOTYPE G0: Màn chiếu cho cả lớp (không tên thật, sương mù che Lựa chọn tạm đến lúc Hé lộ). */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { playCue, unlockAudio } from './audio';
import { sceneOf } from './model';
import { useRemaining, useStage } from './net';
import type { RevealCue, StageInput } from './stage-canvas';
import {
  AvatarIcon,
  Countdown,
  OptionLegend,
  percent,
  QuestionCard,
  StageCanvas,
  useRevealShown,
} from './ui';

/**
 * Toàn màn hình theo trạng thái thật của trình duyệt (kể cả khi thoát bằng Esc): nút đổi chữ và biểu tượng, phím F để
 * bật/tắt. Khi đang toàn màn hình mà chuột đứng yên 2,5 giây thì ẩn các nút điều khiển và con trỏ (thông tin vẫn hiện).
 */
function subscribeFullscreen(cb: () => void) {
  document.addEventListener('fullscreenchange', cb);
  return () => document.removeEventListener('fullscreenchange', cb);
}

function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.();
}

function useFullscreen() {
  const supported = typeof document !== 'undefined' && document.fullscreenEnabled;
  // Trạng thái thật của trình duyệt, đọc qua useSyncExternalStore (đúng cả khi thoát bằng Esc).
  const active = useSyncExternalStore(
    subscribeFullscreen,
    () => !!document.fullscreenElement,
    () => false,
  );
  // Gợi ý "Nhấn F hoặc Esc…" khi vừa vào toàn màn hình: chỉnh state ngay khi render theo giá trị trước đó.
  const [prevActive, setPrevActive] = useState(active);
  const [hint, setHint] = useState(false);
  if (prevActive !== active) {
    setPrevActive(active);
    setHint(active);
  }
  const [idle, setIdle] = useState(false);
  if (!active && idle) setIdle(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, select');
      if (!typing && (e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey)
        toggleFullscreen();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (!hint) return;
    const t = setTimeout(() => setHint(false), 2800);
    return () => clearTimeout(t);
  }, [hint]);
  // Chuột đứng yên 2,5 giây khi toàn màn hình thì ẩn nút và con trỏ.
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), 2500);
    };
    wake();
    window.addEventListener('pointermove', wake);
    window.addEventListener('pointerdown', wake);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('pointerdown', wake);
    };
  }, [active]);
  return { supported, active, idle, hint, toggle: toggleFullscreen };
}

const SOUND_KEY = 'van-choi-thu:sound';

/** Âm thanh Hé lộ: mặc định bật, nhớ lựa chọn; trình duyệt chỉ cho phát sau cú bấm/phím đầu tiên trên trang. */
function useSound() {
  const [on, setOn] = useState(() => localStorage.getItem(SOUND_KEY) !== 'off');
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);
  const toggle = () => {
    unlockAudio();
    setOn((v) => {
      localStorage.setItem(SOUND_KEY, v ? 'off' : 'on');
      return !v;
    });
  };
  const onCue = useCallback((cue: RevealCue) => on && playCue(cue), [on]);
  return { on, toggle, onCue };
}

function ExpandIcon({ exit }: { exit: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-5"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      {exit ? (
        <path
          d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

function SoundIcon({ on }: { on: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-5"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M4 9h4l5-4v14l-5-4H4z" strokeLinejoin="round" />
      {on ? (
        <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" strokeLinecap="round" />
      ) : (
        <path d="M17 9l5 6M22 9l-5 6" strokeLinecap="round" />
      )}
    </svg>
  );
}

export function StageScreen() {
  const state = useStage();
  const [fps, setFps] = useState(0);
  const remaining = useRemaining(state?.deadline);
  const fs = useFullscreen();
  const sound = useSound();
  const shown = useRevealShown(
    state?.phase === 'revealed',
    state?.roundIndex ?? -1,
    state?.settings.fog ?? true,
  );

  const input = useMemo<StageInput | null>(() => {
    if (!state) return null;
    return {
      sceneId: state.settings.sceneId,
      phase: state.phase,
      options: state.question?.options.length ?? 4,
      key: state.question?.key ?? null,
      fog: state.settings.fog,
      showNames: true,
      highlightId: null,
      roundIndex: state.roundIndex,
      players: state.players.map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        lean: p.lean,
        committed: p.committed,
        online: p.online,
      })),
    };
  }, [state]);

  if (!state) return <p className="p-6 text-fg-muted">Đang nối máy chủ giả…</p>;
  const committed = state.players.filter((p) => p.committed).length;
  const last = state.history[state.history.length - 1];
  const playing = state.phase !== 'lobby' && state.phase !== 'ended';

  return (
    <div
      className={`relative flex h-dvh flex-col overflow-hidden bg-bg text-fg ${fs.idle ? 'cursor-none' : ''}`}
    >
      <header className="flex flex-wrap items-center gap-3 px-4 py-2">
        <p className="mr-auto text-lg font-bold">
          {sceneOf(state.settings.sceneId).name}
          <span className="ml-3 font-normal text-fg-muted">
            Mã ván <strong className="tabular-nums text-fg">{state.code}</strong>
          </span>
        </p>
        {playing && (
          <p className="text-lg">
            <strong className="tabular-nums">
              {committed}/{state.players.length}
            </strong>{' '}
            đã chốt
          </p>
        )}
        {shown && last && (
          <p className="vc-pop text-lg">
            <strong className="tabular-nums text-success">{percent(last.correctRate)}</strong> cả
            lớp chọn đúng
          </p>
        )}
        {state.phase === 'thinking' && (
          <Countdown remaining={remaining} total={state.settings.seconds} size={64} />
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
            <SoundIcon on={sound.on} />
            {sound.on ? 'Âm thanh: bật' : 'Âm thanh: tắt'}
          </button>
          {fs.supported && (
            <button
              type="button"
              aria-pressed={fs.active}
              title="Phím tắt: F"
              className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm ${fs.active ? 'bg-primary text-on-primary' : 'border border-border-strong'}`}
              onClick={fs.toggle}
            >
              <ExpandIcon exit={fs.active} />
              {fs.active ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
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
          Nhấn F hoặc Esc để thoát toàn màn hình
        </p>
      )}

      {playing && state.question && (
        <div className="grid gap-3 px-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <QuestionCard
            question={state.question}
            index={state.roundIndex}
            total={state.totalRounds}
            className="text-xl"
          />
          <OptionLegend
            options={state.question.options}
            keyIndex={shown ? state.question.key : null}
            bars={shown && last ? last.counts : undefined}
            columns={state.question.options.length > 2 ? 2 : 1}
          />
        </div>
      )}

      {state.phase === 'ended' ? (
        <EndScreen state={state} />
      ) : (
        <StageCanvas
          input={input}
          onFps={setFps}
          onCue={sound.onCue}
          className="mt-2 min-h-0 flex-1"
        />
      )}

      {state.phase === 'lobby' && (
        <div className="pointer-events-none absolute inset-x-0 top-20 flex justify-center px-4">
          <div className="vc-pop pointer-events-auto rounded-3xl bg-surface/95 px-8 py-6 text-center shadow-lg">
            <p className="text-lg text-fg-muted">Mở trên điện thoại</p>
            <p className="break-all font-mono text-2xl font-bold md:text-3xl">
              {state.urls[0] ?? '/van-choi-thu/choi'}
            </p>
            <p className="mt-2 text-lg">
              Mã ván <strong className="text-4xl tabular-nums tracking-widest">{state.code}</strong>
            </p>
            <p className="mt-2 text-fg-muted">{state.players.length} người đã vào</p>
          </div>
        </div>
      )}

      <p className="absolute bottom-1 left-2 text-xs text-fg-muted">{fps} khung hình/giây</p>
    </div>
  );
}

function EndScreen({ state }: { state: NonNullable<ReturnType<typeof useStage>> }) {
  const ranked = [...state.players].sort((a, b) => b.score - a.score);
  const podium =
    state.settings.leaderboard === 'tat'
      ? []
      : ranked.slice(0, state.settings.leaderboard === 'top5' ? 5 : 10);
  return (
    <div className="grid flex-1 gap-6 overflow-auto p-6 lg:grid-cols-2">
      <section>
        <h2 className="text-2xl font-bold">Cả lớp đã làm được</h2>
        <ul className="mt-4 flex flex-col gap-3">
          {state.history.map((h, i) => (
            <li
              key={h.index}
              className="vc-slide-in flex items-center gap-3"
              style={{ animationDelay: `${i * 150}ms` }}
            >
              <span className="w-40 shrink-0 truncate">
                Câu {h.index + 1} · {h.subject}
              </span>
              <span className="h-5 flex-1 overflow-hidden rounded-full bg-border">
                <span
                  className="block h-full rounded-full bg-success transition-[width] duration-1000"
                  style={{ width: `${h.correctRate * 100}%` }}
                />
              </span>
              <span className="w-12 text-right tabular-nums">{percent(h.correctRate)}</span>
            </li>
          ))}
        </ul>
      </section>
      {podium.length > 0 && (
        <section>
          <h2 className="text-2xl font-bold">Bảng vinh danh</h2>
          <ol className="mt-4 flex flex-col gap-2">
            {podium.map((p, i) => (
              <li
                key={p.id}
                className="vc-pop flex items-center gap-3 rounded-2xl bg-surface p-3 shadow-sm"
                style={{ animationDelay: `${(podium.length - i) * 180}ms` }}
              >
                <span className="w-8 text-2xl font-bold tabular-nums">{i + 1}</span>
                <AvatarIcon avatar={p.avatar} size={36} className={i === 0 ? 'vc-bob' : ''} />
                <span className="flex-1 truncate text-xl">{p.name}</span>
                <span className="text-xl font-semibold tabular-nums">{p.score}</span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-fg-muted">Ai cũng có danh hiệu riêng trên điện thoại của mình.</p>
        </section>
      )}
    </div>
  );
}
