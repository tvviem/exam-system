// Chữ có chân cho câu hỏi, như khu làm bài (Q101): thiếu phông này máy ghép chữ từ phông hệ thống, dấu tiếng Việt bị lệch.
import '@fontsource/noto-serif/latin-400.css';
import '@fontsource/noto-serif/vietnamese-400.css';
import '@fontsource/noto-serif/latin-600.css';
import '@fontsource/noto-serif/vietnamese-600.css';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { CheckCircle2, CircleAlert, Clock, XCircle } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../api';
import { errorMessage } from '../errors';
import {
  formatPoints,
  gameMediaUrl,
  gamePollMs,
  joinBlockedMinutes,
  joinGame,
  optionLetter,
  type PlayerState,
  playQuery,
  type Received,
  remainingMs,
  sendCommit,
  sendLean,
  useGameChannel,
} from '../games';
import { type RankMovement, rankLine } from '../rank-line';
import { useNow } from '../use-now';
import { buttonClass, ErrorMessage, PrimaryButton, TextField } from '.';
import { ListSkeleton } from './admin';
import { Explanation } from './explanation';
import { PlayerSummaryCards } from './game-summary';
import { MediaSourceContext } from './illustration-image';
import { RichTextView } from './rich-text-view';
import { StatementBlock } from './statement-block';
import { TeamBadge } from './team-badge';

// Điện thoại của Người chơi (docs/plan/van-choi-g1.md mục 1, ui-design mục 18): câu hỏi, nút Phương án, nút Chốt, kết quả sau
// Hé lộ. Chạm là thấy đổi ngay (cục bộ, không chờ server); mọi trạng thái có chữ và biểu tượng, không chỉ màu.

export function JoinGameForm({ initialCode = '' }: { initialCode?: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [code, setCode] = useState(initialCode);
  const join = useMutation({
    mutationFn: () => joinGame(code),
    onSuccess: ({ gameId }) => navigate({ to: '/play/$gameId', params: { gameId } }),
  });
  const blocked = (error: unknown) => {
    const minutes = joinBlockedMinutes(error);
    return minutes === null ? null : t('game.play.joinBlocked', { count: minutes });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (code.length === 6) join.mutate();
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <TextField
        id="game-code"
        label={t('game.play.codeLabel')}
        hint={t('game.play.codeHint')}
        value={code}
        onChange={(event) => {
          join.reset();
          setCode(event.target.value.replace(/\D/g, '').slice(0, 6));
        }}
        error={join.isError ? (blocked(join.error) ?? errorMessage(t, join.error)) : undefined}
        autoComplete="off"
        inputMode="numeric"
        enterKeyHint="go"
        className="h-14 w-full rounded-lg border border-border-strong bg-surface px-3 font-mono text-2xl tracking-[0.3em] text-fg outline-none focus:border-primary focus:ring-2 focus:ring-ring/40 aria-invalid:border-danger"
      />
      <PrimaryButton type="submit" loading={join.isPending} disabled={code.length !== 6}>
        {join.isPending ? t('game.play.joining') : t('game.play.join')}
      </PrimaryButton>
    </form>
  );
}

export function PlayScreen({ gameId }: { gameId: string }) {
  const { t } = useTranslation();
  const live = useGameChannel(gameId, 'player');
  const state = useQuery({ ...playQuery(gameId), refetchInterval: gamePollMs(live) });
  if (state.isPending) return <ListSkeleton rows={3} />;
  if (state.isError) {
    // 404: không còn trong ván (Người ra đề đã Mời ra, hoặc ván không còn); về màn nhập mã.
    if (state.error instanceof ApiError && state.error.status === 404)
      return (
        <div className="mx-auto flex w-full max-w-xl flex-col gap-3" role="alert">
          <p className="rounded-xl border border-border bg-surface p-4">{t('game.play.removed')}</p>
          <Link to="/play" className={buttonClass()}>
            {t('game.play.backToJoin')}
          </Link>
        </div>
      );
    return <ErrorMessage>{errorMessage(t, state.error)}</ErrorMessage>;
  }
  const view = state.data;
  return (
    <MediaSourceContext.Provider value={(id, side) => gameMediaUrl(gameId, id, side)}>
      <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
        <h1 className="text-xl font-semibold">{t('game.play.title')}</h1>
        {view.team && (
          <p className="flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2 font-medium">
            {t('game.play.yourTeam')} <TeamBadge team={view.team} />
          </p>
        )}
        {view.status === 'ended' ? (
          <>
            <p role="status" className="rounded-xl border border-border bg-surface p-4 text-lg">
              {t('game.play.ended', { score: formatPoints(view.score) })}
            </p>
            <PlayerSummaryCards gameId={gameId} />
          </>
        ) : view.round ? (
          // Mỗi vòng một thành phần mới: lựa chọn cục bộ và lời nhắc của vòng trước không sót sang.
          <PlayRound key={view.round.ordinal} view={view} round={view.round} />
        ) : (
          <p role="status" className="rounded-xl border border-border bg-surface p-4">
            {t('game.play.lobby')}
          </p>
        )}
      </div>
    </MediaSourceContext.Provider>
  );
}

type Round = NonNullable<PlayerState['round']>;

function PlayRound({ view, round: live }: { view: Received<PlayerState>; round: Round }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const now = useNow(250);
  const [picked, setPicked] = useState<string | null>(live.me.committed ?? live.me.lean);
  const [notice, setNotice] = useState<'lateTap' | 'sendFailed' | 'pickFirst' | null>(null);
  // Có Màn chiếu đang mở thì chờ tới mốc Màn chiếu lộ đáp án mới hiện kết quả (Q619). Mốc ghi một lần khi thấy Hé lộ lần
  // đầu (chỉnh state ngay khi render, ADR-0011); mở lại trang giữa chừng thì `stageWaitMs` là 0 nên hiện ngay.
  const [revealGate, setRevealGate] = useState<number | null>(null);
  if (live.phase === 'revealed' && revealGate === null) {
    setRevealGate(view.receivedAt + view.stageWaitMs);
  }
  const holding = live.phase === 'revealed' && revealGate !== null && now < revealGate;
  const round: Round = holding ? { ...live, phase: 'closed', result: undefined } : live;
  const left = remainingMs(round, view.receivedAt, now);
  const committed = round.me.committed;
  const open = round.phase === 'thinking' && !committed;
  const letterOf = (optionId: string | null) => {
    const index = round.question.options.findIndex((o) => o.id === optionId);
    return index < 0 ? '?' : optionLetter(index);
  };

  const onRejected = (reason: string) => {
    if (reason === 'ROUND_CLOSED') setNotice('lateTap');
    else if (reason === 'ALREADY_COMMITTED')
      void queryClient.invalidateQueries(playQuery(view.gameId));
    else setNotice('sendFailed');
  };

  const tap = (optionId: string) => {
    if (!open) return;
    if (left <= 0) {
      setNotice('lateTap');
      return;
    }
    setPicked(optionId);
    setNotice(null);
    void sendLean(view.gameId, round.ordinal, optionId).then((reason) => {
      if (reason) onRejected(reason);
    });
  };

  const commit = useMutation({
    mutationFn: (optionId: string) => sendCommit(view.gameId, round.ordinal, optionId),
    onSuccess: (ack) => {
      if (!ack.ok) {
        onRejected(ack.reason);
        return;
      }
      queryClient.setQueryData(playQuery(view.gameId).queryKey, (old) =>
        old?.round
          ? {
              ...old,
              round: {
                ...old.round,
                me: { ...old.round.me, committed: ack.committed, auto: ack.auto },
              },
            }
          : old,
      );
    },
  });

  return (
    <section className="flex flex-col gap-3" aria-labelledby="play-round-heading">
      <div className="flex items-center justify-between gap-2">
        <h2 id="play-round-heading" className="text-lg font-semibold">
          {t('game.play.round', { ordinal: round.ordinal, total: round.total })}
        </h2>
        {round.phase === 'thinking' && (
          <span className="flex items-center gap-1 font-semibold tabular-nums">
            <Clock aria-hidden className="size-5" />
            {t('game.play.remaining', { seconds: Math.ceil(left / 1000) })}
          </span>
        )}
      </div>
      <RichTextView doc={round.question.stem} className="font-serif text-lg" />
      {round.question.statement && <StatementBlock statement={round.question.statement} />}
      <div className="flex flex-col gap-2">
        {round.question.options.map((option, index) => {
          const selected = picked === option.id;
          const isKey = round.result?.key === option.id;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={selected}
              aria-disabled={!open || undefined}
              onClick={() => tap(option.id)}
              className={`flex min-h-14 items-start gap-3 rounded-xl border-2 px-4 py-3 text-left transition-colors ${
                isKey
                  ? 'border-success bg-success-soft'
                  : selected
                    ? 'border-primary bg-primary-soft'
                    : 'border-border bg-surface'
              } ${open ? 'active:scale-[0.99]' : ''}`}
            >
              <span className="font-semibold">{optionLetter(index)}.</span>
              <RichTextView doc={option.content} className="min-w-0 flex-1 font-serif" />
              {selected && <CheckCircle2 aria-hidden className="size-6 shrink-0 text-primary" />}
            </button>
          );
        })}
      </div>

      {open && (
        <PrimaryButton
          className="h-14 text-lg"
          loading={commit.isPending}
          onClick={() => (picked ? commit.mutate(picked) : setNotice('pickFirst'))}
        >
          {t('game.play.commit')}
        </PrimaryButton>
      )}
      {notice && (
        <p role="alert" className="flex items-center gap-2 text-warning">
          <CircleAlert aria-hidden className="size-5" />
          {t(`game.play.${notice}`)}
        </p>
      )}

      <RoundStatus round={round} letterOf={letterOf} />
      {round.phase === 'revealed' && round.result?.explanation && (
        <Explanation doc={round.result.explanation} label={t('game.play.explanation')} />
      )}
      {round.phase === 'revealed' && (
        <>
          <p className="tabular-nums">
            {t('game.play.score', { score: formatPoints(view.score) })}
          </p>
          {round.ordinal < round.total && (
            <p className="text-fg-muted">{t('game.play.waitNext')}</p>
          )}
        </>
      )}
    </section>
  );
}

function RoundStatus({
  round,
  letterOf,
}: {
  round: Round;
  letterOf: (id: string | null) => string;
}) {
  const { t } = useTranslation();
  const { me, result } = round;
  const box = 'flex items-center gap-2 rounded-xl border p-3 text-lg font-medium';
  if (round.phase === 'revealed' && result) {
    if (!me.committed) {
      return (
        <>
          <p role="status" className={`${box} border-border`}>
            {t('game.play.missed', { letter: letterOf(result.key) })}
          </p>
          <RankNote rank={result.rank} />
        </>
      );
    }
    return (
      <>
        {result.correct ? (
          <p role="status" className={`${box} border-success bg-success-soft text-success`}>
            <CheckCircle2 aria-hidden className="size-6" />
            {t('game.play.correct', { points: formatPoints(result.points) })}
          </p>
        ) : (
          <p role="status" className={`${box} border-danger bg-danger-soft text-danger`}>
            <XCircle aria-hidden className="size-6" />
            {t('game.play.wrong', { letter: letterOf(result.key) })}
          </p>
        )}
        <RankNote rank={result.rank} />
      </>
    );
  }
  if (round.phase === 'closed') {
    return (
      <p role="status" className={`${box} border-border`}>
        {me.committed
          ? me.auto
            ? t('game.play.autoCommitted', { letter: letterOf(me.committed) })
            : t('game.play.committed', { letter: letterOf(me.committed) })
          : t('game.play.timeUpNone')}
      </p>
    );
  }
  if (me.committed) {
    return (
      <p role="status" className={`${box} border-primary`}>
        {t('game.play.committed', { letter: letterOf(me.committed) })}
      </p>
    );
  }
  return null;
}

/** Thứ hạng sau Hé lộ: "Bạn đã tiến n bậc" khi có tiến, ngược lại chỉ báo hạng (server tính, Q622 mục 4.2). */
function RankNote({ rank }: { rank: RankMovement | undefined }) {
  const { t } = useTranslation();
  const line = rankLine(rank);
  if (!line) return null;
  return (
    <p className="rounded-xl bg-primary-soft p-3 text-center font-medium">
      {line.kind === 'up'
        ? t('game.play.rankUp', { count: line.steps, now: line.now, of: line.of })
        : t('game.play.rank', { now: line.now, of: line.of })}
    </p>
  );
}
