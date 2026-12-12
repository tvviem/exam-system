/**
 * PROTOTYPE G0: âm thanh Hé lộ cho Màn chiếu, tổng hợp bằng Web Audio (không tải tệp âm thanh nào).
 * Trình duyệt chỉ cho phát sau một lần người dùng bấm/chạm vào trang, nên `unlock()` gắn vào cú bấm đầu tiên.
 */
import type { RevealCue } from './stage-canvas';

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function audio() {
  if (!ctx) {
    ctx = new AudioContext();
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return ctx;
}

export function unlockAudio() {
  const a = audio();
  if (a.state === 'suspended') void a.resume();
}

function tone(
  freq: number,
  start: number,
  dur: number,
  type: OscillatorType,
  vol: number,
  slideTo?: number,
) {
  const a = audio();
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(a.destination);
  o.start(start);
  o.stop(start + dur + 0.02);
}

function hiss(
  start: number,
  dur: number,
  vol: number,
  filter: BiquadFilterType,
  from: number,
  to = from,
) {
  const a = audio();
  if (!noise) return;
  const src = a.createBufferSource();
  src.buffer = noise;
  const f = a.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(from, start);
  f.frequency.exponentialRampToValueAtTime(to, start + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(vol, start);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start(start, Math.random() * 0.5, dur + 0.05);
}

/** Phát âm thanh ứng với một mốc của kịch bản Hé lộ (bộ vẽ Canvas báo mốc). */
export function playCue(cue: RevealCue) {
  const a = audio();
  if (a.state !== 'running') return;
  const t = a.currentTime + 0.01;
  switch (cue.type) {
    case 'drumroll': {
      // Trống dồn dập nhanh dần trong lúc chờ.
      const n = Math.round(cue.ms / 55);
      for (let i = 0; i < n; i++) {
        const at = t + (i / n) * (cue.ms / 1000) * (1 - 0.25 * (i / n));
        hiss(at, 0.05, 0.12 + 0.2 * (i / n), 'bandpass', 900);
      }
      break;
    }
    case 'break': {
      // Tiếng gãy: rắc ngắn + trầm rơi; Bảng mạch thì tiếng chập điện.
      if (cue.scene === 'bang-mach') {
        for (let i = 0; i < 6; i++)
          tone(180 + Math.random() * 900, t + i * 0.04, 0.05, 'square', 0.05);
        hiss(t, 0.35, 0.25, 'highpass', 3000);
      } else {
        hiss(t, 0.18, 0.5, 'highpass', 2500);
        tone(220, t + 0.05, 0.6, 'triangle', 0.18, 70);
      }
      break;
    }
    case 'land': {
      // Rơi xuống vùng của Cảnh.
      if (cue.scene === 'ben-dao' || cue.scene === 'hai-trinh')
        hiss(t, 0.7, 0.45, 'lowpass', 2200, 300);
      else if (cue.scene === 'tram-vu-tru') tone(520, t, 0.5, 'sine', 0.12, 160);
      else if (cue.scene === 'ga-tau') hiss(t, 0.45, 0.4, 'lowpass', 600, 120);
      else tone(110, t, 0.35, 'sawtooth', 0.08, 55);
      // "Boing" vui để bớt căng.
      tone(300, t + 0.25, 0.25, 'sine', 0.1, 600);
      break;
    }
    case 'win': {
      // Kèn chiến thắng ngắn: Đô Mi Son Đô.
      [523, 659, 784, 1047].forEach((f, i) => {
        tone(f, t + i * 0.11, i === 3 ? 0.55 : 0.18, 'triangle', 0.16);
        tone(f * 2, t + i * 0.11, i === 3 ? 0.4 : 0.12, 'sine', 0.04);
      });
      break;
    }
  }
}
