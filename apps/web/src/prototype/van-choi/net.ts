/** PROTOTYPE G0: nối trình duyệt với máy chủ giả qua kênh WebSocket của `vite dev`. */
import { useCallback, useEffect, useRef, useState } from 'react';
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

/** Lệch đồng hồ máy này so với máy chủ (ms), cập nhật theo mỗi gói trạng thái. */
function useClockOffset(serverNow: number | undefined) {
  const offset = useRef(0);
  if (serverNow !== undefined) offset.current = serverNow - Date.now();
  return offset;
}

/** Số giây còn lại theo hạn của máy chủ; chạy lại 4 lần mỗi giây. */
export function useRemaining(deadline: number | null | undefined, serverNow: number | undefined) {
  const offset = useClockOffset(serverNow);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!deadline) return;
    const id = setInterval(() => setTick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [deadline]);
  if (!deadline) return null;
  return Math.max(0, (deadline - (Date.now() + offset.current)) / 1000);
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
  const [state, setState] = useState<HostState | null>(null);
  const [rate, setRate] = useState(0);
  const count = useRef(0);
  useEffect(() => {
    const off = listen<HostState>('vc:host-state', (s) => {
      count.current++;
      setState(s);
    });
    send('vc:hello', { role: 'host' });
    const id = setInterval(() => {
      setRate(count.current);
      count.current = 0;
    }, 1000);
    return () => {
      off();
      clearInterval(id);
    };
  }, []);
  const command = useCallback((c: HostCommand) => send('vc:host', c), []);
  return { state, command, rtt: useRtt(), messagesPerSecond: rate };
}

export function useStage() {
  const [state, setState] = useState<StageState | null>(null);
  useEffect(() => {
    const off = listen<StageState>('vc:stage-state', setState);
    send('vc:hello', { role: 'stage' });
    return off;
  }, []);
  return state;
}

const ID_KEY = 'van-choi-thu:player-id';
const PROFILE_KEY = 'van-choi-thu:profile';

function playerId() {
  let id = localStorage.getItem(ID_KEY);
  if (!id) {
    id = `p-${crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;
    localStorage.setItem(ID_KEY, id);
  }
  return id;
}

export interface Profile {
  fullName: string;
  avatar: Avatar;
}

export function savedProfile(): Profile | null {
  try {
    return JSON.parse(localStorage.getItem(PROFILE_KEY) ?? 'null');
  } catch {
    return null;
  }
}

export function usePlayer() {
  const id = useRef(playerId()).current;
  const [state, setState] = useState<PlayerState | null>(null);
  const [pendingCommit, setPendingCommit] = useState(false);
  useEffect(() => {
    const offState = listen<PlayerState>('vc:player-state', setState);
    const offAck = listen<{ ok: boolean }>('vc:commit-ack', () => setPendingCommit(false));
    const hello = () => send('vc:hello', { role: 'player', playerId: id });
    hello();
    // Nhịp có mặt: máy chủ coi là mất kết nối sau 15 giây im lặng.
    const timer = setInterval(hello, 5000);
    const profile = savedProfile();
    if (profile) send('vc:join', { playerId: id, ...profile });
    return () => {
      offState();
      offAck();
      clearInterval(timer);
    };
  }, [id]);
  const join = useCallback(
    (profile: Profile) => {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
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
