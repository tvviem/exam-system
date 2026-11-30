import { inflateSync } from 'node:zlib';

/**
 * Đọc lại chữ của một tệp PDF do `pdfkit` tạo (chỉ dùng trong bài kiểm): mỗi trang trả một chuỗi, mỗi lần vẽ chữ một dòng.
 * Đủ cho `pdfkit` (phông nhúng có bảng `ToUnicode`, chữ vẽ bằng `TJ`); không phải bộ đọc PDF tổng quát.
 */
export function pdfPages(file: Buffer): string[] {
  const raw = file.toString('latin1');
  const objects = new Map<number, string>();
  for (const match of raw.matchAll(/(?:^|\n)(\d+) 0 obj\r?\n([\s\S]*?)\r?\nendobj/g)) {
    objects.set(Number(match[1]), match[2] as string);
  }
  const body = (id: number) => objects.get(id) ?? '';
  const streamOf = (id: number) => {
    const text = body(id);
    const found = text.match(/^([\s\S]*?)stream\r?\n/);
    if (!found) return '';
    const dictionary = found[1] as string;
    // Lấy đúng /Length byte: dữ liệu nén có thể kết thúc bằng byte trùng ký tự xuống dòng.
    const length = Number(dictionary.match(/\/Length (\d+)/)?.[1] ?? 0);
    const data = Buffer.from(text.slice(found[0].length, found[0].length + length), 'latin1');
    return dictionary.includes('/FlateDecode')
      ? inflateSync(data).toString('latin1')
      : data.toString('latin1');
  };
  const refs = (text: string) => [...text.matchAll(/(\d+) 0 R/g)].map((m) => Number(m[1]));

  const charsOf = new Map<number, Map<number, string>>();
  const unicodeMap = (fontId: number) => {
    const cached = charsOf.get(fontId);
    if (cached) return cached;
    const map = new Map<number, string>();
    const ref = body(fontId).match(/\/ToUnicode (\d+) 0 R/);
    const cmap = ref ? streamOf(Number(ref[1])) : '';
    const text = (hex: string) =>
      (hex.match(/.{4}/g) ?? []).map((unit) => String.fromCharCode(parseInt(unit, 16))).join('');
    for (const range of cmap.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*\[([^\]]*)\]/g)) {
      let code = parseInt(range[1] as string, 16);
      for (const target of (range[3] as string).matchAll(/<([0-9a-fA-F]*)>/g)) {
        map.set(code++, text(target[1] as string));
      }
    }
    charsOf.set(fontId, map);
    return map;
  };

  const pagesRoot = [...objects.values()].find((text) => /\/Type\s*\/Pages\b/.test(text)) ?? '';
  const kids = refs(pagesRoot.match(/\/Kids\s*\[([^\]]*)\]/)?.[1] ?? '');
  return kids.map((pageId) => {
    const page = body(pageId);
    const resourceRef = page.match(/\/Resources (\d+) 0 R/);
    const resources = resourceRef ? body(Number(resourceRef[1])) : page;
    const fontBlock = resources.match(/\/Font\s*<<([\s\S]*?)>>/)?.[1] ?? '';
    const fonts = new Map(
      [...fontBlock.matchAll(/\/(\w+) (\d+) 0 R/g)].map((m) => [m[1] as string, Number(m[2])]),
    );
    const contents = page.match(/\/Contents\s*(\[[^\]]*\]|\d+ 0 R)/)?.[1] ?? '';
    const lines: string[] = [];
    let current = new Map<number, string>();
    for (const id of refs(contents)) {
      for (const op of streamOf(id).matchAll(/\/(\w+) [\d.]+ Tf|\[([^\]]*)\] TJ/g)) {
        if (op[1]) current = unicodeMap(fonts.get(op[1]) ?? 0);
        else {
          let line = '';
          for (const hex of (op[2] as string).matchAll(/<([0-9a-fA-F]*)>/g)) {
            for (const code of (hex[1] as string).match(/.{4}/g) ?? []) {
              line += current.get(parseInt(code, 16)) ?? '';
            }
          }
          lines.push(line);
        }
      }
    }
    return lines.join('\n').normalize('NFC');
  });
}
