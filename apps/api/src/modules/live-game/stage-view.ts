import type { LiveScene, RichText } from '@exam/shared';
import { stageNames } from './stage-names';
import { teamBoard } from './teams';

/**
 * Điều Màn chiếu được biết (docs/plan/van-choi-g2.md mục 3). Màn chiếu đăng nhập bằng tài khoản chủ ván nhưng chỉ nhận dữ
 * liệu này; server lọc, không trông vào trình duyệt:
 * - Đáp án đúng chỉ có sau Hé lộ (ADR-0013).
 * - Sương mù bật (Q586): chưa Hé lộ thì không có Lựa chọn tạm, số đếm hay chỗ của từng người; chỉ ai đã Chốt.
 * - Ẩn danh (Q587): không có tên. Không bao giờ có mã người dùng hay Mã định danh.
 */
export interface StageView {
  id: string;
  status: 'lobby' | 'playing' | 'ended';
  code: string;
  roundSeconds: number;
  fog: boolean;
  anonymous: boolean;
  scene: LiveScene;
  /** Theo thứ tự vào ván; `seat` là số thứ tự (từ 1), cũng là cách chọn nhân vật. */
  players: {
    seat: number;
    name: string | null;
    committed: boolean;
    option: string | null;
    /** Đội (từ 1) khi ván theo đội. */
    team: number | null;
  }[];
  /** Số đội; rỗng là chơi cá nhân. */
  teams: number | null;
  /** Bảng điểm đội (trung bình thành viên) sau Hé lộ; có thì Màn chiếu hiện bảng này thay bảng cá nhân. */
  teamBoard: { team: number; score: number; members: number }[];
  leaderboard: { seat: number; name: string | null; score: number }[];
  round: {
    ordinal: number;
    total: number;
    phase: 'thinking' | 'closed' | 'revealed';
    deadline: string;
    serverNow: string;
    question: {
      stem: RichText;
      options: { id: string; content: RichText }[];
      /** Mệnh đề của Vòng khi là Câu chùm đúng/sai (G4c); khóa vắng với Câu chọn một. */
      statement?: { index: number; content: RichText };
    };
    committed: number;
    counts: Record<string, number> | null;
    answer: string | null;
    /** Lời giải của câu; khóa chỉ có sau Hé lộ và khi câu có Lời giải (Q629). */
    explanation?: RichText;
  } | null;
}

export interface StageSource {
  game: {
    id: string;
    status: StageView['status'];
    code: string;
    roundSeconds: number;
    fog: boolean;
    anonymous: boolean;
    scene: LiveScene;
    leaderboard: 'off' | 'top5' | 'full';
    teams: number | null;
  };
  /** Theo thứ tự vào ván. */
  players: { userId: string; fullName: string; team: number | null }[];
  scores: Map<string, number>;
  round: {
    ordinal: number;
    total: number;
    phase: 'thinking' | 'closed' | 'revealed';
    deadline: string;
    serverNow: string;
    question: {
      stem: RichText;
      options: { id: string; content: RichText }[];
      key: string;
      explanation: RichText | null;
      statement: { index: number; content: RichText } | null;
    };
    commits: Map<string, string>;
    leans: Map<string, string>;
  } | null;
}

const TOP = 5;

export function projectStage({ game, players, scores, round }: StageSource): StageView {
  const names = stageNames(players.map((p) => p.fullName));
  const nameOf = (index: number) => (game.anonymous ? null : (names[index] as string));
  const revealed = round?.phase === 'revealed';
  const showChoices = revealed || !game.fog;

  const rows = players.map((p, index) => {
    const committed = round?.commits.get(p.userId);
    const option = showChoices ? (committed ?? round?.leans.get(p.userId) ?? null) : null;
    return {
      seat: index + 1,
      name: nameOf(index),
      committed: committed !== undefined,
      option,
      team: p.team,
      score: scores.get(p.userId) ?? 0,
    };
  });

  const counts: Record<string, number> = {};
  for (const row of rows) if (row.option) counts[row.option] = (counts[row.option] ?? 0) + 1;

  const showBoard = (revealed || game.status === 'ended') && game.leaderboard !== 'off';
  const ranked = [...rows].sort((a, b) => b.score - a.score || a.seat - b.seat);
  return {
    id: game.id,
    status: game.status,
    code: game.code,
    roundSeconds: game.roundSeconds,
    fog: game.fog,
    anonymous: game.anonymous,
    scene: game.scene,
    players: rows.map(({ seat, name, committed, option, team }) => ({
      seat,
      name,
      committed,
      option,
      team,
    })),
    teams: game.teams,
    teamBoard: showBoard && game.teams ? teamBoard(players, scores, game.teams) : [],
    // Ván theo đội: Màn chiếu hiện bảng đội thay bảng cá nhân.
    leaderboard:
      showBoard && !game.teams
        ? ranked
            .slice(0, game.leaderboard === 'top5' ? TOP : undefined)
            .map(({ seat, name, score }) => ({ seat, name, score }))
        : [],
    round: round
      ? {
          ordinal: round.ordinal,
          total: round.total,
          phase: round.phase,
          deadline: round.deadline,
          serverNow: round.serverNow,
          // Xây mới từ trường cho phép: `key` không bao giờ đi theo câu hỏi.
          question: {
            stem: round.question.stem,
            options: round.question.options.map(({ id, content }) => ({ id, content })),
            ...(round.question.statement ? { statement: round.question.statement } : {}),
          },
          committed: rows.filter((r) => r.committed).length,
          counts: showChoices ? counts : null,
          answer: revealed ? round.question.key : null,
          ...(revealed && round.question.explanation
            ? { explanation: round.question.explanation }
            : {}),
        }
      : null,
  };
}
