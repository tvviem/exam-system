/**
 * Tên trên Màn chiếu (Q587, Q617): tên gọi (từ cuối họ tên). Hai người trùng tên gọi thì thêm chữ đầu của từ đứng trước tên
 * (tên đệm, hoặc họ khi không có tên đệm): "V. An", "T. An". Vẫn trùng thì đánh số theo thứ tự: "V. An (2)".
 * So trùng không phân biệt hoa thường nhưng giữ dấu ("Ân" khác "An"). Kết quả cùng thứ tự với `fullNames`.
 */
export function stageNames(fullNames: string[]): string[] {
  const parts = fullNames.map((full) => {
    const words = full.trim().split(/\s+/).filter(Boolean);
    return { given: words.at(-1) ?? '', before: words.at(-2) };
  });
  const same = (a: string, b: string) => a.toLocaleLowerCase('vi') === b.toLocaleLowerCase('vi');
  const labels = parts.map((p, i) => {
    const clash = parts.some((q, j) => j !== i && same(q.given, p.given));
    const initial = p.before ? Array.from(p.before)[0]?.toLocaleUpperCase('vi') : undefined;
    return clash && initial ? `${initial}. ${p.given}` : p.given;
  });
  const seen = new Map<string, number>();
  return labels.map((label) => {
    const key = label.toLocaleLowerCase('vi');
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return n === 1 ? label : `${label} (${n})`;
  });
}
