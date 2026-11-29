import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToString } from './katex.js';

declare const console: { warn(...args: unknown[]): void };

// Công thức dùng chung cho web (hiển thị) và server (kiểm khi lưu, xuất Word): chữ tiếng Việt phải giữ nguyên từng chữ.

const bases = ['a', 'ă', 'â', 'e', 'ê', 'i', 'o', 'ô', 'ơ', 'u', 'ư', 'y'];
// huyền, hỏi, ngã, sắc, nặng
const tones = ['', '\u0300', '\u0309', '\u0303', '\u0301', '\u0323'];
const lower = [...bases.flatMap((b) => tones.map((t) => (b + t).normalize('NFC'))), 'đ'];
const LETTERS = [...new Set([...lower, ...lower.map((c) => c.toUpperCase())])].filter(
  (c) => (c.codePointAt(0) ?? 0) > 127,
);

const html = (latex: string) =>
  renderToString(latex, { output: 'html', strict: 'ignore', throwOnError: true });
/** Chữ người đọc thấy: bỏ thẻ, bỏ khoảng trắng rộng bằng không. */
const shown = (latex: string) =>
  html(latex)
    .replace(/<[^>]+>/g, '')
    .replace(/\u200b/g, '')
    .replace(/\u00a0/g, ' ');

afterEach(() => vi.restoreAllMocks());

describe('chữ tiếng Việt trong công thức', () => {
  it('giữ nguyên cả 134 chữ cái có dấu trong \\text, không tách thành chữ trơn cộng dấu', () => {
    expect(LETTERS).toHaveLength(134);
    const broken = LETTERS.filter(
      (c) => shown(`\\text{${c}}`) !== c || html(`\\text{${c}}`).includes('accent'),
    );
    expect(broken).toEqual([]);
  });

  it('chừa đủ chỗ cho dấu phía trên và dấu nặng phía dưới, không cảnh báo thiếu số đo', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    /** Chiều cao phía trên và phía dưới đường chân chữ mà KaTeX chừa cho công thức, đơn vị em. */
    const box = (latex: string) => {
      const strut = renderToString(latex, { output: 'html' }).match(
        /katex-strut" style="height:([\d.]+)em;(?:vertical-align:-([\d.]+)em;)?/,
      );
      return { total: Number(strut?.[1] ?? 0), below: Number(strut?.[2] ?? 0) };
    };
    const above = (latex: string) => box(latex).total - box(latex).below;
    for (const c of LETTERS) renderToString(`\\text{${c}} ${c}`, { strict: 'ignore' });
    expect(warn).not.toHaveBeenCalled();
    // Một dấu trên chữ thường; hai dấu chồng cao hơn; chữ hoa cao hơn chữ thường
    expect(above('\\text{ả}')).toBeGreaterThanOrEqual(0.75);
    expect(above('\\text{ổ}')).toBeGreaterThanOrEqual(0.88);
    expect(above('\\text{Ấ}')).toBeGreaterThanOrEqual(1.05);
    // Dấu nặng nằm dưới đường chân chữ
    expect(box('\\text{ậ}').below).toBeGreaterThanOrEqual(0.2);
    expect(box('\\text{Ự}').below).toBeGreaterThanOrEqual(0.2);
    expect(box('\\text{á}').below).toBe(0);
  });

  it('chữ dán vào ở dạng dấu rời (NFD) vẫn hiện thành chữ liền', () => {
    const phrase = 'tổng số vé trúng thưởng, vị trí thì khác';
    expect(shown(`\\text{${phrase.normalize('NFD')}}`)).toBe(phrase);
  });

  it('chữ Việt gõ thẳng trong chế độ toán, chữ đậm, chữ nghiêng cũng giữ nguyên', () => {
    expect(shown('v_{số}')).toBe('vsố');
    expect(shown('\\textbf{thì}')).toBe('thì');
    expect(shown('\\textit{ví}')).toBe('ví');
  });

  it('dấu toán học viết bằng lệnh vẫn như cũ', () => {
    expect(html('\\hat{a}')).toContain('accent');
    expect(html("\\text{\\'{o}}")).toContain('accent');
  });
});
