import { ChevronLeft } from 'lucide-react';
import { Fragment, useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { PickedQuestion } from '../exam-draft';
import { tagTally } from '../question-selection';
import { Button } from '.';
import { PickerRow } from './question-picker-row';

/**
 * Màn "câu đã chọn" trong hộp "Thêm câu hỏi vào Bộ đề" (docs/plan/chon-ngau-nhien-thiet-ke.md mục 4): bảng đếm theo tag của
 * các câu đang tick và danh sách để bỏ bớt. Câu vừa bỏ tick vẫn ở lại danh sách đến khi rời màn, để lỡ tay thì tick lại.
 */
export function ChosenReview({
  items,
  chosen,
  room,
  onToggle,
  onView,
  onBack,
}: {
  /** Các dòng của màn (`reviewList`), kể cả câu vừa bỏ tick. */
  items: readonly PickedQuestion[];
  chosen: ReadonlyMap<string, PickedQuestion>;
  /** Số câu Bộ đề còn nhận được. */
  room: number;
  onToggle: (item: PickedQuestion) => void;
  onView: (id: string) => void;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const titleId = useId();
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => back.current?.focus(), []);
  const groups = tagTally(chosen.values());

  return (
    <section
      aria-labelledby={titleId}
      data-testid="picker-chosen"
      className="flex min-w-0 flex-1 flex-col gap-2 px-4 pt-3 lg:px-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <Button ref={back} variant="ghost" className="-ml-3 text-sm" onClick={onBack}>
          <ChevronLeft aria-hidden className="size-5" />
          {t('exam.picker.review.back')}
        </Button>
        <h3 id={titleId} className="text-sm font-semibold">
          {t('exam.picker.review.title')}
        </h3>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-2">
        {groups.length > 0 && (
          <dl
            data-testid="picker-tally"
            className="grid shrink-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-lg border border-border bg-surface px-3 py-2 text-sm"
          >
            {groups.map((group) => (
              <Fragment key={group.kind ?? ''}>
                <dt className="max-w-32 text-fg-muted wrap-anywhere">
                  {group.kind ?? t('exam.picker.review.otherTags')}
                </dt>
                <dd>
                  <ul className="flex flex-wrap gap-x-4">
                    {group.items.map((item) => (
                      <li key={item.tag} className="wrap-anywhere">
                        {item.label}:{' '}
                        <span className="font-semibold tabular-nums">{item.count}</span>
                      </li>
                    ))}
                  </ul>
                </dd>
              </Fragment>
            ))}
          </dl>
        )}
        <ul data-testid="picker-chosen-list" className="flex flex-col gap-1.5">
          {items.map((item) => {
            const checked = chosen.has(item.id);
            return (
              <PickerRow
                key={item.id}
                item={item}
                checked={checked}
                disabled={!checked && chosen.size >= room}
                onPick={() => onToggle(item)}
                onView={() => onView(item.id)}
              />
            );
          })}
        </ul>
      </div>
    </section>
  );
}
