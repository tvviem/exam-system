/** PROTOTYPE G0: Màn chiếu cho cả lớp (không tên thật, sương mù che Lựa chọn tạm đến lúc Hé lộ). */
import { useMemo, useState } from 'react';
import { sceneOf } from './model';
import { useRemaining, useStage } from './net';
import type { StageInput } from './stage-canvas';
import {
  AvatarIcon,
  Countdown,
  OptionLegend,
  percent,
  QuestionCard,
  RoundChart,
  StageCanvas,
} from './ui';

export function StageScreen() {
  const state = useStage();
  const [fps, setFps] = useState(0);
  const remaining = useRemaining(state?.deadline, state?.serverNow);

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
    <div className="relative flex h-dvh flex-col overflow-hidden bg-bg text-fg">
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
        {state.phase === 'thinking' && (
          <Countdown remaining={remaining} total={state.settings.seconds} size={64} />
        )}
        <button
          type="button"
          className="min-h-11 rounded-xl border border-border-strong px-3 text-sm"
          onClick={() => document.documentElement.requestFullscreen?.()}
        >
          Toàn màn hình
        </button>
      </header>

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
            keyIndex={state.phase === 'revealed' ? state.question.key : null}
            columns={state.question.options.length > 2 ? 2 : 1}
          />
        </div>
      )}

      {state.phase === 'ended' ? (
        <EndScreen state={state} />
      ) : (
        <StageCanvas input={input} onFps={setFps} className="mt-2 min-h-0 flex-1" />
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

      {state.phase === 'revealed' && last && (
        <div className="vc-pop absolute right-4 bottom-4 w-[min(92vw,380px)] rounded-2xl bg-surface/95 p-4 shadow-lg">
          <p className="mb-2 font-semibold">{percent(last.correctRate)} cả lớp chọn đúng</p>
          <RoundChart counts={last.counts} keyIndex={last.key} height={150} />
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
