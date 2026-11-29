import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { parseStat, summarize } = createRequire(__filename)('./proc-usage.cjs') as {
  parseStat: (text: string) => number;
  summarize: (samples: { cpuSeconds: number; rss: number; atMs: number }[]) => {
    averagePct: number;
    peakPct: number;
    peakRss: number;
  };
};

// Một dòng /proc/<pid>/stat: pid (tên) trạng thái, rồi các số; utime là trường 14, stime là trường 15 (đơn vị 1/100 giây).
const stat = (name: string) =>
  `4242 (${name}) S 1 4242 4242 0 -1 4194304 10 0 0 0 250 50 0 0 20 0 11 0 999 1 2`;

describe('đo CPU và RAM của bài đo tải', () => {
  it('đọc thời gian CPU kể cả khi tên tiến trình có dấu cách hay ngoặc', () => {
    expect(parseStat(stat('node'))).toBe(3);
    expect(parseStat(stat('node (main) thread'))).toBe(3);
  });

  it('trung bình là CPU đã dùng chia thời gian đã trôi; đỉnh lấy từ từng quãng; RAM lấy lớn nhất', () => {
    const result = summarize([
      { cpuSeconds: 1, rss: 100, atMs: 0 },
      { cpuSeconds: 1.5, rss: 300, atMs: 1000 },
      { cpuSeconds: 3.5, rss: 200, atMs: 2000 },
      { cpuSeconds: 3.5, rss: 200, atMs: 5000 },
    ]);
    expect(result).toEqual({ averagePct: 50, peakPct: 200, peakRss: 300 });
  });

  it('chưa đủ hai mẫu thì CPU là 0', () => {
    expect(summarize([])).toEqual({ averagePct: 0, peakPct: 0, peakRss: 0 });
    expect(summarize([{ cpuSeconds: 9, rss: 7, atMs: 1 }])).toEqual({
      averagePct: 0,
      peakPct: 0,
      peakRss: 7,
    });
  });
});
