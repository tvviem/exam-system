import type { RichText } from '@exam/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RichTextView } from './rich-text-view';

/**
 * Lời giải của câu đã Hé lộ (Q629, Q632): khung xanh cùng kiểu với Hướng dẫn chấm ở ngân hàng câu hỏi. Dùng cho điện thoại
 * Người chơi và Bảng điều khiển; Màn chiếu dùng `StageExplanation` vì có chỗ hạn chế và phải gọn lại được.
 */
export function Explanation({ doc, label }: { doc: RichText; label: string }) {
  return (
    <section
      aria-label={label}
      className="rounded-xl border border-success bg-success-soft p-3 text-fg"
    >
      <p className="mb-1 font-semibold text-success">{label}</p>
      <RichTextView doc={doc} className="font-serif" />
    </section>
  );
}

/**
 * Lời giải trên Màn chiếu: chữ lớn, nằm giữa phần câu hỏi và Cảnh, cuộn được khi dài và bấm "Ẩn" để lộ lại Cảnh. Gắn
 * `key={ordinal}` ở nơi dùng để mỗi Vòng mở lại ở trạng thái hiện (không cần Effect, ADR-0011).
 */
export function StageExplanation({ doc }: { doc: RichText }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);
  return (
    <div className="vc-pop mx-4 mt-2 rounded-2xl border border-success bg-success-soft p-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-success">{t('game.stage.explanation')}</h2>
        <button
          type="button"
          aria-expanded={open}
          className="inline-flex min-h-11 items-center rounded-xl border border-border-strong bg-surface px-3 text-sm"
          onClick={() => setOpen((value) => !value)}
        >
          {t(open ? 'game.stage.explanationHide' : 'game.stage.explanationShow')}
        </button>
      </div>
      {open && <ScrollBody doc={doc} />}
    </div>
  );
}

function ScrollBody({ doc }: { doc: RichText }) {
  const { t } = useTranslation();
  return (
    // Khung cuộn được phải focus được bằng bàn phím (WCAG 2.1.1; axe scrollable-region-focusable).
    <section
      aria-label={t('game.stage.explanation')}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: khung cuộn được cần focus để người dùng bàn phím cuộn Lời giải dài
      tabIndex={0}
      className="mt-1 max-h-[28dvh] overflow-y-auto"
    >
      <RichTextView doc={doc} className="font-serif text-xl leading-relaxed" />
    </section>
  );
}
