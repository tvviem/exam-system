/** PROTOTYPE G0: màn của Người chơi (điện thoại trước, vẫn đẹp trên máy tính). Không thấy người khác chọn gì. */
import { useState } from 'react';
import { RichTextView } from '../../lib/ui/rich-text-view';
import { type Avatar, OPTION_LABELS, type PlayerState } from './model';
import { type Profile, savedProfile, usePlayer, useRemaining } from './net';
import { OPTION_COLORS } from './stage-canvas';
import { AvatarIcon, Countdown, percent, QuestionCard, useRevealShown } from './ui';

const HUES = [210, 4, 145, 280, 32, 180, 330, 55];

export function PlayScreen() {
  const player = usePlayer();
  const { state } = player;
  const joined = Boolean(state?.me);

  return (
    <div className="min-h-dvh bg-bg text-fg">
      <div className="mx-auto flex min-h-dvh max-w-2xl flex-col px-3 pt-3 pb-28 sm:px-6">
        {!state ? (
          <p className="p-6 text-fg-muted">Đang nối máy chủ…</p>
        ) : !joined ? (
          <JoinForm onJoin={player.join} code={state.code} />
        ) : (
          <Game player={player} state={state} />
        )}
      </div>
    </div>
  );
}

function JoinForm({ onJoin, code }: { onJoin: (p: Profile) => void; code: string }) {
  const saved = savedProfile();
  const [name, setName] = useState(saved?.fullName ?? '');
  const [avatar, setAvatar] = useState<Avatar>(saved?.avatar ?? { hue: 210, extra: 0 });
  return (
    <form
      className="vc-pop mt-6 flex flex-col gap-5 rounded-3xl bg-surface p-5 shadow-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onJoin({ fullName: name.trim(), avatar });
      }}
    >
      <div className="flex items-center gap-4">
        <AvatarIcon avatar={avatar} size={64} className="vc-bob" />
        <div>
          <h1 className="text-xl font-bold">Vào Ván chơi</h1>
          <p className="text-fg-muted">
            Mã ván <strong className="tabular-nums text-fg">{code}</strong>. Bản thật sẽ dùng tài
            khoản Người dự thi.
          </p>
        </div>
      </div>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Họ và tên</span>
        <input
          className="min-h-12 rounded-xl border border-border-strong bg-surface px-3 text-lg"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          maxLength={40}
          required
        />
      </label>
      <fieldset>
        <legend className="mb-2 font-semibold">Màu áo</legend>
        <div className="flex flex-wrap gap-2">
          {HUES.map((h) => (
            <button
              type="button"
              key={h}
              aria-label={`Màu ${h}`}
              aria-pressed={avatar.hue === h}
              onClick={() => setAvatar({ ...avatar, hue: h })}
              className={`size-12 rounded-full border-4 ${avatar.hue === h ? 'border-fg' : 'border-transparent'}`}
              style={{ background: `hsl(${h} 62% 52%)` }}
            />
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 font-semibold">Phụ kiện</legend>
        <div className="flex flex-wrap gap-2">
          {(['Không', 'Mũ', 'Nơ', 'Kính'] as const).map((label, i) => (
            <button
              type="button"
              key={label}
              aria-pressed={avatar.extra === i}
              onClick={() => setAvatar({ ...avatar, extra: i as Avatar['extra'] })}
              className={`flex min-h-12 items-center gap-1 rounded-xl border-2 px-3 ${avatar.extra === i ? 'border-primary bg-primary-soft' : 'border-border'}`}
            >
              <AvatarIcon avatar={{ ...avatar, extra: i as Avatar['extra'] }} size={22} />
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      <button
        type="submit"
        className="min-h-14 rounded-2xl bg-primary text-lg font-bold text-on-primary"
      >
        Vào chơi
      </button>
    </form>
  );
}

function Game({ player, state }: { player: ReturnType<typeof usePlayer>; state: PlayerState }) {
  const me = state.me as NonNullable<PlayerState['me']>;
  const remaining = useRemaining(state.deadline);
  const shown = useRevealShown(state.phase === 'revealed', state.roundIndex, state.fog);
  // Điểm cũng chờ tới mốc lộ đáp án (điểm nhảy sớm là lộ kết quả).
  // Chỉnh state ngay khi render (không ghi ref trong lúc render, không cần Effect).
  const [heldScore, setHeldScore] = useState(me.score);
  if ((state.phase !== 'revealed' || shown) && heldScore !== me.score) setHeldScore(me.score);
  // Lựa chọn hiện ngay trên máy này (không chờ máy chủ) trong lúc còn chọn được. Đã chốt hoặc hết giờ thì chỉ hiện điều máy
  // chủ đã ghi: lần chạm cuối có thể chưa tới máy chủ trước hạn, khi đó máy chủ chốt lựa chọn trước đó (hoặc không có gì).
  const [local, setLocal] = useState<{ round: number; option: number } | null>(null);
  const localNow = local?.round === state.roundIndex ? local.option : null;
  const choosing = state.phase === 'thinking' && !me.committed;
  const selected = choosing ? (localNow ?? me.lean) : me.lean;
  const lateTap = !choosing && localNow !== null && localNow !== me.lean;

  if (state.phase === 'lobby') {
    return (
      <div className="vc-pop mt-10 flex flex-col items-center gap-4 text-center">
        <AvatarIcon avatar={me.avatar} size={96} className="vc-bob" />
        <h1 className="text-2xl font-bold">Chào {me.fullName.split(' ').pop()}!</h1>
        <p className="text-lg text-fg-muted">
          Bạn đã vào ván. Hãy nhìn lên Màn chiếu, ván sắp bắt đầu.
        </p>
        <p className="text-fg-muted">{state.playerCount} người đã vào</p>
      </div>
    );
  }
  if (state.phase === 'ended') return <Summary state={state} />;
  if (!state.question) return null;

  const revealed = shown;
  const suspense = state.phase === 'revealed' && !shown;
  const locked = me.committed || state.phase !== 'thinking';
  const q = state.question;

  return (
    <>
      <div className="mb-3 flex items-center gap-3">
        <AvatarIcon
          key={`${state.roundIndex}:${selected}`}
          avatar={me.avatar}
          size={40}
          className="vc-hop"
        />
        <div className="mr-auto">
          <p className="font-semibold tabular-nums">{heldScore} điểm</p>
          {me.streak >= 2 && <p className="text-sm text-warning">Chuỗi đúng {me.streak} câu</p>}
        </div>
        {state.phase === 'thinking' && (
          <Countdown remaining={remaining} total={state.seconds} size={52} />
        )}
      </div>

      {revealed && <Feedback state={state} />}
      {suspense && (
        <p
          role="status"
          className="vc-shake mb-3 rounded-2xl bg-warning-soft p-4 text-center text-lg font-bold"
        >
          Đáp án là…
        </p>
      )}

      <QuestionCard question={q} index={state.roundIndex} total={state.totalRounds} />

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {q.options.map((o, i) => {
          const isSel = selected === i;
          const isKey = revealed && q.key === i;
          return (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: Phương án cố định trong vòng
              key={i}
              type="button"
              disabled={locked}
              aria-pressed={isSel}
              onClick={() => {
                setLocal({ round: state.roundIndex, option: i });
                player.lean(state.roundIndex, i);
              }}
              className={`flex min-h-16 items-center gap-3 rounded-2xl border-4 bg-surface p-3 text-left shadow-sm transition-transform active:scale-[0.98] ${
                isKey ? 'border-success' : isSel ? 'border-fg' : 'border-transparent'
              } ${revealed && !isKey && !isSel ? 'opacity-50' : ''}`}
            >
              <span
                className="grid size-10 shrink-0 place-items-center rounded-full text-lg font-bold text-white"
                style={{ background: OPTION_COLORS[i] }}
              >
                {OPTION_LABELS[i]}
              </span>
              <RichTextView doc={o} className="min-w-0 flex-1 font-serif text-lg" />
              {isSel && !revealed && (
                <span className="text-sm font-semibold">
                  {me.autoCommitted ? 'Chốt khi hết giờ' : me.committed ? 'Đã chốt' : 'Đang chọn'}
                </span>
              )}
              {isKey && <span className="font-semibold text-success">✓</span>}
            </button>
          );
        })}
      </div>

      <div className="fixed inset-x-0 bottom-0 border-t border-border bg-surface/95 px-3 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <p className="flex-1 text-sm text-fg-muted">
            {state.phase === 'thinking' &&
              !me.committed &&
              'Chạm để chọn, đổi ý thoải mái. Chắc rồi thì bấm Chốt.'}
            {state.phase === 'thinking' &&
              me.committed &&
              `Đã chốt ${OPTION_LABELS[me.lean ?? 0]}. Chờ Hé lộ… (${state.committedCount}/${state.playerCount})`}
            {state.phase === 'closed' &&
              (me.autoCommitted
                ? `Hết giờ: đã chốt ${OPTION_LABELS[me.lean ?? 0]} theo lựa chọn của bạn. Chờ Hé lộ…`
                : me.committed
                  ? 'Hết giờ. Chờ Hé lộ…'
                  : 'Hết giờ rồi, câu sau nhé!')}
            {revealed &&
              `${me.autoCommitted ? `Đã chốt ${OPTION_LABELS[me.lean ?? 0]} khi hết giờ. ` : ''}Nhìn lên Màn chiếu nghe giảng nhé.`}
            {lateTap && (
              <span className="mt-1 block text-warning">
                {localNow !== null &&
                  `Lần chạm ${OPTION_LABELS[localNow]} đến máy chủ sau khi hết giờ nên không được tính.`}
              </span>
            )}
          </p>
          {state.phase === 'thinking' && !me.committed && (
            <button
              type="button"
              disabled={selected === null || player.pendingCommit}
              onClick={() => selected !== null && player.commit(state.roundIndex, selected)}
              className="min-h-14 min-w-32 rounded-2xl bg-primary px-6 text-lg font-bold text-on-primary disabled:opacity-40"
            >
              {player.pendingCommit ? 'Đang chốt…' : 'Chốt'}
            </button>
          )}
        </div>
      </div>
    </>
  );
}

/**
 * Hạng: chỉ hiện con số khi bảng xếp hạng Đầy đủ hoặc mình trong 5 người đầu; còn lại chỉ báo khi tiến bậc, không báo lùi
 * (giảm áp lực cho người đang đứng cuối).
 */
function RankNote({ state }: { state: PlayerState }) {
  if (state.leaderboard === 'tat' || state.rank === null) return null;
  if (state.leaderboard === 'day-du' || state.rank <= 5) {
    return (
      <p className="text-right text-sm text-fg-muted">
        Hạng
        <br />
        <strong className="text-2xl text-fg tabular-nums">{state.rank}</strong>
      </p>
    );
  }
  if (state.rankDelta > 0) {
    return (
      <p className="vc-pop text-right text-sm font-semibold text-success">
        Tiến
        <br />
        <strong className="text-2xl tabular-nums">{state.rankDelta}</strong> bậc
      </p>
    );
  }
  return null;
}

const CHEERS_WRONG = [
  'Không sao, câu sau nhé!',
  'Suýt nữa thôi!',
  'Sai để nhớ lâu hơn!',
  'Bình tĩnh, còn nhiều câu!',
];

function Feedback({ state }: { state: PlayerState }) {
  const me = state.me as NonNullable<PlayerState['me']>;
  const last = me.last;
  const key = state.question?.key ?? 0;
  if (!last) return null;
  const answered = me.lean !== null;
  const cheer = CHEERS_WRONG[state.roundIndex % CHEERS_WRONG.length];
  return (
    <div
      className={`mb-3 flex items-center gap-3 rounded-2xl p-4 ${last.correct ? 'vc-pop bg-success-soft' : 'vc-shake bg-warning-soft'}`}
      role="status"
    >
      <AvatarIcon avatar={me.avatar} size={48} className={last.correct ? 'vc-bob' : ''} />
      <div className="flex-1">
        {last.correct ? (
          <>
            <p className="text-xl font-bold text-success">Chính xác!</p>
            <p className="font-semibold tabular-nums">+{last.gained} điểm</p>
          </>
        ) : (
          <>
            <p className="text-xl font-bold">{answered ? 'Chưa đúng' : 'Bạn chưa kịp chọn'}</p>
            <p>
              Đáp án là <strong>{OPTION_LABELS[key]}</strong>. {cheer}
            </p>
          </>
        )}
      </div>
      <RankNote state={state} />
    </div>
  );
}

function Summary({ state }: { state: PlayerState }) {
  const s = state.summary;
  const [card, setCard] = useState(0);
  const me = state.me as NonNullable<PlayerState['me']>;
  if (!s) return <p className="p-6">Ván đã kết thúc.</p>;
  const cards = [
    <div key="tong" className="flex flex-col items-center gap-3 text-center">
      <AvatarIcon avatar={me.avatar} size={96} className="vc-bob" />
      <p className="text-lg text-fg-muted">Bạn đã trả lời đúng</p>
      <p className="vc-pop text-6xl font-bold tabular-nums">
        {s.correct}/{s.total}
      </p>
      <p className="vc-count text-2xl font-semibold tabular-nums">{s.score} điểm</p>
      {(state.leaderboard === 'day-du' || (state.leaderboard === 'top5' && s.rank <= 5)) && (
        <p className="text-fg-muted">Hạng {s.rank} trong lớp</p>
      )}
    </div>,
    <div key="danh-hieu" className="flex flex-col gap-3">
      <p className="text-center text-lg text-fg-muted">Danh hiệu của bạn</p>
      {s.badges.map((b, i) => (
        <div
          key={b.name}
          className="vc-pop rounded-2xl bg-primary-soft p-4"
          style={{ animationDelay: `${i * 220}ms` }}
        >
          <p className="text-xl font-bold text-on-primary-soft">{b.name}</p>
          <p>{b.why}</p>
        </div>
      ))}
    </div>,
    <div key="khoanh-khac" className="flex flex-col items-center gap-3 text-center">
      <p className="text-lg text-fg-muted">Khoảnh khắc đẹp nhất</p>
      <p className="vc-pop text-2xl font-bold">
        {s.bestMoment ?? 'Bạn đã chơi trọn ván, thật đáng khen!'}
      </p>
    </div>,
    <div key="ca-lop" className="flex flex-col gap-2">
      <p className="text-center text-lg text-fg-muted">Cả lớp làm được</p>
      {s.classRates.map((c, i) => (
        <div
          key={c.subject + String(c.rate)}
          className="vc-slide-in flex items-center gap-2"
          style={{ animationDelay: `${i * 100}ms` }}
        >
          <span className="w-28 shrink-0 truncate text-sm">
            {i + 1}. {c.subject}
          </span>
          <span className="h-4 flex-1 overflow-hidden rounded-full bg-border">
            <span
              className="block h-full rounded-full bg-success"
              style={{ width: `${c.rate * 100}%` }}
            />
          </span>
          <span className="w-10 text-right text-sm tabular-nums">{percent(c.rate)}</span>
          <span className="w-14 text-sm">{c.mine === null ? '–' : c.mine ? '✓ bạn' : '✗ bạn'}</span>
        </div>
      ))}
    </div>,
  ];
  const current = cards[card];
  return (
    <div className="mt-4 flex flex-1 flex-col gap-4">
      <div className="flex gap-1.5" aria-hidden="true">
        {cards.map((c, i) => (
          <span
            key={c.key}
            className={`h-1.5 flex-1 rounded-full ${i <= card ? 'bg-primary' : 'bg-border'}`}
          />
        ))}
      </div>
      <button
        type="button"
        className="flex min-h-[60vh] flex-1 flex-col justify-center rounded-3xl bg-surface p-6 text-left shadow-sm"
        onClick={() => setCard((c) => Math.min(cards.length - 1, c + 1))}
        aria-label="Thẻ tổng kết, chạm để xem thẻ tiếp"
      >
        <div key={card} className="vc-slide-in">
          {current}
        </div>
      </button>
      <div className="flex gap-3">
        <button
          type="button"
          className="min-h-12 flex-1 rounded-xl border border-border-strong"
          disabled={card === 0}
          onClick={() => setCard((c) => Math.max(0, c - 1))}
        >
          Trước
        </button>
        <button
          type="button"
          className="min-h-12 flex-1 rounded-xl bg-primary font-semibold text-on-primary"
          disabled={card === cards.length - 1}
          onClick={() => setCard((c) => Math.min(cards.length - 1, c + 1))}
        >
          Tiếp
        </button>
      </div>
    </div>
  );
}
