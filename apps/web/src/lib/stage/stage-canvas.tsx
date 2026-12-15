import { useEffect, useEffectEvent, useRef } from 'react';
import { type RevealCue, type StageInput, StageRenderer } from './scene-renderer';
import './stage.css';

/**
 * Nối bộ vẽ Canvas với DOM: dựng một lần, theo dõi kích thước khung cha, đẩy đầu vào mới. Câu hỏi, Phương án, số đếm nằm
 * ở DOM bên ngoài (đọc rõ trên máy chiếu, trình đọc màn hình đọc được); Canvas chỉ là hình.
 */
export function StageCanvas({
  input,
  label,
  onPick,
  onFps,
  onCue,
  className = '',
}: {
  input: StageInput | null;
  /** Mô tả cho trình đọc màn hình. */
  label: string;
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
        aria-label={label}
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
