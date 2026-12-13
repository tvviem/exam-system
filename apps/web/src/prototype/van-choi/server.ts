/**
 * PROTOTYPE G0: máy chủ giả của Ván chơi, chạy bên trong `vite dev` (plugin chỉ áp khi serve, không vào bản dựng).
 * Tin đi qua kênh WebSocket sẵn có của Vite (`import.meta.hot.send` / `server.ws.on`), nên điện thoại trong cùng Wi-Fi nối
 * được mà không cần api, cơ sở dữ liệu hay đăng nhập. Trạng thái nằm trong bộ nhớ; khởi động lại là mất.
 * Mô phỏng đúng các luật của thiết kế: server quyết định hạn và điểm, đáp án không tới điện thoại trước Hé lộ,
 * Màn chiếu không có tên thật và bị che Lựa chọn tạm khi sương mù.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { Plugin, ViteDevServer } from 'vite';
import {
  type Avatar,
  DEFAULT_SETTINGS,
  type HostPlayer,
  type HostState,
  type Phase,
  type PlayerState,
  type PlayerSummary,
  QUESTION_SET,
  type RoundStats,
  roundPoints,
  type Settings,
  type StageState,
  shortNameOf,
} from './model';

interface Client {
  send(event: string, payload?: unknown): void;
}

interface RoundRecord {
  option: number | null;
  commitMs: number | null;
  path: [number, number][];
  correct: boolean;
}

interface Player extends HostPlayer {
  lastSeen: number;
  autoCommitted: boolean;
  /** Kịch bản của người chơi giả trong vòng hiện tại. */
  plan: { at: number; option: number; commit?: boolean }[];
  skill: number;
  records: Map<number, RoundRecord>;
  rankDelta: number;
}

const FIRST = [
  'An',
  'Bảo',
  'Châu',
  'Dũng',
  'Giang',
  'Hà',
  'Hải',
  'Hiếu',
  'Hòa',
  'Hùng',
  'Khang',
  'Khánh',
  'Lan',
  'Linh',
  'Long',
  'Mai',
  'Minh',
  'My',
  'Nam',
  'Ngân',
  'Ngọc',
  'Nhi',
  'Phát',
  'Phúc',
  'Quân',
  'Quỳnh',
  'Sơn',
  'Tâm',
  'Thảo',
  'Thịnh',
  'Trang',
  'Trí',
  'Trúc',
  'Tuấn',
  'Uyên',
  'Vy',
  'Yến',
];
const LAST = [
  'Nguyễn',
  'Trần',
  'Lê',
  'Phạm',
  'Huỳnh',
  'Võ',
  'Đặng',
  'Bùi',
  'Đỗ',
  'Hồ',
  'Ngô',
  'Dương',
  'Lý',
  'Triệu',
  'Thạch',
  'Lâm',
];
const MIDDLE = ['Văn', 'Thị', 'Minh', 'Ngọc', 'Hoàng', 'Thanh', 'Gia', 'Quốc', 'Bảo', 'Kim'];

const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)] as T;
const newCode = () => String(100000 + Math.floor(Math.random() * 900000));

class Game {
  code = newCode();
  settings: Settings = { ...DEFAULT_SETTINGS };
  phase: Phase = 'lobby';
  roundIndex = -1;
  openedAt = 0;
  deadline: number | null = null;
  players = new Map<string, Player>();
  history: RoundStats[] = [];
  dirty = true;

  reset() {
    // Giữ người thật còn kết nối; bỏ người chơi giả và người đã rời.
    const real = [...this.players.values()].filter(
      (p) => !p.bot && Date.now() - p.lastSeen < 15000,
    );
    this.code = newCode();
    this.phase = 'lobby';
    this.roundIndex = -1;
    this.deadline = null;
    this.history = [];
    this.players.clear();
    for (const p of real)
      this.players.set(p.id, { ...fresh(p.id, p.fullName, p.avatar, false), lastSeen: p.lastSeen });
    this.dirty = true;
  }

  setBots(count: number) {
    const bots = [...this.players.values()].filter((p) => p.bot);
    for (const b of bots.slice(count)) this.players.delete(b.id);
    for (let i = bots.length; i < count; i++) {
      const name = `${pick(LAST)} ${pick(MIDDLE)} ${pick(FIRST)}`;
      const avatar: Avatar = { hue: Math.floor(Math.random() * 360), extra: pick([0, 0, 1, 2, 3]) };
      const bot = fresh(`bot-${i}-${Math.random().toString(36).slice(2, 7)}`, name, avatar, true);
      if (this.phase === 'thinking') this.planBot(bot);
      this.players.set(bot.id, bot);
    }
    this.dirty = true;
  }

  join(id: string, fullName: string, avatar: Avatar) {
    const existing = this.players.get(id);
    if (existing) {
      existing.fullName = fullName;
      existing.shortName = shortNameOf(fullName);
      existing.avatar = avatar;
      existing.lastSeen = Date.now();
    } else {
      this.players.set(id, fresh(id, fullName, avatar, false));
    }
    this.dirty = true;
  }

  get question() {
    return QUESTION_SET[this.roundIndex] ?? null;
  }

  totalMs() {
    return this.settings.seconds * 1000;
  }

  openRound(index: number) {
    this.roundIndex = index;
    this.phase = 'thinking';
    this.openedAt = Date.now();
    this.deadline = this.openedAt + this.totalMs();
    for (const p of this.players.values()) {
      p.lean = null;
      p.committed = false;
      p.autoCommitted = false;
      p.path = [];
      p.last = null;
      if (p.bot) this.planBot(p);
    }
    this.dirty = true;
  }

  /** Người chơi giả: nghĩ một lúc, chạm một phương án, có khi đổi ý vài lần, rồi chốt trước hạn (đôi khi quên chốt). */
  planBot(p: Player) {
    const q = this.question;
    if (!q) return;
    const total = this.totalMs();
    const n = q.options.length;
    const wrong = () => {
      const others = [...Array(n).keys()].filter((o) => o !== q.key);
      return pick(others);
    };
    const finalOption = Math.random() < p.skill ? q.key : wrong();
    const plan: Player['plan'] = [];
    let at = 1500 + Math.random() * total * 0.35;
    const switches = Math.random() < 0.45 ? Math.floor(Math.random() * 3) + 1 : 0;
    for (let i = 0; i < switches; i++) {
      plan.push({ at, option: Math.random() < 0.5 ? wrong() : q.key });
      at += 700 + Math.random() * total * 0.15;
    }
    plan.push({ at: Math.min(at, total - 1200), option: finalOption });
    if (Math.random() > 0.06)
      plan.push({
        at: Math.min(at + 600 + Math.random() * 4000, total - 400),
        option: finalOption,
        commit: true,
      });
    p.plan = plan;
  }

  lean(p: Player, option: number) {
    if (this.phase !== 'thinking' || p.committed) return;
    if (!this.question || option < 0 || option >= this.question.options.length) return;
    if (p.lean === option) return;
    p.lean = option;
    if (p.path.length < 20) p.path.push([option, Date.now() - this.openedAt]);
    this.dirty = true;
  }

  commit(p: Player, option: number | undefined) {
    if (this.phase !== 'thinking' || p.committed) return false;
    if (option !== undefined) this.lean(p, option);
    if (p.lean === null) return false;
    p.committed = true;
    p.records.set(this.roundIndex, {
      option: p.lean,
      commitMs: Date.now() - this.openedAt,
      path: [...p.path],
      correct: false,
    });
    this.dirty = true;
    return true;
  }

  /** Hết giờ hoặc Người ra đề đóng sớm: ai đang có Lựa chọn tạm thì được chốt bằng lựa chọn đó. */
  close() {
    if (this.phase !== 'thinking') return;
    for (const p of this.players.values()) {
      if (!p.committed && p.lean !== null) {
        p.committed = true;
        p.autoCommitted = true;
        p.records.set(this.roundIndex, {
          option: p.lean,
          commitMs: this.totalMs(),
          path: [...p.path],
          correct: false,
        });
      }
    }
    this.phase = 'closed';
    this.deadline = null;
    this.dirty = true;
  }

  reveal() {
    if (this.phase === 'thinking') this.close();
    if (this.phase !== 'closed' || !this.question) return;
    const q = this.question;
    const before = new Map(this.ranked().map((p, i) => [p.id, i + 1]));
    const counts = q.options.map(() => 0);
    const commitTimes: number[] = [];
    let switchSum = 0;
    let rightToWrong = 0;
    let committed = 0;
    let correctCount = 0;
    for (const p of this.players.values()) {
      const r = p.records.get(this.roundIndex);
      if (!r || r.option === null) {
        p.streak = 0;
        p.last = { correct: false, gained: 0 };
        continue;
      }
      committed++;
      counts[r.option] = (counts[r.option] ?? 0) + 1;
      r.correct = r.option === q.key;
      const gained = roundPoints(r.correct, r.commitMs ?? this.totalMs(), this.totalMs(), p.streak);
      p.score += gained;
      p.streak = r.correct ? p.streak + 1 : 0;
      if (r.correct) {
        p.correct++;
        correctCount++;
      }
      p.last = { correct: r.correct, gained };
      if (r.commitMs !== null) commitTimes.push(r.commitMs);
      switchSum += Math.max(0, r.path.length - 1);
      if (!r.correct && r.path.some(([o]) => o === q.key)) rightToWrong++;
    }
    this.ranked().forEach((p, i) => {
      p.rankDelta = (before.get(p.id) ?? i + 1) - (i + 1);
    });
    commitTimes.sort((a, b) => a - b);
    this.history.push({
      index: this.roundIndex,
      subject: q.subject,
      correctRate: committed ? correctCount / committed : 0,
      avgSwitches: committed ? switchSum / committed : 0,
      medianCommitMs: commitTimes.length
        ? (commitTimes[Math.floor(commitTimes.length / 2)] as number)
        : null,
      rightToWrong: committed ? rightToWrong / committed : 0,
      counts,
      key: q.key,
    });
    this.phase = 'revealed';
    this.dirty = true;
  }

  next() {
    if (this.roundIndex + 1 >= QUESTION_SET.length) {
      this.phase = 'ended';
      this.deadline = null;
      this.dirty = true;
      return;
    }
    this.openRound(this.roundIndex + 1);
  }

  tick(now: number) {
    if (this.phase === 'thinking') {
      const elapsed = now - this.openedAt;
      for (const p of this.players.values()) {
        if (!p.bot) continue;
        while (p.plan.length && (p.plan[0] as Player['plan'][number]).at <= elapsed) {
          const step = p.plan.shift() as Player['plan'][number];
          if (step.commit) this.commit(p, step.option);
          else this.lean(p, step.option);
        }
      }
      if (this.deadline !== null && now >= this.deadline) this.close();
    }
  }

  ranked() {
    return [...this.players.values()].sort((a, b) => b.score - a.score);
  }

  hostState(urls: string[], wsl = false): HostState {
    return {
      code: this.code,
      urls,
      wsl,
      settings: this.settings,
      phase: this.phase,
      roundIndex: this.roundIndex,
      totalRounds: QUESTION_SET.length,
      question: this.question,
      deadline: this.deadline,
      serverNow: Date.now(),
      players: [...this.players.values()].map(
        ({ lastSeen: _l, plan: _p, skill: _s, records: _r, rankDelta: _d, ...rest }) => ({
          ...rest,
          online: rest.bot || Date.now() - _l < 15000,
        }),
      ),
      history: this.history,
    };
  }

  stageState(urls: string[]): StageState {
    const host = this.hostState(urls);
    const hidden = this.settings.fog && this.phase !== 'revealed' && this.phase !== 'ended';
    return {
      ...host,
      question: host.question
        ? { ...host.question, key: this.phase === 'revealed' ? host.question.key : null }
        : null,
      players: host.players.map((p, i) => ({
        id: p.id,
        avatar: p.avatar,
        score: p.score,
        committed: p.committed,
        last: p.last,
        online: p.online,
        name: this.settings.nameMode === 'an-danh' ? `#${i + 1}` : p.shortName,
        lean: hidden ? null : p.lean,
      })),
    };
  }

  playerState(id: string): PlayerState {
    const p = this.players.get(id);
    const ranked = this.ranked();
    const q = this.question;
    const committedCount = [...this.players.values()].filter((x) => x.committed).length;
    return {
      code: this.code,
      sceneId: this.settings.sceneId,
      seconds: this.settings.seconds,
      fog: this.settings.fog,
      phase: this.phase,
      roundIndex: this.roundIndex,
      totalRounds: QUESTION_SET.length,
      question: q ? { ...q, key: this.phase === 'revealed' ? q.key : null } : null,
      deadline: this.deadline,
      serverNow: Date.now(),
      me: p
        ? {
            id: p.id,
            fullName: p.fullName,
            avatar: p.avatar,
            score: p.score,
            streak: p.streak,
            correct: p.correct,
            lean: p.lean,
            committed: p.committed,
            autoCommitted: p.autoCommitted,
            last: p.last,
          }
        : null,
      rank: p ? ranked.indexOf(p) + 1 : null,
      rankDelta: p?.rankDelta ?? 0,
      playerCount: this.players.size,
      committedCount,
      leaderboard: this.settings.leaderboard,
      top:
        this.settings.leaderboard === 'tat'
          ? []
          : ranked.slice(0, this.settings.leaderboard === 'top5' ? 5 : 20).map((x, i) => ({
              name: this.settings.nameMode === 'an-danh' ? `#${i + 1}` : x.shortName,
              score: x.score,
              avatar: x.avatar,
            })),
      summary: p && this.phase === 'ended' ? this.summaryOf(p, ranked.indexOf(p) + 1) : null,
    };
  }

  summaryOf(p: Player, rank: number): PlayerSummary {
    const total = this.history.length;
    const badges: PlayerSummary['badges'] = [];
    const recs = this.history.map((h) => ({ h, r: p.records.get(h.index) }));
    const steady = recs.filter(
      ({ r }) => r?.correct && r.path.length <= 1 && (r.commitMs ?? Infinity) < this.totalMs() / 2,
    );
    if (steady.length >= 2)
      badges.push({
        name: 'Kiên định',
        why: `${steady.length} câu chốt sớm, không đổi ý, đều đúng`,
      });
    const brave = recs.find(
      ({ h, r }) => r?.correct && r.path.length > 1 && r.path[0]?.[0] !== h.key,
    );
    if (brave)
      badges.push({ name: 'Dám đổi ý', why: `Câu ${brave.h.index + 1}: đổi từ sai sang đúng` });
    if (total > 0 && recs.every(({ r }) => r && r.option !== null))
      badges.push({ name: 'Bền bỉ', why: 'Trả lời đủ mọi vòng' });
    const half = Math.floor(total / 2);
    const firstHalf = recs.slice(0, half).filter(({ r }) => r?.correct).length;
    const secondHalf = recs.slice(half).filter(({ r }) => r?.correct).length;
    if (total >= 4 && secondHalf > firstHalf)
      badges.push({ name: 'Tiến bộ', why: 'Nửa sau đúng nhiều hơn nửa đầu' });
    const hardest = [...this.history].sort((a, b) => a.correctRate - b.correctRate)[0];
    if (hardest && p.records.get(hardest.index)?.correct) {
      badges.push({
        name: 'Thám tử',
        why: `Đúng câu ${hardest.index + 1}, câu cả lớp thấy khó nhất`,
      });
    }
    if (badges.length === 0) badges.push({ name: 'Nhiệt tình', why: 'Tham gia trọn ván chơi' });
    const bestMoment = brave
      ? `Câu ${brave.h.index + 1} (${brave.h.subject}): bạn đổi ý đúng lúc`
      : hardest && p.records.get(hardest.index)?.correct
        ? `Câu ${hardest.index + 1} (${hardest.subject}): chỉ ${Math.round(hardest.correctRate * 100)}% lớp làm đúng`
        : null;
    return {
      correct: p.correct,
      total,
      score: p.score,
      rank,
      badges,
      bestMoment,
      classRates: this.history.map((h) => ({
        subject: h.subject,
        rate: h.correctRate,
        mine: p.records.get(h.index)?.correct ?? null,
      })),
    };
  }
}

function fresh(id: string, fullName: string, avatar: Avatar, bot: boolean): Player {
  return {
    id,
    fullName,
    shortName: shortNameOf(fullName),
    avatar,
    bot,
    online: true,
    score: 0,
    streak: 0,
    correct: 0,
    lean: null,
    committed: false,
    autoCommitted: false,
    path: [],
    last: null,
    lastSeen: Date.now(),
    plan: [],
    skill: 0.3 + Math.random() * 0.6,
    records: new Map(),
    rankDelta: 0,
  };
}

type HostCommand =
  | { cmd: 'settings'; settings: Partial<Settings> }
  | { cmd: 'bots'; count: number }
  | { cmd: 'start' | 'extend' | 'close' | 'reveal' | 'next' | 'end' | 'reset' };

/**
 * Trong WSL mạng NAT, địa chỉ mạng của Vite (172.x) chỉ máy này vào được. Lấy địa chỉ IPv4 các card mạng thật của
 * Windows (Wi-Fi, Ethernet) để hiện cho Người ra đề; điện thoại vào được sau khi chạy mo-cong-wsl.ps1.
 */
function windowsLanAddresses(): string[] | null {
  try {
    if (!readFileSync('/proc/version', 'utf8').toLowerCase().includes('microsoft')) return null;
    const text = execFileSync('/mnt/c/Windows/System32/ipconfig.exe', {
      encoding: 'latin1',
      timeout: 3000,
    });
    const found: string[] = [];
    let adapter = '';
    for (const line of text.split(/\r?\n/)) {
      if (/^\S.*:\s*$/.test(line)) adapter = line;
      const m = line.match(/IPv4[^:]*:\s*([\d.]+)/);
      if (m?.[1] && !/vEthernet|WSL|Hyper-V/i.test(adapter) && !m[1].startsWith('169.254.'))
        found.push(m[1]);
    }
    return found;
  } catch {
    return null;
  }
}

/** Plugin Vite: gắn máy chủ giả vào `vite dev`. */
export function vanChoiPrototype(): Plugin {
  return {
    name: 'prototype-van-choi',
    // Chỉ `vite dev`; không chạy trong Vitest (Vitest cũng dựng Vite ở chế độ serve).
    apply: (_config, env) => env.command === 'serve' && !process.env.VITEST,
    configureServer(server: ViteDevServer) {
      const game = new Game();
      const hosts = new Set<Client>();
      const stages = new Set<Client>();
      const players = new Map<string, Client>();
      const lastSent = new WeakMap<Client, string>();
      let urls: string[] = [];
      let wsl = false;
      server.httpServer?.once('listening', () => {
        const local = server.resolvedUrls?.local[0] ?? '';
        const port = new URL(local || 'http://localhost:5173').port;
        const network = (server.resolvedUrls?.network ?? []).map(
          (u) => `${u.replace(/\/$/, '')}/van-choi-thu/choi`,
        );
        const windows = windowsLanAddresses();
        wsl = windows !== null && windows.length > 0;
        urls = wsl
          ? (windows as string[]).map((ip) => `http://${ip}:${port}/van-choi-thu/choi`)
          : network;
        if (wsl) {
          server.config.logger.info(
            `\n  Ván chơi (bản thử): điện thoại cùng Wi-Fi mở ${urls.join(' hoặc ')}\n  Máy đang chạy WSL mạng NAT: chạy một lần apps/web/src/prototype/van-choi/mo-cong-wsl.ps1 (PowerShell quản trị) để mở cổng ${port}.\n`,
          );
        }
      });

      const sendIfChanged = (client: Client, event: string, payload: { serverNow: number }) => {
        const { serverNow: _now, ...rest } = payload;
        const key = JSON.stringify(rest);
        if (lastSent.get(client) === key) return;
        lastSent.set(client, key);
        client.send(event, payload);
      };

      const flush = (force = false) => {
        if (!game.dirty && !force) return;
        game.dirty = false;
        const host = game.hostState(urls, wsl);
        for (const c of hosts) c.send('vc:host-state', host);
        const stage = game.stageState(urls);
        for (const c of stages) sendIfChanged(c, 'vc:stage-state', stage);
        for (const [id, c] of players) sendIfChanged(c, 'vc:player-state', game.playerState(id));
      };

      // Nhịp 100 ms: chạy người chơi giả, kiểm hạn, gộp mọi thay đổi trong nhịp thành một gói cho mỗi màn.
      const timer = setInterval(() => {
        game.tick(Date.now());
        flush();
      }, 100);
      timer.unref();
      server.httpServer?.once('close', () => clearInterval(timer));

      server.ws.on(
        'vc:hello',
        (data: { role: 'host' | 'stage' | 'player'; playerId?: string }, client: Client) => {
          if (data.role === 'host') hosts.add(client);
          if (data.role === 'stage') stages.add(client);
          if (data.role === 'player' && data.playerId) {
            players.set(data.playerId, client);
            const p = game.players.get(data.playerId);
            if (p) p.lastSeen = Date.now();
            lastSent.delete(client);
          }
          game.dirty = true;
          flush(true);
        },
      );

      server.ws.on(
        'vc:join',
        (data: { playerId: string; fullName: string; avatar: Avatar }, client: Client) => {
          const name = data.fullName.trim().slice(0, 40);
          if (!name) return;
          game.join(data.playerId, name, data.avatar);
          players.set(data.playerId, client);
          lastSent.delete(client);
          flush(true);
        },
      );

      server.ws.on('vc:lean', (data: { playerId: string; round: number; option: number }) => {
        const p = game.players.get(data.playerId);
        if (!p || data.round !== game.roundIndex) return;
        p.lastSeen = Date.now();
        game.lean(p, data.option);
      });

      server.ws.on(
        'vc:commit',
        (data: { playerId: string; round: number; option: number }, client: Client) => {
          const p = game.players.get(data.playerId);
          if (!p || data.round !== game.roundIndex) return;
          p.lastSeen = Date.now();
          const ok = game.commit(p, data.option) || p.committed;
          client.send('vc:commit-ack', { round: data.round, ok });
          flush();
        },
      );

      server.ws.on('vc:ping', (data: { t: number; playerId?: string }, client: Client) => {
        if (data.playerId) {
          const p = game.players.get(data.playerId);
          if (p) p.lastSeen = Date.now();
        }
        client.send('vc:pong', { t: data.t, serverNow: Date.now() });
      });

      server.ws.on('vc:host', (data: HostCommand) => {
        switch (data.cmd) {
          case 'settings':
            game.settings = { ...game.settings, ...data.settings };
            game.dirty = true;
            break;
          case 'bots':
            game.setBots(Math.max(0, Math.min(400, Math.floor(data.count))));
            break;
          case 'start':
            if (game.phase === 'lobby') game.openRound(0);
            break;
          case 'extend':
            if (game.phase === 'thinking' && game.deadline !== null) {
              game.deadline += 10_000;
              game.dirty = true;
            }
            break;
          case 'close':
            game.close();
            break;
          case 'reveal':
            game.reveal();
            break;
          case 'next':
            if (game.phase === 'revealed') game.next();
            break;
          case 'end':
            game.phase = 'ended';
            game.deadline = null;
            game.dirty = true;
            break;
          case 'reset':
            game.reset();
            break;
        }
        flush();
      });
    },
  };
}
