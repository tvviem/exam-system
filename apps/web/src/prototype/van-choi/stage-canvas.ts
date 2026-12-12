/**
 * PROTOTYPE G0: bộ vẽ Canvas 2D của Ván chơi, không dùng thư viện. Một vòng lặp requestAnimationFrame; nhân vật vẽ sẵn
 * một lần vào ảnh đệm (sprite) rồi mỗi khung chỉ sao chép; nhảy giữa hai chỗ đứng theo đường vòng cung; Hé lộ có hoạt họa
 * riêng theo Cảnh. Tôn trọng `prefers-reduced-motion`: bỏ nhảy, pháo giấy, rung; trạng thái cuối hiện ngay.
 */
import type { Avatar, Phase, SceneId } from './model';
import { OPTION_LABELS } from './model';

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
  color: string;
  size: number;
  spin: number;
}

const HOP_MS = 450;

export class StageRenderer {
  private ctx: CanvasRenderingContext2D;
  private input: StageInput | null = null;
  private sims = new Map<string, Sim>();
  private sprites = new Map<string, HTMLCanvasElement>();
  private labels = new Map<string, HTMLCanvasElement>();
  private bg: HTMLCanvasElement | null = null;
  private bgKey = '';
  private width = 0;
  private height = 0;
  private dpr = 1;
  private raf = 0;
  private frames = 0;
  private fpsAt = performance.now();
  private revealAt = 0;
  private revealKey = '';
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

  /** Màn hẹp (điện thoại dọc): chỗ đứng hẹp nên không ghi tên và dồn đám đông sát hơn. */
  private narrow() {
    return this.width < 640;
  }

  /** Chỗ đứng luôn xếp thành cột ngang (kể cả màn dọc): mắt đọc trái sang phải A, B, C, D như trên Màn chiếu. */
  private stations(n: number): Rect[] {
    const { width: w, height: h } = this;
    const rects: Rect[] = [];
    const margin = w * (this.narrow() ? 0.03 : 0.06);
    const slot = (w - margin * 2) / n;
    for (let i = 0; i < n; i++) {
      const sw = Math.min(slot * (this.narrow() ? 0.9 : 0.78), 300);
      rects.push({
        x: margin + slot * i + (slot - sw) / 2,
        y: h * 0.56,
        w: sw,
        h: Math.min(h * 0.07, 56),
      });
    }
    return rects;
  }

  private dock(): Rect {
    const { width: w, height: h } = this;
    return { x: w * 0.04, y: h * 0.88, w: w * 0.92, h: h * 0.08 };
  }

  private avatarSize(count: number) {
    const base = Math.min(this.width / 28, this.height / 18);
    const crowd = count > 40 ? Math.sqrt(40 / count) : 1;
    return Math.max(8, Math.min(30, base * Math.max(0.5, crowd)));
  }

  /** Cỡ nhân vật để cả nhóm `n` người vừa khoảng trống phía trên mặt bằng (không tràn mép trên). */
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
    this.drawBackground(input.sceneId);

    const revealed = input.phase === 'revealed' && input.key !== null;
    const key = `${input.roundIndex}:${revealed}`;
    if (key !== this.revealKey) {
      this.revealKey = key;
      if (revealed) {
        this.revealAt = now + (input.fog ? 1100 : 250);
        this.spawnedConfetti = false;
      }
    }
    const rt = revealed ? now - this.revealAt : -1;

    const rects = this.stations(input.options);
    const dock = this.dock();
    const size = this.avatarSize(input.players.length);

    // Gom người theo chỗ đứng (-1 là bến xuất phát).
    const groups = new Map<number, StageAvatar[]>();
    for (const p of input.players) {
      const st = p.lean ?? -1;
      const list = groups.get(st) ?? [];
      list.push(p);
      groups.set(st, list);
    }

    for (let i = 0; i < rects.length; i++) {
      this.drawStation(
        input.sceneId,
        rects[i] as Rect,
        i,
        groups.get(i)?.length ?? 0,
        input.key,
        rt,
        now,
      );
    }
    this.drawDock(input.sceneId, dock);

    // Vị trí đích của từng nhân vật.
    const positions: { p: StageAvatar; x: number; y: number; size: number }[] = [];
    for (const [st, list] of groups) {
      const rect = st >= 0 ? (rects[st] as Rect) : dock;
      const lift = st >= 0 ? this.stationOffset(input.sceneId, st, input.key, rt) : 0;
      // Khoảng trống phía trên: chỗ đứng tính tới gần mép trên (chừa chỗ bay lên khi Hé lộ); bến tính tới dưới chỗ đứng.
      const room =
        st >= 0 ? rect.y - this.height * 0.1 : rect.y - (this.height * 0.56 + this.height * 0.16);
      const gsize = this.fitSize(rect, list.length, size, Math.max(room, size * 2));
      list.forEach((p, i) => {
        const [x, y] = this.slot(rect, i, gsize, list.length);
        positions.push({ p, x, y: y + lift, size: gsize });
      });
    }
    const roomy = !this.narrow() && input.players.length <= 60;

    const live = new Set<string>();
    const drawn: { id: string; x: number; y: number; r: number }[] = [];
    for (const { p, x, y, size } of positions) {
      live.add(p.id);
      const st = p.lean ?? -1;
      let s = this.sims.get(p.id);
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
        };
        this.sims.set(p.id, s);
      }
      if (s.station !== st) {
        s.fromX = s.x;
        s.fromY = s.y;
        s.station = st;
        s.hopStart = now;
        // Khi sương mù tan lúc Hé lộ, cả lớp nhảy so le để mắt kịp theo.
        s.hopDelay = revealed && input.fog ? Math.random() * 600 : 0;
      }
      s.toX = x;
      s.toY = y;
      const [ax, ay, squash] = this.animate(s, now, size);
      const fate = this.fate(input, st, rt);
      const [fx, fy] = this.applyFate(fate, ax, ay, s, rt, size, rects, st);
      this.drawAvatar(p, fx, fy, size, squash, fate, now, s, input.highlightId === p.id);
      drawn.push({ id: p.id, x: fx, y: fy - size * 0.4, r: size * 0.6 });
      if (input.showNames && (roomy || input.highlightId === p.id)) {
        this.drawLabel(p.name, fx, fy + size * 0.62, size, input.highlightId === p.id);
      }
    }
    for (const id of this.sims.keys()) if (!live.has(id)) this.sims.delete(id);
    this.lastPositions = drawn;

    if (revealed && rt >= 0 && input.key !== null) this.revealEffects(input, rects, rt, now);
    this.drawParticles();
    if (input.fog && input.phase === 'thinking') this.drawFog(rects);
  }

  private spawnedConfetti = false;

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
      // Lò xo nhẹ tới chỗ đứng mới khi đám đông xếp lại.
      s.x += (s.toX - s.x) * 0.2;
      s.y += (s.toY - s.y) * 0.2;
    }
    const sinceLand = now - s.landed;
    if (!this.reduced && sinceLand < 160) squash = 0.8 + (sinceLand / 160) * 0.2;
    return [s.x, s.y, squash];
  }

  // ---------- Hé lộ ----------

  private fate(input: StageInput, st: number, rt: number): 'none' | 'win' | 'lose' | 'sleep' {
    if (input.phase === 'closed' || input.phase === 'revealed') {
      if (st < 0) return 'sleep';
    }
    if (rt < 0 || input.key === null) return 'none';
    return st === input.key ? 'win' : 'lose';
  }

  /** Độ lệch dọc của cả chỗ đứng khi Hé lộ (đúng bay lên, sai chìm hoặc lùi). */
  private stationOffset(scene: SceneId, i: number, key: number | null, rt: number) {
    if (key === null || rt < 0) return 0;
    const t = this.reduced ? 1 : Math.min(1, rt / 1200);
    const ease = 1 - (1 - t) ** 3;
    if (i === key) return -this.height * 0.07 * ease;
    if (scene === 'ben-dao' || scene === 'hai-trinh') return this.height * 0.1 * ease;
    return 0;
  }

  private applyFate(
    fate: string,
    x: number,
    y: number,
    s: Sim,
    rt: number,
    size: number,
    rects: Rect[],
    st: number,
  ): [number, number] {
    const scene = this.input?.sceneId;
    if (fate === 'win') {
      const jump = this.reduced ? 0 : Math.abs(Math.sin(rt / 180 + s.phase)) * size * 0.5;
      return [x, y - jump];
    }
    if (fate !== 'lose') return [x, y];
    const t = this.reduced ? 1 : Math.min(1, Math.max(0, (rt - 300) / 1100));
    const rect = rects[st];
    if (!rect) return [x, y];
    if (scene === 'ben-dao' || scene === 'hai-trinh') {
      // Rơi xuống mặt nước rồi nổi bập bềnh trên phao.
      const water = this.height * 0.8;
      const fall = y + (water - y) * (t * t);
      const bob = t >= 1 && !this.reduced ? Math.sin(rt / 400 + s.phase) * size * 0.12 : 0;
      return [x + (t >= 1 ? Math.sin(rt / 900 + s.phase) * size * 0.3 : 0), fall + bob];
    }
    if (scene === 'tram-vu-tru') {
      // Bật lên rồi nhảy dù xuống mặt trăng.
      const ground = this.height * 0.84;
      if (t < 0.25) return [x, y - (t / 0.25) * size * 1.6];
      const k = (t - 0.25) / 0.75;
      return [
        x + Math.sin(rt / 500 + s.phase) * size * 0.4,
        y - size * 1.6 + (ground - y + size * 1.6) * k,
      ];
    }
    if (scene === 'bang-mach') {
      // Giật điện tại chỗ.
      const jitter = this.reduced || rt > 1600 ? 0 : (Math.random() - 0.5) * size * 0.25;
      return [x + jitter, y + jitter];
    }
    if (scene === 'ga-tau') {
      // Toa tách ra lùi lại, nhân vật xuống đường ray đi bộ theo.
      const ground = this.height * 0.8;
      const walk = t >= 1 && !this.reduced ? Math.sin(rt / 350 + s.phase) * size * 0.15 : 0;
      return [x - size * 2 * t + walk, y + (ground - y) * t];
    }
    return [x, y];
  }

  private revealEffects(input: StageInput, rects: Rect[], rt: number, now: number) {
    const ctx = this.ctx;
    const key = input.key as number;
    const good = rects[key];
    if (!good) return;
    const lift = this.stationOffset(input.sceneId, key, key, rt);
    if (!this.spawnedConfetti && !this.reduced) {
      this.spawnedConfetti = true;
      const colors = ['#ffd166', '#ef476f', '#06d6a0', '#118ab2', '#ffffff'];
      for (let i = 0; i < 160; i++) {
        this.particles.push({
          x: good.x + good.w / 2,
          y: good.y + lift - 20,
          vx: (Math.random() - 0.5) * 9,
          vy: -Math.random() * 11 - 3,
          life: 1,
          color: colors[i % colors.length] as string,
          size: 3 + Math.random() * 4,
          spin: Math.random() * 6,
        });
      }
    }
    ctx.save();
    // Vầng sáng quanh chỗ đứng đúng.
    const glow = 0.35 + 0.15 * Math.sin(now / 250);
    ctx.globalAlpha = this.reduced ? 0.4 : glow;
    ctx.fillStyle = '#fff6b0';
    ctx.beginPath();
    ctx.ellipse(
      good.x + good.w / 2,
      good.y + lift + good.h / 2,
      good.w * 0.62,
      good.h * 1.6,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.restore();

    rects.forEach((r, i) => {
      if (i === key) return;
      if (input.sceneId === 'bang-mach' && rt < 1600 && !this.reduced) this.drawZap(r, now);
      if (input.sceneId === 'tram-vu-tru' && rt < 2500) this.drawSmoke(r, rt);
      if (input.sceneId === 'hai-trinh') this.drawSeaFog(r, rt);
    });
  }

  // ---------- Hình nền theo Cảnh ----------

  private drawBackground(scene: SceneId) {
    const key = `${scene}:${this.width}x${this.height}`;
    if (key !== this.bgKey || !this.bg) {
      this.bgKey = key;
      this.bg = document.createElement('canvas');
      this.bg.width = this.canvas.width;
      this.bg.height = this.canvas.height;
      const c = this.bg.getContext('2d') as CanvasRenderingContext2D;
      c.scale(this.dpr, this.dpr);
      paintBackground(c, scene, this.width, this.height);
    }
    this.ctx.drawImage(this.bg, 0, 0, this.width, this.height);
    if (scene === 'ben-dao' || scene === 'hai-trinh') this.drawWaves(scene);
  }

  private drawWaves(scene: SceneId) {
    if (this.reduced) return;
    const ctx = this.ctx;
    const y0 = this.height * 0.8;
    const t = performance.now() / 900;
    ctx.save();
    ctx.strokeStyle = scene === 'ben-dao' ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 2;
    for (let row = 0; row < 3; row++) {
      ctx.beginPath();
      for (let x = 0; x <= this.width; x += 12) {
        const y = y0 + row * 18 + 6 + Math.sin(x / 40 + t + row) * 3;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- Chỗ đứng theo Cảnh ----------

  private drawStation(
    scene: SceneId,
    rect: Rect,
    i: number,
    count: number,
    key: number | null,
    rt: number,
    now: number,
  ) {
    const ctx = this.ctx;
    const off = this.stationOffset(scene, i, key, rt);
    const r = { ...rect, y: rect.y + off };
    const color = OPTION_COLORS[i] as string;
    const isWin = key !== null && rt >= 0 && i === key;
    const isLose = key !== null && rt >= 0 && i !== key;
    ctx.save();
    if (isLose && (scene === 'ben-dao' || scene === 'hai-trinh'))
      ctx.globalAlpha = Math.max(0.35, 1 - (this.reduced ? 1 : Math.min(1, rt / 1500)) * 0.65);
    switch (scene) {
      case 'ben-dao': {
        // Đảo nổi: mặt cỏ, đáy đá.
        ctx.fillStyle = '#7a5a3a';
        ctx.beginPath();
        ctx.moveTo(r.x + r.w * 0.08, r.y + r.h * 0.35);
        ctx.lineTo(r.x + r.w * 0.92, r.y + r.h * 0.35);
        ctx.lineTo(r.x + r.w * 0.55, r.y + r.h * 2.1);
        ctx.lineTo(r.x + r.w * 0.38, r.y + r.h * 1.7);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#4caf50';
        roundRect(ctx, r.x, r.y, r.w, r.h * 0.5, r.h * 0.25);
        ctx.fill();
        ctx.fillStyle = '#81c784';
        roundRect(ctx, r.x + 4, r.y + 2, r.w - 8, r.h * 0.18, r.h * 0.09);
        ctx.fill();
        break;
      }
      case 'tram-vu-tru': {
        // Bệ phóng và tên lửa đứng cạnh.
        ctx.fillStyle = '#5c6670';
        roundRect(ctx, r.x, r.y, r.w, r.h * 0.4, 6);
        ctx.fill();
        ctx.fillStyle = '#39424b';
        ctx.fillRect(r.x + r.w * 0.1, r.y + r.h * 0.4, r.w * 0.06, r.h * 1.2);
        ctx.fillRect(r.x + r.w * 0.84, r.y + r.h * 0.4, r.w * 0.06, r.h * 1.2);
        const rx = r.x + r.w - Math.min(26, r.w * 0.12);
        const rh = Math.min(this.height * 0.2, 120);
        const flame = isWin && !this.reduced ? 1 : 0;
        drawRocket(ctx, rx, r.y, rh, color, flame, now);
        break;
      }
      case 'bang-mach': {
        // Con chip có chân, đèn LED phía trên.
        ctx.fillStyle = '#1b1f23';
        roundRect(ctx, r.x, r.y, r.w, r.h * 0.9, 5);
        ctx.fill();
        ctx.fillStyle = '#c9a227';
        const pins = Math.max(4, Math.floor(r.w / 14));
        for (let k = 0; k < pins; k++) {
          const px = r.x + 6 + (k * (r.w - 12)) / (pins - 1) - 2;
          ctx.fillRect(px, r.y + r.h * 0.9, 4, 6);
        }
        const ledOn = isWin;
        ctx.fillStyle = ledOn ? '#fff59d' : isLose ? '#3a3a3a' : color;
        if (ledOn && !this.reduced) {
          ctx.shadowColor = '#fff59d';
          ctx.shadowBlur = 24 + 8 * Math.sin(now / 120);
        }
        ctx.beginPath();
        ctx.arc(r.x + r.w - 14, r.y + r.h * 0.45, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        if (ledOn && !this.reduced) this.drawCurrent(r, now);
        break;
      }
      case 'hai-trinh': {
        // Thuyền buồm.
        ctx.fillStyle = '#8d5a2b';
        ctx.beginPath();
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x + r.w, r.y);
        ctx.lineTo(r.x + r.w * 0.86, r.y + r.h * 0.9);
        ctx.lineTo(r.x + r.w * 0.14, r.y + r.h * 0.9);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#5d3a1a';
        ctx.fillRect(r.x + r.w * 0.04, r.y + r.h * 0.2, r.w * 0.92, 3);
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
          ctx.lineTo(mastX + 26, r.y - mastH + 7 + wave);
          ctx.lineTo(mastX + 3, r.y - mastH + 14);
          ctx.fill();
        }
        break;
      }
      case 'ga-tau': {
        // Toa tàu có cửa sổ và bánh xe.
        const slide = isLose ? -Math.min(1, this.reduced ? 1 : rt / 1200) * r.w * 0.12 : 0;
        const x = r.x + slide;
        ctx.fillStyle = color;
        roundRect(ctx, x, r.y, r.w, r.h, 8);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        const wins = Math.max(2, Math.floor(r.w / 46));
        for (let k = 0; k < wins; k++) {
          roundRect(
            ctx,
            x + 10 + (k * (r.w - 20)) / wins,
            r.y + r.h * 0.2,
            (r.w - 20) / wins - 8,
            r.h * 0.38,
            4,
          );
          ctx.fill();
        }
        ctx.fillStyle = '#263238';
        for (const wx of [0.2, 0.8]) {
          ctx.beginPath();
          ctx.arc(x + r.w * wx, r.y + r.h + 6, 8, 0, Math.PI * 2);
          ctx.fill();
        }
        if (i > 0 && !isLose) {
          ctx.fillRect(x - 14, r.y + r.h * 0.65, 14, 4);
        }
        if (isWin && !this.reduced) this.drawSteam(x + r.w * 0.5, r.y, now);
        break;
      }
    }
    ctx.restore();
    this.drawBadge(r, i, count, color);
  }

  private drawBadge(r: Rect, i: number, count: number, color: string) {
    const ctx = this.ctx;
    const hidden =
      this.input?.fog && this.input.phase !== 'revealed' && this.input.phase !== 'ended';
    const label = hidden ? (OPTION_LABELS[i] as string) : `${OPTION_LABELS[i]}  ${count}`;
    const fs = Math.max(13, Math.min(20, this.height / 34));
    ctx.save();
    ctx.font = `700 ${fs}px "Be Vietnam Pro", system-ui, sans-serif`;
    const w = ctx.measureText(label).width + fs * 1.4;
    const h = fs * 1.7;
    const x = r.x + r.w / 2 - w / 2;
    const y = r.y + r.h * 2.4;
    ctx.fillStyle = color;
    roundRect(ctx, x, y, w, h, h / 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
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
      'ben-dao': '#c8a46e',
      'tram-vu-tru': '#8a939b',
      'bang-mach': '#2e7d32',
      'hai-trinh': '#b08a5a',
      'ga-tau': '#9e9e9e',
    };
    ctx.fillStyle = fill[scene];
    roundRect(ctx, d.x, d.y, d.w, Math.max(10, d.h * 0.35), 6);
    ctx.fill();
    ctx.restore();
  }

  private drawFog(rects: Rect[]) {
    const ctx = this.ctx;
    const top = Math.min(...rects.map((r) => r.y)) - this.height * 0.3;
    const bottom = Math.max(...rects.map((r) => r.y)) + this.height * 0.12;
    ctx.save();
    const g = ctx.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, 'rgba(235,240,245,0)');
    g.addColorStop(0.3, 'rgba(235,240,245,0.55)');
    g.addColorStop(0.7, 'rgba(235,240,245,0.55)');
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

  // ---------- Nhân vật ----------

  private sprite(a: Avatar, size: number) {
    const key = `${a.hue}:${a.extra}:${Math.round(size)}`;
    let c = this.sprites.get(key);
    if (c) return c;
    c = document.createElement('canvas');
    const W = Math.ceil(size * 1.4);
    const H = Math.ceil(size * 1.7);
    c.width = W * this.dpr;
    c.height = H * this.dpr;
    const g = c.getContext('2d') as CanvasRenderingContext2D;
    g.scale(this.dpr, this.dpr);
    const cx = W / 2;
    // Thân.
    g.fillStyle = `hsl(${a.hue} 62% 52%)`;
    roundRect(g, cx - size * 0.36, H - size * 0.72, size * 0.72, size * 0.66, size * 0.2);
    g.fill();
    // Đầu.
    g.fillStyle = '#ffdcb5';
    g.beginPath();
    g.arc(cx, H - size * 0.98, size * 0.34, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.25)';
    g.lineWidth = 1;
    g.stroke();
    // Mắt.
    g.fillStyle = '#263238';
    for (const dx of [-0.12, 0.12]) {
      g.beginPath();
      g.arc(cx + size * dx, H - size * 1.0, Math.max(1, size * 0.045), 0, Math.PI * 2);
      g.fill();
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
    } else if (a.extra === 3) {
      g.strokeStyle = '#263238';
      g.lineWidth = Math.max(1, size * 0.04);
      for (const dx of [-0.12, 0.12]) {
        g.beginPath();
        g.arc(cx + size * dx, H - size * 1.0, size * 0.09, 0, Math.PI * 2);
        g.stroke();
      }
    }
    this.sprites.set(key, c);
    return c;
  }

  private drawAvatar(
    p: StageAvatar,
    x: number,
    y: number,
    size: number,
    squash: number,
    fate: string,
    now: number,
    s: Sim,
    highlight: boolean,
  ) {
    const ctx = this.ctx;
    const img = this.sprite(p.avatar, size);
    const W = img.width / this.dpr;
    const H = img.height / this.dpr;
    const bob = this.reduced || fate !== 'none' ? 0 : Math.sin(now / 500 + s.phase) * size * 0.04;
    ctx.save();
    if (!p.online) ctx.globalAlpha = 0.4;
    const scene = this.input?.sceneId;
    if (fate === 'lose') {
      if (scene === 'ben-dao' || scene === 'hai-trinh') this.drawRing(x, y, size);
      if (scene === 'tram-vu-tru') this.drawParachute(x, y, size);
    }
    ctx.translate(x, y + bob);
    ctx.scale(1 + (1 - squash) * 0.6, squash);
    ctx.drawImage(img, -W / 2, -H, W, H);
    ctx.restore();
    if (fate === 'lose' && scene === 'bang-mach') this.drawSpikyHair(x, y, size, now);
    if (fate === 'sleep') this.drawZzz(x, y - H, size, now, s);
    if (p.committed && fate === 'none') this.drawFlag(x, y - H, size, p.avatar.hue);
    if (highlight) {
      ctx.save();
      ctx.strokeStyle = '#ffeb3b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y - H * 0.5, size * 0.85, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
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

  private drawRing(x: number, y: number, size: number) {
    const ctx = this.ctx;
    ctx.save();
    ctx.lineWidth = size * 0.18;
    for (let k = 0; k < 4; k++) {
      ctx.strokeStyle = k % 2 ? '#ffffff' : '#ff7043';
      ctx.beginPath();
      ctx.ellipse(
        x,
        y - size * 0.35,
        size * 0.5,
        size * 0.2,
        0,
        (k * Math.PI) / 2,
        ((k + 1) * Math.PI) / 2,
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawParachute(x: number, y: number, size: number) {
    const ctx = this.ctx;
    const top = y - size * 2.6;
    ctx.save();
    ctx.fillStyle = '#ffca28';
    ctx.beginPath();
    ctx.arc(x, top, size * 0.75, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1;
    for (const dx of [-0.7, 0, 0.7]) {
      ctx.beginPath();
      ctx.moveTo(x + size * dx, top);
      ctx.lineTo(x, y - size * 1.2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawSpikyHair(x: number, y: number, size: number, now: number) {
    const ctx = this.ctx;
    const top = y - size * 1.32;
    ctx.save();
    ctx.strokeStyle = '#5d4037';
    ctx.lineWidth = Math.max(1, size * 0.06);
    for (let k = -2; k <= 2; k++) {
      const wob = this.reduced ? 0 : Math.sin(now / 60 + k) * size * 0.04;
      ctx.beginPath();
      ctx.moveTo(x + k * size * 0.1, top + size * 0.05);
      ctx.lineTo(x + k * size * 0.16 + wob, top - size * 0.28);
      ctx.stroke();
    }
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
      p.vy += 0.28;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.life -= 0.008;
      p.spin += 0.2;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size * (0.4 + Math.abs(Math.sin(p.spin)) * 0.6));
    }
    ctx.restore();
    this.particles = this.particles.filter((p) => p.life > 0 && p.y < this.height + 20);
  }

  private drawZap(r: Rect, now: number) {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = '#fff176';
    ctx.lineWidth = 2;
    ctx.shadowColor = '#fff176';
    ctx.shadowBlur = 10;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      let x = r.x + r.w * (0.2 + 0.3 * k);
      let y = r.y - 40;
      ctx.moveTo(x, y);
      for (let j = 0; j < 4; j++) {
        x += (Math.sin(now / 30 + j * 7 + k) * r.w) / 14;
        y += 11;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawCurrent(r: Rect, now: number) {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = '#fff59d';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 10]);
    ctx.lineDashOffset = -now / 20;
    ctx.beginPath();
    ctx.moveTo(r.x + r.w / 2, r.y + r.h);
    ctx.lineTo(r.x + r.w / 2, this.height);
    ctx.stroke();
    ctx.restore();
  }

  private drawSmoke(r: Rect, rt: number) {
    const ctx = this.ctx;
    ctx.save();
    for (let k = 0; k < 6; k++) {
      const t = (rt / 2500 + k / 6) % 1;
      ctx.globalAlpha = (1 - t) * 0.5;
      ctx.fillStyle = '#b0bec5';
      ctx.beginPath();
      ctx.arc(r.x + r.w - 14 + Math.sin(k) * 10, r.y - t * 60, 8 + t * 18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawSeaFog(r: Rect, rt: number) {
    const ctx = this.ctx;
    const a = Math.min(0.55, rt / 3000);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = '#eceff1';
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.ellipse(
        r.x + r.w * (0.25 + 0.25 * k),
        r.y + r.h * 0.4,
        r.w * 0.3,
        r.h * 1.4,
        0,
        0,
        Math.PI * 2,
      );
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
  g.roundRect(x, y, w, h, Math.min(r, h / 2, w / 2));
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
    g.moveTo(x - w * 0.35, base - h * 0.2);
    g.lineTo(x, base - h * 0.2 + h * 0.35 * f);
    g.lineTo(x + w * 0.35, base - h * 0.2);
    g.fill();
  }
  g.restore();
}

function paintBackground(g: CanvasRenderingContext2D, scene: SceneId, w: number, h: number) {
  const sky = (a: string, b: string) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, a);
    grad.addColorStop(1, b);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  };
  const rand = mulberry(7);
  switch (scene) {
    case 'ben-dao': {
      sky('#8fd3ff', '#e3f4ff');
      g.fillStyle = '#ffe082';
      g.beginPath();
      g.arc(w * 0.88, h * 0.14, Math.min(w, h) * 0.06, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#b7c9d6';
      mountains(g, w, h * 0.78, h * 0.22, rand);
      g.fillStyle = '#1aa39a';
      g.fillRect(0, h * 0.8, w, h * 0.2);
      break;
    }
    case 'tram-vu-tru': {
      sky('#0b1026', '#24305e');
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 160; i++) {
        g.globalAlpha = 0.3 + rand() * 0.7;
        g.fillRect(rand() * w, rand() * h * 0.8, 1.5, 1.5);
      }
      g.globalAlpha = 1;
      g.fillStyle = '#ff8a65';
      g.beginPath();
      g.arc(w * 0.12, h * 0.16, Math.min(w, h) * 0.07, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#9e9e9e';
      g.fillRect(0, h * 0.84, w, h * 0.16);
      g.fillStyle = '#7d7d7d';
      for (let i = 0; i < 18; i++) {
        g.beginPath();
        g.ellipse(
          rand() * w,
          h * 0.86 + rand() * h * 0.12,
          14 + rand() * 20,
          4 + rand() * 4,
          0,
          0,
          Math.PI * 2,
        );
        g.fill();
      }
      break;
    }
    case 'bang-mach': {
      sky('#0f3d22', '#145a32');
      g.strokeStyle = 'rgba(201,162,39,0.35)';
      g.lineWidth = 2;
      for (let i = 0; i < 26; i++) {
        let x = rand() * w;
        let y = rand() * h;
        g.beginPath();
        g.moveTo(x, y);
        for (let k = 0; k < 4; k++) {
          if (k % 2) x += (rand() - 0.5) * 220;
          else y += (rand() - 0.5) * 160;
          g.lineTo(x, y);
        }
        g.stroke();
        g.fillStyle = 'rgba(201,162,39,0.5)';
        g.beginPath();
        g.arc(x, y, 3, 0, Math.PI * 2);
        g.fill();
      }
      break;
    }
    case 'hai-trinh': {
      sky('#f3e5c0', '#e8d5a6');
      g.strokeStyle = 'rgba(120,90,50,0.18)';
      g.lineWidth = 1;
      for (let x = 0; x < w; x += 60) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, h);
        g.stroke();
      }
      for (let y = 0; y < h; y += 60) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(w, y);
        g.stroke();
      }
      // La bàn trang trí.
      g.strokeStyle = 'rgba(120,90,50,0.45)';
      g.beginPath();
      g.arc(w * 0.1, h * 0.18, Math.min(w, h) * 0.07, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = '#3f8fb5';
      g.fillRect(0, h * 0.8, w, h * 0.2);
      break;
    }
    case 'ga-tau': {
      sky('#ffd9a0', '#fff3e0');
      g.fillStyle = '#a5d6a7';
      mountains(g, w, h * 0.8, h * 0.15, rand);
      g.fillStyle = '#8d6e63';
      g.fillRect(0, h * 0.8, w, h * 0.2);
      g.fillStyle = '#5d4037';
      for (let x = 0; x < w; x += 26) g.fillRect(x, h * 0.65, 14, 8);
      g.fillStyle = '#607d8b';
      g.fillRect(0, h * 0.645, w, 3);
      g.fillRect(0, h * 0.66, w, 3);
      break;
    }
  }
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
