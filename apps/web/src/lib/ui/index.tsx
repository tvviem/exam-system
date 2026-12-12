import { CircleAlert, Loader2, Search, X } from 'lucide-react';
import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
} from 'react';
import { useTranslation } from 'react-i18next';
import { registerDialogBack } from './dialog-back';

// Component dùng chung (docs/ui-design.md mục 6): phần tử HTML gốc, chỉ dùng token màu.

export const fieldClass =
  'h-12 pointer-fine:h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-base text-fg outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-ring/40 aria-invalid:border-danger';

function FieldShell({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label id={`${id}-label`} htmlFor={id} className="text-sm font-medium text-fg">
        {label}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-sm text-fg-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="flex items-center gap-1 text-sm text-danger">
          <CircleAlert aria-hidden className="size-4 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

const describedBy = (id: string, hint: unknown, error: unknown) =>
  error ? `${id}-error` : hint ? `${id}-hint` : undefined;

export function TextField({
  label,
  id,
  hint,
  error,
  suffix,
  ...input
}: {
  label: string;
  id: string;
  hint?: ReactNode;
  error?: ReactNode;
  /** Nút nằm trong ô, sát mép phải (ví dụ hiện mật khẩu). */
  suffix?: ReactNode;
} & ComponentProps<'input'>) {
  const field = (
    <input
      id={id}
      className={suffix ? `${fieldClass} pr-13` : fieldClass}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy(id, hint, error)}
      {...input}
    />
  );
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      {suffix ? (
        <div className="relative">
          {field}
          {suffix}
        </div>
      ) : (
        field
      )}
    </FieldShell>
  );
}

/** Ô tìm kiếm: nhãn luôn hiển thị như các ô khác (mục 6), thêm biểu tượng kính lúp. */
export function SearchField({
  label,
  id,
  hint,
  ...input
}: { label: string; id: string; hint?: ReactNode } & ComponentProps<'input'>) {
  return (
    <FieldShell id={id} label={label} hint={hint}>
      <div className="relative">
        <Search
          aria-hidden
          className="pointer-events-none absolute top-3.5 left-3 size-5 text-fg-muted"
        />
        <input
          id={id}
          type="search"
          className={`${fieldClass} pl-10`}
          aria-describedby={describedBy(id, hint, undefined)}
          {...input}
        />
      </div>
    </FieldShell>
  );
}

export function SelectField({
  label,
  id,
  hint,
  error,
  children,
  ...select
}: { label: string; id: string; hint?: ReactNode; error?: ReactNode } & ComponentProps<'select'>) {
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      <select
        id={id}
        className={fieldClass}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        {...select}
      >
        {children}
      </select>
    </FieldShell>
  );
}

const buttonBase =
  'inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-base font-semibold transition-colors pointer-fine:min-h-9 disabled:cursor-not-allowed disabled:opacity-60';

const buttonVariants = {
  primary: 'bg-primary text-on-primary hover:bg-primary-hover',
  secondary: 'border border-border-strong bg-surface text-fg hover:bg-primary-soft',
  danger: 'bg-danger text-on-danger hover:opacity-90',
  ghost: 'text-primary hover:bg-primary-soft',
  'danger-ghost': 'text-danger hover:bg-danger-soft',
} as const;

/** Class của nút, cho phần tử không phải <button> (ví dụ <Link> trông như nút). */
export const buttonClass = (variant: keyof typeof buttonVariants = 'secondary', extra = '') =>
  `${buttonBase} ${buttonVariants[variant]} ${extra}`;

/** Biểu tượng quay báo "đang xử lý"; chỉ quay khi người dùng không tắt chuyển động (`motion-safe`). */
export function Spinner({ className = 'size-5' }: { className?: string }) {
  return <Loader2 data-spinner aria-hidden className={`${className} motion-safe:animate-spin`} />;
}

/**
 * `loading`: nút đang chờ kết quả. Hiện biểu tượng quay thay cho biểu tượng của nút, đặt `aria-busy` và khóa nút
 * (bấm lại không gửi lần hai). Chữ trên nút do bên gọi đổi sang "Đang …" để trình đọc màn hình cũng nghe được.
 */
export function Button({
  variant = 'secondary',
  className = '',
  type = 'button',
  loading = false,
  disabled,
  children,
  ...button
}: { variant?: keyof typeof buttonVariants; loading?: boolean } & ComponentProps<'button'>) {
  return (
    <button
      type={type}
      className={buttonClass(
        variant,
        `${loading ? '[&>svg:not([data-spinner])]:hidden ' : ''}${className}`,
      )}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      {...button}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}

/**
 * Khối báo tác vụ nặng đang chạy (tải file lớn, server đọc file, tạo hàng loạt). `role="status"` để trình đọc màn
 * hình đọc một lần; `hint` nói rõ có thể chờ lâu và được rời trang.
 */
export function BusyNotice({
  title,
  detail,
  hint,
}: {
  title: ReactNode;
  detail?: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-xl border border-border bg-primary-soft p-4 text-on-primary-soft"
    >
      <Spinner className="mt-0.5 size-6 shrink-0" />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="font-medium">{title}</p>
        {detail && <p className="break-words text-sm">{detail}</p>}
        {hint && <p className="text-sm">{hint}</p>}
      </div>
    </div>
  );
}

export function PrimaryButton(props: Omit<ComponentProps<typeof Button>, 'variant'>) {
  return <Button variant="primary" {...props} />;
}

export function ErrorMessage({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger"
    >
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export function Card({
  children,
  className = '',
  ...div
}: { children: ReactNode; className?: string } & ComponentProps<'div'>) {
  return (
    <div
      className={`rounded-xl border border-border bg-surface p-5 shadow-sm ${className}`}
      {...div}
    >
      {children}
    </div>
  );
}

const badgeTones = {
  neutral: 'bg-bg text-fg-muted border border-border',
  primary: 'bg-primary-soft text-on-primary-soft',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
} as const;

export function Badge({
  tone = 'neutral',
  icon,
  children,
}: {
  tone?: keyof typeof badgeTones;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[13px] font-medium whitespace-nowrap ${badgeTones[tone]}`}
    >
      {icon}
      {children}
    </span>
  );
}

/**
 * Hộp thoại dùng <dialog> gốc: có sẵn bẫy focus, phím Esc và lớp phủ. Trên điện thoại nằm sát đáy
 * như bottom sheet. `dismissible = false` buộc người dùng bấm nút trong hộp thoại mới đóng được.
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
  dismissible = true,
  size = 'md',
  headerExtra,
  onEscape,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  dismissible?: boolean;
  /**
   * `xl` cho nội dung rộng như ảnh phóng to. `screen` cho màn chọn nhiều nội dung: toàn màn hình khi hẹp, gần hết màn hình
   * khi rộng; đầu hộp cố định, nội dung (`children`) tự chia vùng cuộn.
   */
  size?: 'md' | 'xl' | 'screen';
  /** Nội dung cạnh tiêu đề, trước nút đóng (cỡ `screen`). */
  headerExtra?: ReactNode;
  /** Phím Esc hay nút Back của máy; mặc định giống nút đóng. */
  onEscape?: () => void;
  /**
   * Hàng nút đứng yên ở đáy hộp (cỡ `md`, `xl`): đầu hộp cũng đứng yên, chỉ phần nội dung ở giữa cuộn. Đừng dùng `sticky` trong nội dung cuộn:
   * phần đệm của khung chừa một khe cho dòng đang cuộn lộ ra bên dưới.
   */
  footer?: ReactNode;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // Esc và nút Back luôn gọi hàm đóng mới nhất mà không đăng ký lại với dialog-back mỗi lần dựng.
  const dismiss = useEffectEvent(() => (onEscape ?? onClose)());

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Nút Back của máy cũng là Esc (Safari iOS không tự đổi Back thành lệnh đóng hộp), xem dialog-back.ts.
  useEffect(() => {
    if (!open || !dismissible) return;
    return registerDialogBack(() => dismiss());
  }, [open, dismissible]);

  const screen = size === 'screen';
  const header = (
    <div
      className={
        screen
          ? 'flex shrink-0 items-center gap-4 border-b border-border py-2 pr-3 pl-4 lg:pl-5'
          : 'flex items-start justify-between gap-4'
      }
    >
      <h2 id={titleId} className={`text-lg font-semibold ${screen ? 'min-w-0 flex-1' : ''}`}>
        {title}
      </h2>
      {headerExtra}
      {dismissible && (
        <button
          type="button"
          aria-label={t('common.close')}
          className={`inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-lg text-fg-muted hover:bg-primary-soft ${
            screen ? '' : '-m-2'
          }`}
          onClick={onClose}
        >
          <X aria-hidden className="size-5" />
        </button>
      )}
    </div>
  );

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (dismissible) (onEscape ?? onClose)();
      }}
      className={`bg-surface-raised p-0 text-fg ${
        screen
          ? 'm-0 h-dvh max-h-none w-full max-w-none lg:m-auto lg:h-[min(57.5rem,calc(100dvh-2rem))] lg:w-[min(75rem,calc(100vw-2rem))] lg:rounded-2xl'
          : `m-0 mt-auto w-full max-w-none rounded-t-2xl sm:m-auto sm:rounded-2xl ${
              size === 'xl' ? 'sm:max-w-4xl' : 'sm:max-w-lg'
            }`
      }`}
    >
      {open &&
        (footer && !screen ? (
          <div className="flex max-h-[85dvh] flex-col">
            <div className="shrink-0 px-5 pt-5 pb-4">{header}</div>
            <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-5 pb-4">{children}</div>
            <div className="shrink-0 border-t border-border px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {footer}
            </div>
          </div>
        ) : (
          <div
            className={
              screen
                ? 'flex h-full flex-col overflow-hidden'
                : 'flex max-h-[85dvh] flex-col gap-4 overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]'
            }
          >
            {header}
            {children}
          </div>
        ))}
    </dialog>
  );
}
