import { type RefObject, useEffect, useState } from 'react';

// Trang in chỉ cho in khi mọi công thức đã dựng, mọi hình và phông đã tải; công thức rộng hơn tờ giấy được thu nhỏ.

export interface BrokenImage {
  name: string;
  no: string;
}

export type PrintState = { ready: false; broken: BrokenImage[] } | { ready: true; broken: [] };

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Công thức chỉ thu nhỏ đến tỉ lệ này; rộng hơn nữa thì cho xuống dòng để còn đọc được. */
const MIN_SHRINK = 0.75;

/** Các đoạn chữ thật của công thức: khung ngoài có thể vẫn vừa tờ giấy trong khi chữ bên trong đã tràn. */
const bases = (host: HTMLElement) => [...host.querySelectorAll<HTMLElement>('.katex-base')];

/** Công thức dài hơn khung, nếu không xử lý thì mép giấy cắt mất (hoặc trình duyệt thu nhỏ cả trang). */
function fitFormulas(root: HTMLElement) {
  for (const host of root.querySelectorAll<HTMLElement>('[data-math]')) {
    host.style.fontSize = '';
    host.classList.remove('print-wrap');
    const { left, width } = host.getBoundingClientRect();
    const needed = Math.max(
      0,
      ...bases(host).map((base) => base.getBoundingClientRect().right - left),
    );
    if (needed <= width + 1) continue;
    if (width / needed >= MIN_SHRINK) {
      host.style.fontSize = `${(width / needed) * 0.97}em`;
      continue;
    }
    host.classList.add('print-wrap');
    // Một đoạn không ngắt được (ví dụ ma trận) vẫn rộng hơn khung thì thu nhỏ theo đoạn đó.
    const widest = Math.max(0, ...bases(host).map((base) => base.getBoundingClientRect().width));
    if (widest > width + 1) host.style.fontSize = `${(width / widest) * 0.97}em`;
  }
}

/** `key` đổi (dữ liệu mới, bấm "Tải lại") thì chờ lại từ đầu. */
export function usePrintReady(root: RefObject<HTMLElement | null>, key: unknown): PrintState {
  const [state, setState] = useState<PrintState>({ ready: false, broken: [] });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` chỉ dùng để chạy lại
  useEffect(() => {
    let cancelled = false;
    setState({ ready: false, broken: [] });
    void (async () => {
      for (;;) {
        await pause(80);
        const node = root.current;
        if (cancelled) return;
        if (!node) continue;
        const formulas = [...node.querySelectorAll('[data-math]')];
        const images = [...node.querySelectorAll<HTMLImageElement>('img[data-print-image]')];
        if (
          formulas.every((formula) => formula.querySelector('.katex, code.text-danger')) &&
          images.every((image) => image.complete && image.naturalWidth > 0)
        ) {
          break;
        }
      }
      const node = root.current as HTMLElement;
      const missing = [...node.querySelectorAll('[data-print-broken]')];
      await Promise.all(
        [...node.querySelectorAll<HTMLImageElement>('img[data-print-image]')].map((image) =>
          image.decode().catch(() => {}),
        ),
      );
      await document.fonts.ready;
      if (cancelled) return;
      fitFormulas(node);
      if (missing.length === 0) setState({ ready: true, broken: [] });
    })();
    // Hình lỗi được thay bằng khung báo: liệt kê ngay, không đợi vòng chờ ở trên (nó chỉ kết thúc khi đủ hình).
    const watch = setInterval(() => {
      const missing = [...(root.current?.querySelectorAll('[data-print-broken]') ?? [])];
      if (missing.length === 0) return;
      const broken = missing.map((element) => {
        const item = element.closest<HTMLElement>('[data-print-item]');
        return { name: item?.dataset.person ?? '', no: item?.dataset.no ?? '' };
      });
      setState((current) =>
        !current.ready && current.broken.length === broken.length
          ? current
          : { ready: false, broken },
      );
    }, 200);
    return () => {
      cancelled = true;
      clearInterval(watch);
    };
  }, [key]);
  return state;
}
