/** PROTOTYPE G0: Bảng điều khiển ván của Người ra đề (tên thật, Lựa chọn tạm trực tiếp, điều nhịp, Bản đồ phân vân). */
import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import {
  type HostPlayer,
  type HostState,
  OPTION_LABELS,
  SCENES,
  type Settings,
  sceneOf,
} from './model';
import { type HostCommand, useHost, useRemaining } from './net';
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

const btn =
  'min-h-12 rounded-xl px-4 font-semibold transition-colors disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const primary = `${btn} bg-primary text-on-primary hover:bg-primary-hover`;
const secondary = `${btn} border border-border-strong bg-surface hover:bg-primary-soft`;

export function HostConsole() {
  const { state, command, rtt, messagesPerSecond } = useHost();
  const [fps, setFps] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);

  const input = useMemo<StageInput | null>(() => {
    if (!state) return null;
    return {
      sceneId: state.settings.sceneId,
      phase: state.phase,
      options: state.question?.options.length ?? 4,
      key: state.phase === 'revealed' ? (state.question?.key ?? null) : null,
      fog: false,
      showNames: true,
      highlightId: picked,
      roundIndex: state.roundIndex,
      players: state.players.map((p) => ({
        id: p.id,
        name: p.shortName,
        avatar: p.avatar,
        lean: p.lean,
        committed: p.committed,
        online: p.online,
      })),
    };
  }, [state, picked]);

  if (!state) return <p className="p-6 text-fg-muted">Đang nối máy chủ giả…</p>;
  const pickedPlayer = state.players.find((p) => p.id === picked) ?? null;

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-fg">
      <TopBar state={state} command={command} />
      <div className="grid flex-1 gap-4 p-3 lg:grid-cols-[minmax(0,1fr)_380px] lg:p-4">
        <main className="flex min-w-0 flex-col gap-3">
          {state.question && state.phase !== 'lobby' && state.phase !== 'ended' && (
            <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <QuestionCard
                question={state.question}
                index={state.roundIndex}
                total={state.totalRounds}
              />
              <OptionLegend
                options={state.question.options}
                keyIndex={state.phase === 'revealed' ? state.question.key : null}
                bars={
                  state.phase === 'revealed'
                    ? state.history[state.history.length - 1]?.counts
                    : undefined
                }
                counts={state.question.options.map(
                  (_, i) => state.players.filter((p) => p.lean === i).length,
                )}
                columns={1}
              />
            </div>
          )}
          {state.phase === 'ended' ? (
            <Analytics state={state} />
          ) : (
            <StageCanvas
              input={input}
              onPick={setPicked}
              onFps={setFps}
              className="h-[46vh] min-h-72 rounded-2xl shadow-sm lg:h-[58vh]"
            />
          )}
          <p className="text-xs text-fg-muted">
            Bản thử G0 · {fps} khung hình/giây · {messagesPerSecond} gói trạng thái/giây · khứ hồi{' '}
            {rtt === null ? '…' : `${Math.round(rtt)} ms`} · {state.players.length} Người chơi. Chạm
            một nhân vật để xem đường đổi ý.
          </p>
        </main>
        <aside className="flex flex-col gap-3">
          {state.phase === 'lobby' ? (
            <Designer
              settings={state.settings}
              command={command}
              bots={state.players.filter((p) => p.bot).length}
            />
          ) : (
            <>
              {pickedPlayer && <PlayerPath player={pickedPlayer} />}
              {state.phase !== 'ended' && <LiveStats state={state} />}
              <details className="rounded-2xl bg-surface p-4 shadow-sm">
                <summary className="cursor-pointer font-semibold">
                  Thiết kế ván (đổi được khi đang chơi)
                </summary>
                <div className="mt-3">
                  <Designer
                    settings={state.settings}
                    command={command}
                    bots={state.players.filter((p) => p.bot).length}
                    compact
                  />
                </div>
              </details>
            </>
          )}
          <JoinInfo state={state} />
        </aside>
      </div>
    </div>
  );
}

function TopBar({ state, command }: { state: HostState; command: (c: HostCommand) => void }) {
  const remaining = useRemaining(state.deadline);
  const committed = state.players.filter((p) => p.committed).length;
  const all = state.players.length;
  const action = (() => {
    switch (state.phase) {
      case 'lobby':
        return { label: 'Bắt đầu ván', run: () => command({ cmd: 'start' }), disabled: all === 0 };
      case 'thinking':
      case 'closed':
        return { label: 'Hé lộ đáp án', run: () => command({ cmd: 'reveal' }), disabled: false };
      case 'revealed':
        return {
          label: state.roundIndex + 1 >= state.totalRounds ? 'Xem tổng kết' : 'Câu tiếp theo',
          run: () => command({ cmd: 'next' }),
          disabled: false,
        };
      default:
        return { label: 'Ván mới', run: () => command({ cmd: 'reset' }), disabled: false };
    }
  })();
  // Phím cách: bước kế tiếp (trừ khi đang gõ trong ô nhập).
  // Effect Event đọc `action` mới nhất, nên chỉ gắn trình nghe một lần (trước đây gỡ/gắn lại sau mỗi lần render).
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (e.key !== ' ' || ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(tag)) return;
    e.preventDefault();
    if (!action.disabled) action.run();
  });
  useEffect(() => {
    const handler = (e: KeyboardEvent) => onKey(e);
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);
  return (
    <header className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-border bg-surface/95 px-3 py-2 backdrop-blur lg:px-4">
      <div className="mr-auto min-w-0">
        <p className="truncate font-bold">
          Bảng điều khiển ván · {sceneOf(state.settings.sceneId).name}
        </p>
        <p className="text-sm text-fg-muted">
          Mã ván <strong className="tabular-nums text-fg">{state.code}</strong>
          {state.phase !== 'lobby' && state.phase !== 'ended' && (
            <>
              {' '}
              · Câu {state.roundIndex + 1}/{state.totalRounds} ·{' '}
              <strong className="text-fg">
                {committed}/{all}
              </strong>{' '}
              đã chốt
            </>
          )}
        </p>
      </div>
      {state.phase === 'thinking' && (
        <Countdown remaining={remaining} total={state.settings.seconds} size={48} />
      )}
      {state.phase === 'thinking' && (
        <button type="button" className={secondary} onClick={() => command({ cmd: 'extend' })}>
          +10 giây
        </button>
      )}
      {state.phase !== 'lobby' && state.phase !== 'ended' && (
        <button type="button" className={secondary} onClick={() => command({ cmd: 'end' })}>
          Kết thúc
        </button>
      )}
      <button type="button" className={primary} onClick={action.run} disabled={action.disabled}>
        {action.label}
      </button>
    </header>
  );
}

function Designer({
  settings,
  command,
  bots,
  compact = false,
}: {
  settings: Settings;
  command: (c: HostCommand) => void;
  bots: number;
  compact?: boolean;
}) {
  const set = (s: Partial<Settings>) => command({ cmd: 'settings', settings: s });
  return (
    <section
      className={
        compact ? 'flex flex-col gap-4' : 'flex flex-col gap-4 rounded-2xl bg-surface p-4 shadow-sm'
      }
    >
      {!compact && (
        <div>
          <h2 className="text-lg font-bold">Thiết kế ván chơi</h2>
          <p className="text-sm text-fg-muted">
            Chọn Cảnh hợp với nhóm môn; Cảnh mặc định dùng được cho mọi chủ đề.
          </p>
        </div>
      )}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold">Cảnh hoạt họa</legend>
        {SCENES.map((s) => (
          <label
            key={s.id}
            className={`flex cursor-pointer gap-3 rounded-xl border-2 p-3 ${settings.sceneId === s.id ? 'border-primary bg-primary-soft' : 'border-border'}`}
          >
            <input
              type="radio"
              name="scene"
              className="mt-1 size-5 accent-[var(--c-primary)]"
              checked={settings.sceneId === s.id}
              onChange={() => set({ sceneId: s.id })}
            />
            <span className="min-w-0">
              <span className="block font-semibold">
                {s.name} <span className="font-normal text-fg-muted">· {s.group}</span>
              </span>
              <span className="block text-sm text-fg-muted">{s.subjects}</span>
              {!compact && <span className="mt-1 block text-sm">{s.reveal}</span>}
            </span>
          </label>
        ))}
      </fieldset>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Thời gian mỗi câu: {settings.seconds} giây</span>
        <input
          type="range"
          min={10}
          max={60}
          step={5}
          value={settings.seconds}
          onChange={(e) => set({ seconds: Number(e.target.value) })}
          className="accent-[var(--c-primary)]"
        />
      </label>
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 size-5 accent-[var(--c-primary)]"
          checked={settings.fog}
          onChange={(e) => set({ fog: e.target.checked })}
        />
        <span>
          <span className="block font-semibold">Sương mù trên Màn chiếu</span>
          <span className="block text-sm text-fg-muted">
            Che Lựa chọn tạm đến lúc Hé lộ để cả lớp không chạy theo số đông
          </span>
        </span>
      </label>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Tên trên Màn chiếu</span>
          <select
            className="min-h-12 rounded-xl border border-border-strong bg-surface px-3"
            value={settings.nameMode}
            onChange={(e) => set({ nameMode: e.target.value as Settings['nameMode'] })}
          >
            <option value="ten-goi">Tên gọi</option>
            <option value="an-danh">Ẩn danh</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Bảng xếp hạng</span>
          <select
            className="min-h-12 rounded-xl border border-border-strong bg-surface px-3"
            value={settings.leaderboard}
            onChange={(e) => set({ leaderboard: e.target.value as Settings['leaderboard'] })}
          >
            <option value="tat">Tắt</option>
            <option value="top5">5 người đầu</option>
            <option value="day-du">Đầy đủ</option>
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Người chơi giả (để thử đông người): {bots}</span>
        <input
          type="range"
          min={0}
          max={300}
          step={10}
          value={bots}
          onChange={(e) => command({ cmd: 'bots', count: Number(e.target.value) })}
          className="accent-[var(--c-primary)]"
        />
      </label>
    </section>
  );
}

function JoinInfo({ state }: { state: HostState }) {
  return (
    <section className="rounded-2xl bg-surface p-4 text-sm shadow-sm">
      <h2 className="font-semibold">Mở trên các máy khác</h2>
      <p className="mt-1 text-fg-muted">Điện thoại cùng Wi-Fi mở địa chỉ:</p>
      {state.wsl && (
        <p className="mt-1 rounded-lg bg-warning-soft p-2">
          Máy chạy WSL (mạng NAT): chạy một lần <code>mo-cong-wsl.ps1</code> bằng PowerShell quản
          trị thì điện thoại mới vào được địa chỉ dưới đây. Xong buổi thử chạy{' '}
          <code>dong-cong-wsl.ps1</code>.
        </p>
      )}
      <ul className="mt-1 break-all font-mono">
        {state.urls.length ? (
          state.urls.map((u) => <li key={u}>{u}</li>)
        ) : (
          <li>(chạy `dev:van-choi` để có địa chỉ mạng)</li>
        )}
      </ul>
      <p className="mt-2 text-fg-muted">
        Màn chiếu:{' '}
        <a
          className="text-primary underline"
          href="/van-choi-thu/man-chieu"
          target="_blank"
          rel="noreferrer"
        >
          /van-choi-thu/man-chieu
        </a>
      </p>
    </section>
  );
}

function LiveStats({ state }: { state: HostState }) {
  const players = state.players;
  const waiting = players.filter((p) => !p.committed);
  const switches = players.reduce((n, p) => n + Math.max(0, p.path.length - 1), 0);
  const hesitant = [...players].sort((a, b) => b.path.length - a.path.length).slice(0, 3);
  const last = state.history[state.history.length - 1];
  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-surface p-4 shadow-sm">
      {state.phase === 'revealed' && last && (
        <div>
          <h2 className="font-semibold">
            Câu {last.index + 1}: {percent(last.correctRate)} đúng
          </h2>
          <RoundChart counts={last.counts} keyIndex={last.key} height={130} />
          <p className="mt-2 text-sm text-fg-muted">
            Đổi ý trung bình {last.avgSwitches.toFixed(1)} lần · {percent(last.rightToWrong)} từng
            chạm đáp án đúng rồi chốt sai
          </p>
        </div>
      )}
      {state.phase === 'thinking' && (
        <div>
          <h2 className="font-semibold">Phân vân trực tiếp</h2>
          <p className="text-sm text-fg-muted">
            Tổng {switches} lần đổi ý · Đổi nhiều nhất:{' '}
            {hesitant
              .filter((p) => p.path.length > 1)
              .map((p) => `${p.shortName} (${p.path.length - 1})`)
              .join(', ') || 'chưa có'}
          </p>
        </div>
      )}
      <div>
        <h2 className="font-semibold">Chưa chốt ({waiting.length})</h2>
        <ul className="mt-1 flex max-h-40 flex-wrap gap-1.5 overflow-auto text-sm">
          {waiting.slice(0, 60).map((p) => (
            <li
              key={p.id}
              className={`rounded-full px-2 py-0.5 ${p.online ? 'bg-warning-soft' : 'bg-border'}`}
            >
              {p.fullName}
              {!p.online && ' · mất kết nối'}
            </li>
          ))}
          {waiting.length > 60 && (
            <li className="px-2 text-fg-muted">và {waiting.length - 60} người khác</li>
          )}
        </ul>
      </div>
    </section>
  );
}

function PlayerPath({ player }: { player: HostPlayer }) {
  return (
    <section className="vc-slide-in flex items-center gap-3 rounded-2xl border-2 border-warning bg-surface p-4 shadow-sm">
      <AvatarIcon avatar={player.avatar} size={36} />
      <div className="min-w-0">
        <p className="font-semibold">{player.fullName}</p>
        <p className="text-sm">
          Đường đổi ý:{' '}
          {player.path.length
            ? player.path
                .map(([o, ms]) => `${OPTION_LABELS[o]} (${(ms / 1000).toFixed(1)} giây)`)
                .join(' → ')
            : 'chưa chạm'}
          {player.committed ? ' · đã chốt' : ''}
        </p>
        <p className="text-sm text-fg-muted">
          {player.score} điểm · {player.correct} câu đúng{player.bot ? ' · người chơi giả' : ''}
        </p>
      </div>
    </section>
  );
}

function Analytics({ state }: { state: HostState }) {
  const ranked = [...state.players].sort((a, b) => b.score - a.score);
  const needHelp = state.players.filter(
    (p) => !p.bot && state.history.length > 0 && p.correct / state.history.length < 0.5,
  );
  return (
    <section className="flex flex-col gap-4 rounded-2xl bg-surface p-4 shadow-sm">
      <div>
        <h2 className="text-lg font-bold">Bản đồ phân vân</h2>
        <p className="text-sm text-fg-muted">
          "Đúng → sai": tỷ lệ người từng chạm đáp án đúng rồi chốt phương án khác. Cao thì nên xem
          lại câu (phương án nhiễu quá mạnh hoặc câu chữ mơ hồ).
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="text-fg-muted">
            <tr>
              <th className="py-2 pr-3">Câu</th>
              <th className="pr-3">Đúng</th>
              <th className="pr-3">Đổi ý TB</th>
              <th className="pr-3">Chốt sau (trung vị)</th>
              <th className="pr-3">Đúng → sai</th>
              <th>Phân bố</th>
            </tr>
          </thead>
          <tbody>
            {state.history.map((h) => (
              <tr key={h.index} className="border-t border-border">
                <td className="py-2 pr-3">
                  {h.index + 1}. {h.subject}
                </td>
                <td className="pr-3">
                  <Bar value={h.correctRate} />
                </td>
                <td className="pr-3 tabular-nums">{h.avgSwitches.toFixed(1)}</td>
                <td className="pr-3 tabular-nums">
                  {h.medianCommitMs === null ? '–' : `${(h.medianCommitMs / 1000).toFixed(1)} giây`}
                </td>
                <td
                  className={`pr-3 tabular-nums ${h.rightToWrong >= 0.15 ? 'font-bold text-danger' : ''}`}
                >
                  {percent(h.rightToWrong)}
                  {h.rightToWrong >= 0.15 ? ' · xem lại' : ''}
                </td>
                <td className="tabular-nums">
                  {h.counts
                    .map((c, i) => `${OPTION_LABELS[i]}${i === h.key ? '✓' : ''} ${c}`)
                    .join(' · ')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <h3 className="font-semibold">Xếp hạng</h3>
          <ol className="mt-1 text-sm">
            {ranked.slice(0, 10).map((p, i) => (
              <li key={p.id} className="flex items-center gap-2 py-0.5">
                <span className="w-6 tabular-nums text-fg-muted">{i + 1}.</span>
                <AvatarIcon avatar={p.avatar} size={18} />
                <span className="flex-1 truncate">{p.fullName}</span>
                <span className="tabular-nums">{p.score}</span>
              </li>
            ))}
          </ol>
        </div>
        <div>
          <h3 className="font-semibold">Cần kèm thêm (đúng dưới 50%, chỉ bạn thấy)</h3>
          <p className="mt-1 text-sm">
            {needHelp.map((p) => p.fullName).join(', ') || 'Không có (người chơi giả không tính).'}
          </p>
        </div>
      </div>
    </section>
  );
}

function Bar({ value }: { value: number }) {
  return (
    <span className="flex items-center gap-2">
      <span className="h-2 w-20 overflow-hidden rounded-full bg-border">
        <span
          className="vc-rise block h-full origin-left bg-success"
          style={{ width: `${value * 100}%` }}
        />
      </span>
      <span className="tabular-nums">{percent(value)}</span>
    </span>
  );
}
