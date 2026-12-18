import type { RichText } from '@exam/shared';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { RichTextView } from '../ui/rich-text-view';
import { OPTION_COLORS } from './scene-renderer';
import { type Avatar, OPTION_LABELS } from './stage-model';
import './stage.css';

export const percent = (x: number) => `${Math.round(x * 100)}%`;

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
  seconds,
  total,
  size = 56,
}: {
  seconds: number;
  total: number;
  size?: number;
}) {
  const { t } = useTranslation();
  const frac = Math.max(0, Math.min(1, seconds / total));
  const r = size / 2 - 4;
  const len = 2 * Math.PI * r;
  const urgent = seconds <= 5;
  return (
    <div
      className="relative grid place-items-center"
      style={{ width: size, height: size }}
      role="timer"
      aria-label={t('game.stage.remaining', { seconds })}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke="var(--color-border)"
          strokeWidth="5"
          fill="none"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={urgent ? 'var(--color-danger)' : 'var(--color-primary)'}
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
        {seconds}
      </span>
    </div>
  );
}

/**
 * Chú giải Phương án (chữ cái, màu, nội dung). Màn rộng xếp MỘT hàng, mỗi Phương án một cột đúng phía trên chỗ đứng cùng
 * chữ cái của Cảnh (Cảnh chia đều chiều ngang cho các chỗ đứng, chừa lề 6%), nên mắt đi thẳng từ nội dung xuống nhóm người
 * chọn nó. Khi biết số người (`bars`, sau Hé lộ hoặc sương mù tắt) mỗi thẻ có thanh ngang ngay trong thẻ, nên không có
 * khung biểu đồ nổi che Cảnh; `keyIndex` đánh dấu Phương án đúng bằng chữ và viền.
 */
export function OptionLegend({
  options,
  keyIndex,
  bars,
}: {
  options: { id: string; content: RichText }[];
  keyIndex: number | null;
  bars?: number[];
}) {
  const { t } = useTranslation();
  const total = bars
    ? Math.max(
        1,
        bars.reduce((a, b) => a + b, 0),
      )
    : 1;
  return (
    <ul
      // Từ 6 Phương án trở lên không còn chỗ cho một hàng: xếp 4 cột, hàng dưới không thẳng cột với Cảnh nữa.
      style={{ '--cols': options.length > 6 ? 4 : options.length } as CSSProperties}
      className="mx-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:mx-[6%] lg:grid-cols-[repeat(var(--cols),minmax(0,1fr))] lg:gap-3"
    >
      {options.map((option, i) => {
        const isKey = keyIndex === i;
        const dim = keyIndex !== null && !isKey;
        return (
          <li
            key={option.id}
            data-key={isKey || undefined}
            className={`relative flex flex-col gap-1 overflow-hidden rounded-xl border-2 bg-surface px-3 py-2 transition-opacity ${isKey ? 'vc-pop border-success' : 'border-transparent'} ${dim && !bars ? 'opacity-45' : ''}`}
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
            <div className="relative flex items-center gap-2">
              <span
                className="grid size-8 shrink-0 place-items-center rounded-full font-bold text-white"
                style={{ background: OPTION_COLORS[i] }}
              >
                {OPTION_LABELS[i]}
              </span>
              {isKey && (
                <span className="font-semibold text-success">{t('game.stage.correct')}</span>
              )}
              {bars && (
                <span className="ml-auto tabular-nums">
                  <strong className="text-lg">{bars[i] ?? 0}</strong>{' '}
                  <span className="text-sm text-fg-muted">{percent((bars[i] ?? 0) / total)}</span>
                </span>
              )}
            </div>
            <RichTextView
              doc={option.content}
              className={`relative min-w-0 font-serif leading-snug lg:text-lg ${dim && bars ? 'text-fg-muted' : ''}`}
            />
          </li>
        );
      })}
    </ul>
  );
}
