// Chữ có chân cho nội dung đề (Q101): chỉ nạp cùng khu làm bài, các màn khác không tải. Hai bộ ký tự, mỗi bộ hai độ đậm.
import '@fontsource/noto-serif/latin-400.css';
import '@fontsource/noto-serif/vietnamese-400.css';
import '@fontsource/noto-serif/latin-600.css';
import '@fontsource/noto-serif/vietnamese-600.css';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CloudOff,
  Eye,
  Info,
  LayoutGrid,
  type LucideIcon,
  Timer,
  TriangleAlert,
} from 'lucide-react';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../errors';
import { candidateVariantLabel } from '../session-variants';
import {
  type AttemptView,
  attemptQueryKey,
  fetchAttemptOnline,
  type PreviewView,
  submitAttempt,
  type TakeContent,
  type TakeItem,
  UnsavedError,
} from '../take';
import {
  type AnswerState,
  answerStateOf,
  indexesOfKind,
  matchesKind,
  nextOfKind,
  progressOf,
  type ReviewKind,
  remainingOf,
} from '../take/answers';
import { formatClock, type Warning } from '../take/clock';
import type { Notice } from '../take/heartbeat-queue';
import { forgetAttemptLocally } from '../take/local-data';
import { hasRichText, oneModeContext } from '../take/one-mode';
import type { SaveStatus } from '../take/save-queue';
import { useCountdown } from '../take/use-countdown';
import { useHeartbeat } from '../take/use-heartbeat';
import { usePrefs } from '../take/use-prefs';
import { type StopReason, stopReasonOf, useSaver } from '../take/use-saver';
import { warmMedia } from '../take/warm-media';
import { BusyNotice, Button, buttonClass, Dialog, ErrorMessage, PrimaryButton, Spinner } from '.';
import { MediaSourceContext } from './illustration-image';
import { preloadFormulas } from './math-view';
import { RichTextView } from './rich-text-view';
import { TakePrefsDialog, ViewSwitch } from './take-prefs';
import { TakeQuestion } from './take-question';
import { StopScreen } from './take-screens';
import { ThemeSwitcher } from './theme-switcher';
import { Tooltip } from './tooltip';

// Màn làm bài (Q240–Q244). Câu trả lời nằm ở trạng thái cục bộ, được lưu lên server qua hàng đợi (use-saver);
// đồng hồ chỉ hiển thị giờ server tính (use-countdown).

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Answers = Record<string, { value: unknown; flagged: boolean }>;

const withValue = (answers: Answers, itemId: string, value: unknown): Answers => ({
  ...answers,
  [itemId]: { value, flagged: answers[itemId]?.flagged ?? false },
});
const withFlag = (answers: Answers, itemId: string, flagged: boolean): Answers => ({
  ...answers,
  [itemId]: { value: answers[itemId]?.value, flagged },
});

/**
 * Những gì màn làm bài cần từ bên dưới: Lượt thật (`useAttemptSession`) hay Xem thử (`PreviewRunner`) cùng đưa vào đây.
 * `null` ở `clock`, `saving`, `submit` nghĩa là không có (xem thử không có giờ, không lưu, không nộp).
 */
interface RunnerSession {
  answers: Answers;
  setValue: (itemId: string, value: unknown, kind?: 'choice' | 'text') => void;
  setFlag: (itemId: string, flagged: boolean) => void;
  blurText: () => void;
  clock: { remaining: number; warning: Warning } | null;
  saving: { status: SaveStatus; unsaved: number; rejected: { itemId: string }[] } | null;
  connected: boolean;
  /** Thông báo của Người ra đề (Cộng giờ, Cảnh cáo) chưa được Người dự thi đóng. */
  notices: Notice[];
  dismissNotice: (id: string) => void;
  timedOut: boolean;
  submit: { pending: boolean; failed: boolean; error: unknown; run: () => void } | null;
  stop: StopReason | null;
}

const STATE_KEY = {
  done: 'take.state.done',
  partial: 'take.state.partial',
  blank: 'take.state.blank',
} as const;

const SAVE_VIEW: Record<SaveStatus, { key: string; Icon: LucideIcon | null; tone: string }> = {
  saved: { key: 'take.save.saved', Icon: CheckCheck, tone: 'text-success' },
  saving: { key: 'take.save.saving', Icon: null, tone: 'text-fg-muted' },
  offline: { key: 'take.save.offline', Icon: CloudOff, tone: 'text-warning' },
  unsaved: { key: 'take.save.unsaved', Icon: TriangleAlert, tone: 'text-warning' },
};

function SaveBadge({ status, unsaved }: { status: SaveStatus; unsaved: number }) {
  const { t } = useTranslation();
  const { key, Icon, tone } = SAVE_VIEW[status];
  return (
    <div
      role="status"
      aria-label={t('take.save.label')}
      className={`inline-flex min-h-12 items-center gap-1.5 px-1 font-sans text-sm font-medium ${tone}`}
    >
      {Icon ? (
        <Icon aria-hidden className="size-5 shrink-0" />
      ) : (
        <Spinner className="size-5 shrink-0" />
      )}
      <span className="max-sm:sr-only">{t(key, { count: unsaved })}</span>
    </div>
  );
}

/** Mọi thứ màn làm bài cần từ phía server cho một Lượt thật: lưu, đồng hồ, nộp, báo mất mạng. */
function useAttemptSession(view: AttemptView): RunnerSession {
  const queryClient = useQueryClient();
  const attemptId = view.attempt.id;
  const items = useMemo(() => view.sections.flatMap((section) => section.items), [view]);

  const [answers, setAnswers] = useState<Answers>(() =>
    Object.fromEntries(
      items.flatMap((item) =>
        item.response
          ? [[item.itemId, { value: item.response.value, flagged: item.response.flagged }]]
          : [],
      ),
    ),
  );
  const [stop, setStop] = useState<StopReason | null>(null);
  // Mở từ bản sao trên máy (mất mạng lúc tải lại) cho tới khi server nhận được một lần lưu.
  const [connected, setConnected] = useState(!view.offline);

  const countdown = useCountdown(view.attempt);
  const saver = useSaver({
    attemptId,
    known: items.flatMap((item) =>
      item.response
        ? [
            {
              itemId: item.itemId,
              clientSeq: item.response.clientSeq,
              value: item.response.value,
              flagged: item.response.flagged,
            },
          ]
        : [],
    ),
    unsent: view.unsent,
    onServerTime: (time) => {
      setConnected(true);
      countdown.resync(time);
    },
    onStop: setStop,
  });

  // Nhịp báo còn làm bài (Q213): Cộng giờ, Cảnh cáo, Buộc nộp và Thu hồi thiết bị đến đây trong tối đa 15 giây.
  const [notices, setNotices] = useState<Notice[]>([]);
  useHeartbeat({
    attemptId,
    since: view.attempt.startedAt,
    active: stop === null,
    onServerTime: (time) => {
      setConnected(true);
      countdown.resync(time);
    },
    onStop: setStop,
    onNotices: (fresh) => {
      setNotices((previous) => [...previous, ...fresh]);
      // Báo bằng rung nhẹ như cảnh báo giờ, để Người dự thi đang tập trung vào đề không bỏ lỡ.
      navigator.vibrate?.([200, 100, 200]);
    },
  });

  // Còn mạng thì tải trước ảnh và KaTeX, để tải lại lúc mất mạng vẫn thấy đủ (Q243).
  useEffect(() => {
    if (!view.offline) warmMedia(view, preloadFormulas);
  }, [view]);

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const { drain, change, unsavedNow } = saver;
  // Lý do dừng phát hiện được trong một vòng bất đồng bộ (sau `await`): ghi vào state ở lời hứa, không ngay trong Effect.
  const stopWith = useCallback((reason: StopReason | null) => {
    if (reason) setStop(reason);
  }, []);

  /**
   * Lượt đã đóng ở server (hết giờ, bị Hủy): lấy trạng thái "đã nộp" thật; mất mạng thì thử lại cho đến khi được. Trả lý do dừng
   * nếu thiết bị đã bị thu hồi.
   */
  const closeNow = useCallback(async (): Promise<StopReason | null> => {
    while (alive.current) {
      try {
        // Hỏi thẳng server: bản sao trên máy không cho biết Lượt đã đóng.
        const state = await fetchAttemptOnline(attemptId);
        // Câu còn chờ gửi khi Lượt đóng sẽ không được nhận: nói rõ, không để mất âm thầm.
        const lost = unsavedNow();
        queryClient.setQueryData(
          attemptQueryKey(attemptId),
          state.status === 'submitted' && lost > 0 ? { ...state, lostAnswers: lost } : state,
        );
        return null;
      } catch (error) {
        if (stopReasonOf(error) === 'DEVICE_REVOKED') return 'DEVICE_REVOKED';
        await sleep(3000);
      }
    }
    return null;
  }, [attemptId, queryClient, unsavedNow]);

  useEffect(() => {
    if (stop === 'ATTEMPT_CLOSED') void closeNow().then(stopWith);
  }, [stop, closeNow, stopWith]);

  // Máy ngủ hoặc tab bị ẩn làm đồng hồ trình duyệt chậm lại: khi hiện lại, hỏi server giờ chính xác (cũng biết nếu Lượt đã đóng).
  const { resync } = countdown;
  useEffect(() => {
    const onVisible = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const state = await fetchAttemptOnline(attemptId);
        if (state.status === 'submitted')
          queryClient.setQueryData(attemptQueryKey(attemptId), state);
        else resync(state.attempt);
      } catch (error) {
        if (stopReasonOf(error) === 'DEVICE_REVOKED') setStop('DEVICE_REVOKED');
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [attemptId, queryClient, resync]);

  const submit = useMutation({
    mutationFn: async () => {
      if (!(await drain())) throw new UnsavedError();
      return submitAttempt(attemptId);
    },
    onSuccess: (state) => {
      void forgetAttemptLocally(attemptId);
      queryClient.setQueryData(attemptQueryKey(attemptId), state);
    },
    onError: (error) => {
      const reason = stopReasonOf(error);
      if (reason === 'ATTEMPT_CLOSED') void closeNow().then(stopWith);
      else if (reason) setStop(reason);
    },
  });

  // Hết giờ: nộp ngay, nhưng phải lưu xong các câu còn chờ trước; mất mạng thì thử lại cho đến khi được (server vẫn tự
  // đóng Lượt sau ân hạn, nên Lượt không bao giờ treo).
  // Đã hết giờ một lần thì giữ màn "đang nộp" (chỉnh ngay khi dựng, không qua Effect).
  const [timedOut, setTimedOut] = useState(false);
  if (countdown.warning === 'over' && !timedOut) setTimedOut(true);
  const expiring = useRef(false);
  const expire = useCallback(async (): Promise<StopReason | null> => {
    if (expiring.current) return null;
    expiring.current = true;
    while (alive.current) {
      if (!(await drain())) {
        await sleep(3000);
        continue;
      }
      try {
        const state = await submitAttempt(attemptId);
        void forgetAttemptLocally(attemptId);
        queryClient.setQueryData(attemptQueryKey(attemptId), state);
        return null;
      } catch (error) {
        const reason = stopReasonOf(error);
        if (reason === 'ATTEMPT_CLOSED') return closeNow();
        if (reason) return reason;
        await sleep(3000);
      }
    }
    return null;
  }, [drain, queryClient, attemptId, closeNow]);
  useEffect(() => {
    if (timedOut) void expire().then(stopWith);
  }, [timedOut, expire, stopWith]);

  const setValue = (itemId: string, value: unknown, kind: 'choice' | 'text' = 'choice') => {
    setAnswers((previous) => withValue(previous, itemId, value));
    change({ itemId, value }, kind);
  };
  const setFlag = (itemId: string, flagged: boolean) => {
    setAnswers((previous) => withFlag(previous, itemId, flagged));
    change({ itemId, flagged });
  };

  return {
    answers,
    setValue,
    setFlag,
    blurText: () => void drain({ retryNow: false }),
    clock: { remaining: countdown.remaining, warning: countdown.warning },
    saving: { status: saver.status, unsaved: saver.unsaved, rejected: saver.rejected },
    connected,
    notices,
    dismissNotice: (id: string) =>
      setNotices((previous) => previous.filter((notice) => notice.id !== id)),
    timedOut,
    submit: {
      pending: submit.isPending,
      failed: submit.isError,
      error: submit.error,
      run: () => submit.mutate(),
    },
    stop,
  };
}

export function AttemptRunner({ view }: { view: AttemptView }) {
  const session = useAttemptSession(view);
  if (session.stop === 'DEVICE_REVOKED' || session.stop === 'NOT_FOUND') {
    return <StopScreen reason={session.stop} />;
  }
  const variant = candidateVariantLabel(view.variant);
  return <AttemptScreen content={view} session={session} variantLabel={variant ?? undefined} />;
}

/** Xem thử qua Phiên thi (Q220, Q245): cùng màn hình, nhưng không có giờ, không lưu, không nộp. Câu trả lời chỉ ở trang. */
export function PreviewRunner({ view, onExit }: { view: PreviewView; onExit: () => void }) {
  const { t } = useTranslation();
  const [answers, setAnswers] = useState<Answers>({});
  const session: RunnerSession = {
    answers,
    setValue: (itemId, value) => setAnswers((previous) => withValue(previous, itemId, value)),
    setFlag: (itemId, flagged) => setAnswers((previous) => withFlag(previous, itemId, flagged)),
    blurText: () => {},
    clock: null,
    saving: null,
    connected: true,
    notices: [],
    dismissNotice: () => {},
    timedOut: false,
    submit: null,
    stop: null,
  };
  return (
    <AttemptScreen
      content={view}
      session={session}
      finishLabel={t('take.preview.finish')}
      onFinish={onExit}
      banner={
        <p
          role="status"
          className="flex items-start gap-2 rounded-lg border border-border bg-primary-soft p-3 font-sans text-sm text-on-primary-soft"
        >
          <Eye aria-hidden className="mt-0.5 size-5 shrink-0" />
          <span>
            <strong className="block">
              {t('take.preview.title', { title: view.session.title })}
            </strong>
            {t('take.preview.body', { minutes: view.durationMinutes })}
            {view.variant ? (
              <span data-testid="preview-variant" className="mt-1 block font-medium">
                {view.draw
                  ? t('take.preview.variant', {
                      label: view.variant.label,
                      count: view.draw.count,
                      total: view.draw.total,
                    })
                  : t('take.preview.variantFull', { label: view.variant.label })}
              </span>
            ) : (
              view.draw && (
                <span data-testid="preview-draw" className="mt-1 block font-medium">
                  {t('take.preview.drawn', { count: view.draw.count, total: view.draw.total })}
                </span>
              )
            )}
          </span>
        </p>
      }
    />
  );
}

function AttemptScreen({
  content,
  session,
  onFinish,
  finishLabel,
  banner,
  variantLabel,
}: {
  content: TakeContent;
  session: RunnerSession;
  /** Có thì nút kết thúc làm việc này ngay (xem thử); không có thì mở hộp thoại xác nhận Nộp bài. */
  onFinish?: () => void;
  finishLabel?: string;
  /** Băng báo trên đầu đề (chỉ xem thử dùng). */
  banner?: ReactNode;
  /** Nhãn Mã đề của người làm bài (chỉ khi Phiên thi có từ hai Mã đề): hiện thành chip ở thanh đầu. */
  variantLabel?: string;
}) {
  const { t } = useTranslation();
  const items = useMemo(() => content.sections.flatMap((section) => section.items), [content]);
  const { prefs, update: updatePrefs, mode, wide } = usePrefs();
  const [current, setCurrent] = useState(0);
  const [gridOpen, setGridOpen] = useState(false);
  // Bộ lọc của bảng chọn câu (Q281): chỉ hiện câu chưa làm, làm dở hay đánh dấu để rà soát nhanh trước khi nộp.
  const [review, setReview] = useState<ReviewKind | null>(null);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const { answers, clock, saving, submit } = session;

  const progress = progressOf(
    items.map((item) => ({
      item,
      response: answers[item.itemId]
        ? { value: answers[item.itemId]?.value, flagged: answers[item.itemId]?.flagged ?? false }
        : null,
    })),
  );
  const stateOf = (item: TakeItem): AnswerState => answerStateOf(item, answers[item.itemId]?.value);
  const cells = items.map((item) => ({
    state: stateOf(item),
    flagged: answers[item.itemId]?.flagged ?? false,
  }));
  const remaining = remainingOf(progress);
  // Bộ lọc không còn câu nào (vừa làm xong, bỏ đánh dấu): tắt lọc để bảng không trống.
  const reviewEmpty = review !== null && indexesOfKind(cells, review).length === 0;
  if (reviewEmpty) setReview(null);

  // Chiều cao thanh trên (đồng hồ + thông báo ghim) đổi theo nội dung: neo cuộn của từng câu chừa đúng chỗ đó, nên
  // nhảy tới câu không bị thanh trên che mất tiêu đề (Q282).
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const node = headerRef.current;
    if (!node) return;
    const root = document.documentElement;
    const update = () => root.style.setProperty('--take-header-h', `${node.offsetHeight}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--take-header-h');
    };
  }, []);

  /** Chế độ "Cả đề": câu đang ở đầu màn hình (dưới thanh trên), để "Đến câu kế tiếp" tính từ chỗ người dự thi đang xem. */
  const topVisibleIndex = () => {
    const top = (headerRef.current?.getBoundingClientRect().bottom ?? 0) + 4;
    const index = items.findIndex(
      (item) =>
        (document.getElementById(`item-${item.itemId}`)?.getBoundingClientRect().bottom ?? 0) > top,
    );
    return index === -1 ? items.length - 1 : index;
  };
  const openGrid = () => {
    if (mode === 'all') setCurrent(topVisibleIndex());
    setGridOpen(true);
  };

  const goTo = (index: number) => {
    setCurrent(index);
    setGridOpen(false);
    setSubmitOpen(false);
    if (mode === 'all') {
      const target = items[index];
      requestAnimationFrame(() =>
        document.getElementById(`item-${target?.itemId}`)?.scrollIntoView({ block: 'start' }),
      );
    }
    // Chế độ "Từng câu": hiệu ứng bên dưới cuộn tới đầu câu hỏi mới ngay sau khi đổi câu.
  };

  /** Đổi cách xem hay cỡ chữ. Đổi giữa "Cả đề" và "Từng câu" thì giữ đúng câu đang xem (architecture.md mục 7). */
  const scrollBackTo = useRef<string | null>(null);
  const changePrefs = (change: Parameters<typeof updatePrefs>[0]) => {
    if (change.viewMode && change.viewMode !== mode) {
      if (mode === 'all') setCurrent(topVisibleIndex());
      // Câu đầu thì để nguyên đầu trang, còn thấy hướng dẫn làm bài
      else scrollBackTo.current = current > 0 ? (items[current]?.itemId ?? null) : null;
    }
    updatePrefs(change);
  };
  useEffect(() => {
    if (mode !== 'all' || !scrollBackTo.current) return;
    const target = scrollBackTo.current;
    scrollBackTo.current = null;
    document.getElementById(`item-${target}`)?.scrollIntoView({ block: 'start' });
  }, [mode]);

  // Chế độ "Từng câu": mỗi lần đổi câu (Câu tiếp, Câu trước, nhảy từ bảng câu) cuộn ngay tới đầu câu hỏi, sát dưới thanh đầu
  // (đầu khối Phần nếu vừa sang Phần mới), và đưa con trỏ về tiêu đề "Câu n" cho trình đọc màn hình. Không cuộn lúc mở màn hình.
  const firstRender = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: chỉ chạy khi đổi câu hoặc đổi chế độ xem
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (mode !== 'one') return;
    document
      .querySelector<HTMLElement>('[data-scroll-anchor]')
      ?.scrollIntoView({ block: 'start', behavior: 'instant' });
    document.querySelector<HTMLElement>('h2[id^="item-"]')?.focus({ preventScroll: true });
  }, [current, mode]);

  const handlers = {
    onValue: session.setValue,
    onFlag: session.setFlag,
    onBlurText: session.blurText,
  };
  const visible =
    mode === 'one' ? [items[current]].filter((item): item is TakeItem => !!item) : items;
  const sectionOf = (item: TakeItem) => content.sections.find((s) => s.items.includes(item));
  const warning = clock?.warning;
  const clockTone =
    warning === 'one' || warning === 'over'
      ? 'bg-danger-soft text-danger'
      : warning === 'five'
        ? 'bg-warning-soft text-warning'
        : 'text-fg';
  const examHasInstructions = hasRichText(content.exam.instructions);
  const context =
    mode === 'one' ? oneModeContext(content.sections, current, examHasInstructions) : null;
  const currentSection = sectionOf(items[current] as TakeItem);

  return (
    <MediaSourceContext.Provider value={(id, side) => `${content.mediaBase}/${id}/${side}`}>
      <header ref={headerRef} className="sticky top-0 z-20 border-b border-border bg-surface">
        <div className="mx-auto flex h-16 max-w-3xl items-center gap-1 px-3">
          {clock ? (
            <div
              role="timer"
              aria-label={t('take.timeLeft')}
              className={`inline-flex min-h-12 items-center rounded-lg px-3 font-mono text-lg font-semibold tabular-nums ${clockTone}`}
            >
              {formatClock(clock.remaining)}
            </div>
          ) : (
            <span className="inline-flex min-h-12 items-center rounded-lg bg-primary-soft px-3 font-sans text-sm font-semibold text-on-primary-soft">
              {t('take.preview.badge')}
            </span>
          )}
          {saving && <SaveBadge status={saving.status} unsaved={saving.unsaved} />}
          {variantLabel && (
            <span
              data-testid="attempt-variant"
              className="inline-flex min-h-8 max-w-24 items-center rounded-md bg-primary-soft px-2 font-sans text-xs font-semibold text-on-primary-soft"
            >
              <span className="sr-only">{t('take.variant.yours', { label: '' })}</span>
              <span className="truncate">{variantLabel}</span>
            </span>
          )}
          <div className="ml-auto flex items-center gap-1">
            {wide && <ViewSwitch mode={mode} onChange={(viewMode) => changePrefs({ viewMode })} />}
            <Tooltip text={t('take.prefs.hint')}>
              {(describedBy) => (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  aria-label={t('take.prefs.open')}
                  aria-describedby={describedBy}
                  onClick={() => setPrefsOpen(true)}
                  className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg text-base font-semibold text-fg-muted hover:bg-primary-soft hover:text-fg"
                >
                  Aa
                </button>
              )}
            </Tooltip>
            <Button variant="primary" onClick={onFinish ?? (() => setSubmitOpen(true))}>
              {finishLabel ?? t('take.submit')}
            </Button>
          </div>
        </div>
        {(warning === 'five' || warning === 'one') && (
          <p
            role="alert"
            className={`px-4 py-2 text-center font-sans text-sm font-medium ${
              warning === 'one' ? 'bg-danger-soft text-danger' : 'bg-warning-soft text-warning'
            }`}
          >
            <Timer aria-hidden className="mr-1 inline size-4 align-text-bottom" />
            {t(warning === 'one' ? 'take.warn.one' : 'take.warn.five')}
          </p>
        )}
        <NoticeStack notices={session.notices} onDismiss={session.dismissNotice} />
      </header>

      <main
        className="mx-auto flex max-w-3xl flex-col gap-4 px-4 pt-4 pb-32"
        style={{ fontSize: `${prefs.fontScale / 100}rem` }}
      >
        <h1 className="sr-only">{content.exam.title}</h1>
        {banner}
        {!session.connected && <OfflineNotice />}
        {session.timedOut && (
          <BusyNotice title={t('take.timedOut')} hint={t('take.timedOutHint')} />
        )}
        {saving && saving.rejected.length > 0 && (
          <ErrorMessage>
            {t('take.save.rejected', {
              items: saving.rejected
                .map(({ itemId }) => items.find((item) => item.itemId === itemId)?.no)
                .filter((no) => no !== undefined)
                .join(', '),
            })}
          </ErrorMessage>
        )}
        {mode === 'all' && examHasInstructions && (
          <details className="rounded-lg border border-border bg-surface p-3">
            <summary className="min-h-12 cursor-pointer py-3 font-sans font-medium">
              {t('take.instructions')}
            </summary>
            {content.exam.instructions && <RichTextView doc={content.exam.instructions} />}
          </details>
        )}

        <div className={`flex flex-col gap-4 ${prefs.serif ? 'font-serif' : 'font-sans'}`}>
          {visible.map((item) => {
            const section = sectionOf(item);
            const first = section?.items[0] === item;
            return (
              <div key={item.itemId} className="flex flex-col gap-3">
                {mode === 'all' && first && section?.title && (
                  <h2 className="font-sans text-lg font-semibold">{section.title}</h2>
                )}
                {mode === 'all' &&
                  first &&
                  section?.instructions &&
                  hasRichText(section.instructions) && (
                    <RichTextView doc={section.instructions} className="text-fg-muted" />
                  )}
                {context && (context.sectionTitle || context.guideAvailable) && (
                  <div
                    data-scroll-anchor={context.anchor === 'section' ? 'true' : undefined}
                    className="flex scroll-mt-[calc(var(--take-header-h,6rem)+0.5rem)] flex-col gap-2"
                  >
                    <div className="flex min-h-11 items-center justify-between gap-3 font-sans">
                      <h2 className="min-w-0 truncate text-base font-semibold">
                        {context.sectionTitle}
                      </h2>
                      {context.guideAvailable && (
                        <button
                          type="button"
                          aria-haspopup="dialog"
                          onClick={() => setGuideOpen(true)}
                          className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-primary hover:bg-primary-soft"
                        >
                          <Info aria-hidden className="size-5" />
                          {t('take.guide.open')}
                        </button>
                      )}
                    </div>
                    {context.introVisible && section?.instructions && (
                      <RichTextView doc={section.instructions} className="text-fg-muted" />
                    )}
                  </div>
                )}
                <div
                  className="scroll-mt-[calc(var(--take-header-h,6rem)+0.5rem)]"
                  data-scroll-anchor={
                    mode === 'one' &&
                    (!context ||
                      context.anchor === 'question' ||
                      !(context.sectionTitle || context.guideAvailable))
                      ? 'true'
                      : undefined
                  }
                >
                  <TakeQuestion
                    item={item}
                    value={answers[item.itemId]?.value}
                    flagged={answers[item.itemId]?.flagged ?? false}
                    handlers={handlers}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </main>

      <nav
        aria-label={t('take.navLabel')}
        className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-3 py-2">
          <button
            type="button"
            aria-haspopup="dialog"
            aria-label={t('take.grid.openLabel', {
              done: progress.done,
              total: progress.total,
              status:
                remaining.length === 0
                  ? t('take.grid.allDone')
                  : t('take.grid.remaining', {
                      parts: remaining
                        .map(({ kind, count }) => t(`take.review.${kind}`, { count }))
                        .join(', '),
                    }),
            })}
            onClick={openGrid}
            className="relative inline-flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-3 overflow-hidden rounded-lg border border-border-strong bg-surface px-3 text-left font-sans hover:bg-primary-soft"
          >
            <LayoutGrid aria-hidden className="size-5 shrink-0 text-primary" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-semibold tabular-nums">
                {mode === 'one'
                  ? t('take.position', { current: current + 1, total: items.length })
                  : t('take.grid.open', { done: progress.done, total: progress.total })}
              </span>
              <span className="truncate text-[13px] text-fg-muted">
                {mode === 'one'
                  ? t('take.grid.open', { done: progress.done, total: progress.total })
                  : remaining.length === 0
                    ? t('take.grid.allDone')
                    : t('take.grid.remaining', {
                        parts: remaining
                          .map(({ kind, count }) => t(`take.review.${kind}`, { count }))
                          .join(' · '),
                      })}
              </span>
            </span>
            <ChevronUp aria-hidden className="size-5 shrink-0 text-fg-muted" />
            <span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-primary-soft">
              <span
                className="block h-full bg-primary"
                style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
              />
            </span>
          </button>
          {mode === 'one' && (
            <>
              <button
                type="button"
                aria-label={t('take.prev')}
                disabled={current === 0}
                onClick={() => goTo(current - 1)}
                className={buttonClass('secondary', 'size-12 shrink-0 px-0')}
              >
                <ChevronLeft aria-hidden className="size-6" />
              </button>
              <button
                type="button"
                aria-label={t('take.next')}
                disabled={current >= items.length - 1}
                onClick={() => goTo(current + 1)}
                className={buttonClass('primary', 'size-12 shrink-0 px-0')}
              >
                <ChevronRight aria-hidden className="size-6" />
              </button>
            </>
          )}
        </div>
      </nav>

      <Dialog
        open={gridOpen}
        onClose={() => {
          setGridOpen(false);
          setReview(null);
        }}
        title={t('take.grid.title')}
      >
        <p className="font-sans text-base font-semibold tabular-nums">
          {t('take.grid.open', { done: progress.done, total: progress.total })}
        </p>
        {/* Lọc nhanh để rà soát trước khi nộp: chạm lần nữa để bỏ lọc (Q281) */}
        <fieldset className="m-0 flex flex-wrap gap-2 border-0 p-0">
          <legend className="sr-only">{t('take.review.label')}</legend>
          {(['blank', 'partial', 'flagged'] as const).map((kind) => {
            const count = indexesOfKind(cells, kind).length;
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={review === kind}
                disabled={count === 0}
                onClick={() => setReview((current) => (current === kind ? null : kind))}
                className={`inline-flex min-h-12 cursor-pointer items-center rounded-lg border-2 px-3 font-sans text-sm font-semibold disabled:cursor-default disabled:opacity-50 ${
                  review === kind
                    ? 'border-primary bg-primary text-on-primary'
                    : 'border-border-strong bg-surface text-fg hover:bg-primary-soft'
                }`}
              >
                {t(`take.review.${kind}`, { count })}
              </button>
            );
          })}
        </fieldset>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 font-sans text-sm text-fg-muted">
          {(['done', 'partial', 'blank'] as const).map((state) => (
            <li key={state} className="inline-flex items-center gap-1.5">
              <span
                aria-hidden
                className={`size-3 rounded-sm border-2 ${CELL_BORDER[state]} ${CELL_TONE[state]}`}
              />
              {t(STATE_KEY[state])}
            </li>
          ))}
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-3 rounded-sm border-2 border-dashed border-warning" />
            {t('take.state.flagged')}
          </li>
        </ul>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(3rem,1fr))] gap-2">
          {items.map((item, index) => {
            const state = stateOf(item);
            const flagged = answers[item.itemId]?.flagged ?? false;
            if (review && !matchesKind({ state, flagged }, review)) return null;
            return (
              <button
                key={item.itemId}
                type="button"
                aria-label={t(flagged ? 'take.grid.cellFlagged' : 'take.grid.cell', {
                  no: item.no,
                  state: t(STATE_KEY[state]),
                })}
                aria-current={index === current ? 'true' : undefined}
                onClick={() => {
                  setReview(null);
                  goTo(index);
                }}
                className={`inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border-2 font-sans text-sm font-semibold ${CELL_TONE[state]} ${
                  flagged ? 'border-dashed border-warning' : CELL_BORDER[state]
                } ${index === current ? 'ring-2 ring-ring' : ''}`}
              >
                {item.no}
              </button>
            );
          })}
        </div>
        {review && (
          <PrimaryButton
            onClick={() => {
              const next = nextOfKind(cells, current, review);
              setReview(null);
              if (next !== null) goTo(next);
            }}
          >
            {t(`take.review.next.${review}`)}
          </PrimaryButton>
        )}
      </Dialog>

      {submit && (
        <Dialog
          open={submitOpen}
          onClose={() => !submit.pending && setSubmitOpen(false)}
          title={t('take.confirm.title')}
          dismissible={!submit.pending}
        >
          <div className="flex flex-col gap-3">
            {progress.blank === 0 && progress.partial === 0 ? (
              <p>{t('take.confirm.allDone', { count: progress.total })}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {progress.blank > 0 && (
                  <li className="flex items-start gap-2 text-danger">
                    <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
                    <span>{t('take.confirm.blank', { count: progress.blank })}</span>
                  </li>
                )}
                {progress.partial > 0 && (
                  <li className="flex items-start gap-2 text-warning">
                    <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
                    <span>{t('take.confirm.partial', { count: progress.partial })}</span>
                  </li>
                )}
              </ul>
            )}
            {progress.flagged > 0 && (
              <p>{t('take.confirm.flagged', { count: progress.flagged })}</p>
            )}
            <JumpList
              items={items.flatMap((item, index) =>
                stateOf(item) !== 'done' || answers[item.itemId]?.flagged ? [{ item, index }] : [],
              )}
              onJump={goTo}
            />
            <p className="text-sm text-fg-muted">{t('take.confirm.final')}</p>
            {submit.failed && (
              <ErrorMessage>
                {submit.error instanceof UnsavedError
                  ? t('take.confirm.unsaved')
                  : errorMessage(t, submit.error)}
              </ErrorMessage>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button onClick={() => setSubmitOpen(false)} disabled={submit.pending}>
                {t('take.confirm.continue')}
              </Button>
              <PrimaryButton loading={submit.pending} onClick={() => submit.run()}>
                {submit.pending ? t('take.confirm.submitting') : t('take.submit')}
              </PrimaryButton>
            </div>
          </div>
        </Dialog>
      )}

      <TakePrefsDialog
        open={prefsOpen}
        onClose={() => setPrefsOpen(false)}
        prefs={prefs}
        mode={mode}
        onChange={changePrefs}
      >
        <ThemeSwitcher />
      </TakePrefsDialog>

      <Dialog open={guideOpen} onClose={() => setGuideOpen(false)} title={t('take.instructions')}>
        <div className="flex flex-col gap-4 font-sans">
          {examHasInstructions && content.exam.instructions && (
            <RichTextView doc={content.exam.instructions} />
          )}
          {currentSection?.instructions && hasRichText(currentSection.instructions) && (
            <section className="flex flex-col gap-2">
              <h3 className="text-base font-semibold">
                {currentSection.title
                  ? t('take.guide.ofSection', { title: currentSection.title })
                  : t('take.guide.ofThisSection')}
              </h3>
              <RichTextView doc={currentSection.instructions} />
            </section>
          )}
        </div>
      </Dialog>
    </MediaSourceContext.Provider>
  );
}

/** Thông báo tự đóng sau chừng này nếu không phải Cảnh cáo (Cộng giờ, mở lại bài); Cảnh cáo phải bấm "Đã hiểu" (Q282). */
const AUTO_DISMISS_MS = 15_000;

/**
 * Thông báo của Người ra đề ghim ở thanh trên cùng, nên thấy được dù đang cuộn tới đâu ở chế độ "Cả đề" hay "Từng câu".
 * Hiện một thông báo một lúc (Cảnh cáo trước), kèm số thông báo còn lại; vùng này cao tối đa 30% màn hình và cuộn được
 * để không che mất đề trên điện thoại.
 */
function NoticeStack({
  notices,
  onDismiss,
}: {
  notices: Notice[];
  onDismiss: (id: string) => void;
}) {
  const { t } = useTranslation();
  const ordered = useMemo(
    () => [...notices].sort((a, b) => Number(b.kind === 'warning') - Number(a.kind === 'warning')),
    [notices],
  );
  const shown = ordered[0];
  const shownId = shown?.id;
  const autoClose = shown !== undefined && shown.kind !== 'warning';
  // `onDismiss` đổi mỗi lần vẽ lại (đồng hồ chạy mỗi giây): Effect Event để bộ đếm 15 giây không bị đặt lại.
  const dismiss = useEffectEvent(onDismiss);
  useEffect(() => {
    if (!shownId || !autoClose) return;
    const timer = setTimeout(() => dismiss(shownId), AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [shownId, autoClose]);
  if (!shown) return null;
  return (
    <div className="mx-auto flex max-h-[30dvh] max-w-3xl flex-col gap-1 overflow-y-auto px-3 py-2">
      <ExaminerNotice key={shown.id} notice={shown} onDismiss={() => onDismiss(shown.id)} />
      {ordered.length > 1 && (
        <p className="px-1 font-sans text-[13px] text-fg-muted">
          {t('take.notice.more', { count: ordered.length - 1 })}
        </p>
      )}
    </div>
  );
}

/** Thông báo của Người ra đề giữa giờ thi: Người dự thi phải thấy rõ và tự đóng (Q257, Q259). */
function ExaminerNotice({ notice, onDismiss }: { notice: Notice; onDismiss: () => void }) {
  const { t } = useTranslation();
  const warning = notice.kind === 'warning';
  return (
    <div
      role={warning ? 'alert' : 'status'}
      className={`flex items-start gap-2 rounded-lg border p-3 font-sans text-sm ${
        warning
          ? 'border-danger bg-danger-soft text-danger'
          : 'border-primary bg-primary-soft text-on-primary-soft'
      }`}
    >
      {warning ? (
        <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
      ) : (
        <Timer aria-hidden className="mt-0.5 size-5 shrink-0" />
      )}
      <span className="flex-1">
        <strong className="block">{t(`take.notice.${notice.kind}.title`)}</strong>
        {notice.kind === 'time_extended'
          ? t('take.notice.time_extended.body', { minutes: notice.minutes, reason: notice.reason })
          : notice.kind === 'reopened'
            ? t('take.notice.reopened.body')
            : notice.reason}
      </span>
      <button
        type="button"
        onClick={onDismiss}
        className="min-h-12 shrink-0 rounded-md px-3 font-medium underline"
      >
        {t('take.notice.dismiss')}
      </button>
    </div>
  );
}

/** Tải lại lúc mất mạng: đề lấy từ bản sao trên máy; câu trả lời được giữ và tự gửi khi có mạng (Q243). */
function OfflineNotice() {
  const { t } = useTranslation();
  return (
    <p
      role="status"
      className="flex items-start gap-2 rounded-lg border border-warning bg-warning-soft p-3 font-sans text-sm text-warning"
    >
      <CloudOff aria-hidden className="mt-0.5 size-5 shrink-0" />
      <span>
        <strong className="block">{t('take.offline.title')}</strong>
        {t('take.offline.body')}
      </span>
    </p>
  );
}

const CELL_TONE: Record<AnswerState, string> = {
  done: 'bg-primary-soft text-on-primary-soft',
  partial: 'bg-warning-soft text-warning',
  blank: 'bg-surface text-fg',
};
/** Viền tách riêng khỏi nền: câu đánh dấu thay viền bằng nét đứt màu cảnh báo, không để hai lớp viền tranh nhau. */
const CELL_BORDER: Record<AnswerState, string> = {
  done: 'border-primary',
  partial: 'border-warning',
  blank: 'border-border-strong',
};

/** Các câu cần xem lại (chưa làm, làm dở, đánh dấu): chạm để nhảy tới. */
function JumpList({
  items,
  onJump,
}: {
  items: { item: TakeItem; index: number }[];
  onJump: (index: number) => void;
}) {
  const { t } = useTranslation();
  if (items.length === 0) return null;
  return (
    <ul aria-label={t('take.confirm.review')} className="flex flex-wrap gap-2">
      {items.map(({ item, index }) => (
        <li key={item.itemId}>
          <button
            type="button"
            onClick={() => onJump(index)}
            className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border-strong font-sans text-sm font-semibold hover:bg-primary-soft"
            aria-label={t('take.confirm.jump', { no: item.no })}
          >
            {item.no}
          </button>
        </li>
      ))}
    </ul>
  );
}
