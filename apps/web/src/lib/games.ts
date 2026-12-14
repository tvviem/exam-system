import type { LiveAck, LiveCommitAck, RichText } from '@exam/shared';
import { LIVE_EVENT, LIVE_SEND } from '@exam/shared';
import { queryOptions, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ApiError, apiFetch } from './api';
import { realtime } from './realtime';

// Ván chơi (docs/plan/van-choi-g1.md). REST là nguồn sự thật; kênh đẩy Socket.IO mang dữ liệu (ADR-0014) và là đường nhanh
// cho Lựa chọn tạm và Chốt. Đứt kênh thì gửi qua REST.

export type GameStatus = 'lobby' | 'playing' | 'ended';
export type RoundPhase = 'thinking' | 'closed' | 'revealed';

export interface GameSummary {
  id: string;
  examId: string;
  examTitle: string | null;
  code: string;
  status: GameStatus;
  roundSeconds: number;
  rounds: number;
  players: number;
  createdAt: string;
  endedAt: string | null;
}

export interface GameOption {
  id: string;
  content: RichText;
}

/** Bảng điều khiển ván (chỉ chủ ván): có Đáp án đúng của vòng đang chạy. */
export interface HostView {
  id: string;
  examId: string;
  status: GameStatus;
  code: string;
  roundSeconds: number;
  leaderboard: { userId: string; name: string; score: number }[];
  players: { userId: string; name: string }[];
  round: {
    ordinal: number;
    total: number;
    phase: RoundPhase;
    deadline: string;
    serverNow: string;
    question: { questionId: string; stem: RichText; options: GameOption[]; key: string };
    counts: Record<string, number>;
    committed: number;
    waiting: { userId: string; name: string }[];
  } | null;
}

/** Trạng thái riêng của Người chơi; `result` (có Đáp án đúng) chỉ có sau Hé lộ (ADR-0013). */
export interface PlayerState {
  gameId: string;
  status: GameStatus;
  score: number;
  round: {
    ordinal: number;
    total: number;
    phase: RoundPhase;
    deadline: string;
    serverNow: string;
    question: { type: 'single_choice'; stem: RichText; options: GameOption[] };
    me: { lean: string | null; committed: string | null; auto: boolean };
    result?: { key: string; correct: boolean; points: number };
  } | null;
}

/** Dữ liệu kèm mốc nhận (đồng hồ máy) để đếm ngược theo giờ server: lệch = `serverNow` − `receivedAt`. */
export type Received<T> = T & { receivedAt: number };
export const received = <T>(data: T): Received<T> => ({ ...data, receivedAt: Date.now() });

/** Mili giây còn lại tới `deadline` theo giờ server, tại giờ máy `now`. */
export function remainingMs(
  round: { deadline: string; serverNow: string },
  receivedAt: number,
  now: number,
): number {
  const serverAtNow = Date.parse(round.serverNow) + (now - receivedAt);
  return Math.max(0, Date.parse(round.deadline) - serverAtNow);
}

export const GAME_STATUS_TONE: Record<GameStatus, 'success' | 'warning' | 'neutral'> = {
  lobby: 'warning',
  playing: 'success',
  ended: 'neutral',
};

/** Nhãn Phương án theo thứ tự: A, B, C… */
export const optionLetter = (index: number) => String.fromCharCode(65 + index);

/** Điểm theo cách viết số của Việt Nam (1.300). */
export const formatPoints = (points: number) => points.toLocaleString('vi-VN');

/** Ảnh trong câu của Ván chơi: chủ ván và Người chơi đã vào ván mới xem được. */
export const gameMediaUrl = (gameId: string, id: string, side: number) =>
  `/api/game-media/${gameId}/${id}/${side}`;

export const gamesQuery = queryOptions({
  queryKey: ['games', 'list'],
  queryFn: () => apiFetch<{ items: GameSummary[] }>('/games'),
});

export const hostQuery = (gameId: string) =>
  queryOptions({
    queryKey: ['games', gameId, 'host'],
    queryFn: async () => received(await apiFetch<HostView>(`/games/${gameId}/host`)),
  });

export const playQuery = (gameId: string) =>
  queryOptions({
    queryKey: ['play', gameId],
    queryFn: async () => received(await apiFetch<PlayerState>(`/play/${gameId}`)),
  });

type CreatedGame = { id: string; code: string; rounds: number; skipped: number };

/** `questionIds`: các câu Người ra đề chọn (theo Chủ đề, tag); không nêu là lấy mọi Câu chọn một của Bộ đề. */
export const createGame = (body: {
  examId: string;
  roundSeconds: number;
  questionIds?: string[];
}) => apiFetch<CreatedGame>('/games', { method: 'POST', body });

/** "Tạo lại": ván mới cùng Bộ đề, các câu và thời gian mỗi câu của ván cũ. */
export const againGame = (gameId: string) =>
  apiFetch<CreatedGame>(`/games/${gameId}/again`, { method: 'POST' });

type HostAction = 'rounds' | 'rounds/current/extend' | 'rounds/current/reveal' | 'end';
export const hostAction = async (gameId: string, action: HostAction) =>
  received(await apiFetch<HostView>(`/games/${gameId}/${action}`, { method: 'POST' }));

export const joinGame = (code: string) =>
  apiFetch<{ gameId: string }>('/play/join', { method: 'POST', body: { code } });

/** Lựa chọn tạm: qua socket nếu đang nối, không thì REST. Trả lý do bị từ chối (`ROUND_CLOSED`...) hoặc `null`. */
export async function sendLean(gameId: string, round: number, option: string) {
  try {
    const ack = await realtime.send<LiveAck>(LIVE_SEND.lean, { gameId, round, option });
    return ack.ok ? null : ack.reason;
  } catch {
    try {
      await apiFetch(`/play/${gameId}/lean`, { method: 'PUT', body: { round, option } });
      return null;
    } catch (error) {
      return reasonOf(error);
    }
  }
}

/** Chốt: xác nhận sau khi server đã ghi. Qua socket nếu đang nối, không thì REST. */
export async function sendCommit(
  gameId: string,
  round: number,
  option: string,
): Promise<LiveCommitAck> {
  try {
    return await realtime.send<LiveCommitAck>(LIVE_SEND.commit, { gameId, round, option });
  } catch {
    try {
      const saved = await apiFetch<{ committed: string; auto: boolean }>(`/play/${gameId}/commit`, {
        method: 'POST',
        body: { round, option },
      });
      return { ok: true, ...saved };
    } catch (error) {
      return { ok: false, reason: reasonOf(error) };
    }
  }
}

function reasonOf(error: unknown): string {
  if (error instanceof ApiError) return (error.details.reason as string | undefined) ?? error.code;
  return 'UNREACHABLE';
}

/**
 * Nối phòng của ván trên kênh đẩy: tin mang dữ liệu (ADR-0014) ghi thẳng vào bộ đệm truy vấn. Mỗi lần (nối lại) vào phòng thì
 * tải lại để bù tin có thể đã lỡ. Trả `true` khi kênh đang nối; nơi gọi hỏi lại REST thưa hơn khi đó.
 */
export function useGameChannel(gameId: string, as: 'host' | 'player') {
  const queryClient = useQueryClient();
  const [live, setLive] = useState(false);
  useEffect(() => {
    const queryKey = as === 'host' ? hostQuery(gameId).queryKey : playQuery(gameId).queryKey;
    return realtime.subscribe({
      join: LIVE_SEND.join,
      payload: { gameId, as },
      event: as === 'host' ? LIVE_EVENT.host : LIVE_EVENT.state,
      onEvent: (payload) => {
        if (payload) queryClient.setQueryData(queryKey, received(payload) as never);
      },
      onConnected: () => void queryClient.invalidateQueries({ queryKey }),
      onLive: setLive,
    });
  }, [gameId, as, queryClient]);
  return live;
}

/** Hỏi lại REST: thưa khi kênh đẩy đang nối (lưới an toàn), dày khi kênh đứt. */
export const gamePollMs = (live: boolean) => (live ? 10_000 : 2_000);
