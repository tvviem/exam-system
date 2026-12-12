import { useMutation } from '@tanstack/react-query';
import { Shuffle, X } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../errors';
import type { PickedQuestion } from '../exam-draft';
import { pickRandomQuestions, type RandomFilter } from '../question-bank';
import { addBatch, parseCount, pickedOf, removeBatch } from '../question-selection';
import { Button, ErrorMessage, fieldClass } from '.';

/** Một lượt vừa chọn: còn **Chọn lại** và **Bỏ** được chừng nào bộ lọc chưa đổi. */
interface Batch {
  filterKey: string;
  ids: string[];
  asked: number;
}

/**
 * Chọn ngẫu nhiên N câu trong hộp "Thêm câu hỏi vào Bộ đề" (docs/plan/chon-ngau-nhien-thiet-ke.md): hàng đầu danh sách
 * (giữa `leading` và `trailing`), dòng nhập số câu và thông báo của lượt vừa rồi. Máy chủ chọn trong mọi câu khớp `filter`,
 * câu trúng chỉ được tick vào lựa chọn của hộp.
 */
export function QuestionRandomPick({
  listed,
  leading,
  trailing,
  filter,
  onFilterUsed,
  chosen,
  onChosen,
  existing,
  room,
}: {
  /** Danh sách đang có câu: không có thì ẩn hàng đầu, thông báo vẫn giữ. */
  listed: boolean;
  leading: ReactNode;
  trailing: ReactNode;
  /** Bộ lọc đúng như người dùng đang thấy, kể cả từ khóa vừa gõ. */
  filter: RandomFilter;
  /** Danh sách phải theo kịp bộ lọc vừa dùng (từ khóa còn đang chờ nhịp gõ). */
  onFilterUsed: () => void;
  chosen: ReadonlyMap<string, PickedQuestion>;
  onChosen: (next: Map<string, PickedQuestion>) => void;
  existing: ReadonlySet<string>;
  /** Số câu Bộ đề còn nhận được. */
  room: number;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [batch, setBatch] = useState<Batch | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) input.current?.select();
  }, [open]);

  const filterKey = JSON.stringify(filter);
  // Đổi bộ lọc thì lượt cũ hết "chọn lại" được; các câu đã tick vẫn giữ.
  if (batch && batch.filterKey !== filterKey) setBatch(null);

  const free = room - chosen.size;

  const pick = useMutation({
    mutationFn: ({ count, replace }: { count: number; replace: string[] }) => {
      const kept = removeBatch(chosen, replace);
      return pickRandomQuestions({ ...filter, count, excludeIds: [...existing, ...kept.keys()] });
    },
  });
  // Tick các câu vừa rút. Đặt ở lời gọi `mutate` (không ở `useMutation`) vì TanStack Query bỏ callback này khi thành phần đã gỡ
  // hoặc lượt đã `reset` (đóng hộp trong lúc chờ): lựa chọn đã bỏ thì không tick lại, khỏi cần cờ "còn gắn".
  const draw = (count: number, replace: string[]) =>
    pick.mutate(
      { count, replace },
      {
        onSuccess: ({ items }) => {
          const kept = removeBatch(chosen, replace);
          const next = addBatch(kept, items.map(pickedOf), room);
          onChosen(next);
          setBatch({
            filterKey,
            ids: items.map((item) => item.id).filter((id) => !kept.has(id) && next.has(id)),
            asked: count,
          });
          if (open) close();
        },
      },
    );

  function close() {
    setOpen(false);
    setInvalid(false);
    pick.reset();
    trigger.current?.focus();
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const count = parseCount(text, free);
    setInvalid(count === null);
    if (count === null || pick.isPending) return;
    onFilterUsed();
    draw(count, []);
  };

  const shown = batch && (batch.ids.length === 0 || batch.ids.some((id) => chosen.has(id)));
  const redoCount = batch ? Math.min(batch.asked, room - removeBatch(chosen, batch.ids).size) : 0;

  return (
    <div>
      {listed && (
        <div
          data-testid="picker-toolbar"
          className="flex flex-wrap items-center justify-between gap-x-1 sm:gap-x-2"
        >
          {leading}
          <Button
            ref={trigger}
            variant="ghost"
            className="mr-auto min-w-12 text-sm max-sm:px-0"
            aria-label={t('exam.picker.random.open')}
            title={t('exam.picker.random.open')}
            aria-expanded={open}
            disabled={free <= 0}
            onClick={() => (open ? close() : setOpen(true))}
          >
            <Shuffle aria-hidden className="size-5" />
            {/* Màn hẹp chỉ còn biểu tượng: thêm chữ thì phân trang xuống dòng và mất chỗ của danh sách. */}
            <span className="hidden sm:inline">{t('exam.picker.random.open')}</span>
          </Button>
          {trailing}
        </div>
      )}

      {listed && open && (
        <form
          noValidate
          onSubmit={submit}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            // Esc chỉ đóng dòng nhập, không đóng cả hộp.
            e.preventDefault();
            e.stopPropagation();
            close();
          }}
          className="flex flex-col gap-1 pb-1"
        >
          <div className="flex items-center gap-2">
            <label htmlFor="picker-random-count" className="shrink-0 text-sm font-medium">
              {t('exam.picker.random.count')}
            </label>
            <input
              ref={input}
              id="picker-random-count"
              size={4}
              className={`${fieldClass} max-w-24`}
              inputMode="numeric"
              autoComplete="off"
              maxLength={3}
              value={text}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? 'picker-random-error' : undefined}
              onChange={(e) => {
                setText(e.target.value);
                setInvalid(false);
              }}
            />
            <Button type="submit" loading={pick.isPending}>
              {t('exam.picker.random.submit')}
            </Button>
            <Button variant="ghost" aria-label={t('exam.picker.random.close')} onClick={close}>
              <X aria-hidden className="size-5" />
            </Button>
          </div>
          {invalid && (
            <p id="picker-random-error" className="text-sm text-danger">
              {t('exam.picker.random.invalid', { max: free })}
            </p>
          )}
        </form>
      )}

      {/* Vùng thông báo luôn có mặt để trình đọc màn hình đọc được khi nội dung xuất hiện. */}
      <div role="status" data-testid="picker-random-note">
        {shown && (
          <div className="flex flex-wrap items-center gap-x-2 text-sm">
            <span className="mr-1">
              {batch.ids.length === 0
                ? t('exam.picker.random.none')
                : batch.ids.length < batch.asked
                  ? t('exam.picker.random.short', { count: batch.ids.length })
                  : t('exam.picker.random.done', { count: batch.ids.length })}
            </span>
            {batch.ids.length > 0 && (
              <>
                <Button
                  variant="ghost"
                  className="text-sm"
                  loading={pick.isPending && !open}
                  disabled={redoCount < 1}
                  onClick={() => draw(redoCount, batch.ids)}
                >
                  {t('exam.picker.random.redo')}
                </Button>
                <Button
                  variant="ghost"
                  className="text-sm"
                  disabled={pick.isPending}
                  onClick={() => {
                    onChosen(removeBatch(chosen, batch.ids));
                    setBatch(null);
                    trigger.current?.focus();
                  }}
                >
                  {t('exam.picker.random.undo')}
                </Button>
              </>
            )}
          </div>
        )}
      </div>

      <ErrorMessage>{pick.isError && errorMessage(t, pick.error)}</ErrorMessage>
    </div>
  );
}
