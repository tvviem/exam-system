import { plainTextOf, textDoc } from '@exam/shared';
import { describe, expect, it } from 'vitest';
import type { ContentSnapshot } from '../../common/exam-content';
import { fullStemOf, gameQuestionOf, roundsOf } from './game-question';

const snap = (
  type: ContentSnapshot['type'],
  payload: Record<string, unknown>,
): ContentSnapshot => ({
  questionId: 'q1',
  type,
  stem: textDoc('Phần dẫn'),
  payload,
  illustrations: [],
});

const single = snap('single_choice', {
  options: [
    { id: 'a', content: textDoc('A') },
    { id: 'b', content: textDoc('B') },
  ],
  key: ['b'],
});
const chum = snap('true_false_cluster', {
  statements: [
    { id: 's1', content: textDoc('Một'), key: true },
    { id: 's2', content: textDoc('Hai'), key: false },
    { id: 's3', content: textDoc('Ba'), key: true },
  ],
});

describe('roundsOf: các Vòng một câu của Bộ đề sinh ra', () => {
  it('Câu chọn một là một Vòng, không có Mệnh đề', () => {
    expect(roundsOf('i1', single)).toEqual([{ itemId: 'i1' }]);
  });

  it('Câu chùm là một Vòng mỗi Mệnh đề, theo thứ tự', () => {
    expect(roundsOf('i2', chum)).toEqual([
      { itemId: 'i2', statement: 0 },
      { itemId: 'i2', statement: 1 },
      { itemId: 'i2', statement: 2 },
    ]);
  });

  it('Câu chọn nhiều và tự luận không chơi được', () => {
    expect(roundsOf('i3', snap('multiple_choice', {}))).toEqual([]);
    expect(roundsOf('i4', snap('essay', {}))).toEqual([]);
  });
});

describe('gameQuestionOf: nội dung một Vòng', () => {
  it('Câu chọn một: Phương án và khóa của câu, không có Mệnh đề', () => {
    const q = gameQuestionOf(single, null);
    expect(q.options.map((o) => o.id)).toEqual(['a', 'b']);
    expect(q.key).toBe('b');
    expect(q.statement).toBeNull();
  });

  it('Câu chùm: Phần dẫn chung, đúng một Mệnh đề, hai đảo true/false, khóa theo Mệnh đề', () => {
    const second = gameQuestionOf(chum, 1);
    expect(second.options.map((o) => o.id)).toEqual(['true', 'false']);
    expect(second.key).toBe('false');
    expect(second.statement).toEqual({ index: 1, content: textDoc('Hai') });
    expect(second.stem).toEqual(textDoc('Phần dẫn'));
    expect(gameQuestionOf(chum, 2).key).toBe('true');
  });

  it('Mệnh đề không tồn tại, hoặc Câu chùm thiếu số Mệnh đề, là không tìm thấy', () => {
    expect(() => gameQuestionOf(chum, 3)).toThrow();
    expect(() => gameQuestionOf(chum, null)).toThrow();
    expect(() => gameQuestionOf(single, 0)).toThrow();
  });
});

describe('fullStemOf: đề bài đầy đủ cho tổng kết và Excel', () => {
  it('Câu chọn một giữ nguyên đề bài', () => {
    expect(fullStemOf(gameQuestionOf(single, null))).toEqual(textDoc('Phần dẫn'));
  });

  it('Câu chùm: Phần dẫn, rồi "Mệnh đề b:" và nội dung Mệnh đề của Vòng', () => {
    const text = plainTextOf(fullStemOf(gameQuestionOf(chum, 1)));
    expect(text).toContain('Phần dẫn');
    expect(text).toContain('Mệnh đề b:');
    expect(text).toContain('Hai');
    expect(text).not.toContain('Ba');
  });
});
