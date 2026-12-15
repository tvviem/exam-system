import { Eye } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { PickedQuestion } from '../exam-draft';
import { Badge, Button } from '.';

/** Một dòng câu hỏi trong hộp "Thêm câu hỏi vào Bộ đề": ô tick kèm phần dẫn và thông tin gọn, nút Xem bên cạnh. */
export function PickerRow({
  item,
  already = false,
  checked,
  disabled = false,
  showTopic = true,
  onPick,
  onView,
}: {
  item: Pick<
    PickedQuestion,
    'preview' | 'type' | 'topicName' | 'tags' | 'defaultPoints' | 'revealedGames'
  >;
  /** Câu đã có trong Bộ đề: hiện tick sẵn và khóa. */
  already?: boolean;
  checked: boolean;
  /** Hết chỗ nên không tick thêm được. */
  disabled?: boolean;
  showTopic?: boolean;
  /** `shift`: giữ Shift khi tick (chọn cả dải). */
  onPick: (shift: boolean) => void;
  onView: () => void;
}) {
  const { t } = useTranslation();
  return (
    <li className="flex items-stretch gap-2">
      <label
        className={`flex min-h-12 min-w-0 flex-1 select-none items-start gap-3 rounded-lg border px-3 py-2 lg:px-2 lg:py-1.5 lg:text-sm lg:leading-snug ${
          already
            ? 'border-border bg-bg opacity-70'
            : checked
              ? 'cursor-pointer border-primary bg-primary-soft'
              : 'cursor-pointer border-border bg-surface hover:bg-primary-soft'
        }`}
      >
        <input
          type="checkbox"
          className="mt-0.5 size-5 shrink-0"
          checked={already || checked}
          disabled={already || disabled}
          aria-label={t('exam.picker.selectQuestion', { preview: item.preview })}
          // Shift + tick chọn cả dải; onChange rỗng vì onClick mới biết phím Shift.
          onClick={(e) => onPick(e.shiftKey)}
          onChange={() => undefined}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="line-clamp-2 break-words">{item.preview}</span>
          {(item.revealedGames ?? 0) > 0 && (
            <span>
              <Badge tone="warning">
                {t('questionBank.revealedBadge', { count: item.revealedGames })}
              </Badge>
            </span>
          )}
          <span className="line-clamp-2 text-sm text-fg-muted wrap-anywhere lg:line-clamp-1 lg:text-xs">
            {[
              already && t('exam.picker.already'),
              t(`questionType.${item.type}`),
              showTopic && item.topicName,
              ...item.tags,
              t('questionBank.points', { points: item.defaultPoints }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
      </label>
      <Button
        className="min-w-12 shrink-0 self-center lg:text-sm"
        aria-label={t('exam.picker.detail.open', { preview: item.preview })}
        title={t('exam.picker.detail.open', { preview: item.preview })}
        onClick={onView}
      >
        <Eye aria-hidden className="size-5" />
        <span className="hidden sm:inline">{t('exam.picker.detail.view')}</span>
      </Button>
    </li>
  );
}
