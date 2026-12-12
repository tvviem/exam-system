/** PROTOTYPE G0: nối trình duyệt với máy chủ giả qua kênh WebSocket của `vite dev`. */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { Avatar, HostState, PlayerState, Settings, StageState } from './model';

const hot = import.meta.hot;

export const devOnly = Boolean(hot);

function send(event: string, data: unknown) {
  hot?.send(event, data);
}

function listen<T>(event: string, cb: (data: T) => void) {
  if (!hot) return () => {};
  const handler = (data: T) => cb(data);
  hot.on(event, handler);
  return () => hot.off(event, handler);
}

/** Lệch đồng hồ máy này so với máy chủ (ms), ghi lúc nhận mỗi gói trạng thái (không ghi trong lúc render). */
let clockOffset = 0;

/**
 * Kho trạng thái ngoài React cho một loại tin của máy chủ: giữ gói mới nhất, báo cho React qua `useSyncExternalStore`
 * (cách React khuyên dùng để đọc dữ liệu từ hệ thống bên ngoài, thay cho useEffect + useState).
 */
function channel<T extends { serverNow?: number }>(event: string) {
  let last: T | null = null;
  let received = 0;
  const listeners = new Set<() => void>();
  listen<T>(event, (data) => {
    last = data;
    received++;
    if (data.serverNow !== undefined) clockOffset = data.serverNow - Date.now();
    for (const l of listeners) l();
  });
  return {
    subscribe(cb: () => void) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    get: () => last,
    /** Số gói đã nhận (để đo gói/giây). */
    count: () => received,
  };
}

const hostChannel = channel<HostState>('vc:host-state');
const stageChannel = channel<StageState>('vc:stage-state');
const playerChannel = channel<PlayerState>('vc:player-state');

/** Số giây còn lại theo hạn của máy chủ; chạy lại 4 lần mỗi giây. */
export function useRemaining(deadline: number | null | undefined) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!deadline) return;
    const id = setInterval(() => setTick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [deadline]);
  if (!deadline) return null;
  return Math.max(0, (deadline - (Date.now() + clockOffset)) / 1000);
}

/** Thời gian khứ hồi tới máy chủ giả, đo mỗi 2 giây. */
function useRtt(playerId?: string) {
  const [rtt, setRtt] = useState<number | null>(null);
  useEffect(() => {
    const off = listen<{ t: number }>('vc:pong', ({ t }) => setRtt(performance.now() - t));
    const ping = () => send('vc:ping', { t: performance.now(), playerId });
    ping();
    const id = setInterval(ping, 2000);
    return () => {
      off();
      clearInterval(id);
    };
  }, [playerId]);
  return rtt;
}

export type HostCommand =
  | { cmd: 'settings'; settings: Partial<Settings> }
  | { cmd: 'bots'; count: number }
  | { cmd: 'start' | 'extend' | 'close' | 'reveal' | 'next' | 'end' | 'reset' };

export function useHost() {
  const state = useSyncExternalStore(hostChannel.subscribe, hostChannel.get);
  const [rate, setRate] = useState(0);
  // Effect còn lại là việc đồng bộ với hệ thống bên ngoài (chào máy chủ, đồng hồ đo): đúng chỗ dùng Effect.
  useEffect(() => {
    send('vc:hello', { role: 'host' });
    let before = hostChannel.count();
    const id = setInterval(() => {
      const now = hostChannel.count();
      setRate(now - before);
      before = now;
    }, 1000);
    return () => clearInterval(id);
  }, []);
  const command = useCallback((c: HostCommand) => send('vc:host', c), []);
  return { state, command, rtt: useRtt(), messagesPerSecond: rate };
}

export function useStage() {
  const state = useSyncExternalStore(stageChannel.subscribe, stageChannel.get);
  useEffect(() => send('vc:hello', { role: 'stage' }), []);
  return state;
}

const ID_KEY = 'van-choi-thu:player-id';
const PROFILE_KEY = 'van-choi-thu:profile';

/**
 * Mỗi tab là một Người chơi riêng: mã và hồ sơ nằm trong sessionStorage (giữ khi tải lại trang, không dùng chung giữa
 * các tab). "Nhân bản tab" chép cả sessionStorage, nên tab mới hỏi các tab khác qua BroadcastChannel; nếu mã đã có
 * tab dùng thì đổi mã và tải lại. Bản thật (G1): Người chơi là tài khoản, mở tab thứ hai thì tab cũ thôi nhận.
 */
function playerId() {
  let id = sessionStorage.getItem(ID_KEY);
  if (!id) {
    id = `p-${crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;
    sessionStorage.setItem(ID_KEY, id);
  }
  return id;
}

const tabNonce = Math.random().toString(36).slice(2);
if (typeof BroadcastChannel !== 'undefined' && typeof window !== 'undefined') {
  const channel = new BroadcastChannel('van-choi-thu');
  channel.onmessage = (e: MessageEvent<{ type: string; id: string; nonce: string }>) => {
    const id = sessionStorage.getItem(ID_KEY);
    if (!id || e.data.id !== id || e.data.nonce === tabNonce) return;
    if (e.data.type === 'claim') channel.postMessage({ type: 'taken', id, nonce: tabNonce });
    else if (e.data.type === 'taken') {
      sessionStorage.removeItem(ID_KEY);
      sessionStorage.removeItem(PROFILE_KEY);
      location.reload();
    }
  };
  const id = sessionStorage.getItem(ID_KEY);
  if (id && location.pathname.endsWith('/choi'))
    channel.postMessage({ type: 'claim', id, nonce: tabNonce });
}

export interface Profile {
  fullName: string;
  avatar: Avatar;
}

export function savedProfile(): Profile | null {
  try {
    return JSON.parse(sessionStorage.getItem(PROFILE_KEY) ?? 'null');
  } catch {
    return null;
  }
}

export function usePlayer() {
  const [id] = useState(playerId);
  const state = useSyncExternalStore(playerChannel.subscribe, playerChannel.get);
  const [pendingCommit, setPendingCommit] = useState(false);
  useEffect(() => {
    const offAck = listen<{ ok: boolean }>('vc:commit-ack', () => setPendingCommit(false));
    const hello = () => send('vc:hello', { role: 'player', playerId: id });
    hello();
    // Nhịp có mặt: máy chủ coi là mất kết nối sau 15 giây im lặng.
    const timer = setInterval(hello, 5000);
    const profile = savedProfile();
    if (profile) send('vc:join', { playerId: id, ...profile });
    return () => {
      offAck();
      clearInterval(timer);
    };
  }, [id]);
  const join = useCallback(
    (profile: Profile) => {
      sessionStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
      send('vc:join', { playerId: id, ...profile });
    },
    [id],
  );
  const lean = useCallback(
    (round: number, option: number) => send('vc:lean', { playerId: id, round, option }),
    [id],
  );
  const commit = useCallback(
    (round: number, option: number) => {
      setPendingCommit(true);
      send('vc:commit', { playerId: id, round, option });
    },
    [id],
  );
  return { id, state, join, lean, commit, pendingCommit, rtt: useRtt(id) };
}
