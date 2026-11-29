// CPU và RAM của các tiến trình được đo (Linux, /proc). Thời gian dùng đồng hồ ĐƠN ĐIỆU (performance.now): đồng hồ giờ của WSL
// bị chỉnh giữa chừng làm tỷ lệ CPU âm hoặc vọt lên hàng nghìn phần trăm.
const fs = require('node:fs');

const TICKS_PER_SECOND = 100;
const PAGE_BYTES = 4096;

/** Thời gian CPU (giây) từ một dòng /proc/<pid>/stat. Tên tiến trình nằm trong ngoặc, có thể chứa dấu cách và ngoặc. */
function parseStat(text) {
  const fields = text.slice(text.lastIndexOf(')') + 2).split(' '); // bắt đầu từ trường 3 (trạng thái)
  return (Number(fields[11]) + Number(fields[12])) / TICKS_PER_SECOND; // trường 14 utime, 15 stime
}

function readProc(pid) {
  const rssPages = Number(fs.readFileSync(`/proc/${pid}/statm`, 'utf8').split(' ')[1]);
  return { cpuSeconds: parseStat(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')), rss: rssPages * PAGE_BYTES };
}

/** Phần trăm của một lõi: trung bình cả quãng, đỉnh giữa hai mẫu liền nhau; RAM lớn nhất. */
function summarize(samples) {
  const pct = (from, to) => (to.atMs > from.atMs ? ((to.cpuSeconds - from.cpuSeconds) / ((to.atMs - from.atMs) / 1000)) * 100 : 0);
  return {
    averagePct: samples.length > 1 ? pct(samples[0], samples[samples.length - 1]) : 0,
    peakPct: samples.slice(1).reduce((peak, sample, i) => Math.max(peak, pct(samples[i], sample)), 0),
    peakRss: samples.reduce((peak, sample) => Math.max(peak, sample.rss), 0),
  };
}

module.exports = { parseStat, readProc, summarize };
