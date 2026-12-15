/**
 * Bộ vẽ Canvas 2D của Ván chơi (Màn chiếu, Bảng điều khiển), không dùng thư viện; chuyển từ bản chạy thử G0 (nhánh
 * `prototype/van-choi`). Một vòng lặp requestAnimationFrame; nhân vật vẽ sẵn vào ảnh đệm (sprite, theo từng nét mặt)
 * rồi mỗi khung chỉ sao chép.
 *
 * Bố cục dọc (giống "hồ cá sấu" trong video tham khảo): trên là chỗ đứng của từng Phương án, giữa là vùng nguy hiểm
 * riêng của Cảnh (hiện sẵn từ đầu vòng để tạo hồi hộp), dưới cùng là bến xuất phát.
 *
 * Kịch bản Hé lộ (tính từ lúc sương mù tan):
 *   0 → SUSPENSE      Hồi hộp: mọi chỗ đứng rung dần, cả lớp mặt lo lắng, chữ "Đáp án là…", trống dồn.
 *   SUSPENSE          Chỗ đứng sai nứt rồi gãy đôi; chỗ đứng đúng bay lên dưới đèn rọi, pháo giấy, nhân vật reo.
 *   + HANG            Người trên chỗ sai lơ lửng một nhịp (kiểu phim hoạt hình) rồi rơi lộn vòng xuống vùng nguy hiểm.
 *   + rơi xong        Sinh vật của Cảnh đớp hụt; người rơi ngồi chóng mặt trên phao/thùng/vũng, không ai bị loại.
 * Tôn trọng `prefers-reduced-motion`: bỏ rung, rơi, pháo giấy; hiện ngay trạng thái cuối.
 */
import { type Avatar, OPTION_LABELS, type Phase, type SceneId } from './stage-model';

export interface StageAvatar {
  id: string;
  name: string;
  avatar: Avatar;
  lean: number | null;
  committed: boolean;
  online: boolean;
}

export interface StageInput {
  sceneId: SceneId;
  phase: Phase;
  options: number;
  /** Phương án đúng, chỉ có sau Hé lộ. */
  key: number | null;
  /** Sương mù: Lựa chọn tạm bị che đến lúc Hé lộ. */
  fog: boolean;
  showNames: boolean;
  highlightId: string | null;
  roundIndex: number;
  players: StageAvatar[];
}

/** Mốc của kịch bản Hé lộ, để Màn chiếu phát âm thanh đúng lúc. */
export type RevealCue =
  | { type: 'drumroll'; ms: number; scene: SceneId }
  | { type: 'break' | 'land' | 'win'; scene: SceneId };

/** Màu Phương án: bảng Okabe-Ito, phân biệt được với người mù màu; luôn kèm chữ cái nên không chỉ dựa vào màu. */
export const OPTION_COLORS = [
  '#0072B2',
  '#D55E00',
  '#009E73',
  '#CC79A7',
  '#E69F00',
  '#56B4E9',
  '#8C6D31',
  '#5D5D5D',
];

type Expr = 'normal' | 'happy' | 'scared' | 'dizzy';
type Fate = 'none' | 'sleep' | 'suspense' | 'win' | 'lose';

interface Sim {
  x: number;
  y: number;
  station: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  hopStart: number;
  hopDelay: number;
  phase: number;
  landed: number;
  /** Trễ rơi riêng của từng người (để cả nhóm không rơi cùng một khung). */
  stagger: number;
  tumble: number;
  /** Đã tạo bọt nước khi chạm vùng nguy hiểm ở lần Hé lộ này. */
  splashed: string;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  decay: number;
  color: string;
  size: number;
  spin: number;
  shape: 'rect' | 'dot' | 'star' | 'glyph';
  glyph?: string;
}

interface DrawItem {
  p: StageAvatar;
  s: Sim;
  x: number;
  y: number;
  size: number;
  squash: number;
  expr: Expr;
  rot: number;
  fate: Fate;
  landed: boolean;
  falling: boolean;
}

const HOP_MS = 450;
const SUSPENSE = 900;
const HANG = 240;
const STAGGER = 280;
const MAX_PARTICLES = 700;

/**
 * Thời gian từ lúc Người ra đề bấm Hé lộ đến mốc "gãy" trên Canvas (sương mù tan + hồi hộp). Chú giải trên Màn chiếu
 * và phản hồi trên điện thoại chờ đúng chừng này để không lộ đáp án trước màn hồi hộp.
 */
export const revealDelayMs = (fog: boolean) =>
  matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : (fog ? 1100 : 250) + SUSPENSE;

const fallMs = (scene: SceneId) => (scene === 'tram-vu-tru' ? 1500 : 650);

const QUIPS: Record<SceneId, string> = {
  'ben-dao': 'Ùm! Ướt chút thôi, câu sau gỡ lại nhé.',
  'tram-vu-tru': 'Hạ cánh an toàn! Câu sau phóng lại nhé.',
  'bang-mach': 'Đã ghi log lỗi, câu sau sửa ngay!',
  'hai-trinh': 'Vớt lên rồi! Câu sau ra khơi tiếp.',
  'ga-tau': 'Lỡ chuyến này, còn chuyến sau!',
};

const CONFETTI: Record<SceneId, string[]> = {
  'ben-dao': ['#ffd166', '#ef476f', '#06d6a0', '#118ab2', '#ffffff'],
  'tram-vu-tru': ['#ffd54f', '#ff8a65', '#b388ff', '#80deea', '#ffffff'],
  'bang-mach': ['#39ff88', '#00e5ff', '#ff2bd6', '#fff200'],
  'hai-trinh': ['#ffd54f', '#ffca28', '#ffb300', '#fff8e1'],
  'ga-tau': ['#ef476f', '#ffd166', '#118ab2', '#06d6a0', '#8338ec'],
};

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const backOut = (t: number) => {
  const c = 1.7;
  return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
};

export class StageRenderer {
  /** Màn chiếu gắn hàm này để phát âm thanh theo mốc Hé lộ. */
  onCue: ((cue: RevealCue) => void) | null = null;

  private ctx: CanvasRenderingContext2D;
  private input: StageInput | null = null;
  private sims = new Map<string, Sim>();
  private sprites = new Map<string, HTMLCanvasElement>();
  private labels = new Map<string, HTMLCanvasElement>();
  private bg: HTMLCanvasElement | null = null;
  private bgKey = '';
  private traces: { pts: [number, number][]; len: number }[] = [];
  private width = 0;
  private height = 0;
  private dpr = 1;
  private raf = 0;
  private frames = 0;
  private fpsAt = performance.now();
  private revealAt = 0;
  private revealKey = '';
  private cues = new Set<string>();
  private spawnedConfetti = false;
  private particles: Particle[] = [];
  private reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private lastPositions: { id: string; x: number; y: number; r: number }[] = [];

  constructor(
    private canvas: HTMLCanvasElement,
    private onFps?: (fps: number) => void,
  ) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D không có');
    this.ctx = ctx;
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
  }

  setInput(input: StageInput) {
    this.input = input;
  }

  resize(width: number, height: number) {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = width;
    this.height = height;
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.bgKey = '';
    this.sprites.clear();
    this.labels.clear();
  }

  /** Nhân vật ở gần điểm chạm (để Bảng điều khiển chọn xem đường đi). */
  pick(x: number, y: number): string | null {
    let best: string | null = null;
    let bestD = Infinity;
    for (const p of this.lastPositions) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < p.r * 1.6 && d < bestD) {
        best = p.id;
        bestD = d;
      }
    }
    return best;
  }

  // ---------- Bố cục ----------

  private narrow() {
    return this.width < 640;
  }

  /** Chỗ đứng xếp thành cột ngang: mắt đọc trái sang phải A, B, C, D như chú giải. */
  private stations(n: number): Rect[] {
    const { width: w, height: h } = this;
    const rects: Rect[] = [];
    const margin = w * (this.narrow() ? 0.03 : 0.06);
    const slot = (w - margin * 2) / n;
    for (let i = 0; i < n; i++) {
      const sw = Math.min(slot * (this.narrow() ? 0.9 : 0.78), 300);
      rects.push({
        x: margin + slot * i + (slot - sw) / 2,
        y: h * 0.48,
        w: sw,
        h: Math.min(h * 0.06, 50),
      });
    }
    return rects;
  }

  /** Vùng nguy hiểm: dải giữa chỗ đứng và bến. */
  private danger() {
    return { top: this.height * 0.72, feet: this.height * 0.87 };
  }

  private dock(): Rect {
    const { width: w, height: h } = this;
    return { x: w * 0.04, y: h * 0.955, w: w * 0.92, h: h * 0.035 };
  }

  private avatarSize(count: number) {
    const base = Math.min(this.width / 28, this.height / 18);
    const crowd = count > 40 ? Math.sqrt(40 / count) : 1;
    return Math.max(8, Math.min(30, base * Math.max(0.5, crowd)));
  }

  /** Cỡ nhân vật để cả nhóm `n` người vừa khoảng trống `room` phía trên mặt bằng. */
  private fitSize(rect: Rect, n: number, base: number, room: number) {
    let size = base;
    for (let k = 0; k < 30; k++) {
      const cols = Math.max(1, Math.floor(rect.w / (size * 0.95)));
      const rows = Math.ceil(n / cols);
      if (rows * size * 0.8 + size <= room || size <= 5) break;
      size *= 0.92;
    }
    return size;
  }

  /** Chỗ đứng thứ `i` trên một mặt bằng: xếp hàng từ trái sang, hàng sau đứng cao hơn (đám đông). */
  private slot(rect: Rect, i: number, size: number, total: number): [number, number] {
    const spacing = size * 0.95;
    const cols = Math.max(1, Math.floor(rect.w / spacing));
    const col = i % cols;
    const row = Math.floor(i / cols);
    const used = Math.min(cols, total - row * cols);
    const startX = rect.x + (rect.w - used * spacing) / 2 + spacing / 2;
    return [startX + col * spacing, rect.y - size * 0.55 - row * size * 0.8];
  }

  // ---------- Vòng lặp ----------

  private loop(now: number) {
    this.raf = requestAnimationFrame(this.loop);
    this.frames++;
    if (now - this.fpsAt >= 1000) {
      this.onFps?.(Math.round((this.frames * 1000) / (now - this.fpsAt)));
      this.frames = 0;
      this.fpsAt = now;
    }
    const input = this.input;
    if (!input || this.width === 0) return;
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const scene = input.sceneId;

    const revealed = input.phase === 'revealed' && input.key !== null;
    const rkey = `${input.roundIndex}:${revealed}`;
    if (rkey !== this.revealKey) {
      this.revealKey = rkey;
      this.cues.clear();
      if (revealed) {
        this.revealAt = now + (input.fog ? 1100 : 250);
        this.spawnedConfetti = false;
      }
    }
    // Giảm chuyển động: nhảy thẳng tới trạng thái cuối của kịch bản.
    const rt = revealed ? (this.reduced ? 60_000 : now - this.revealAt) : -1;
    const key = input.key;

    const rects = this.stations(input.options);
    const dock = this.dock();
    const dz = this.danger();
    const size = this.avatarSize(input.players.length);

    const groups = new Map<number, StageAvatar[]>();
    for (const p of input.players) {
      const st = p.lean ?? -1;
      const list = groups.get(st) ?? [];
      list.push(p);
      groups.set(st, list);
    }
    const losers = revealed
      ? input.players.filter((p) => p.lean !== null && p.lean !== key).length
      : 0;
    const winners = revealed ? (groups.get(key ?? -2)?.length ?? 0) : 0;
    if (revealed) this.fireCues(scene, rt, losers, winners);

    this.drawBackground(scene, now);
    this.drawDangerBack(scene, key, rt, now);
    for (let i = 0; i < rects.length; i++) {
      this.drawStation(scene, rects[i] as Rect, i, key, rt, now);
    }

    // Vị trí đích của từng nhân vật (trên chỗ đứng và, với người chọn sai, chỗ ngồi trong vùng nguy hiểm).
    const items: DrawItem[] = [];
    const live = new Set<string>();
    for (const [st, list] of groups) {
      const rect = st >= 0 ? (rects[st] as Rect) : dock;
      const lift = st >= 0 ? this.stationOffset(st, key, rt) : 0;
      const shake = st >= 0 ? this.shake(st, key, rt, now) : 0;
      const room = st >= 0 ? rect.y - this.height * 0.08 : rect.y - (revealed ? dz.feet : dz.top);
      const gsize = this.fitSize(rect, list.length, size, Math.max(room, size * 2));
      const pit: Rect = { x: rect.x - rect.w * 0.06, y: dz.feet, w: rect.w * 1.12, h: 0 };
      const psize = this.fitSize(pit, list.length, gsize, dz.feet - dz.top);
      list.forEach((p, i) => {
        live.add(p.id);
        const [x0, y0] = this.slot(rect, i, gsize, list.length);
        const x = x0 + shake;
        const y = y0 + lift;
        const s = this.sim(p.id, st, x, y, now, revealed && input.fog);
        s.toX = x;
        s.toY = y;
        const [ax, ay, squash] = this.animate(s, now, gsize);
        const fate = this.fate(input, p, st, rt);
        const item: DrawItem = {
          p,
          s,
          x: ax,
          y: ay,
          size: gsize,
          squash,
          expr: 'normal',
          rot: 0,
          fate,
          landed: false,
          falling: false,
        };
        if (fate === 'suspense') item.expr = 'scared';
        if (fate === 'win') {
          item.expr = 'happy';
          if (!this.reduced) item.y -= Math.abs(Math.sin(rt / 170 + s.phase)) * gsize * 0.55;
        }
        if (fate === 'lose') {
          const [px, py] = this.slot(pit, i, psize, list.length);
          this.fall(item, scene, rt, px, py, psize);
        }
        items.push(item);
      });
    }
    for (const id of this.sims.keys()) if (!live.has(id)) this.sims.delete(id);

    const roomy = !this.narrow() && input.players.length <= 60;
    const drawn: { id: string; x: number; y: number; r: number }[] = [];
    const landed = items.filter((d) => d.landed).sort((a, b) => a.y - b.y);
    const rest = items.filter((d) => !d.landed);
    for (const d of landed) this.drawItem(d, scene, now, input, roomy, drawn);
    this.drawCreatures(scene, rects, key, rt, now);
    this.drawDock(scene, dock);
    for (const d of rest) this.drawItem(d, scene, now, input, roomy, drawn);
    this.lastPositions = drawn;

    if (revealed && key !== null && rt >= SUSPENSE) this.drawSpotlight(rects, key, rt, dz.top);
    for (let i = 0; i < rects.length; i++) {
      this.drawBadge(rects[i] as Rect, i, groups.get(i)?.length ?? 0, key, rt);
    }
    // rt < 0: sương mù đang tan, chưa vào màn hồi hộp.
    if (revealed && key !== null && rt >= 0)
      this.revealEffects(scene, rects, key, rt, now, losers, winners);
    this.drawParticles();
    if (input.fog && input.phase === 'thinking') this.drawFog(rects);
  }

  private sim(id: string, st: number, x: number, y: number, now: number, fogLift: boolean) {
    let s = this.sims.get(id);
    if (!s) {
      s = {
        x,
        y,
        station: st,
        fromX: x,
        fromY: y,
        toX: x,
        toY: y,
        hopStart: -1,
        hopDelay: 0,
        phase: Math.random() * 6.28,
        landed: 0,
        stagger: Math.random() * STAGGER,
        tumble: Math.random() < 0.5 ? -1 : 1,
        splashed: '',
      };
      this.sims.set(id, s);
    }
    if (s.station !== st) {
      s.fromX = s.x;
      s.fromY = s.y;
      s.station = st;
      s.hopStart = now;
      // Khi sương mù tan lúc Hé lộ, cả lớp nhảy so le để mắt kịp theo.
      s.hopDelay = fogLift ? Math.random() * 600 : 0;
    }
    return s;
  }

  private fireCues(scene: SceneId, rt: number, losers: number, winners: number) {
    const fire = (id: string, at: number, cue: RevealCue) => {
      if (rt >= at && !this.cues.has(id)) {
        this.cues.add(id);
        if (!this.reduced || cue.type === 'win') this.onCue?.(cue);
      }
    };
    fire('drum', 0, { type: 'drumroll', ms: SUSPENSE, scene });
    if (losers > 0) fire('break', SUSPENSE, { type: 'break', scene });
    if (winners > 0) fire('win', SUSPENSE + 150, { type: 'win', scene });
    if (losers > 0)
      fire('land', SUSPENSE + HANG + fallMs(scene) + STAGGER / 2, { type: 'land', scene });
  }

  private animate(s: Sim, now: number, size: number): [number, number, number] {
    let squash = 1;
    if (s.hopStart >= 0) {
      const t = (now - s.hopStart - s.hopDelay) / (this.reduced ? 1 : HOP_MS);
      if (t < 0) {
        s.x = s.fromX;
        s.y = s.fromY;
      } else if (t >= 1) {
        s.hopStart = -1;
        s.landed = now;
        s.x = s.toX;
        s.y = s.toY;
      } else {
        const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
        const arc = Math.max(size * 2.2, Math.abs(s.toX - s.fromX) * 0.25);
        s.x = s.fromX + (s.toX - s.fromX) * e;
        s.y = s.fromY + (s.toY - s.fromY) * e - Math.sin(Math.PI * t) * arc;
      }
    } else {
      // Lò xo nhẹ tới chỗ đứng mới khi đám đông xếp lại (nhanh khi chỗ đứng rung hoặc bay lên).
      s.x += (s.toX - s.x) * 0.35;
      s.y += (s.toY - s.y) * 0.35;
    }
    const sinceLand = now - s.landed;
    if (!this.reduced && sinceLand < 160) squash = 0.8 + (sinceLand / 160) * 0.2;
    return [s.x, s.y, squash];
  }

  // ---------- Hé lộ ----------

  private fate(input: StageInput, p: StageAvatar, st: number, rt: number): Fate {
    // Hết giờ mà chưa Chốt (cũng chưa chạm gì) thì ngủ gật ở bến. Sương mù che chỗ đứng nên không suy ra từ `st`.
    if ((input.phase === 'closed' || input.phase === 'revealed') && !p.committed) return 'sleep';
    if (rt < 0 || input.key === null) return 'none';
    if (rt < SUSPENSE) return 'suspense';
    return st === input.key ? 'win' : 'lose';
  }

  /** Rung của chỗ đứng: tăng dần trong lúc hồi hộp, chỗ sai rung mạnh trước khi gãy. */
  private shake(i: number, key: number | null, rt: number, now: number) {
    if (this.reduced || key === null || rt < 0) return 0;
    let amp = 0;
    if (rt < SUSPENSE) amp = 0.6 + 2.6 * (rt / SUSPENSE);
    else if (i !== key && rt < SUSPENSE + HANG) amp = 4;
    return amp ? Math.sin(now / 26 + i * 1.7) * amp : 0;
  }

  /** Chỗ đứng đúng bay lên sau mốc gãy. */
  private stationOffset(i: number, key: number | null, rt: number) {
    if (key === null || rt < SUSPENSE || i !== key) return 0;
    return -this.height * 0.06 * easeOut(clamp01((rt - SUSPENSE) / 900));
  }

  /** Người chọn sai: lơ lửng một nhịp, rơi lộn vòng xuống vùng nguy hiểm, rồi ngồi chóng mặt. */
  private fall(d: DrawItem, scene: SceneId, rt: number, px: number, py: number, psize: number) {
    const local = rt - SUSPENSE - HANG - d.s.stagger;
    const dur = fallMs(scene);
    if (local < 0) {
      d.expr = 'scared';
      return;
    }
    if (local < dur) {
      const u = local / dur;
      d.falling = true;
      d.expr = 'scared';
      d.size = d.size + (psize - d.size) * u;
      if (scene === 'tram-vu-tru') {
        // Bật lên rồi nhảy dù chậm, đung đưa.
        const up = Math.min(1, u / 0.15);
        const k = u < 0.15 ? 0 : (u - 0.15) / 0.85;
        d.x = d.x + (px - d.x) * k + Math.sin(rt / 260 + d.s.phase) * d.size * 0.5 * k;
        d.y = d.y - d.size * 1.5 * up * (1 - k) + (py - d.y) * k;
      } else {
        d.x = d.x + (px - d.x) * u;
        d.y = d.y + (py - d.y) * u * u;
        d.rot = d.s.tumble * Math.sin(u * Math.PI) * 1.3;
      }
      return;
    }
    d.landed = true;
    d.expr = 'dizzy';
    d.size = psize;
    const bob = this.reduced ? 0 : Math.sin(rt / 420 + d.s.phase) * psize * 0.08;
    d.x = px;
    d.y = py + bob;
    if (d.s.splashed !== this.revealKey) {
      d.s.splashed = this.revealKey;
      this.splash(scene, px, py, psize);
    }
  }

  private splash(scene: SceneId, x: number, y: number, size: number) {
    if (this.reduced || this.particles.length > MAX_PARTICLES) return;
    const color: Record<SceneId, string[]> = {
      'ben-dao': ['#e3f6ff', '#9be7ff'],
      'hai-trinh': ['#e3f6ff', '#90caf9'],
      'tram-vu-tru': ['#b2ff59', '#76ff03'],
      'bang-mach': ['#ff1744', '#ffea00'],
      'ga-tau': ['#795548', '#a1887f'],
    };
    for (let k = 0; k < 3; k++) {
      this.particles.push({
        x,
        y: y - size * 0.2,
        vx: (Math.random() - 0.5) * 3,
        vy: -Math.random() * 4 - 1.5,
        life: 1,
        decay: 0.035,
        color: color[scene][k % 2] as string,
        size: 2 + Math.random() * 2.5,
        spin: 0,
        shape: 'dot',
      });
    }
  }

  private revealEffects(
    scene: SceneId,
    rects: Rect[],
    key: number,
    rt: number,
    now: number,
    losers: number,
    winners: number,
  ) {
    const good = rects[key];
    if (!good) return;
    const lift = this.stationOffset(key, key, rt);
    const cx = good.x + good.w / 2;
    if (rt >= SUSPENSE && !this.spawnedConfetti && !this.reduced) {
      this.spawnedConfetti = true;
      const colors = CONFETTI[scene];
      const glyphs = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      for (let i = 0; i < 170; i++) {
        this.particles.push({
          x: cx + (Math.random() - 0.5) * good.w * 0.6,
          y: good.y + lift - 20,
          vx: (Math.random() - 0.5) * 9,
          vy: -Math.random() * 12 - 3,
          life: 1,
          decay: 0.008,
          color: colors[i % colors.length] as string,
          size: 3 + Math.random() * 4,
          spin: Math.random() * 6,
          // Hải trình: tiền vàng tròn; Ga tàu chữ: xen chữ cái bay; còn lại: giấy màu.
          shape:
            scene === 'hai-trinh' ? 'dot' : scene === 'ga-tau' && i % 3 === 0 ? 'glyph' : 'rect',
          glyph: glyphs[i % glyphs.length],
        });
      }
    }
    // Lấp lánh liên tục trên nhóm đúng.
    if (
      !this.reduced &&
      rt >= SUSPENSE &&
      rt < SUSPENSE + 4000 &&
      winners > 0 &&
      this.particles.length < MAX_PARTICLES
    ) {
      if (Math.random() < 0.5) {
        this.particles.push({
          x: good.x + Math.random() * good.w,
          y: good.y + lift - Math.random() * this.height * 0.2,
          vx: 0,
          vy: -0.4,
          life: 1,
          decay: 0.02,
          color: scene === 'bang-mach' ? '#00e5ff' : '#fff59d',
          size: 4 + Math.random() * 4,
          spin: 0,
          shape: 'star',
        });
      }
    }
    if (scene === 'bang-mach' && rt >= SUSPENSE) this.drawDataBeams(good, lift, now);

    // Biểu ngữ: "Đáp án là…" trong lúc hồi hộp, rồi "C ĐÚNG!" kèm câu đùa cho nhóm rơi.
    if (rt < SUSPENSE) {
      const dots = '.'.repeat(1 + (Math.floor(rt / 220) % 3));
      this.banner(this.width / 2, `Đáp án là${dots}`, null, 1, scene);
      return;
    }
    const pop = this.reduced ? 1 : backOut(clamp01((rt - SUSPENSE - 120) / 380));
    const allRight = losers === 0;
    const title = allRight
      ? `${OPTION_LABELS[key]} ĐÚNG! Cả lớp đều đúng!`
      : `${OPTION_LABELS[key]} ĐÚNG!`;
    const landAt = SUSPENSE + HANG + fallMs(scene) + STAGGER;
    const quip = !allRight && rt >= landAt ? QUIPS[scene] : null;
    const bx = Math.max(this.width * 0.2, Math.min(this.width * 0.8, cx));
    this.banner(bx, title, quip, pop, scene);
  }

  private banner(x: number, title: string, sub: string | null, scale: number, scene: SceneId) {
    if (scale <= 0) return;
    const ctx = this.ctx;
    let fs = Math.max(18, Math.min(42, this.height / 14));
    const y = this.height * 0.09;
    ctx.save();
    ctx.font = `800 ${fs}px "Be Vietnam Pro", system-ui, sans-serif`;
    // Màn hẹp: thu nhỏ chữ cho biểu ngữ vừa khung, rồi kẹp vị trí để không tràn ra mép.
    const natural = ctx.measureText(title).width + fs * 1.4;
    if (natural > this.width * 0.94) fs *= (this.width * 0.94) / natural;
    ctx.font = `800 ${fs}px "Be Vietnam Pro", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(title).width + fs * 1.4;
    ctx.translate(Math.max(w / 2, Math.min(this.width - w / 2, x)), y);
    ctx.scale(scale, scale);
    const h = fs * 1.6;
    const neon = scene === 'bang-mach';
    ctx.fillStyle = neon ? '#0b1033' : '#ffcf33';
    ctx.strokeStyle = neon ? '#39ff88' : '#ffffff';
    ctx.lineWidth = 3;
    if (neon) {
      ctx.shadowColor = '#39ff88';
      ctx.shadowBlur = 18;
    }
    roundRect(ctx, -w / 2, -h / 2, w, h, h / 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = neon ? '#39ff88' : '#3b2400';
    ctx.fillText(title, 0, 2);
    if (sub) {
      const sf = fs * 0.5;
      ctx.font = `700 ${sf}px "Be Vietnam Pro", system-ui, sans-serif`;
      const sw = ctx.measureText(sub).width + sf * 1.6;
      ctx.fillStyle = 'rgba(15,23,42,0.82)';
      roundRect(ctx, -sw / 2, h / 2 + 6, sw, sf * 1.8, sf * 0.9);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(sub, 0, h / 2 + 6 + sf * 0.95);
    }
    ctx.restore();
  }

  /** Đèn rọi nhóm đúng: làm tối nửa trên màn trừ hình nón sáng chiếu xuống chỗ đứng đúng. */
  private drawSpotlight(rects: Rect[], key: number, rt: number, bottom: number) {
    const r = rects[key];
    if (!r) return;
    const ctx = this.ctx;
    const k = this.reduced ? 1 : clamp01((rt - SUSPENSE) / 450);
    const lift = this.stationOffset(key, key, rt);
    const cx = r.x + r.w / 2;
    const topW = r.w * 0.35;
    const pad = r.w * 0.12;
    const by = r.y + lift + r.h * 1.4;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, this.width, bottom);
    ctx.moveTo(cx - topW / 2, 0);
    ctx.lineTo(cx + topW / 2, 0);
    ctx.lineTo(r.x + r.w + pad, by);
    ctx.lineTo(r.x - pad, by);
    ctx.closePath();
    ctx.fillStyle = `rgba(6,10,28,${0.3 * k})`;
    ctx.fill('evenodd');
    const g = ctx.createLinearGradient(0, 0, 0, by);
    g.addColorStop(0, `rgba(255,244,190,${0.32 * k})`);
    g.addColorStop(1, `rgba(255,244,190,${0.06 * k})`);
    ctx.beginPath();
    ctx.moveTo(cx - topW / 2, 0);
    ctx.lineTo(cx + topW / 2, 0);
    ctx.lineTo(r.x + r.w + pad, by);
    ctx.lineTo(r.x - pad, by);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
  }

  // ---------- Hình nền ----------

  private drawBackground(scene: SceneId, now: number) {
    const key = `${scene}:${this.width}x${this.height}`;
    if (key !== this.bgKey || !this.bg) {
      this.bgKey = key;
      this.bg = document.createElement('canvas');
      this.bg.width = this.canvas.width;
      this.bg.height = this.canvas.height;
      const c = this.bg.getContext('2d') as CanvasRenderingContext2D;
      c.scale(this.dpr, this.dpr);
      this.traces = paintBackground(c, scene, this.width, this.height);
    }
    this.ctx.drawImage(this.bg, 0, 0, this.width, this.height);
    if (this.reduced) return;
    if (scene === 'ben-dao' || scene === 'hai-trinh') this.drawWaves(scene, now);
    if (scene === 'bang-mach') this.drawPulses(now);
  }

  private drawWaves(scene: SceneId, now: number) {
    const ctx = this.ctx;
    const y0 = this.height * 0.74;
    const t = now / 900;
    ctx.save();
    ctx.strokeStyle = scene === 'ben-dao' ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 2;
    for (let row = 0; row < 4; row++) {
      ctx.beginPath();
      for (let x = 0; x <= this.width; x += 12) {
        const y = y0 + row * this.height * 0.055 + 4 + Math.sin(x / 40 + t + row) * 3;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Bảng mạch: các gói dữ liệu sáng chạy dọc đường mạch nền. */
  private drawPulses(now: number) {
    const ctx = this.ctx;
    ctx.save();
    ctx.shadowBlur = 8;
    this.traces.forEach((tr, i) => {
      const color = i % 2 ? '#00e5ff' : '#ff2bd6';
      const d = ((now / 2600 + i * 0.37) % 1) * tr.len;
      const [x, y] = pointAt(tr.pts, d);
      ctx.shadowColor = color;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, 2.6, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }

  /** Lớp sau của vùng nguy hiểm (thứ động, vẽ mỗi khung). */
  private drawDangerBack(scene: SceneId, key: number | null, rt: number, now: number) {
    if (this.reduced) return;
    const ctx = this.ctx;
    const { top, feet } = this.danger();
    ctx.save();
    if (scene === 'tram-vu-tru' || scene === 'ga-tau') {
      // Bong bóng nổi lên từ hồ chất nhờn / đầm bùn.
      ctx.fillStyle = scene === 'tram-vu-tru' ? 'rgba(178,255,89,0.7)' : 'rgba(93,64,55,0.75)';
      for (let k = 0; k < 14; k++) {
        const t = (now / 1800 + k * 0.137) % 1;
        const x = ((k * 97.3) % 1) * this.width + ((k * 131) % this.width);
        ctx.globalAlpha = 1 - t;
        ctx.beginPath();
        ctx.arc(x % this.width, feet + 4 - t * (feet - top) * 0.4, 2 + t * 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (scene === 'bang-mach') {
      // Vùng lỗi nhấp nháy: vạch đỏ chạy ngang, mạnh lên sau khi chip sai chập.
      const hot = key !== null && rt >= SUSPENSE ? 1 : 0.45;
      for (let k = 0; k < 5; k++) {
        const t = (now / 1300 + k * 0.21) % 1;
        if (Math.sin(now / 70 + k * 3) > 0.6) continue;
        ctx.globalAlpha = 0.25 * hot;
        ctx.fillStyle = '#ff1744';
        ctx.fillRect(0, top + t * (feet - top + 20), this.width, 2 + (k % 2) * 2);
      }
      ctx.globalAlpha = 0.5 * hot + 0.2 * Math.sin(now / 300);
      ctx.fillStyle = '#ff5252';
      ctx.font = `800 ${Math.max(11, this.height / 34)}px ui-monospace, monospace`;
      ctx.fillText('⚠ VÙNG LỖI', this.width * 0.012, top + this.height * 0.035);
    }
    ctx.restore();
  }

  // ---------- Chỗ đứng ----------

  private drawStation(
    scene: SceneId,
    rect: Rect,
    i: number,
    key: number | null,
    rt: number,
    now: number,
  ) {
    const ctx = this.ctx;
    const r: Rect = {
      ...rect,
      x: rect.x + this.shake(i, key, rt, now),
      y: rect.y + this.stationOffset(i, key, rt),
    };
    const isWin = key !== null && rt >= SUSPENSE && i === key;
    const losing = key !== null && rt >= SUSPENSE && i !== key;
    if (!losing) {
      this.drawStationBody(scene, r, i, isWin ? 'win' : 'idle', rt, now);
      return;
    }
    const tb = rt - SUSPENSE;
    if (tb < 150) {
      // Vết nứt lóe sáng.
      this.drawStationBody(scene, r, i, 'idle', rt, now);
      ctx.save();
      ctx.strokeStyle = scene === 'bang-mach' ? '#ff1744' : '#ffffff';
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(tb / 20);
      ctx.beginPath();
      const cx = r.x + r.w / 2;
      ctx.moveTo(cx, r.y - 4);
      for (let k = 1; k <= 5; k++)
        ctx.lineTo(cx + (k % 2 ? -1 : 1) * r.w * 0.04, r.y + (r.h * 1.6 * k) / 5);
      ctx.stroke();
      ctx.restore();
      if (scene === 'bang-mach') this.drawZap(r, now);
      return;
    }
    const t = (tb - 150) / 1000;
    if (t > 0.6) {
      // Chỉ còn đường viền mờ để vẫn biết chỗ của Phương án.
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = scene === 'bang-mach' ? 'rgba(255,82,82,0.45)' : 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2;
      roundRect(ctx, rect.x, rect.y, rect.w, rect.h * 0.6, 8);
      ctx.stroke();
      ctx.restore();
      return;
    }
    // Gãy đôi: hai nửa xoay ra hai bên và rơi theo trọng lực.
    const drop = 0.5 * this.height * 3.2 * t * t;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    ctx.save();
    ctx.globalAlpha = t < 0.25 ? 1 : Math.max(0, 1 - (t - 0.25) / 0.35);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.beginPath();
      if (side < 0) ctx.rect(r.x - r.w, r.y - this.height, r.w * 1.5, this.height * 2);
      else ctx.rect(cx, r.y - this.height, r.w * 1.5, this.height * 2);
      ctx.clip();
      ctx.translate(cx + side * t * r.w * 0.25, cy + drop);
      ctx.rotate(side * t * 0.9);
      ctx.translate(-cx, -cy);
      this.drawStationBody(scene, r, i, 'lose', rt, now);
      ctx.restore();
    }
    ctx.restore();
    if (scene === 'bang-mach' && t < 0.5) this.drawZap(r, now);
    if (scene === 'tram-vu-tru' && t < 0.9) this.drawSmoke(r, tb);
  }

  private drawStationBody(
    scene: SceneId,
    r: Rect,
    i: number,
    state: 'idle' | 'win' | 'lose',
    rt: number,
    now: number,
  ) {
    const ctx = this.ctx;
    const color = OPTION_COLORS[i] as string;
    const isWin = state === 'win';
    ctx.save();
    switch (scene) {
      case 'ben-dao': {
        // Đảo nổi: đáy đá, mặt cỏ, một cây cọ nhỏ; đảo đúng có cỏ vàng óng.
        ctx.fillStyle = '#7a5a3a';
        ctx.beginPath();
        ctx.moveTo(r.x + r.w * 0.06, r.y + r.h * 0.35);
        ctx.lineTo(r.x + r.w * 0.94, r.y + r.h * 0.35);
        ctx.lineTo(r.x + r.w * 0.58, r.y + r.h * 2.1);
        ctx.lineTo(r.x + r.w * 0.4, r.y + r.h * 1.7);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#5d4330';
        ctx.fillRect(r.x + r.w * 0.3, r.y + r.h * 0.7, r.w * 0.08, r.h * 0.2);
        ctx.fillStyle = isWin ? '#ffd54f' : '#4caf50';
        roundRect(ctx, r.x, r.y, r.w, r.h * 0.5, r.h * 0.25);
        ctx.fill();
        ctx.fillStyle = isWin ? '#fff59d' : '#81c784';
        roundRect(ctx, r.x + 4, r.y + 2, r.w - 8, r.h * 0.18, r.h * 0.09);
        ctx.fill();
        ctx.fillStyle = color;
        ctx.fillRect(r.x + r.w * 0.04, r.y + r.h * 0.4, r.w * 0.92, 3);
        break;
      }
      case 'tram-vu-tru': {
        // Bệ phóng có tên lửa; đúng thì tên lửa rời bệ bay vút lên.
        ctx.fillStyle = '#5c6670';
        roundRect(ctx, r.x, r.y, r.w, r.h * 0.4, 6);
        ctx.fill();
        ctx.fillStyle = color;
        ctx.fillRect(r.x + 6, r.y + r.h * 0.12, r.w - 12, 3);
        ctx.fillStyle = '#39424b';
        ctx.fillRect(r.x + r.w * 0.1, r.y + r.h * 0.4, r.w * 0.06, r.h * 1.4);
        ctx.fillRect(r.x + r.w * 0.84, r.y + r.h * 0.4, r.w * 0.06, r.h * 1.4);
        const rx = r.x + r.w - Math.min(26, r.w * 0.12);
        const rh = Math.min(this.height * 0.2, 120);
        const launch = isWin && !this.reduced ? clamp01((rt - SUSPENSE) / 2200) : isWin ? 1 : 0;
        const fly = launch * launch * this.height * 1.2;
        if (fly < this.height) drawRocket(ctx, rx, r.y - fly, rh, color, isWin ? 1 : 0, now);
        break;
      }
      case 'bang-mach': {
        drawChip(ctx, r, color, state, now, this.reduced);
        break;
      }
      case 'hai-trinh': {
        // Thuyền buồm; đúng thì cắm cờ đỏ.
        ctx.fillStyle = '#8d5a2b';
        ctx.beginPath();
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x + r.w, r.y);
        ctx.lineTo(r.x + r.w * 0.86, r.y + r.h * 0.95);
        ctx.lineTo(r.x + r.w * 0.14, r.y + r.h * 0.95);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = color;
        ctx.fillRect(r.x + r.w * 0.06, r.y + r.h * 0.35, r.w * 0.88, 4);
        ctx.fillStyle = '#5d3a1a';
        ctx.fillRect(r.x + r.w * 0.04, r.y + r.h * 0.12, r.w * 0.92, 3);
        const mastX = r.x + r.w * 0.82;
        const mastH = Math.min(this.height * 0.16, 100);
        ctx.fillRect(mastX, r.y - mastH, 3, mastH);
        ctx.fillStyle = '#fdf6e3';
        ctx.beginPath();
        ctx.moveTo(mastX - 2, r.y - mastH);
        ctx.lineTo(mastX - 2, r.y - 10);
        ctx.lineTo(mastX - Math.min(50, r.w * 0.3), r.y - 10);
        ctx.closePath();
        ctx.fill();
        if (isWin) {
          ctx.fillStyle = '#e53935';
          const wave = this.reduced ? 0 : Math.sin(now / 150) * 3;
          ctx.beginPath();
          ctx.moveTo(mastX + 3, r.y - mastH);
          ctx.lineTo(mastX + 30, r.y - mastH + 8 + wave);
          ctx.lineTo(mastX + 3, r.y - mastH + 16);
          ctx.fill();
        }
        break;
      }
      case 'ga-tau': {
        // Toa tàu; đúng thì đèn cửa sổ sáng vàng và xả hơi.
        ctx.fillStyle = color;
        roundRect(ctx, r.x, r.y, r.w, r.h, 8);
        ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.15)';
        ctx.fillRect(r.x, r.y + r.h * 0.78, r.w, r.h * 0.22);
        ctx.fillStyle = isWin ? '#fff59d' : 'rgba(255,255,255,0.75)';
        const wins = Math.max(2, Math.floor(r.w / 46));
        for (let k = 0; k < wins; k++) {
          roundRect(
            ctx,
            r.x + 10 + (k * (r.w - 20)) / wins,
            r.y + r.h * 0.18,
            (r.w - 20) / wins - 8,
            r.h * 0.4,
            4,
          );
          ctx.fill();
        }
        ctx.fillStyle = '#263238';
        for (const wx of [0.2, 0.8]) {
          ctx.beginPath();
          ctx.arc(r.x + r.w * wx, r.y + r.h + 6, 8, 0, Math.PI * 2);
          ctx.fill();
        }
        if (isWin && !this.reduced) this.drawSteam(r.x + r.w * 0.5, r.y, now);
        break;
      }
    }
    ctx.restore();
  }

  private drawBadge(rect: Rect, i: number, count: number, key: number | null, rt: number) {
    const ctx = this.ctx;
    const input = this.input;
    const hidden = input?.fog && input.phase !== 'revealed' && input.phase !== 'ended';
    const showCheck = key === i && rt >= SUSPENSE;
    const label = hidden
      ? (OPTION_LABELS[i] as string)
      : `${showCheck ? '✓ ' : ''}${OPTION_LABELS[i]}  ${count}`;
    const fs = Math.max(13, Math.min(20, this.height / 34));
    const color = OPTION_COLORS[i] as string;
    ctx.save();
    ctx.font = `700 ${fs}px "Be Vietnam Pro", system-ui, sans-serif`;
    const w = ctx.measureText(label).width + fs * 1.4;
    const h = fs * 1.7;
    const x = rect.x + rect.w / 2 - w / 2;
    // Cố định dưới chỗ đứng (không rung, không rơi) để số liệu luôn đọc được.
    const y = rect.y + rect.h * 2.25;
    ctx.fillStyle = color;
    roundRect(ctx, x, y, w, h, h / 2);
    ctx.fill();
    ctx.strokeStyle = showCheck ? '#ffd54f' : 'rgba(255,255,255,0.9)';
    ctx.lineWidth = showCheck ? 3 : 2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + fs * 0.7, y + h / 2 + 1);
    ctx.restore();
  }

  private drawDock(scene: SceneId, d: Rect) {
    const ctx = this.ctx;
    ctx.save();
    const fill: Record<SceneId, string> = {
      'ben-dao': '#e8cf98',
      'tram-vu-tru': '#8a939b',
      'bang-mach': '#00e5ff',
      'hai-trinh': '#a1774a',
      'ga-tau': '#b0bec5',
    };
    ctx.fillStyle = fill[scene];
    if (scene === 'bang-mach') {
      ctx.shadowColor = '#00e5ff';
      ctx.shadowBlur = 10;
      ctx.globalAlpha = 0.7;
    }
    roundRect(ctx, d.x, d.y, d.w, Math.max(6, d.h), 6);
    ctx.fill();
    ctx.restore();
  }

  private drawFog(rects: Rect[]) {
    const ctx = this.ctx;
    const top = Math.min(...rects.map((r) => r.y)) - this.height * 0.3;
    const bottom = Math.max(...rects.map((r) => r.y)) + this.height * 0.14;
    ctx.save();
    const g = ctx.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, 'rgba(235,240,245,0)');
    g.addColorStop(0.3, 'rgba(235,240,245,0.6)');
    g.addColorStop(0.7, 'rgba(235,240,245,0.6)');
    g.addColorStop(1, 'rgba(235,240,245,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, top, this.width, bottom - top);
    ctx.fillStyle = '#37474f';
    ctx.font = `600 ${Math.max(14, this.height / 30)}px "Be Vietnam Pro", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(
      'Lựa chọn của mọi người đang được giữ kín đến lúc Hé lộ',
      this.width / 2,
      top + (bottom - top) * 0.25,
    );
    ctx.restore();
  }

  // ---------- Sinh vật của vùng nguy hiểm ----------

  /**
   * Mỗi cột Phương án có một sinh vật bên dưới. Trước Hé lộ: lượn lờ, ló mắt (gây hồi hộp). Sau mốc gãy: dưới cột sai
   * thì đớp hụt / quấn / nhún nhảy quanh người rơi; dưới cột đúng thì lặn mất, tiu nghỉu.
   */
  private drawCreatures(
    scene: SceneId,
    rects: Rect[],
    key: number | null,
    rt: number,
    now: number,
  ) {
    const { feet } = this.danger();
    const s = Math.max(10, Math.min(this.height * 0.06, (rects[0]?.w ?? 100) * 0.15));
    rects.forEach((r, i) => {
      const cx = r.x + r.w / 2;
      const after = key !== null && rt >= SUSPENSE;
      const loseCol = after && i !== key;
      const winCol = after && i === key;
      const drift = this.reduced ? 0 : Math.sin(now / 2100 + i * 2.1) * r.w * 0.28;
      const x = loseCol ? cx + r.w * 0.5 : cx + drift;
      // Hoạt động mạnh trong 2,5 giây sau khi người rơi chạm vùng.
      const landAt = SUSPENSE + HANG + fallMs(scene);
      const act = loseCol && !this.reduced ? clamp01(1 - Math.abs(rt - landAt - 900) / 1300) : 0;
      const sink = winCol ? clamp01((rt - SUSPENSE) / 700) : 0;
      const y = feet + s * 0.15 + sink * s * 1.6;
      if (sink >= 1) return;
      const ctx = this.ctx;
      ctx.save();
      ctx.globalAlpha = 1 - sink;
      switch (scene) {
        case 'ben-dao':
          drawCroc(
            ctx,
            x,
            y,
            s,
            act > 0 ? Math.abs(Math.sin(now / 110)) * act : 0.08,
            -1,
            now,
            winCol,
          );
          break;
        case 'hai-trinh':
          drawOctopus(ctx, x, y, s, act, now, i);
          break;
        case 'tram-vu-tru':
          drawAlien(ctx, x, y, s, act, now, i);
          break;
        case 'bang-mach':
          for (let k = 0; k < 3; k++) {
            const bx =
              x - r.w * 0.35 + ((now / (act > 0 ? 6 : 22) + k * 60 + i * 37) % (r.w * 0.9));
            drawBug(ctx, bx, feet + s * 0.1 - k * s * 0.35, s * 0.55, now, k + i);
          }
          break;
        case 'ga-tau':
          drawFrog(ctx, x, y, s, act, now, i);
          drawFrog(ctx, x - r.w * 0.9, y + s * 0.2, s * 0.8, loseCol ? act : 0, now + 400, i + 3);
          break;
      }
      ctx.restore();
    });
  }

  // ---------- Nhân vật ----------

  private drawItem(
    d: DrawItem,
    scene: SceneId,
    now: number,
    input: StageInput,
    roomy: boolean,
    drawn: { id: string; x: number; y: number; r: number }[],
  ) {
    const ctx = this.ctx;
    const { p, x, y, size } = d;
    const img = this.sprite(p.avatar, size, d.expr);
    const W = img.width / this.dpr;
    const H = img.height / this.dpr;
    const bob =
      this.reduced || d.fate !== 'none' ? 0 : Math.sin(now / 500 + d.s.phase) * size * 0.04;
    const highlight = input.highlightId === p.id;
    ctx.save();
    if (!p.online) ctx.globalAlpha = 0.4;
    if (d.falling && scene === 'tram-vu-tru') drawParachute(ctx, x, y, size);
    if (d.landed) this.drawPuddle(scene, x, y, size);
    ctx.translate(x, y + bob);
    if (d.rot) {
      ctx.translate(0, -H / 2);
      ctx.rotate(d.rot);
      ctx.translate(0, H / 2);
    }
    ctx.scale(1 + (1 - d.squash) * 0.6, d.squash);
    if (d.fate === 'win' && !this.reduced) {
      ctx.shadowColor = scene === 'bang-mach' ? '#39ff88' : '#ffe082';
      ctx.shadowBlur = size * 0.6;
    }
    ctx.drawImage(img, -W / 2, -H, W, H);
    ctx.restore();
    if (d.landed) this.drawAccessory(scene, x, y, size, now, d.s);
    if (d.fate === 'sleep') this.drawZzz(x, y - H, size, now, d.s);
    if (p.committed && d.fate === 'none') this.drawFlag(x, y - H, size, p.avatar.hue);
    if (highlight) {
      ctx.save();
      ctx.strokeStyle = '#ffeb3b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y - H * 0.5, size * 0.85, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    drawn.push({ id: p.id, x, y: y - size * 0.4, r: size * 0.6 });
    if (input.showNames && (roomy || highlight) && !d.falling) {
      this.drawLabel(p.name, x, y + size * 0.62, size, highlight);
    }
  }

  /** Vũng dưới chân người đã rơi (nước, chất nhờn, bùn, vòng lỗi đỏ). */
  private drawPuddle(scene: SceneId, x: number, y: number, size: number) {
    const ctx = this.ctx;
    const fill: Record<SceneId, string> = {
      'ben-dao': 'rgba(10,120,130,0.9)',
      'hai-trinh': 'rgba(35,95,140,0.9)',
      'tram-vu-tru': 'rgba(118,255,3,0.75)',
      'bang-mach': 'rgba(255,23,68,0.45)',
      'ga-tau': 'rgba(78,52,46,0.9)',
    };
    ctx.save();
    ctx.fillStyle = fill[scene];
    ctx.beginPath();
    ctx.ellipse(x, y - size * 0.05, size * 0.55, size * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** Đồ đi kèm sau khi rơi: phao, thùng gỗ, vết nhờn, tóc dựng và lọ lem, vết bùn. */
  private drawAccessory(scene: SceneId, x: number, y: number, size: number, now: number, s: Sim) {
    const ctx = this.ctx;
    ctx.save();
    switch (scene) {
      case 'ben-dao': {
        ctx.lineWidth = size * 0.18;
        for (let k = 0; k < 4; k++) {
          ctx.strokeStyle = k % 2 ? '#ffffff' : '#ff7043';
          ctx.beginPath();
          ctx.ellipse(
            x,
            y - size * 0.3,
            size * 0.5,
            size * 0.18,
            0,
            (k * Math.PI) / 2,
            ((k + 1) * Math.PI) / 2,
          );
          ctx.stroke();
        }
        break;
      }
      case 'hai-trinh': {
        ctx.fillStyle = '#8d6e63';
        roundRect(ctx, x - size * 0.42, y - size * 0.5, size * 0.84, size * 0.48, size * 0.12);
        ctx.fill();
        ctx.fillStyle = '#4e342e';
        ctx.fillRect(x - size * 0.42, y - size * 0.4, size * 0.84, size * 0.06);
        ctx.fillRect(x - size * 0.42, y - size * 0.16, size * 0.84, size * 0.06);
        break;
      }
      case 'tram-vu-tru': {
        ctx.fillStyle = 'rgba(118,255,3,0.85)';
        for (const [dx, dy, r] of [
          [-0.18, -0.95, 0.09],
          [0.15, -0.55, 0.11],
          [-0.1, -0.35, 0.08],
        ] as const) {
          ctx.beginPath();
          ctx.arc(x + dx * size, y + dy * size, r * size, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'bang-mach': {
        // Tóc dựng đứng, mặt lọ lem, khói nhỏ.
        const top = y - size * 1.32;
        ctx.strokeStyle = '#3e2723';
        ctx.lineWidth = Math.max(1, size * 0.06);
        for (let k = -2; k <= 2; k++) {
          const wob = this.reduced ? 0 : Math.sin(now / 70 + k + s.phase) * size * 0.04;
          ctx.beginPath();
          ctx.moveTo(x + k * size * 0.1, top + size * 0.05);
          ctx.lineTo(x + k * size * 0.17 + wob, top - size * 0.3);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(40,40,40,0.55)';
        ctx.beginPath();
        ctx.arc(x - size * 0.12, y - size * 0.92, size * 0.09, 0, Math.PI * 2);
        ctx.arc(x + size * 0.14, y - size * 0.86, size * 0.07, 0, Math.PI * 2);
        ctx.fill();
        if (!this.reduced) {
          const t = (now / 1500 + s.phase) % 1;
          ctx.globalAlpha = (1 - t) * 0.5;
          ctx.fillStyle = '#9e9e9e';
          ctx.beginPath();
          ctx.arc(
            x + size * 0.2,
            top - size * 0.3 - t * size,
            size * (0.12 + t * 0.2),
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
        break;
      }
      case 'ga-tau': {
        ctx.fillStyle = 'rgba(93,64,55,0.85)';
        for (const [dx, dy, r] of [
          [-0.2, -0.5, 0.12],
          [0.18, -0.3, 0.1],
          [0.08, -1.05, 0.07],
        ] as const) {
          ctx.beginPath();
          ctx.arc(x + dx * size, y + dy * size, r * size, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
    }
    ctx.restore();
  }

  private sprite(a: Avatar, rawSize: number, expr: Expr) {
    const size = Math.max(5, Math.round(rawSize));
    const key = `${a.hue}:${a.extra}:${size}:${expr}`;
    let c = this.sprites.get(key);
    if (c) return c;
    if (this.sprites.size > 5000) this.sprites.clear();
    c = document.createElement('canvas');
    const W = Math.ceil(size * 1.5);
    const H = Math.ceil(size * 1.75);
    c.width = W * this.dpr;
    c.height = H * this.dpr;
    const g = c.getContext('2d') as CanvasRenderingContext2D;
    g.scale(this.dpr, this.dpr);
    paintAvatar(g, a, size, W / 2, H, expr);
    this.sprites.set(key, c);
    return c;
  }

  private drawLabel(name: string, x: number, y: number, size: number, strong: boolean) {
    const fs = Math.max(10, Math.min(14, size * 0.5));
    const key = `${name}:${fs}:${strong}`;
    let c = this.labels.get(key);
    if (!c) {
      c = document.createElement('canvas');
      const m = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
      m.font = `600 ${fs}px "Be Vietnam Pro", system-ui, sans-serif`;
      const w = Math.ceil(m.measureText(name).width + 8);
      const h = Math.ceil(fs + 6);
      c.width = w * this.dpr;
      c.height = h * this.dpr;
      const g = c.getContext('2d') as CanvasRenderingContext2D;
      g.scale(this.dpr, this.dpr);
      g.fillStyle = strong ? '#ffeb3b' : 'rgba(255,255,255,0.88)';
      roundRect(g, 0, 0, w, h, 4);
      g.fill();
      g.fillStyle = '#13212a';
      g.font = m.font;
      g.textBaseline = 'middle';
      g.fillText(name, 4, h / 2 + 1);
      this.labels.set(key, c);
    }
    this.ctx.drawImage(c, x - c.width / this.dpr / 2, y, c.width / this.dpr, c.height / this.dpr);
  }

  private drawFlag(x: number, top: number, size: number, hue: number) {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = '#37474f';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x + size * 0.3, top + size * 0.5);
    ctx.lineTo(x + size * 0.3, top - size * 0.2);
    ctx.stroke();
    ctx.fillStyle = `hsl(${hue} 70% 45%)`;
    ctx.beginPath();
    ctx.moveTo(x + size * 0.3, top - size * 0.2);
    ctx.lineTo(x + size * 0.62, top - size * 0.08);
    ctx.lineTo(x + size * 0.3, top + size * 0.04);
    ctx.fill();
    ctx.restore();
  }

  private drawZzz(x: number, top: number, size: number, now: number, s: Sim) {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = '#546e7a';
    ctx.font = `700 ${Math.max(9, size * 0.45)}px system-ui, sans-serif`;
    const t = this.reduced ? 0 : ((now / 1200 + s.phase) % 1) * size * 0.5;
    ctx.globalAlpha = 0.8;
    ctx.fillText('z', x + size * 0.3, top - t);
    ctx.fillText('z', x + size * 0.5, top - size * 0.3 - t);
    ctx.restore();
  }

  // ---------- Hiệu ứng phụ ----------

  private drawParticles() {
    const ctx = this.ctx;
    if (this.particles.length === 0) return;
    ctx.save();
    for (const p of this.particles) {
      if (p.shape !== 'star') p.vy += 0.28;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.life -= p.decay;
      p.spin += 0.2;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      if (p.shape === 'dot') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'star') {
        star(ctx, p.x, p.y, p.size * (0.6 + 0.4 * Math.sin(p.spin)));
      } else if (p.shape === 'glyph' && p.glyph) {
        ctx.font = `800 ${p.size * 3}px "Be Vietnam Pro", system-ui, sans-serif`;
        ctx.fillText(p.glyph, p.x, p.y);
      } else {
        ctx.fillRect(p.x, p.y, p.size, p.size * (0.4 + Math.abs(Math.sin(p.spin)) * 0.6));
      }
    }
    ctx.restore();
    this.particles = this.particles.filter((p) => p.life > 0 && p.y < this.height + 20);
  }

  private drawZap(r: Rect, now: number) {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = '#fff176';
    ctx.lineWidth = 2;
    ctx.shadowColor = '#ff1744';
    ctx.shadowBlur = 12;
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      let x = r.x + r.w * (0.15 + 0.23 * k);
      let y = r.y - 44;
      ctx.moveTo(x, y);
      for (let j = 0; j < 5; j++) {
        x += (Math.sin(now / 25 + j * 7 + k) * r.w) / 12;
        y += 12;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Tia dữ liệu bắn lên từ chip đúng. */
  private drawDataBeams(r: Rect, lift: number, now: number) {
    if (this.reduced) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.lineWidth = 3;
    ctx.shadowColor = '#39ff88';
    ctx.shadowBlur = 12;
    ctx.setLineDash([10, 14]);
    for (let k = 0; k < 5; k++) {
      const x = r.x + r.w * (0.1 + 0.2 * k);
      ctx.strokeStyle = k % 2 ? '#00e5ff' : '#39ff88';
      ctx.lineDashOffset = now / (8 + k);
      ctx.beginPath();
      ctx.moveTo(x, r.y + lift);
      ctx.lineTo(x, 0);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawSmoke(r: Rect, tb: number) {
    const ctx = this.ctx;
    ctx.save();
    for (let k = 0; k < 6; k++) {
      const t = (tb / 1500 + k / 6) % 1;
      ctx.globalAlpha = (1 - t) * 0.5;
      ctx.fillStyle = '#b0bec5';
      ctx.beginPath();
      ctx.arc(r.x + r.w * (0.2 + 0.12 * k), r.y - t * 60, 8 + t * 18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawSteam(x: number, y: number, now: number) {
    const ctx = this.ctx;
    ctx.save();
    for (let k = 0; k < 4; k++) {
      const t = (now / 1400 + k / 4) % 1;
      ctx.globalAlpha = (1 - t) * 0.7;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x + t * 30, y - 10 - t * 70, 6 + t * 16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// ---------- Hàm vẽ tĩnh ----------

function roundRect(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  g.beginPath();
  g.roundRect(x, y, w, h, Math.max(0, Math.min(r, h / 2, w / 2)));
}

function star(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const rr = k % 2 ? r * 0.35 : r;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
  g.fill();
}

/** Nhân vật theo nét mặt: bình thường, reo vui (tay giơ chữ V), hoảng (mắt tròn, tay giơ thẳng), chóng mặt (mắt xoáy). */
function paintAvatar(
  g: CanvasRenderingContext2D,
  a: Avatar,
  size: number,
  cx: number,
  H: number,
  expr: Expr,
) {
  const body = `hsl(${a.hue} 62% 52%)`;
  const shoulderY = H - size * 0.64;
  // Tay (vẽ trước thân).
  g.strokeStyle = body;
  g.lineCap = 'round';
  g.lineWidth = Math.max(2, size * 0.14);
  g.beginPath();
  if (expr === 'happy') {
    g.moveTo(cx - size * 0.3, shoulderY);
    g.lineTo(cx - size * 0.62, H - size * 1.3);
    g.moveTo(cx + size * 0.3, shoulderY);
    g.lineTo(cx + size * 0.62, H - size * 1.3);
  } else if (expr === 'scared') {
    g.moveTo(cx - size * 0.3, shoulderY);
    g.lineTo(cx - size * 0.45, H - size * 1.42);
    g.moveTo(cx + size * 0.3, shoulderY);
    g.lineTo(cx + size * 0.45, H - size * 1.42);
  } else {
    g.moveTo(cx - size * 0.32, shoulderY);
    g.lineTo(cx - size * 0.42, H - size * 0.22);
    g.moveTo(cx + size * 0.32, shoulderY);
    g.lineTo(cx + size * 0.42, H - size * 0.22);
  }
  g.stroke();
  // Thân.
  g.fillStyle = body;
  roundRect(g, cx - size * 0.36, H - size * 0.72, size * 0.72, size * 0.66, size * 0.2);
  g.fill();
  // Đầu.
  const hy = H - size * 0.98;
  g.fillStyle = '#ffdcb5';
  g.beginPath();
  g.arc(cx, hy, size * 0.34, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.25)';
  g.lineWidth = 1;
  g.stroke();
  // Mắt và miệng.
  const ink = '#263238';
  g.fillStyle = ink;
  g.strokeStyle = ink;
  g.lineWidth = Math.max(1, size * 0.05);
  const eye = (dx: number) => cx + size * dx;
  if (expr === 'happy') {
    for (const dx of [-0.12, 0.12]) {
      g.beginPath();
      g.arc(eye(dx), hy - size * 0.01, size * 0.06, Math.PI * 1.1, Math.PI * 1.9);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(cx - size * 0.13, hy + size * 0.08);
    g.arc(cx, hy + size * 0.08, size * 0.13, 0, Math.PI);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,99,132,0.45)';
    for (const dx of [-0.22, 0.22]) {
      g.beginPath();
      g.arc(eye(dx), hy + size * 0.07, size * 0.05, 0, Math.PI * 2);
      g.fill();
    }
  } else if (expr === 'scared') {
    for (const dx of [-0.12, 0.12]) {
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(eye(dx), hy - size * 0.03, size * 0.08, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = ink;
      g.beginPath();
      g.arc(eye(dx), hy - size * 0.03, Math.max(0.8, size * 0.03), 0, Math.PI * 2);
      g.fill();
    }
    g.beginPath();
    g.ellipse(cx, hy + size * 0.15, size * 0.06, size * 0.08, 0, 0, Math.PI * 2);
    g.fill();
    // Giọt mồ hôi.
    g.fillStyle = '#4fc3f7';
    g.beginPath();
    g.arc(cx + size * 0.3, hy - size * 0.12, size * 0.05, 0, Math.PI * 2);
    g.fill();
  } else if (expr === 'dizzy') {
    for (const dx of [-0.12, 0.12]) {
      g.beginPath();
      g.arc(eye(dx), hy - size * 0.01, size * 0.07, 0, Math.PI * 1.6);
      g.stroke();
      g.beginPath();
      g.arc(eye(dx), hy - size * 0.01, size * 0.03, 0, Math.PI * 1.6);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(cx - size * 0.1, hy + size * 0.15);
    g.quadraticCurveTo(cx - size * 0.05, hy + size * 0.1, cx, hy + size * 0.15);
    g.quadraticCurveTo(cx + size * 0.05, hy + size * 0.2, cx + size * 0.1, hy + size * 0.15);
    g.stroke();
  } else {
    for (const dx of [-0.12, 0.12]) {
      g.beginPath();
      g.arc(eye(dx), hy - size * 0.02, Math.max(1, size * 0.045), 0, Math.PI * 2);
      g.fill();
    }
    g.beginPath();
    g.arc(cx, hy + size * 0.08, size * 0.08, 0.15 * Math.PI, 0.85 * Math.PI);
    g.stroke();
  }
  // Phụ kiện.
  if (a.extra === 1) {
    g.fillStyle = `hsl(${(a.hue + 180) % 360} 55% 40%)`;
    g.fillRect(cx - size * 0.3, H - size * 1.32, size * 0.6, size * 0.12);
    g.fillRect(cx - size * 0.2, H - size * 1.48, size * 0.4, size * 0.18);
  } else if (a.extra === 2) {
    g.fillStyle = '#e53935';
    g.beginPath();
    g.moveTo(cx, H - size * 0.66);
    g.lineTo(cx - size * 0.16, H - size * 0.74);
    g.lineTo(cx - size * 0.16, H - size * 0.58);
    g.moveTo(cx, H - size * 0.66);
    g.lineTo(cx + size * 0.16, H - size * 0.74);
    g.lineTo(cx + size * 0.16, H - size * 0.58);
    g.fill();
  } else if (a.extra === 3 && expr !== 'dizzy') {
    g.strokeStyle = ink;
    g.lineWidth = Math.max(1, size * 0.04);
    for (const dx of [-0.12, 0.12]) {
      g.beginPath();
      g.arc(eye(dx), hy - size * 0.02, size * 0.09, 0, Math.PI * 2);
      g.stroke();
    }
  }
}

/** Con chip neon: thân xanh đêm, viền phát sáng theo màu Phương án, chân bạc, lõi có lưới; đúng thì sáng xanh lá. */
function drawChip(
  g: CanvasRenderingContext2D,
  r: Rect,
  color: string,
  state: 'idle' | 'win' | 'lose',
  now: number,
  reduced: boolean,
) {
  const win = state === 'win';
  const glow = win ? '#39ff88' : state === 'lose' ? '#ff1744' : color;
  const pulse = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(now / 420);
  g.save();
  // Chân trên và dưới.
  g.fillStyle = win ? '#b9f6ca' : '#8fa3c7';
  const pins = Math.max(5, Math.floor(r.w / 16));
  for (let k = 0; k < pins; k++) {
    const px = r.x + 10 + (k * (r.w - 20)) / (pins - 1) - 2;
    g.fillRect(px, r.y - 5, 4, 5);
    g.fillRect(px, r.y + r.h, 4, 6);
  }
  // Thân.
  const grad = g.createLinearGradient(0, r.y, 0, r.y + r.h);
  grad.addColorStop(0, win ? '#0f5a3a' : '#1a2350');
  grad.addColorStop(1, win ? '#06331f' : '#0c1030');
  g.fillStyle = grad;
  g.shadowColor = glow;
  g.shadowBlur = reduced ? 8 : win ? 26 + 10 * pulse : 10 + 6 * pulse;
  roundRect(g, r.x, r.y, r.w, r.h, 6);
  g.fill();
  g.shadowBlur = 0;
  g.strokeStyle = glow;
  g.lineWidth = 2.5;
  g.stroke();
  // Lõi chip: ô vuông nhỏ có lưới.
  const cw = Math.min(r.h * 0.7, r.w * 0.3);
  const cx = r.x + r.w / 2 - cw / 2;
  const cy = r.y + (r.h - cw * 0.7) / 2;
  g.strokeStyle = win ? 'rgba(185,246,202,0.8)' : 'rgba(143,163,199,0.55)';
  g.lineWidth = 1;
  roundRect(g, cx, cy, cw, cw * 0.7, 3);
  g.stroke();
  for (let k = 1; k < 4; k++) {
    g.beginPath();
    g.moveTo(cx + (cw * k) / 4, cy);
    g.lineTo(cx + (cw * k) / 4, cy + cw * 0.7);
    g.stroke();
  }
  // Dải LED trên mép chip: chạy đèn khi chờ, sáng hết khi đúng.
  const leds = Math.max(4, Math.floor(r.w / 22));
  for (let k = 0; k < leds; k++) {
    const on = win || (!reduced && state === 'idle' && Math.floor(now / 140) % leds === k);
    g.fillStyle = on ? (win ? '#39ff88' : color) : 'rgba(255,255,255,0.15)';
    g.beginPath();
    g.arc(
      r.x + 10 + (k * (r.w - 20)) / Math.max(1, leds - 1),
      r.y + r.h * 0.22,
      2.2,
      0,
      Math.PI * 2,
    );
    g.fill();
  }
  g.restore();
}

function drawRocket(
  g: CanvasRenderingContext2D,
  x: number,
  base: number,
  h: number,
  color: string,
  flame: number,
  now: number,
) {
  const w = h * 0.22;
  g.save();
  g.fillStyle = '#eceff1';
  g.beginPath();
  g.moveTo(x, base - h);
  g.quadraticCurveTo(x + w / 2, base - h * 0.75, x + w / 2, base - h * 0.2);
  g.lineTo(x - w / 2, base - h * 0.2);
  g.quadraticCurveTo(x - w / 2, base - h * 0.75, x, base - h);
  g.fill();
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x - w / 2, base - h * 0.35);
  g.lineTo(x - w, base - h * 0.08);
  g.lineTo(x - w / 2, base - h * 0.2);
  g.moveTo(x + w / 2, base - h * 0.35);
  g.lineTo(x + w, base - h * 0.08);
  g.lineTo(x + w / 2, base - h * 0.2);
  g.fill();
  g.fillStyle = '#4fc3f7';
  g.beginPath();
  g.arc(x, base - h * 0.62, w * 0.22, 0, Math.PI * 2);
  g.fill();
  if (flame) {
    const f = 0.7 + 0.3 * Math.sin(now / 50);
    g.fillStyle = '#ff9800';
    g.beginPath();
    g.moveTo(x - w * 0.4, base - h * 0.2);
    g.lineTo(x, base - h * 0.2 + h * 0.5 * f);
    g.lineTo(x + w * 0.4, base - h * 0.2);
    g.fill();
    g.fillStyle = '#ffeb3b';
    g.beginPath();
    g.moveTo(x - w * 0.2, base - h * 0.2);
    g.lineTo(x, base - h * 0.2 + h * 0.28 * f);
    g.lineTo(x + w * 0.2, base - h * 0.2);
    g.fill();
  }
  g.restore();
}

function drawParachute(g: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const top = y - size * 2.6;
  g.save();
  g.fillStyle = '#ffca28';
  g.beginPath();
  g.arc(x, top, size * 0.8, Math.PI, 0);
  g.fill();
  g.fillStyle = '#ef5350';
  g.beginPath();
  g.arc(x, top, size * 0.8, Math.PI * 1.33, Math.PI * 1.66);
  g.lineTo(x, top);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.8)';
  g.lineWidth = 1;
  for (const dx of [-0.75, 0, 0.75]) {
    g.beginPath();
    g.moveTo(x + size * dx, top);
    g.lineTo(x, y - size * 1.2);
    g.stroke();
  }
  g.restore();
}

/** Cá sấu hoạt hình chỉ ló đầu: hàm trên mở ra đớp hụt; dưới cột đúng thì nhắm mắt tiu nghỉu. */
function drawCroc(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  open: number,
  facing: number,
  now: number,
  sulk: boolean,
) {
  g.save();
  g.translate(x, y);
  g.scale(-facing, 1);
  // Lưng gồ dưới nước.
  g.fillStyle = '#2e7d32';
  g.beginPath();
  g.ellipse(s * 1.2, -s * 0.05, s * 1.3, s * 0.25, 0, Math.PI, 0);
  g.fill();
  // Hàm dưới.
  g.fillStyle = '#43a047';
  roundRect(g, -s * 1.7, -s * 0.2, s * 1.9, s * 0.3, s * 0.15);
  g.fill();
  // Miệng hồng và răng khi mở.
  const ang = open * 0.65;
  if (ang > 0.05) {
    g.fillStyle = '#f48fb1';
    g.beginPath();
    g.moveTo(0, -s * 0.2);
    g.lineTo(-s * 1.6, -s * 0.2);
    g.lineTo(-s * 1.6 * Math.cos(ang), -s * 0.2 - s * 1.6 * Math.sin(ang));
    g.closePath();
    g.fill();
  }
  g.save();
  g.translate(s * 0.1, -s * 0.2);
  g.rotate(-ang);
  g.fillStyle = '#66bb6a';
  roundRect(g, -s * 1.8, -s * 0.34, s * 2.0, s * 0.36, s * 0.17);
  g.fill();
  if (ang > 0.05) {
    g.fillStyle = '#ffffff';
    for (let k = 0; k < 5; k++) {
      const tx = -s * 1.65 + k * s * 0.3;
      g.beginPath();
      g.moveTo(tx, 0);
      g.lineTo(tx + s * 0.08, s * 0.14);
      g.lineTo(tx + s * 0.16, 0);
      g.fill();
    }
  }
  // Lỗ mũi.
  g.fillStyle = '#1b5e20';
  g.beginPath();
  g.arc(-s * 1.6, -s * 0.28, s * 0.05, 0, Math.PI * 2);
  g.fill();
  // Mắt lồi.
  for (const ex of [-s * 0.15, s * 0.22]) {
    g.fillStyle = '#66bb6a';
    g.beginPath();
    g.arc(ex, -s * 0.42, s * 0.2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(ex, -s * 0.45, s * 0.13, 0, Math.PI * 2);
    g.fill();
    if (sulk) {
      g.fillStyle = '#66bb6a';
      g.fillRect(ex - s * 0.14, -s * 0.6, s * 0.28, s * 0.15);
    }
    g.fillStyle = '#1b1b1b';
    g.beginPath();
    g.arc(ex - s * 0.03 + Math.sin(now / 700) * s * 0.03, -s * 0.43, s * 0.06, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  g.restore();
}

function drawOctopus(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  act: number,
  now: number,
  i: number,
) {
  g.save();
  g.strokeStyle = '#8e24aa';
  g.lineCap = 'round';
  g.lineWidth = s * 0.22;
  for (let k = 0; k < 4; k++) {
    const bx = x + (k - 1.5) * s * 0.5;
    const reach = s * (0.8 + act * 1.4);
    const wave = Math.sin(now / (act > 0 ? 120 : 600) + k * 1.3 + i) * s * 0.5;
    g.beginPath();
    g.moveTo(bx, y);
    g.quadraticCurveTo(
      bx + wave,
      y - reach * 0.6,
      bx + wave * 1.4 + (k - 1.5) * s * 0.3,
      y - reach,
    );
    g.stroke();
  }
  g.fillStyle = '#ab47bc';
  g.beginPath();
  g.ellipse(x, y - s * 0.15, s * 0.7, s * 0.55, 0, Math.PI, 0);
  g.fill();
  g.fillStyle = '#ffffff';
  for (const dx of [-0.25, 0.25]) {
    g.beginPath();
    g.arc(x + dx * s, y - s * 0.35, s * 0.15, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = '#1b1b1b';
  for (const dx of [-0.25, 0.25]) {
    g.beginPath();
    g.arc(x + dx * s, y - s * 0.33, s * 0.07, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

function drawAlien(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  act: number,
  now: number,
  i: number,
) {
  const stretch = 1 + act * 0.5 * Math.abs(Math.sin(now / 110 + i));
  g.save();
  g.fillStyle = '#76ff03';
  g.beginPath();
  g.ellipse(x, y - s * 0.4 * stretch, s * 0.6, s * 0.55 * stretch, 0, Math.PI, 0);
  g.lineTo(x + s * 0.6, y);
  g.lineTo(x - s * 0.6, y);
  g.fill();
  g.strokeStyle = '#64dd17';
  g.lineWidth = s * 0.08;
  g.beginPath();
  g.moveTo(x, y - s * 0.95 * stretch);
  g.lineTo(x + s * 0.15, y - s * 1.3 * stretch);
  g.stroke();
  g.fillStyle = '#ff4081';
  g.beginPath();
  g.arc(x + s * 0.15, y - s * 1.3 * stretch, s * 0.1, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(x, y - s * 0.55 * stretch, s * 0.24, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#1b1b1b';
  g.beginPath();
  g.arc(x + Math.sin(now / 500 + i) * s * 0.08, y - s * 0.55 * stretch, s * 0.1, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function drawBug(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  now: number,
  k: number,
) {
  g.save();
  g.strokeStyle = '#ff8a80';
  g.lineWidth = Math.max(1, s * 0.08);
  const step = Math.sin(now / 60 + k) * s * 0.15;
  for (let j = -1; j <= 1; j++) {
    g.beginPath();
    g.moveTo(x + j * s * 0.3, y - s * 0.2);
    g.lineTo(x + j * s * 0.4 + step, y + s * 0.1);
    g.moveTo(x + j * s * 0.3, y - s * 0.2);
    g.lineTo(x + j * s * 0.4 - step, y - s * 0.55);
    g.stroke();
  }
  g.fillStyle = '#b71c1c';
  g.beginPath();
  g.ellipse(x, y - s * 0.2, s * 0.5, s * 0.32, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#ff5252';
  g.beginPath();
  g.moveTo(x - s * 0.05, y - s * 0.5);
  g.lineTo(x - s * 0.05, y + s * 0.1);
  g.stroke();
  g.fillStyle = '#ff1744';
  g.shadowColor = '#ff1744';
  g.shadowBlur = 6;
  g.beginPath();
  g.arc(x + s * 0.5, y - s * 0.22, s * 0.16, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function drawFrog(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  act: number,
  now: number,
  i: number,
) {
  const hop = act > 0 ? Math.abs(Math.sin(now / 160 + i)) * s * 0.9 * act : 0;
  const fy = y - hop;
  g.save();
  g.fillStyle = '#7cb342';
  g.beginPath();
  g.ellipse(x, fy - s * 0.3, s * 0.6, s * 0.38, 0, 0, Math.PI * 2);
  g.fill();
  for (const dx of [-0.28, 0.28]) {
    g.fillStyle = '#7cb342';
    g.beginPath();
    g.arc(x + dx * s, fy - s * 0.66, s * 0.18, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(x + dx * s, fy - s * 0.68, s * 0.12, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#1b1b1b';
    g.beginPath();
    g.arc(x + dx * s, fy - s * 0.68, s * 0.06, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = '#33691e';
  g.lineWidth = Math.max(1, s * 0.06);
  g.beginPath();
  g.arc(x, fy - s * 0.35, s * 0.3, 0.2 * Math.PI, 0.8 * Math.PI);
  g.stroke();
  if (act > 0.4 && Math.sin(now / 160 + i) > 0.7) {
    g.strokeStyle = '#f06292';
    g.lineWidth = Math.max(2, s * 0.1);
    g.beginPath();
    g.moveTo(x, fy - s * 0.25);
    g.lineTo(x - s * 1.4, fy - s * 0.7);
    g.stroke();
  }
  g.restore();
}

function pointAt(pts: [number, number][], d: number): [number, number] {
  let left = d;
  for (let k = 1; k < pts.length; k++) {
    const [ax, ay] = pts[k - 1] as [number, number];
    const [bx, by] = pts[k] as [number, number];
    const seg = Math.hypot(bx - ax, by - ay);
    if (left <= seg) {
      const t = seg ? left / seg : 0;
      return [ax + (bx - ax) * t, ay + (by - ay) * t];
    }
    left -= seg;
  }
  return (pts[pts.length - 1] ?? [0, 0]) as [number, number];
}

/** Vẽ nền tĩnh theo Cảnh (một lần mỗi cỡ màn). Trả về các đường mạch để Bảng mạch chạy gói dữ liệu. */
function paintBackground(g: CanvasRenderingContext2D, scene: SceneId, w: number, h: number) {
  const traces: { pts: [number, number][]; len: number }[] = [];
  const sky = (a: string, b: string) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, a);
    grad.addColorStop(1, b);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  };
  const rand = mulberry(7);
  const top = h * 0.72;
  switch (scene) {
    case 'ben-dao': {
      sky('#8fd3ff', '#e3f4ff');
      g.fillStyle = '#ffe082';
      g.beginPath();
      g.arc(w * 0.9, h * 0.12, Math.min(w, h) * 0.055, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#b7c9d6';
      mountains(g, w, top, h * 0.2, rand);
      // Hồ cá sấu: nước sâu dần.
      const water = g.createLinearGradient(0, top, 0, h);
      water.addColorStop(0, '#22b3a6');
      water.addColorStop(1, '#0b6f73');
      g.fillStyle = water;
      g.fillRect(0, top, w, h - top);
      // Bãi cát làm bến.
      g.fillStyle = '#f3dcaa';
      g.fillRect(0, h * 0.95, w, h * 0.05);
      // Lau sậy hai bên.
      g.strokeStyle = '#558b2f';
      g.lineWidth = 2;
      for (let k = 0; k < 18; k++) {
        const x = k < 9 ? rand() * w * 0.05 : w - rand() * w * 0.05;
        g.beginPath();
        g.moveTo(x, h * 0.95);
        g.quadraticCurveTo(x + 4, h * 0.85, x + (rand() - 0.5) * 14, h * 0.78);
        g.stroke();
      }
      break;
    }
    case 'tram-vu-tru': {
      sky('#0b1026', '#24305e');
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 160; i++) {
        g.globalAlpha = 0.3 + rand() * 0.7;
        g.fillRect(rand() * w, rand() * top, 1.5, 1.5);
      }
      g.globalAlpha = 1;
      g.fillStyle = '#ff8a65';
      g.beginPath();
      g.arc(w * 0.1, h * 0.14, Math.min(w, h) * 0.065, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(255,204,188,0.7)';
      g.lineWidth = 3;
      g.beginPath();
      g.ellipse(
        w * 0.1,
        h * 0.14,
        Math.min(w, h) * 0.11,
        Math.min(w, h) * 0.025,
        -0.3,
        0,
        Math.PI * 2,
      );
      g.stroke();
      g.fillStyle = '#8f98a3';
      g.fillRect(0, top, w, h - top);
      // Hồ chất nhờn phát sáng của người ngoài hành tinh.
      const slime = g.createLinearGradient(0, h * 0.76, 0, h * 0.92);
      slime.addColorStop(0, '#9cff57');
      slime.addColorStop(1, '#33a000');
      g.fillStyle = slime;
      g.beginPath();
      g.ellipse(w / 2, h * 0.84, w * 0.49, h * 0.085, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#6f7882';
      for (let i = 0; i < 10; i++) {
        g.beginPath();
        g.ellipse(
          rand() * w,
          h * 0.955 + rand() * h * 0.03,
          10 + rand() * 16,
          3 + rand() * 3,
          0,
          0,
          Math.PI * 2,
        );
        g.fill();
      }
      break;
    }
    case 'bang-mach': {
      // Đêm công nghệ: xanh đêm sang tím, lưới phối cảnh, đường mạch neon.
      sky('#070b24', '#1a0b3a');
      g.save();
      g.strokeStyle = 'rgba(0,229,255,0.08)';
      g.lineWidth = 1;
      for (let x = 0; x < w; x += 28) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, top);
        g.stroke();
      }
      for (let y = 0; y < top; y += 28) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(w, y);
        g.stroke();
      }
      g.restore();
      // Chữ nhị phân mờ.
      g.fillStyle = 'rgba(57,255,136,0.12)';
      g.font = `600 ${Math.max(10, h / 50)}px ui-monospace, monospace`;
      for (let i = 0; i < 40; i++)
        g.fillText(rand() < 0.5 ? '0' : '1', rand() * w, rand() * top * 0.9);
      // Đường mạch (cũng là đường chạy của gói dữ liệu).
      for (let i = 0; i < 14; i++) {
        let x = rand() * w;
        let y = rand() * top * 0.85;
        const pts: [number, number][] = [[x, y]];
        for (let k = 0; k < 4; k++) {
          if (k % 2) x += (rand() - 0.5) * 260;
          else y += (rand() - 0.5) * 140;
          pts.push([x, Math.max(4, Math.min(top - 4, y))]);
        }
        g.strokeStyle = i % 2 ? 'rgba(0,229,255,0.28)' : 'rgba(255,43,214,0.24)';
        g.lineWidth = 2;
        g.beginPath();
        for (const [k, [px, py]] of pts.entries()) {
          if (k) g.lineTo(px, py);
          else g.moveTo(px, py);
        }
        g.stroke();
        g.fillStyle = i % 2 ? 'rgba(0,229,255,0.6)' : 'rgba(255,43,214,0.55)';
        for (const [px, py] of [pts[0], pts[pts.length - 1]] as [number, number][]) {
          g.beginPath();
          g.arc(px, py, 3.5, 0, Math.PI * 2);
          g.fill();
        }
        let len = 0;
        for (let k = 1; k < pts.length; k++) {
          const a = pts[k - 1] as [number, number];
          const b = pts[k] as [number, number];
          len += Math.hypot(b[0] - a[0], b[1] - a[1]);
        }
        traces.push({ pts, len });
      }
      // Vùng lỗi: nền đỏ thẫm với lưới phối cảnh đỏ.
      const err = g.createLinearGradient(0, top, 0, h);
      err.addColorStop(0, '#1d0614');
      err.addColorStop(1, '#3a0a1c');
      g.fillStyle = err;
      g.fillRect(0, top, w, h - top);
      g.strokeStyle = 'rgba(255,23,68,0.35)';
      g.lineWidth = 1;
      const vx = w / 2;
      for (let k = -12; k <= 12; k++) {
        g.beginPath();
        g.moveTo(vx + k * w * 0.02, top);
        g.lineTo(vx + k * w * 0.12, h);
        g.stroke();
      }
      for (let k = 0; k < 7; k++) {
        const y = top + (h - top) * (k / 7) ** 1.6;
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(w, y);
        g.stroke();
      }
      g.strokeStyle = '#ff1744';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, top);
      g.lineTo(w, top);
      g.stroke();
      break;
    }
    case 'hai-trinh': {
      sky('#f3e5c0', '#e8d5a6');
      g.strokeStyle = 'rgba(120,90,50,0.18)';
      g.lineWidth = 1;
      for (let x = 0; x < w; x += 60) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, top);
        g.stroke();
      }
      for (let y = 0; y < top; y += 60) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(w, y);
        g.stroke();
      }
      g.strokeStyle = 'rgba(120,90,50,0.45)';
      g.beginPath();
      g.arc(w * 0.08, h * 0.15, Math.min(w, h) * 0.06, 0, Math.PI * 2);
      g.stroke();
      const sea = g.createLinearGradient(0, top, 0, h);
      sea.addColorStop(0, '#3f8fb5');
      sea.addColorStop(1, '#1d4f73');
      g.fillStyle = sea;
      g.fillRect(0, top, w, h - top);
      // Cầu tàu gỗ làm bến.
      g.fillStyle = '#8d6e63';
      g.fillRect(0, h * 0.95, w, h * 0.05);
      g.fillStyle = '#5d4037';
      for (let x = 0; x < w; x += 40) g.fillRect(x, h * 0.95, 3, h * 0.05);
      break;
    }
    case 'ga-tau': {
      sky('#ffd9a0', '#fff3e0');
      g.fillStyle = '#a5d6a7';
      mountains(g, w, h * 0.6, h * 0.14, rand);
      // Đường ray ngay dưới các toa.
      const rail = h * 0.48 + Math.min(h * 0.06, 50) + 14;
      g.fillStyle = '#8d6e63';
      g.fillRect(0, rail - 4, w, h * 0.06);
      g.fillStyle = '#5d4037';
      for (let x = 0; x < w; x += 24) g.fillRect(x, rail, 12, 7);
      g.fillStyle = '#607d8b';
      g.fillRect(0, rail - 2, w, 3);
      // Sườn đồi rồi đầm bùn.
      g.fillStyle = '#c5b358';
      g.fillRect(0, rail + h * 0.05, w, top - rail);
      const mud = g.createLinearGradient(0, top, 0, h);
      mud.addColorStop(0, '#795548');
      mud.addColorStop(1, '#4e342e');
      g.fillStyle = mud;
      g.fillRect(0, top, w, h - top);
      g.fillStyle = '#558b2f';
      for (let k = 0; k < 8; k++) {
        g.beginPath();
        g.ellipse(rand() * w, top + rand() * (h * 0.2), 14, 5, 0, 0, Math.PI * 2);
        g.fill();
      }
      // Sân ga làm bến.
      g.fillStyle = '#cfd8dc';
      g.fillRect(0, h * 0.95, w, h * 0.05);
      g.fillStyle = '#ffeb3b';
      g.fillRect(0, h * 0.95, w, 3);
      break;
    }
  }
  return traces;
}

function mountains(
  g: CanvasRenderingContext2D,
  w: number,
  base: number,
  height: number,
  rand: () => number,
) {
  g.beginPath();
  g.moveTo(0, base);
  let x = 0;
  while (x < w) {
    const peak = 80 + rand() * 160;
    g.lineTo(x + peak / 2, base - height * (0.5 + rand() * 0.5));
    g.lineTo(x + peak, base);
    x += peak;
  }
  g.closePath();
  g.fill();
}

function mulberry(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
