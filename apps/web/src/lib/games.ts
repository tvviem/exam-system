import type { LiveAck, LiveCommitAck, RichText } from '@exam/shared';
import { LIVE_EVENT, LIVE_SEND } from '@exam/shared';
import { queryOptions, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ApiError, apiFetch } from './api';
import { realtime } from './realtime';
import type { SceneId } from './stage/stage-model';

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

export interface TeamScore {
  team: number;
  score: number;
  members: number;
}

/** Bảng điều khiển ván (chỉ chủ ván): có Đáp án đúng của vòng đang chạy. */
export interface HostView {
  id: string;
  examId: string;
  status: GameStatus;
  code: string;
  roundSeconds: number;
  /** Thiết lập Màn chiếu (Q616): sương mù che Lựa chọn tạm tới Hé lộ; ẩn danh không hiện tên. */
  fog: boolean;
  anonymous: boolean;
  scene: SceneId;
  /** Ván đang khóa: người mới không vào được (G6c). `lockOnStart`: tự khóa khi bắt đầu Vòng 1. */
  locked: boolean;
  lockOnStart: boolean;
  leaderboard: { userId: string; name: string; score: number }[];
  /** Số đội (2 đến 6); null là chơi cá nhân. `teamBoard`: điểm đội là trung bình điểm thành viên. */
  teams: number | null;
  teamBoard: TeamScore[];
  players: {
    userId: string;
    name: string;
    team: number | null;
    /** Giờ vào ván; `late`: vào sau khi Vòng 1 đã mở (G6c). */
    joinedAt: string;
    late: boolean;
  }[];
  round: {
    ordinal: number;
    total: number;
    phase: RoundPhase;
    deadline: string;
    serverNow: string;
    question: {
      questionId: string;
      stem: RichText;
      options: GameOption[];
      key: string;
      /** Lời giải; chỉ có sau Hé lộ (Q629). */
      explanation: RichText | null;
      /** Mệnh đề của Vòng khi là Câu chùm đúng/sai; null với Câu chọn một. */
      statement: GameStatement | null;
    };
    counts: Record<string, number>;
    /** Chỗ của từng người theo thứ tự vào ván (Cảnh trên Bảng điều khiển). */
    choices: { userId: string; option: string | null; committed: boolean }[];
    committed: number;
    waiting: { userId: string; name: string }[];
  } | null;
}

/** Trạng thái riêng của Người chơi; `result` (có Đáp án đúng) chỉ có sau Hé lộ (ADR-0013). */
export interface PlayerState {
  gameId: string;
  status: GameStatus;
  /** Số thứ tự vào ván: chọn nhân vật, trùng với Màn chiếu (Q618). */
  seat: number;
  /** Đội (từ 1) khi ván theo đội; null khi chưa chia hoặc chơi cá nhân. */
  team: number | null;
  /** Chờ chừng này mili giây sau khi nhận Hé lộ mới hiện kết quả, vì Màn chiếu đang mở (Q619). */
  stageWaitMs: number;
  score: number;
  round: {
    ordinal: number;
    total: number;
    phase: RoundPhase;
    deadline: string;
    serverNow: string;
    question: {
      type: 'single_choice';
      stem: RichText;
      options: GameOption[];
      /** Mệnh đề của Vòng khi là Câu chùm đúng/sai; vắng với Câu chọn một. */
      statement?: GameStatement;
    };
    me: { lean: string | null; committed: string | null; auto: boolean };
    result?: {
      key: string;
      /** Lời giải của câu; không có khi câu không có Lời giải. */
      explanation?: RichText;
      correct: boolean;
      points: number;
      /** Thứ hạng trước và sau vòng; không có khi bảng xếp hạng Tắt. */
      rank?: { before: number; now: number; of: number };
    };
  } | null;
}

/** Tổng kết cho Người ra đề: chỉ các vòng đã Hé lộ. `names` là họ tên đầy đủ theo mã người. */
export interface HostSummary {
  status: GameStatus;
  hardest: number | null;
  rounds: {
    ordinal: number;
    committed: number;
    correctRate: number | null;
    avgChanges: number | null;
    medianCommitMs: number | null;
    flipsToWrong: number;
    topDistractor: { optionId: string; count: number } | null;
    question: { stem: RichText; options: GameOption[] } | undefined;
    answer: string | null;
  }[];
  players: {
    userId: string;
    name: string;
    score: number;
    correct: number;
    answered: number;
    titles: SummaryTitle[];
  }[];
  needHelp: {
    userId: string;
    name: string;
    correct: number;
    answered: number;
    correctRate: number | null;
  }[];
}

/** Đường đi một câu đã Hé lộ, để Người ra đề tua trên máy (G3d). `seat` là thứ tự vào ván từ 1; `option` là vị trí Phương án. */
export interface RoundReplay {
  ordinal: number;
  roundMs: number;
  options: number;
  key: number | null;
  /** false ở ván diễn ra trước khi có ghi đường đi: chỉ còn các lần Chốt. */
  hasMoves: boolean;
  players: { seat: number; name: string }[];
  moves: { seat: number; atMs: number; option: number }[];
  commits: { seat: number; atMs: number; option: number | null; correct: boolean; auto: boolean }[];
}

export const replayQuery = (gameId: string, ordinal: number) =>
  queryOptions({
    queryKey: ['games', gameId, 'replay', ordinal],
    queryFn: () => apiFetch<RoundReplay>(`/games/${gameId}/rounds/${ordinal}/replay`),
    staleTime: Infinity,
  });

export type SummaryTitle = 'kien-dinh' | 'dam-doi-y' | 'ben-bi' | 'tien-bo' | 'tham-tu' | 'co-mat';

/** Tổng kết của chính mình sau ván (docs/plan/van-choi-g3-g4.md mục 3): không có tên hay điểm của người khác. */
export interface PlayerSummary {
  me: {
    name: string;
    score: number;
    correct: number;
    answered: number;
    titles: SummaryTitle[];
    bestMoment: { ordinal: number; kind: 'flip' | 'hard' } | null;
    rank: number;
    players: number;
    rounds: number;
  };
  hardest: number | null;
  rounds: {
    ordinal: number;
    classRate: number | null;
    mine: { option: string; correct: boolean } | null;
  }[];
  review: {
    ordinal: number;
    stem: RichText;
    options: GameOption[];
    /** Đáp án đúng: đã Hé lộ trong ván nên được xem (ADR-0013). */
    answer: string;
    mine: string | null;
  }[];
}

/**
 * Màn chiếu (docs/plan/van-choi-g2.md mục 3): chỉ dữ liệu dành cho cả lớp. `answer` chỉ có sau Hé lộ; sương mù bật thì chưa
 * Hé lộ không có `option` hay `counts`; ẩn danh thì `name` là null.
 */
export interface StageView {
  id: string;
  status: GameStatus;
  code: string;
  roundSeconds: number;
  fog: boolean;
  anonymous: boolean;
  scene: SceneId;
  players: {
    seat: number;
    name: string | null;
    committed: boolean;
    option: string | null;
    team: number | null;
  }[];
  teams: number | null;
  teamBoard: TeamScore[];
  leaderboard: { seat: number; name: string | null; score: number }[];
  round: {
    ordinal: number;
    total: number;
    phase: RoundPhase;
    deadline: string;
    serverNow: string;
    question: { stem: RichText; options: GameOption[]; statement?: GameStatement };
    committed: number;
    counts: Record<string, number> | null;
    answer: string | null;
    /** Lời giải; khóa chỉ có sau Hé lộ và khi câu có Lời giải. */
    explanation?: RichText;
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

/** Mệnh đề của một Vòng khi câu là Câu chùm đúng/sai (G4c): `index` từ 0; Phần dẫn nằm ở `stem` của câu. */
export interface GameStatement {
  index: number;
  content: RichText;
}

/** Chữ cái của Mệnh đề (a, b, c...) theo số thứ tự từ 0. */
export const statementLetter = (index: number) => String.fromCharCode(97 + index);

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

export const stageQuery = (gameId: string) =>
  queryOptions({
    queryKey: ['games', gameId, 'stage'],
    queryFn: async () => received(await apiFetch<StageView>(`/games/${gameId}/stage`)),
  });

/** Đổi sương mù hoặc ẩn danh của Màn chiếu: có hiệu lực ngay (Q616). */
export const setStageSettings = (
  gameId: string,
  settings: { fog?: boolean; anonymous?: boolean; scene?: SceneId },
) =>
  apiFetch<{ fog: boolean; anonymous: boolean; scene: SceneId }>(
    `/games/${gameId}/stage-settings`,
    {
      method: 'PATCH',
      body: settings,
    },
  );

/** `version` đổi khi ván sang vòng hoặc pha mới, để số liệu tải lại sau mỗi Hé lộ. */
export const hostSummaryQuery = (gameId: string, version: string) =>
  queryOptions({
    queryKey: ['games', gameId, 'summary', version],
    queryFn: () => apiFetch<HostSummary>(`/games/${gameId}/summary`),
  });

export const playSummaryQuery = (gameId: string) =>
  queryOptions({
    queryKey: ['play', gameId, 'summary'],
    queryFn: () => apiFetch<PlayerSummary>(`/play/${gameId}/summary`),
    staleTime: Infinity, // ván đã kết thúc: số liệu không đổi
  });

export const playQuery = (gameId: string) =>
  queryOptions({
    queryKey: ['play', gameId],
    queryFn: async () => received(await apiFetch<PlayerState>(`/play/${gameId}`)),
  });

export const LEADERBOARD_MODES = ['top5', 'full', 'off'] as const;
export type LeaderboardMode = (typeof LEADERBOARD_MODES)[number];

type CreatedGame = { id: string; code: string; rounds: number; skipped: number };

/** `questionIds`: các câu Người ra đề chọn (theo Chủ đề, tag); không nêu là lấy mọi Câu chọn một của Bộ đề. */
export const createGame = (body: {
  examId: string;
  roundSeconds: number;
  scene?: SceneId;
  leaderboard?: LeaderboardMode;
  /** Số đội 2 đến 6; không nêu là chơi cá nhân. */
  teams?: number;
  /** Tự khóa khi bắt đầu Vòng 1 (G6c); không nêu là bật. */
  lockOnStart?: boolean;
  questionIds?: string[];
}) => apiFetch<CreatedGame>('/games', { method: 'POST', body });

/** "Xóa" ván đã Kết thúc: `deleted` là xóa cứng, `hidden` là ẩn khỏi danh sách (ván đã Hé lộ, G6a). */
export const deleteGame = (gameId: string) =>
  apiFetch<{ result: 'deleted' | 'hidden' }>(`/games/${gameId}`, { method: 'DELETE' });

/** "Tạo lại": ván mới cùng Bộ đề, các câu và thời gian mỗi câu của ván cũ. */
export const againGame = (gameId: string) =>
  apiFetch<CreatedGame>(`/games/${gameId}/again`, { method: 'POST' });

/** Chia (hoặc chia lại) đội ngẫu nhiên cân bằng ở sảnh. */
export const splitTeams = async (gameId: string) =>
  received(await apiFetch<HostView>(`/games/${gameId}/teams/split`, { method: 'POST' }));

type HostAction = 'rounds' | 'rounds/current/extend' | 'rounds/current/reveal' | 'end';
export const hostAction = async (gameId: string, action: HostAction) =>
  received(await apiFetch<HostView>(`/games/${gameId}/${action}`, { method: 'POST' }));

/** Số phút phải chờ khi nhập sai Mã ván quá hạn mức (máy chủ trả `RATE_LIMITED` kèm `retryAfterMs`); null nếu lỗi khác. */
/** Khóa hay mở khóa ván: khóa thì người mới không vào được (G6c, Q637). */
export const setGameLocked = (gameId: string, locked: boolean) =>
  apiFetch<{ locked: boolean }>(`/games/${gameId}/lock`, { method: 'PATCH', body: { locked } });

/** Mời một Người chơi ra khỏi ván và cấm vào lại (G6c, Q638); trả Bảng điều khiển mới. */
export const removePlayer = async (gameId: string, userId: string) =>
  received(await apiFetch<HostView>(`/games/${gameId}/players/${userId}`, { method: 'DELETE' }));

export const joinBlockedMinutes = (error: unknown): number | null => {
  if (!(error instanceof ApiError) || error.code !== 'RATE_LIMITED') return null;
  const ms = error.details.retryAfterMs;
  return typeof ms === 'number' ? Math.max(1, Math.ceil(ms / 60_000)) : null;
};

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
export function useGameChannel(gameId: string, as: 'host' | 'stage' | 'player') {
  const queryClient = useQueryClient();
  const [live, setLive] = useState(false);
  useEffect(() => {
    const queryKey = {
      host: hostQuery(gameId).queryKey,
      stage: stageQuery(gameId).queryKey,
      player: playQuery(gameId).queryKey,
    }[as];
    const stop = realtime.subscribe({
      join: LIVE_SEND.join,
      payload: { gameId, as },
      event: { host: LIVE_EVENT.host, stage: LIVE_EVENT.stage, player: LIVE_EVENT.state }[as],
      onEvent: (payload) => {
        if (payload) queryClient.setQueryData(queryKey, received(payload) as never);
      },
      onConnected: () => void queryClient.invalidateQueries({ queryKey }),
      onLive: setLive,
    });
    // Bị Người ra đề Mời ra: hỏi lại REST ngay để màn Người chơi báo "không còn trong ván" (G6c).
    const stopKicked =
      as === 'player'
        ? realtime.subscribe({
            join: LIVE_SEND.join,
            payload: { gameId, as },
            event: LIVE_EVENT.kicked,
            onEvent: () => void queryClient.invalidateQueries({ queryKey }),
          })
        : undefined;
    return () => {
      stop();
      stopKicked?.();
    };
  }, [gameId, as, queryClient]);
  return live;
}

/** Hỏi lại REST: thưa khi kênh đẩy đang nối (lưới an toàn), dày khi kênh đứt. */
export const gamePollMs = (live: boolean) => (live ? 10_000 : 2_000);
