import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { transformSync } from '@babel/core';
import { describe, expect, it } from 'vitest';

// ADR-0012: React Compiler ở chế độ `annotation` chỉ biên dịch hàm có 'use memo' ở đầu thân hàm. Đặt sai chỗ (đầu tệp, sau
// một câu lệnh khác) hay dùng cú pháp trình biên dịch chưa hỗ trợ thì nó lặng lẽ bỏ qua: bài này bắt các trường hợp đó.

const SRC = join(import.meta.dirname, '..');
const DIRECTIVE = /^\s*'use memo';$/gm;

function annotatedFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return annotatedFiles(path);
    return /\.tsx?$/.test(entry.name) &&
      !entry.name.includes('.test.') &&
      readFileSync(path, 'utf8').includes("'use memo'")
      ? [path]
      : [];
  });
}

function compile(file: string) {
  const events: { kind: string; fnName?: string | null; reason?: string }[] = [];
  transformSync(readFileSync(file, 'utf8'), {
    filename: file,
    babelrc: false,
    configFile: false,
    parserOpts: { plugins: ['typescript', 'jsx'] },
    plugins: [
      [
        'babel-plugin-react-compiler',
        {
          compilationMode: 'annotation',
          logger: { logEvent: (_: unknown, e: (typeof events)[0]) => events.push(e) },
        },
      ],
    ],
  });
  return events;
}

describe("React Compiler: mỗi 'use memo' là một hàm được biên dịch", () => {
  const files = annotatedFiles(SRC);

  it('màn Theo dõi đã được đánh dấu', () => {
    expect(files.some((f) => f.includes(join('ui', 'monitor')))).toBe(true);
  });

  it.each(files.map((f) => [f.slice(SRC.length + 1), f]))('%s', (_, file) => {
    const events = compile(file);
    expect(events.filter((e) => e.kind !== 'CompileSuccess')).toEqual([]);
    const directives = readFileSync(file, 'utf8').match(DIRECTIVE)?.length ?? 0;
    expect(events.length).toBe(directives);
  });
});
