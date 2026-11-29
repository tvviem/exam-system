import katex from 'katex';
import fontMetrics from 'katex/src/fontMetricsData.js';

// KaTeX đã chỉnh cho chữ tiếng Việt, dùng chung cho web và server qua `@exam/shared/katex`. Không đặt trong
// `@exam/shared` (index) để gói dùng chung vẫn nhẹ. Nơi nào dựng công thức đều đi qua đây, không gọi KaTeX trực tiếp.

type Options = Parameters<typeof katex.renderToString>[1];

// Hai hàm KaTeX để ngỏ cho phần mở rộng nhưng không khai báo trong kiểu.
const extend = katex as unknown as {
  __defineSymbol(
    mode: 'text' | 'math',
    font: 'main',
    group: 'textord',
    replace: string,
    name: string,
  ): void;
  __setFontMetrics(font: string, metrics: Record<string, number[]>): void;
};

const bases = ['a', 'ă', 'â', 'e', 'ê', 'i', 'o', 'ô', 'ơ', 'u', 'ư', 'y'];
// huyền, hỏi, ngã, sắc, nặng
const tones = ['', '\u0300', '\u0309', '\u0303', '\u0301', '\u0323'];
const lower = [...bases.flatMap((b) => tones.map((t) => (b + t).normalize('NFC'))), 'đ'];
const LETTERS = [...new Set([...lower, ...lower.map((c) => c.toUpperCase())])].filter(
  (c) => (c.codePointAt(0) ?? 0) > 127,
);

// Chữ đã khai báo thì KaTeX giữ nguyên, không tách thành chữ trơn cộng dấu vẽ rời.
for (const letter of LETTERS) {
  for (const mode of ['text', 'math'] as const) {
    extend.__defineSymbol(mode, 'main', 'textord', letter, letter);
  }
}

/** Chiều cao tới đỉnh dấu và độ sâu tới dấu nặng, đơn vị em, làm tròn lên từ số đo của Noto Serif. */
function sizeOf(letter: string, base: number[]): number[] {
  const [baseLetter = '', ...marks] = letter.normalize('NFD');
  const above = marks.filter((mark) => mark !== '\u0323' && mark !== '\u031b').length;
  const capital = baseLetter !== baseLetter.toLowerCase() || letter === 'Đ';
  const tall = [capital ? 0.72 : 0.65, capital ? 1.0 : 0.83, capital ? 1.06 : 0.9];
  const height = letter === 'đ' ? 0.76 : (tall[above] as number);
  const depth = Math.max(base[0] ?? 0, marks.includes('\u0323') ? 0.2 : 0);
  return [depth, height, ...base.slice(2)];
}

// KaTeX không có số đo của các chữ này nên coi là cao bằng 0: vạch phân số và dòng trên đè lên dấu.
const tables = fontMetrics as unknown as Record<string, Record<string, number[]>>;
for (const [font, table] of Object.entries(tables)) {
  const added: Record<string, number[]> = {};
  for (const letter of LETTERS) {
    const plain =
      letter === 'đ' ? 'd' : letter === 'Đ' ? 'D' : (letter.normalize('NFD')[0] as string);
    const base = table[plain.charCodeAt(0)];
    if (base) added[letter.charCodeAt(0)] = sizeOf(letter, base);
  }
  extend.__setFontMetrics(font, { ...table, ...added });
}

// Riêng "í", "ì": KaTeX luôn đổi thành "ı" cộng dấu rời (hai ký tự nằm ở hai tệp phông khác nhau nên dấu dễ lệch).
const restoreI = (text: string) =>
  text.replace(/\u0131[\u0300\u0301]/g, (pair) => `i${pair[1]}`.normalize('NFC'));

export function renderToString(latex: string, options?: Options): string {
  // Dán từ macOS có thể ra dấu rời (NFD), KaTeX báo lỗi "Unknown accent" với dấu hỏi, dấu nặng.
  return restoreI(katex.renderToString(latex.normalize('NFC'), options));
}

interface TextTree {
  nodeValue: string | null;
  childNodes: ArrayLike<TextTree>;
}

function restoreIn(node: TextTree): void {
  if (node.nodeValue) {
    const fixed = restoreI(node.nodeValue);
    if (fixed !== node.nodeValue) node.nodeValue = fixed;
  }
  for (const child of Array.from(node.childNodes)) restoreIn(child);
}

/** Dựng `latex` vào phần tử `host` của trang. */
export function render(latex: string, host: object, options?: Options): void {
  katex.render(latex.normalize('NFC'), host as Parameters<typeof katex.render>[1], options);
  restoreIn(host as unknown as TextTree);
}
