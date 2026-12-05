import { describe, expect, it } from 'vitest';
import type { PickedQuestion } from './exam-draft';
import {
  addBatch,
  pageState,
  parseCount,
  removeBatch,
  reviewList,
  selectRange,
  tagTally,
  togglePage,
  toggleQuestion,
} from './question-selection';

const pick = (id: string): PickedQuestion => ({
  id,
  type: 'single_choice',
  preview: id,
  topicName: 'Giải thuật',
  tags: [],
  defaultPoints: 0.5,
  archived: false,
});
const page = (...ids: string[]) => ids.map(pick);
const idsOf = (chosen: ReadonlyMap<string, PickedQuestion>) => [...chosen.keys()];
const chosenOf = (...ids: string[]) => new Map(ids.map((id) => [id, pick(id)]));
const NONE = new Set<string>();

describe('toggleQuestion', () => {
  it('bật rồi tắt một câu, không đổi Map cũ', () => {
    const start = chosenOf('a');
    const on = toggleQuestion(start, pick('b'), 10);
    expect(idsOf(on)).toEqual(['a', 'b']);
    expect(idsOf(start)).toEqual(['a']);
    expect(idsOf(toggleQuestion(on, pick('a'), 10))).toEqual(['b']);
  });

  it('hết chỗ (room) thì không thêm câu mới nhưng vẫn bỏ chọn được', () => {
    const full = chosenOf('a', 'b');
    expect(idsOf(toggleQuestion(full, pick('c'), 2))).toEqual(['a', 'b']);
    expect(idsOf(toggleQuestion(full, pick('a'), 2))).toEqual(['b']);
  });
});

describe('selectRange: Shift + tick một dải liên tiếp', () => {
  const items = page('a', 'b', 'c', 'd', 'e');

  it('chọn dải từ câu mốc tới câu vừa bấm, theo chiều nào cũng được', () => {
    expect(idsOf(selectRange(items, 1, 3, true, new Map(), NONE, 10))).toEqual(['b', 'c', 'd']);
    expect(idsOf(selectRange(items, 3, 1, true, new Map(), NONE, 10))).toEqual(['b', 'c', 'd']);
  });

  it('bỏ chọn dải khi câu mốc đang bỏ chọn (select = false)', () => {
    const start = chosenOf('a', 'b', 'c', 'd', 'e');
    expect(idsOf(selectRange(items, 1, 3, false, start, NONE, 10))).toEqual(['a', 'e']);
  });

  it('bỏ qua câu đã có trong Bộ đề và giữ các câu đã chọn ở trang khác', () => {
    const start = chosenOf('z');
    const result = selectRange(items, 0, 4, true, start, new Set(['c']), 10);
    expect(idsOf(result)).toEqual(['z', 'a', 'b', 'd', 'e']);
  });

  it('dừng khi đủ chỗ, giữ thứ tự trong dải', () => {
    const result = selectRange(items, 0, 4, true, chosenOf('z'), NONE, 3);
    expect(idsOf(result)).toEqual(['z', 'a', 'b']);
  });

  it('dải kéo ngược mà hết chỗ thì cắt các câu xa mốc, giữ các câu gần mốc', () => {
    const result = selectRange(items, 4, 0, true, new Map(), NONE, 2);
    expect(idsOf(result)).toEqual(['d', 'e']); // giữ thứ tự danh sách
  });
});

describe('pageState / togglePage: chọn tất cả trên trang hiện tại', () => {
  const items = page('a', 'b', 'c', 'd');

  it('đếm chỉ các câu chọn được (không tính câu đã có trong Bộ đề)', () => {
    expect(pageState(items, new Map(), new Set(['d']))).toEqual({
      state: 'none',
      selectable: 3,
      chosen: 0,
    });
    expect(pageState(items, chosenOf('a'), new Set(['d']))).toEqual({
      state: 'some',
      selectable: 3,
      chosen: 1,
    });
    expect(pageState(items, chosenOf('a', 'b', 'c'), new Set(['d'])).state).toBe('all');
  });

  it('trang toàn câu đã có trong Bộ đề: không có gì để chọn', () => {
    expect(pageState(items, new Map(), new Set(['a', 'b', 'c', 'd']))).toEqual({
      state: 'none',
      selectable: 0,
      chosen: 0,
    });
  });

  it('chưa chọn hết thì chọn nốt cả trang, giữ câu của trang khác', () => {
    const result = togglePage(items, chosenOf('z', 'b'), new Set(['d']), 10);
    expect(idsOf(result).sort()).toEqual(['a', 'b', 'c', 'z']);
  });

  it('đã chọn hết trang thì bỏ chọn cả trang nhưng giữ trang khác', () => {
    const result = togglePage(items, chosenOf('z', 'a', 'b', 'c', 'd'), NONE, 10);
    expect(idsOf(result)).toEqual(['z']);
  });

  it('hết chỗ mà trang còn câu đã chọn thì bấm lại bỏ chọn được cả trang (không kẹt ở trạng thái một phần)', () => {
    const start = chosenOf('z', 'a');
    // Trang 4 câu, chỉ còn chỗ cho 2 câu: đã chọn z, a nên đầy; bấm là bỏ chọn phần của trang.
    const result = togglePage(items, start, NONE, 2);
    expect(idsOf(result)).toEqual(['z']);
  });

  it('chọn cả trang không vượt số chỗ còn lại', () => {
    const result = togglePage(items, chosenOf('z'), NONE, 3);
    expect(idsOf(result)).toEqual(['z', 'a', 'b']);
  });
});

describe('addBatch / removeBatch: một lượt Chọn ngẫu nhiên', () => {
  it('thêm cả lượt sau các câu đã tick, không trùng, không đổi Map cũ', () => {
    const start = chosenOf('a');
    const result = addBatch(start, page('b', 'a', 'c'), 10);
    expect(idsOf(result)).toEqual(['a', 'b', 'c']);
    expect(idsOf(start)).toEqual(['a']);
  });

  it('không vượt số chỗ còn lại', () => {
    expect(idsOf(addBatch(chosenOf('a'), page('b', 'c', 'd'), 3))).toEqual(['a', 'b', 'c']);
  });

  it('bỏ đúng lượt đó, giữ câu tick tay; câu của lượt đã bỏ tick tay thì bỏ qua', () => {
    const afterBatch = addBatch(chosenOf('tay'), page('b', 'c'), 10);
    const untickedOne = toggleQuestion(afterBatch, pick('b'), 10);
    expect(idsOf(removeBatch(untickedOne, ['b', 'c']))).toEqual(['tay']);
  });
});

describe('parseCount: ô "Số câu"', () => {
  it('nhận số nguyên từ 1 đến số chỗ còn lại', () => {
    expect(parseCount('1', 5)).toBe(1);
    expect(parseCount(' 5 ', 5)).toBe(5);
  });

  it.each(['', '0', '6', '-1', '1.5', '2e1', 'bốn'])('từ chối "%s" khi còn 5 chỗ', (text) => {
    expect(parseCount(text, 5)).toBeNull();
  });
});

describe('tagTally: bảng đếm tag của các câu đã chọn', () => {
  const tagged = (id: string, ...tags: string[]) => ({ ...pick(id), tags });

  it('gom theo Loại tag, mức độ xếp từ thấp tới cao, tag không loại ở nhóm cuối', () => {
    const items = [
      tagged('a', 'chương 2', 'thông hiểu', 'ôn thi'),
      tagged('b', 'chương 1', 'nhận biết'),
      tagged('c', 'chương 1', 'vận dụng cao', 'đệ quy'),
      tagged('d', 'chương 10', 'nhận biết', 'đệ quy'),
    ];
    expect(tagTally(items)).toEqual([
      {
        kind: 'chương',
        items: [
          { tag: 'chương 1', label: 'chương 1', count: 2 },
          { tag: 'chương 2', label: 'chương 2', count: 1 },
          { tag: 'chương 10', label: 'chương 10', count: 1 },
        ],
      },
      {
        kind: 'mức độ',
        items: [
          { tag: 'nhận biết', label: 'nhận biết', count: 2 },
          { tag: 'thông hiểu', label: 'thông hiểu', count: 1 },
          { tag: 'vận dụng cao', label: 'vận dụng cao', count: 1 },
        ],
      },
      {
        kind: null,
        items: [
          { tag: 'đệ quy', label: 'đệ quy', count: 2 },
          { tag: 'ôn thi', label: 'ôn thi', count: 1 },
        ],
      },
    ]);
  });

  it('tag dạng "loại: giá trị" chỉ hiện giá trị dưới tên loại, kể cả loại chỉ có một tag', () => {
    expect(tagTally([tagged('a', 'độ khó: dễ')])).toEqual([
      { kind: 'độ khó', items: [{ tag: 'độ khó: dễ', label: 'dễ', count: 1 }] },
    ]);
  });

  it('không câu nào, hay câu không gắn tag: bảng rỗng', () => {
    expect(tagTally([])).toEqual([]);
    expect(tagTally([tagged('a')])).toEqual([]);
  });
});

describe('reviewList: danh sách của màn câu đã chọn', () => {
  it('giữ thứ tự lúc mở màn, kể cả câu vừa bỏ tick', () => {
    expect(reviewList(page('a', 'b'), chosenOf('b')).map((item) => item.id)).toEqual(['a', 'b']);
  });

  it('câu được tick thêm sau khi mở màn (lượt ngẫu nhiên về muộn) nối vào cuối', () => {
    const result = reviewList(page('a'), chosenOf('c', 'a', 'b'));
    expect(result.map((item) => item.id)).toEqual(['a', 'c', 'b']);
  });
});
