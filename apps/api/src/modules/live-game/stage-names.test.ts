import { describe, expect, it } from 'vitest';
import { stageNames } from './stage-names';

// Q587, Q617: Màn chiếu hiện tên gọi (từ cuối họ tên); trùng thì thêm chữ đầu của từ đứng trước tên.
describe('stageNames', () => {
  it('lấy từ cuối của họ tên', () => {
    expect(stageNames(['Nguyễn Văn An', 'Trần Thị Bình', 'Lê Cường'])).toEqual([
      'An',
      'Bình',
      'Cường',
    ]);
  });

  it('một từ thì giữ nguyên; thừa khoảng trắng thì bỏ', () => {
    expect(stageNames(['  Phương ', 'Lê  Văn   Tâm'])).toEqual(['Phương', 'Tâm']);
  });

  it('trùng tên gọi thì thêm chữ đầu của tên đệm, hoặc của họ khi không có tên đệm', () => {
    expect(stageNames(['Nguyễn Văn An', 'Trần Thị An', 'Lê Hoa'])).toEqual([
      'V. An',
      'T. An',
      'Hoa',
    ]);
    expect(stageNames(['Trần An', 'Lê An'])).toEqual(['T. An', 'L. An']);
  });

  it('vẫn trùng sau khi thêm chữ đầu thì đánh số theo thứ tự', () => {
    expect(stageNames(['Nguyễn Văn An', 'Phạm Văn An', 'Lê Văn An'])).toEqual([
      'V. An',
      'V. An (2)',
      'V. An (3)',
    ]);
  });

  it('không phân biệt hoa thường khi so trùng, nhưng giữ dấu', () => {
    expect(stageNames(['Nguyễn Văn an', 'Trần Thị An'])).toEqual(['V. an', 'T. An']);
    expect(stageNames(['Nguyễn Văn Ân', 'Trần Thị An'])).toEqual(['Ân', 'An']);
  });
});
