import { compareTags, tagKind } from '@exam/shared';
import type { PickedQuestion } from './exam-draft';
import type { QuestionSummary } from './question-bank';

// Logic chọn Câu hỏi của hộp "Thêm câu hỏi vào Bộ đề" (thuần, có test). Các câu đã chọn giữ trong một Map theo id, chỉ lưu bản
// tóm tắt đủ để vẽ dòng trong Bộ đề (không giữ nội dung đầy đủ), nên 200 câu tối đa vẫn nhẹ. Hàm nào cũng trả Map mới.

/** Số câu còn thêm được là `room`; câu đã có trong Bộ đề (`existing`) không chọn lại. */
export function toggleQuestion(
  chosen: ReadonlyMap<string, PickedQuestion>,
  item: PickedQuestion,
  room: number,
): Map<string, PickedQuestion> {
  const next = new Map(chosen);
  if (next.has(item.id)) next.delete(item.id);
  else if (next.size < room) next.set(item.id, item);
  return next;
}

/**
 * Shift + tick: chọn (`select = true`) hay bỏ chọn cả dải từ câu mốc `from` tới câu vừa bấm `to` (chỉ số trong `items` của trang
 * hiện tại, theo chiều nào cũng được). Câu đã có trong Bộ đề bị bỏ qua; khi chọn thì dừng lúc đủ chỗ.
 */
export function selectRange(
  items: readonly PickedQuestion[],
  from: number,
  to: number,
  select: boolean,
  chosen: ReadonlyMap<string, PickedQuestion>,
  existing: ReadonlySet<string>,
  room: number,
): Map<string, PickedQuestion> {
  const next = new Map(chosen);
  if (items.length === 0) return next;
  const [start, end] = from <= to ? [from, to] : [to, from];
  const span = items.slice(start, end + 1).filter((item) => !existing.has(item.id));
  if (!select) {
    for (const item of span) next.delete(item.id);
    return next;
  }
  // Còn chỗ cho bao nhiêu câu thì lấy từ câu mốc ra xa (kéo xuôi hay ngược đều vậy), nhưng thêm vào Map theo thứ tự trong danh sách.
  const fresh = (from > to ? [...span].reverse() : span).filter((item) => !next.has(item.id));
  const take = new Set(fresh.slice(0, Math.max(0, room - next.size)).map((item) => item.id));
  for (const item of span) if (take.has(item.id)) next.set(item.id, item);
  return next;
}

export interface PageSelection {
  /** `none`: chưa chọn câu nào của trang; `some`: chọn một phần; `all`: đã chọn hết các câu chọn được. */
  state: 'none' | 'some' | 'all';
  /** Số câu của trang còn chọn được (không tính câu đã có trong Bộ đề). */
  selectable: number;
  chosen: number;
}

export function pageState(
  items: readonly PickedQuestion[],
  chosen: ReadonlyMap<string, PickedQuestion>,
  existing: ReadonlySet<string>,
): PageSelection {
  const selectable = items.filter((item) => !existing.has(item.id));
  const picked = selectable.filter((item) => chosen.has(item.id)).length;
  const state = picked === 0 ? 'none' : picked === selectable.length ? 'all' : 'some';
  return { state, selectable: selectable.length, chosen: picked };
}

/** Ô "chọn tất cả trên trang": chưa chọn hết thì chọn nốt cả trang (trong giới hạn chỗ), đã chọn hết thì bỏ chọn cả trang. */
export function togglePage(
  items: readonly PickedQuestion[],
  chosen: ReadonlyMap<string, PickedQuestion>,
  existing: ReadonlySet<string>,
  room: number,
): Map<string, PickedQuestion> {
  const { state, chosen: onPage } = pageState(items, chosen, existing);
  // Hết chỗ mà trang còn câu đã chọn: không thể chọn thêm nên bấm là bỏ chọn phần của trang (không kẹt ở "một phần").
  const unselect = state === 'all' || (chosen.size >= room && onPage > 0);
  return selectRange(items, 0, items.length - 1, !unselect, chosen, existing, room);
}

/** Bản tóm tắt từ api thành câu để tick: chỉ phần cần để vẽ dòng trong Bộ đề. */
export const pickedOf = (item: QuestionSummary & { revealedGames?: number }): PickedQuestion => ({
  id: item.id,
  type: item.type,
  preview: item.preview,
  topicName: item.topicName,
  tags: item.tags,
  defaultPoints: item.defaultPoints,
  archived: false,
  revealedGames: item.revealedGames,
});

/** Tick thêm cả một lượt Chọn ngẫu nhiên, trong giới hạn chỗ. */
export function addBatch(
  chosen: ReadonlyMap<string, PickedQuestion>,
  items: readonly PickedQuestion[],
  room: number,
): Map<string, PickedQuestion> {
  const next = new Map(chosen);
  for (const item of items) {
    if (next.size >= room) break;
    if (!next.has(item.id)) next.set(item.id, item);
  }
  return next;
}

/** Bỏ tick các câu của một lượt (**Bỏ**, và bước đầu của **Chọn lại**); câu tick tay giữ nguyên. */
export function removeBatch(
  chosen: ReadonlyMap<string, PickedQuestion>,
  ids: readonly string[],
): Map<string, PickedQuestion> {
  const next = new Map(chosen);
  for (const id of ids) next.delete(id);
  return next;
}

/** Ô "Số câu": số nguyên từ 1 đến `max`, sai thì `null`. */
export function parseCount(text: string, max: number): number | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value >= 1 && value <= max ? value : null;
}

export interface TagTallyGroup {
  /** Loại tag; `null` là nhóm tag không thuộc loại nào. */
  kind: string | null;
  /** `label`: chữ hiện dưới tên loại (tag `loại: giá trị` chỉ còn giá trị). */
  items: { tag: string; label: string; count: number }[];
}

const kindCollator = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });

/**
 * Đếm tag của các câu đang chọn, gom theo Loại tag để đối chiếu với ma trận của Người ra đề: các loại theo tên, tag trong
 * loại theo thứ tự tự nhiên (mức độ từ thấp tới cao), tag không loại ở cuối, nhiều câu đứng trước.
 */
export function tagTally(items: Iterable<PickedQuestion>): TagTallyGroup[] {
  const counts = new Map<string, number>();
  for (const item of items)
    for (const tag of item.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);

  const groups = new Map<string | null, TagTallyGroup['items']>();
  for (const [tag, count] of counts) {
    const kind = tagKind(tag);
    const colon = tag.indexOf(':');
    const label = kind !== null && colon >= 0 ? tag.slice(colon + 1).trim() : tag;
    groups.set(kind, [...(groups.get(kind) ?? []), { tag, label, count }]);
  }

  return [...groups]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : kindCollator.compare(a, b)))
    .map(([kind, list]) => ({
      kind,
      items: list.sort(
        (a, b) => (kind === null ? b.count - a.count : 0) || compareTags(a.tag, b.tag),
      ),
    }));
}

/**
 * Các dòng của màn câu đã chọn: câu đã chọn lúc mở màn (giữ cả câu vừa bỏ tick), rồi tới câu được tick thêm sau đó, ví dụ
 * một lượt Chọn ngẫu nhiên về muộn.
 */
export function reviewList(
  opened: readonly PickedQuestion[],
  chosen: ReadonlyMap<string, PickedQuestion>,
): PickedQuestion[] {
  const known = new Set(opened.map((item) => item.id));
  return [...opened, ...[...chosen.values()].filter((item) => !known.has(item.id))];
}
