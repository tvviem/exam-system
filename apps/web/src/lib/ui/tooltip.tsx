import { type ReactNode, useEffect, useId, useState } from 'react';

/**
 * Ghi chú ngắn dưới một nút: hiện khi rê chuột hoặc đi tới bằng bàn phím, không hiện khi chạm. Escape thì ẩn (WCAG 1.4.13),
 * rê được vào chính ghi chú. Nội dung cũng là mô tả của nút cho trình đọc màn hình. Canh theo mép phải của nút.
 */
export function Tooltip({
  text,
  children,
}: {
  text: string;
  /** Nút được chú thích; gắn `describedBy` vào `aria-describedby`. */
  children: (describedBy: string) => ReactNode;
}) {
  const id = useId();
  const [dismissed, setDismissed] = useState(false);
  const reset = () => setDismissed(false);
  // Nghe trên cả trang: lúc chỉ rê chuột thì con trỏ bàn phím không nằm ở nút
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDismissed(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: chỉ theo dõi rời chuột và rời con trỏ để hiện lại ghi chú
    <span className="group relative inline-flex" onMouseLeave={reset} onBlur={reset}>
      {children(id)}
      <span
        id={id}
        role="tooltip"
        className={`absolute top-full right-0 z-30 hidden pt-1 ${
          dismissed ? '' : 'group-hover:block group-has-focus-visible:block'
        }`}
      >
        <span className="block w-max max-w-80 rounded-md border border-border bg-surface-raised px-3 py-2 text-left font-sans text-xs font-medium text-fg shadow-lg">
          {text}
        </span>
      </span>
    </span>
  );
}
