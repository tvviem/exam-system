import { EXAM_MAX_ITEMS, QUESTION_TYPES, type TagMatch } from '@exam/shared';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, SlidersHorizontal } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../errors';
import type { PickedQuestion } from '../exam-draft';
import { questionsQuery, questionTagsQuery, topicsQuery } from '../question-bank';
import {
  pageState,
  pickedOf,
  reviewList,
  selectRange,
  togglePage,
  toggleQuestion,
} from '../question-selection';
import { useMediaQuery, WIDE_SCREEN } from '../use-media-query';
import { Button, Dialog, ErrorMessage, fieldClass, SearchField, SelectField } from '.';
import { EmptyState, FilterChip, ListSkeleton, Pagination } from './admin';
import { ChosenReview } from './question-chosen-review';
import { QuestionDetailDialog } from './question-detail-dialog';
import { PickerRow } from './question-picker-row';
import { QuestionRandomPick } from './question-random-pick';
import { TagFilter, TagFilterSummary } from './tag-filter';
import { TopicCombobox } from './topic-combobox';

const NARROW_CHIPS = 4;

/**
 * Chọn Câu hỏi từ ngân hàng để thêm vào một Phần của Bộ đề (Q186): dùng cùng bộ lọc với danh sách Câu hỏi, tick nhiều
 * (giữ lựa chọn qua các trang), câu đã có trong Bộ đề hiện "Đã có" và không tick được. Luôn nói rõ đang thêm vào Phần nào
 * (đổi Phần được ngay trong hộp, lựa chọn giữ nguyên); nút chính luôn ngắn dù tên Phần dài.
 *
 * Bố cục (docs/plan/hop-chon-cau-thiet-ke.md mục 2): đầu và chân đứng yên; màn rộng có cột lọc bên trái và danh sách bên
 * phải; màn hẹp toàn màn hình, bộ lọc là một màn riêng trong cùng hộp.
 */
export function QuestionPicker({
  open,
  sections,
  sectionKey,
  onSectionChange,
  existing,
  onClose,
  onAdd,
}: {
  open: boolean;
  /** Các Phần của Bộ đề, theo thứ tự, kèm số câu hiện có. */
  sections: { key: string; name: string; count: number }[];
  /** Phần đang được thêm câu vào. */
  sectionKey: string | null;
  onSectionChange: (key: string) => void;
  /** Id các câu đã có trong Bộ đề. */
  existing: ReadonlySet<string>;
  onClose: () => void;
  onAdd: (picked: PickedQuestion[]) => void;
}) {
  const { t } = useTranslation();
  const sectionName = sections.find((s) => s.key === sectionKey)?.name ?? '';
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [topicId, setTopicId] = useState('');
  const [type, setType] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagMatch, setTagMatch] = useState<TagMatch>('all');
  const [page, setPage] = useState(1);
  const [chosen, setChosen] = useState<Map<string, PickedQuestion>>(new Map());
  // Câu đang xem ở "Chi tiết câu hỏi" (mở từ nút Xem của dòng); đóng hộp chính thì đóng luôn.
  const [detailId, setDetailId] = useState<string | null>(null);
  // Màn hẹp: đang ở màn "Bộ lọc" thay cho danh sách. Màn rộng luôn thấy cả hai.
  const [filtering, setFiltering] = useState(false);
  const wide = useMediaQuery(WIDE_SCREEN);
  const listRef = useRef<HTMLDivElement>(null);
  // Câu vừa tick gần nhất: mốc của Shift + tick. Giữ theo id nên đổi trang hay bộ lọc mà mốc không còn trên trang thì bỏ qua.
  const anchor = useRef<{ id: string; selected: boolean } | null>(null);
  const selectAllRef = useRef<HTMLInputElement>(null);
  // Màn "câu đã chọn": `null` là đang ở danh sách; ngược lại là các câu đã chọn lúc mở màn. Danh sách chỉ bị ẩn nên bộ lọc,
  // trang và lượt Chọn ngẫu nhiên vừa rồi còn nguyên khi trở về.
  const [review, setReview] = useState<PickedQuestion[] | null>(null);
  const reviewTrigger = useRef<HTMLButtonElement>(null);
  // Chỗ đang cuộn của danh sách trước khi mở màn; `null` khi không phải đường "trở về".
  const leftAt = useRef<number | null>(null);
  const returning = useRef(false);

  // Đổi trang hay bộ lọc: danh sách khác nên câu mốc của Shift + tick không còn nghĩa, và xem lại từ đầu danh sách.
  // biome-ignore lint/correctness/useExhaustiveDependencies: chỉ để đặt lại khi các giá trị này đổi
  useEffect(() => {
    anchor.current = null;
    listRef.current?.scrollTo(0, 0);
  }, [page, q, topicId, type, tags, tagMatch]);

  // Chờ gõ xong một nhịp rồi mới hỏi api. Chỉ đặt lại trang khi từ khóa thật sự đổi: nếu không, bộ đếm chạy ngay từ lúc màn
  // Bộ đề được dựng và kéo người dùng về trang 1 giữa chừng khi họ vừa sang trang 2.
  useEffect(() => {
    const next = text.trim();
    if (next === q) return;
    const timer = setTimeout(() => {
      setQ(next);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [text, q]);

  const applySearch = () => {
    if (text.trim() === q) return;
    setQ(text.trim());
    setPage(1);
  };

  const topics = useQuery({ ...topicsQuery(), enabled: open });
  const list = useQuery({
    ...questionsQuery({
      q: q || undefined,
      topicId: topicId || undefined,
      tag: tags.length > 0 ? tags : undefined,
      tagMatch: tags.length > 1 && tagMatch === 'any' ? 'any' : undefined,
      type: (type || undefined) as (typeof QUESTION_TYPES)[number] | undefined,
      page,
    }),
    enabled: open,
  });

  const tagCounts = useQuery({
    ...questionTagsQuery({ topicId: topicId || undefined }),
    enabled: open,
  });

  const room = EXAM_MAX_ITEMS - existing.size;
  // Bản tóm tắt gọn của các câu trên trang hiện tại: chỉ phần cần để vẽ dòng trong Bộ đề, không giữ nội dung đầy đủ.
  const items = useMemo<PickedQuestion[]>(
    () => (list.data?.items ?? []).map(pickedOf),
    [list.data],
  );
  const onPage = pageState(items, chosen, existing);

  // Ô "chọn tất cả" ở trạng thái một phần khi mới chọn vài câu của trang.
  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = onPage.state === 'some';
  }, [onPage.state]);

  // Tick một câu; giữ Shift thì chọn (hay bỏ chọn) cả dải từ câu tick trước đó tới câu này.
  const pick = (index: number, shift: boolean) => {
    const item = items[index];
    if (!item) return;
    const selected = !chosen.has(item.id);
    const from = shift && anchor.current ? items.findIndex((i) => i.id === anchor.current?.id) : -1;
    setChosen((prev) =>
      from >= 0
        ? selectRange(
            items,
            from,
            index,
            anchor.current?.selected ?? selected,
            prev,
            existing,
            room,
          )
        : toggleQuestion(prev, item, room),
    );
    // Câu vừa bấm thành mốc mới; dải tiếp theo cùng hướng (chọn hay bỏ chọn) với lần tick làm mốc.
    anchor.current = {
      id: item.id,
      selected: shift && from >= 0 ? (anchor.current?.selected ?? selected) : selected,
    };
  };

  const openReview = () => {
    leftAt.current = listRef.current?.scrollTop ?? 0;
    anchor.current = null;
    setReview([...chosen.values()]);
  };
  const closeReview = () => {
    returning.current = true;
    setReview(null);
  };
  useLayoutEffect(() => {
    if (review !== null || !returning.current) return;
    returning.current = false;
    // Phần tử bị ẩn mất chỗ cuộn: trả lại, rồi đưa focus về nút đã mở màn.
    if (listRef.current) listRef.current.scrollTop = leftAt.current ?? 0;
    reviewTrigger.current?.focus();
  }, [review]);

  const clear = () => {
    setChosen(new Map());
    anchor.current = null;
  };
  const close = () => {
    clear();
    setDetailId(null);
    setFiltering(false);
    setReview(null);
    onClose();
  };
  // Chọn hay bỏ chọn một câu từ hộp chi tiết, cùng cách với tick ở danh sách (và làm mốc cho Shift + tick).
  const toggleFromDetail = (item: PickedQuestion) => {
    const selected = !chosen.has(item.id);
    setChosen((prev) => toggleQuestion(prev, item, room));
    anchor.current = { id: item.id, selected };
  };
  // Chi tiết câu hỏi duyệt ‹ › trong đúng danh sách đang xem: trang hiện tại hay các câu đã chọn.
  const reviewed = review && reviewList(review, chosen);
  const viewed = reviewed ?? items;
  const detailItem = viewed.find((item) => item.id === detailId) ?? null;
  const add = () => {
    onAdd([...chosen.values()]);
    clear();
    setFiltering(false);
    setReview(null);
  };

  // Đổi một bộ lọc thì về trang đầu, và về danh sách để thấy kết quả (màn rộng vẫn thấy cột lọc khi xem câu đã chọn).
  const filter = (set: (value: string) => void) => (value: string) => {
    set(value);
    setPage(1);
    setReview(null);
  };
  const pickTopic = filter(setTopicId);
  const pickType = filter(setType);
  const pickTags = (next: string[], match: TagMatch) => {
    setTags(next);
    setTagMatch(match);
    setPage(1);
    setReview(null);
  };
  const topicName = topics.data?.find((topic) => topic.id === topicId)?.name;
  const chips = [
    topicId && { key: 'topic', label: topicName ?? '', clear: () => pickTopic('') },
    type && {
      key: 'type',
      label: t(`questionType.${type as (typeof QUESTION_TYPES)[number]}`),
      clear: () => pickType(''),
    },
    ...tags.map((tag) => ({
      key: `tag ${tag}`,
      label: tag,
      clear: () => {
        setTags((prev) => prev.filter((other) => other !== tag));
        setPage(1);
      },
    })),
  ].filter((chip) => !!chip);
  // Màn hẹp chỉ hiện vài nhãn để chừa chỗ cho danh sách; phần còn lại xem ở màn Bộ lọc.
  const shownChips = wide ? chips : chips.slice(0, NARROW_CHIPS);
  const resetFilters = () => {
    pickTopic('');
    pickType('');
    pickTags([], 'all');
  };

  const sectionSelect = sections.length > 1 && (
    <select
      id="picker-section"
      className={`${fieldClass} min-w-0 lg:w-72`}
      value={sectionKey ?? ''}
      title={sectionName}
      onChange={(e) => onSectionChange(e.target.value)}
    >
      {sections.map((s) => (
        <option key={s.key} value={s.key}>
          {t('exam.picker.sectionOption', { name: s.name, count: s.count })}
        </option>
      ))}
    </select>
  );
  const destination = (
    <p
      className="min-w-0 text-sm text-fg-muted"
      data-testid="picker-destination"
      title={sectionName}
    >
      {t('exam.picker.willAdd')}{' '}
      <span className="font-medium text-fg wrap-anywhere">{sectionName}</span>
    </p>
  );

  return (
    <>
      <Dialog
        open={open}
        onClose={close}
        onEscape={review ? closeReview : filtering && !wide ? () => setFiltering(false) : undefined}
        title={t('exam.picker.title')}
        size="screen"
        headerExtra={
          wide &&
          sectionSelect && (
            <div className="flex items-center gap-2">
              <label htmlFor="picker-section" className="shrink-0 text-sm text-fg-muted">
                {t('exam.picker.into')}
              </label>
              {sectionSelect}
            </div>
          )
        }
      >
        <div className="flex min-h-0 flex-1">
          <div
            data-testid="picker-filters"
            className={`${filtering ? 'flex' : 'hidden'} w-full flex-col gap-4 overflow-y-auto p-4 lg:flex lg:w-75 lg:shrink-0 lg:border-r lg:border-border lg:bg-surface`}
          >
            <Button className="self-start lg:hidden" onClick={() => setFiltering(false)}>
              <ChevronLeft aria-hidden className="size-5" />
              {t('exam.picker.backToList')}
            </Button>
            <TopicCombobox
              label={t('exam.picker.topic')}
              allLabel={t('exam.picker.allTopics')}
              topics={topics.data ?? []}
              value={topicId}
              onChange={pickTopic}
            />
            <SelectField
              id="picker-type"
              label={t('exam.picker.type')}
              value={type}
              onChange={(e) => pickType(e.target.value)}
            >
              <option value="">{t('exam.picker.allTypes')}</option>
              {QUESTION_TYPES.map((value) => (
                <option key={value} value={value}>
                  {t(`questionType.${value}`)}
                </option>
              ))}
            </SelectField>
            <TagFilter
              counts={tagCounts.data}
              selected={tags}
              match={tagMatch}
              onChange={pickTags}
            />
          </div>

          <div
            className={`${review ? 'hidden' : filtering ? 'hidden lg:flex' : 'flex'} min-w-0 flex-1 flex-col gap-2 px-4 pt-3 lg:px-5`}
          >
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <SearchField
                  id="picker-search"
                  label={t('exam.picker.search')}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={200}
                />
              </div>
              <Button className="shrink-0 lg:hidden" onClick={() => setFiltering(true)}>
                <SlidersHorizontal aria-hidden className="size-5" />
                {chips.length > 0
                  ? t('exam.picker.filtersActive', { count: chips.length })
                  : t('exam.picker.filters')}
              </Button>
            </div>

            {chips.length > 0 && (
              <ul aria-label={t('exam.picker.activeFilters')} className="flex flex-wrap gap-2">
                {shownChips.map((chip) => (
                  <li key={chip.key} className="min-w-0 wrap-anywhere">
                    <FilterChip label={chip.label} onClear={chip.clear} />
                  </li>
                ))}
                {chips.length > shownChips.length && (
                  <li>
                    <Button variant="ghost" onClick={() => setFiltering(true)}>
                      {t('exam.picker.moreFilters', { count: chips.length - shownChips.length })}
                    </Button>
                  </li>
                )}
              </ul>
            )}

            <TagFilterSummary tags={tags} match={tagMatch} />

            {room <= 0 && <p className="text-sm text-warning">{t('exam.picker.full')}</p>}
            {chosen.size >= room && room > 0 && (
              <p className="text-sm text-warning">{t('exam.picker.tooMany', { count: room })}</p>
            )}
            <ErrorMessage>{list.isError && errorMessage(t, list.error)}</ErrorMessage>

            {/* Chọn nhanh cả trang, Chọn ngẫu nhiên và lật trang, một dòng trên đầu danh sách */}
            <QuestionRandomPick
              listed={items.length > 0}
              filter={{
                q: text.trim() || undefined,
                topicId: topicId || undefined,
                type: (type || undefined) as (typeof QUESTION_TYPES)[number] | undefined,
                tags: tags.length > 0 ? tags : undefined,
                tagMatch: tags.length > 1 && tagMatch === 'any' ? 'any' : undefined,
              }}
              onFilterUsed={applySearch}
              chosen={chosen}
              onChosen={setChosen}
              existing={existing}
              room={room}
              leading={
                <label className="flex min-h-12 cursor-pointer select-none items-center gap-2 sm:gap-3 lg:pl-2 pointer-fine:min-h-9">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    className="size-5 shrink-0"
                    aria-label={t('exam.picker.selectPage', { count: onPage.selectable })}
                    checked={onPage.state === 'all'}
                    disabled={
                      onPage.selectable === 0 || (onPage.state === 'none' && room <= chosen.size)
                    }
                    onChange={() => {
                      anchor.current = null;
                      setChosen((prev) => togglePage(items, prev, existing, room));
                    }}
                  />
                  <span className="text-sm font-medium">
                    <span className="sm:hidden">
                      {t('exam.picker.selectPageShort', { count: onPage.selectable })}
                    </span>
                    <span className="hidden sm:inline">
                      {t('exam.picker.selectPage', { count: onPage.selectable })}
                    </span>
                  </span>
                </label>
              }
              trailing={
                list.data && (
                  <Pagination
                    compact
                    page={list.data.page}
                    pageSize={list.data.pageSize}
                    total={list.data.total}
                    totalCapped={list.data.totalCapped}
                    onPage={setPage}
                  />
                )
              }
            />

            <div
              ref={listRef}
              data-testid="picker-list"
              className="min-h-0 flex-1 overflow-y-auto pb-2"
            >
              {list.isPending ? (
                <ListSkeleton rows={4} />
              ) : list.data && list.data.items.length === 0 ? (
                <EmptyState>{t('exam.picker.none')}</EmptyState>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {(list.data?.items ?? []).map((item, index) => {
                    const checked = chosen.has(item.id);
                    return (
                      <PickerRow
                        key={item.id}
                        item={item}
                        already={existing.has(item.id)}
                        checked={checked}
                        disabled={!checked && chosen.size >= room}
                        // Đã lọc một Chủ đề thì không nhắc lại tên ở từng dòng.
                        showTopic={!topicId}
                        onPick={(shift) => pick(index, shift)}
                        onView={() => setDetailId(item.id)}
                      />
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {reviewed && (
            <ChosenReview
              items={reviewed}
              chosen={chosen}
              room={room}
              onToggle={(item) => setChosen((prev) => toggleQuestion(prev, item, room))}
              onView={setDetailId}
              onBack={closeReview}
            />
          )}
        </div>

        {filtering && (
          <div className="flex shrink-0 gap-2 border-t border-border px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
            <Button disabled={chips.length === 0} onClick={resetFilters}>
              {t('exam.picker.resetFilters')}
            </Button>
            <Button variant="primary" className="flex-1" onClick={() => setFiltering(false)}>
              {!list.data
                ? t('exam.picker.showList')
                : list.data.totalCapped
                  ? t('exam.picker.showCapped', { cap: list.data.total.toLocaleString('vi-VN') })
                  : t('exam.picker.showCount', { count: list.data.total })}
            </Button>
          </div>
        )}

        <div
          data-testid="picker-footer"
          className={`${filtering ? 'hidden lg:flex' : 'flex'} shrink-0 flex-col gap-2 border-t border-border px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:px-5`}
        >
          {!wide && sectionSelect && (
            <div className="flex items-center gap-2" data-testid="picker-destination">
              <label htmlFor="picker-section" className="shrink-0 text-sm text-fg-muted">
                {t('exam.picker.into')}
              </label>
              {sectionSelect}
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 flex-col">
              <div className="flex flex-wrap items-center gap-x-1 text-sm sm:gap-x-3">
                <span className="font-medium" aria-live="polite">
                  {chosen.size > 0 ? (
                    // Nút trông như chữ: đệm hẹp hơn <Button> để chân hộp trên điện thoại vẫn đủ chỗ trên một hàng.
                    <button
                      type="button"
                      ref={reviewTrigger}
                      className="inline-flex min-h-12 cursor-pointer items-center rounded-lg font-semibold text-primary underline underline-offset-4 hover:bg-primary-soft sm:px-1 pointer-fine:min-h-9"
                      title={t('exam.picker.review.open')}
                      aria-expanded={review !== null}
                      onClick={review ? closeReview : openReview}
                    >
                      {t('exam.picker.chosen', { count: chosen.size })}
                    </button>
                  ) : (
                    t('exam.picker.chosen', { count: chosen.size })
                  )}
                </span>
                {chosen.size > 0 && (
                  <Button
                    variant="ghost"
                    className="max-sm:px-1 max-sm:text-sm"
                    aria-label={t('exam.picker.clear')}
                    onClick={clear}
                  >
                    {/* Màn hẹp: chữ ngắn để chung một hàng với số câu, chân hộp không lấn danh sách. */}
                    <span className="sm:hidden">{t('exam.picker.clearShort')}</span>
                    <span className="hidden sm:inline">{t('exam.picker.clear')}</span>
                  </Button>
                )}
              </div>
              {(wide || !sectionSelect) && destination}
              <p className="hidden text-xs text-fg-muted lg:block">
                {t('exam.picker.keepHint')} {t('exam.picker.shiftHint')}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              {/* Màn hẹp đã có nút đóng ở đầu hộp: nhường chỗ cho số câu và nút Thêm. */}
              {wide && <Button onClick={close}>{t('common.cancel')}</Button>}
              <Button
                variant="primary"
                className="max-sm:px-3"
                disabled={chosen.size === 0}
                aria-label={
                  chosen.size === 0
                    ? undefined
                    : t('exam.picker.add', { count: chosen.size, section: sectionName })
                }
                onClick={add}
              >
                {chosen.size === 0
                  ? t('exam.picker.addNone')
                  : t('exam.picker.addShort', { count: chosen.size })}
              </Button>
            </div>
          </div>
        </div>
      </Dialog>
      <QuestionDetailDialog
        question={open ? detailItem : null}
        ids={viewed.map((item) => item.id)}
        chosen={detailItem ? chosen.has(detailItem.id) : false}
        already={detailItem ? existing.has(detailItem.id) : false}
        canChoose={chosen.size < room}
        onToggle={() => detailItem && toggleFromDetail(detailItem)}
        onNavigate={setDetailId}
        onClose={() => setDetailId(null)}
      />
    </>
  );
}
