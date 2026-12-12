/** PROTOTYPE G0: thành phần giao diện dùng chung của Ván chơi. */
import type { RichText } from '@exam/shared';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { RichTextView } from '../../lib/ui/rich-text-view';
import { type Avatar, OPTION_LABELS, type RoundQuestion } from './model';
import {
  OPTION_COLORS,
  type RevealCue,
  revealDelayMs,
  type StageInput,
  StageRenderer,
} from './stage-canvas';
import './van-choi.css';

/**
 * true khi đã tới mốc lộ đáp án của kịch bản Hé lộ (chờ sương mù tan và màn hồi hộp). Mở trang giữa lúc đã Hé lộ thì
 * coi như đã qua mốc. Giá trị suy ra ngay khi render (`doneRound === roundIndex`), nên sang vòng mới tự về false mà
 * không cần Effect đặt lại state; Effect chỉ còn việc hẹn giờ.
 */
export function useRevealShown(revealed: boolean, roundIndex: number, fog: boolean) {
  const [doneRound, setDoneRound] = useState<number | null>(revealed ? roundIndex : null);
  const shown = revealed && doneRound === roundIndex;
  useEffect(() => {
    if (!revealed || shown) return;
    const t = setTimeout(() => setDoneRound(roundIndex), revealDelayMs(fog));
    return () => clearTimeout(t);
  }, [revealed, shown, roundIndex, fog]);
  return shown;
}

export function StageCanvas({
  input,
  onPick,
  onFps,
  onCue,
  className = '',
}: {
  input: StageInput | null;
  onPick?: (id: string | null) => void;
  onFps?: (fps: number) => void;
  /** Mốc Hé lộ (Màn chiếu dùng để phát âm thanh). */
  onCue?: (cue: RevealCue) => void;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<StageRenderer | null>(null);
  // Bộ vẽ gọi lại từ vòng requestAnimationFrame: Effect Event luôn thấy hàm mới nhất mà không dựng lại bộ vẽ.
  const reportFps = useEffectEvent((fps: number) => onFps?.(fps));
  const reportCue = useEffectEvent((cue: RevealCue) => onCue?.(cue));

  // Dựng bộ vẽ Canvas (hệ thống ngoài React) một lần: đúng chỗ dùng Effect.
  useEffect(() => {
    const el = canvas.current;
    const box = el?.parentElement;
    if (!el || !box) return;
    const r = new StageRenderer(el, (fps) => reportFps(fps));
    r.onCue = (cue) => reportCue(cue);
    renderer.current = r;
    const ro = new ResizeObserver(() => r.resize(box.clientWidth, box.clientHeight));
    ro.observe(box);
    r.resize(box.clientWidth, box.clientHeight);
    return () => {
      ro.disconnect();
      r.destroy();
      renderer.current = null;
    };
  }, []);

  // Đẩy dữ liệu mới vào bộ vẽ (hệ thống ngoài React): đúng chỗ dùng Effect.
  useEffect(() => {
    if (input) renderer.current?.setInput(input);
  }, [input]);

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <canvas
        ref={canvas}
        className="block touch-manipulation"
        aria-label="Cảnh của Ván chơi: nhân vật của Người chơi đứng ở chỗ ứng với Phương án đang chọn"
        role="img"
        onClick={(e) => {
          if (!onPick || !renderer.current) return;
          const rect = e.currentTarget.getBoundingClientRect();
          onPick(renderer.current.pick(e.clientX - rect.left, e.clientY - rect.top));
        }}
      />
    </div>
  );
}

/** Nhân vật dạng SVG (điện thoại, danh sách): cùng kiểu với sprite trên Canvas. */
export function AvatarIcon({
  avatar,
  size = 40,
  className = '',
}: {
  avatar: Avatar;
  size?: number;
  className?: string;
}) {
  const body = `hsl(${avatar.hue} 62% 52%)`;
  const acc = `hsl(${(avatar.hue + 180) % 360} 55% 40%)`;
  return (
    <svg
      width={size}
      height={size * 1.2}
      viewBox="0 0 40 48"
      className={className}
      aria-hidden="true"
    >
      <rect x="9" y="26" width="22" height="20" rx="6" fill={body} />
      <circle cx="20" cy="18" r="10" fill="#ffdcb5" stroke="rgba(0,0,0,.25)" />
      <circle cx="16.5" cy="17.5" r="1.4" fill="#263238" />
      <circle cx="23.5" cy="17.5" r="1.4" fill="#263238" />
      <path d="M16 22 q4 3 8 0" stroke="#263238" strokeWidth="1.2" fill="none" />
      {avatar.extra === 1 && (
        <g fill={acc}>
          <rect x="11" y="7" width="18" height="3.5" />
          <rect x="14" y="2" width="12" height="6" />
        </g>
      )}
      {avatar.extra === 2 && <path d="M20 28 l-5 -3 v6 z M20 28 l5 -3 v6 z" fill="#e53935" />}
      {avatar.extra === 3 && (
        <g stroke="#263238" strokeWidth="1.2" fill="none">
          <circle cx="16.5" cy="17.5" r="3" />
          <circle cx="23.5" cy="17.5" r="3" />
          <path d="M19.5 17.5 h1" />
        </g>
      )}
    </svg>
  );
}

/** Vòng đếm ngược: số giây kèm cung tròn; dưới 5 giây đổi màu cảnh báo (có chữ, không chỉ dựa vào màu). */
export function Countdown({
  remaining,
  total,
  size = 56,
}: {
  remaining: number | null;
  total: number;
  size?: number;
}) {
  if (remaining === null) return null;
  const frac = Math.max(0, Math.min(1, remaining / total));
  const r = size / 2 - 4;
  const len = 2 * Math.PI * r;
  const urgent = remaining <= 5;
  return (
    <div
      className="relative grid place-items-center"
      style={{ width: size, height: size }}
      role="timer"
      aria-label={`Còn ${Math.ceil(remaining)} giây`}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke="var(--c-border)"
          strokeWidth="5"
          fill="none"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={urgent ? 'var(--c-danger)' : 'var(--c-primary)'}
          strokeWidth="5"
          fill="none"
          strokeDasharray={len}
          strokeDashoffset={len * (1 - frac)}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 250ms linear' }}
        />
      </svg>
      <span
        className={`absolute font-bold tabular-nums ${urgent ? 'text-danger' : ''}`}
        style={{ fontSize: size * 0.32 }}
      >
        {Math.ceil(remaining)}
      </span>
    </div>
  );
}

export function QuestionCard({
  question,
  index,
  total,
  className = '',
}: {
  question: Pick<RoundQuestion, 'subject' | 'kind' | 'lead' | 'stem'>;
  index: number;
  total: number;
  className?: string;
}) {
  return (
    <div className={`rounded-2xl bg-surface p-4 shadow-sm ${className}`}>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm text-fg-muted">
        <span className="rounded-full bg-primary-soft px-2.5 py-0.5 font-semibold text-on-primary-soft">
          Câu {index + 1}/{total}
        </span>
        <span>{question.subject}</span>
        {question.kind === 'statement' && <span>· Đúng hay Sai?</span>}
      </div>
      {question.lead && (
        <RichTextView doc={question.lead} className="mb-1 font-serif text-fg-muted" />
      )}
      <RichTextView doc={question.stem} className="font-serif text-lg leading-relaxed" />
    </div>
  );
}

/** Danh sách Phương án có chữ cái và màu (Màn chiếu, Bảng điều khiển). */
/**
 * Chú giải Phương án. Sau Hé lộ truyền `bars` (số người chọn từng Phương án): mỗi dòng có thanh ngang nằm ngay trong
 * dòng, nên không có khung biểu đồ nổi nào che Cảnh hay che Phương án khác.
 */
export function OptionLegend({
  options,
  keyIndex,
  counts,
  bars,
  columns = 2,
}: {
  options: RichText[];
  keyIndex: number | null;
  counts?: number[];
  bars?: number[];
  columns?: number;
}) {
  const total = bars
    ? Math.max(
        1,
        bars.reduce((a, b) => a + b, 0),
      )
    : 1;
  return (
    <ul
      className="grid gap-2"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {options.map((o, i) => {
        const isKey = keyIndex === i;
        const dim = keyIndex !== null && !isKey;
        return (
          <li
            key={OPTION_LABELS[i]}
            className={`relative flex items-center gap-2 overflow-hidden rounded-xl border-2 bg-surface px-3 py-2 transition-opacity ${isKey ? 'vc-pop border-success' : 'border-transparent'} ${dim && !bars ? 'opacity-45' : ''}`}
          >
            {bars && (
              <span
                aria-hidden="true"
                className="vc-bar absolute inset-y-0 left-0 w-full origin-left"
                style={{
                  transform: `scaleX(${(bars[i] ?? 0) / total})`,
                  background: isKey ? 'var(--color-success-soft)' : 'var(--color-border)',
                  animationDelay: `${i * 90}ms`,
                }}
              />
            )}
            <span
              className="grid size-8 shrink-0 place-items-center rounded-full font-bold text-white"
              style={{ background: OPTION_COLORS[i] }}
            >
              {OPTION_LABELS[i]}
            </span>
            <RichTextView
              doc={o}
              className={`relative min-w-0 flex-1 font-serif ${dim && bars ? 'text-fg-muted' : ''}`}
            />
            {isKey && <span className="relative font-semibold text-success">✓ Đúng</span>}
            {bars ? (
              <span className="relative text-right tabular-nums leading-tight">
                <strong>{bars[i] ?? 0}</strong>
                <span className="block text-xs text-fg-muted">
                  {percent((bars[i] ?? 0) / total)}
                </span>
              </span>
            ) : (
              counts && <span className="tabular-nums text-fg-muted">{counts[i] ?? 0}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Biểu đồ cột số người chốt mỗi Phương án, cột mọc dần; cột đúng có dấu ✓. */
export function RoundChart({
  counts,
  keyIndex,
  height = 140,
}: {
  counts: number[];
  keyIndex: number;
  height?: number;
}) {
  const max = Math.max(1, ...counts);
  return (
    <div
      className="flex items-end gap-3"
      style={{ height }}
      role="img"
      aria-label="Số người chốt mỗi phương án"
    >
      {counts.map((c, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: Phương án cố định
        <div key={i} className="flex flex-1 flex-col items-center justify-end gap-1">
          <span
            className="vc-count text-sm font-semibold tabular-nums"
            style={{ animationDelay: `${i * 120}ms` }}
          >
            {c}
          </span>
          <div
            className="vc-rise w-full rounded-t-lg"
            style={{
              height: `${(c / max) * (height - 48)}px`,
              background: OPTION_COLORS[i],
              opacity: i === keyIndex ? 1 : 0.55,
              animationDelay: `${i * 120}ms`,
            }}
          />
          <span className="text-sm font-bold">
            {OPTION_LABELS[i]}
            {i === keyIndex ? ' ✓' : ''}
          </span>
        </div>
      ))}
    </div>
  );
}

export function DevOnly() {
  return (
    <div className="mx-auto max-w-lg p-6">
      <h1 className="text-xl font-bold">Bản thử Ván chơi chỉ chạy ở chế độ phát triển</h1>
      <p className="mt-2 text-fg-muted">
        Chạy `pnpm --filter @exam/web dev:van-choi` rồi mở lại trang này.
      </p>
    </div>
  );
}

export const percent = (x: number) => `${Math.round(x * 100)}%`;
