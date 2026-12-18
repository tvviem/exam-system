import { LIVE_SCENES } from '@exam/shared';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { idColumn } from '../../db/columns';
import { examItems, exams } from '../exam/exam.schema';
import { users } from '../identity/identity.schema';

export const liveGameStatusEnum = pgEnum('live_game_status', ['lobby', 'playing', 'ended']);
export const liveGameSceneEnum = pgEnum('live_game_scene', LIVE_SCENES);
export const leaderboardModeEnum = pgEnum('live_game_leaderboard', ['off', 'top5', 'full']);

/**
 * Một Vòng dự kiến của ván: câu trong Bộ đề (`exam_items.id`) và, với Câu chùm đúng/sai, số thứ tự Mệnh đề (từ 0) của Vòng
 * đó (G4c, Q623). Câu chọn một không có `statement`.
 */
export interface RoundPlan {
  itemId: string;
  statement?: number;
}

/**
 * Ván chơi (docs/plan/van-choi-g1.md mục 2). `rounds_plan` là danh sách Vòng (Câu chọn một và Mệnh đề của Câu chùm) chụp khi
 * tạo ván, theo thứ tự Bộ đề; nội dung đọc từ bản chụp qua cổng `EXAM_CONTENT` (ADR-0005). Mã ván không trùng giữa các ván
 * chưa kết thúc (Q604).
 */
export const liveGames = pgTable(
  'live_games',
  {
    id: idColumn(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id),
    examId: uuid('exam_id')
      .notNull()
      .references(() => exams.id),
    code: text('code').notNull(),
    status: liveGameStatusEnum('status').notNull().default('lobby'),
    roundSeconds: smallint('round_seconds').notNull(),
    leaderboard: leaderboardModeEnum('leaderboard').notNull().default('top5'),
    roundsPlan: jsonb('rounds_plan').$type<RoundPlan[]>().notNull(),
    /** Chế độ đội (Q622): số đội 2 đến 6; rỗng là chơi cá nhân. */
    teams: smallint('teams'),
    /** Cảnh (Q594): bộ hình và hoạt họa của Màn chiếu và Bảng điều khiển; không ảnh hưởng luật chơi. */
    scene: liveGameSceneEnum('scene').notNull().default('ben-dao'),
    /** Sương mù của Màn chiếu (Q586): che Lựa chọn tạm và số đếm tới Hé lộ. */
    fog: boolean('fog').notNull().default(true),
    /** Ẩn danh trên Màn chiếu (Q587): chỉ nhân vật, không tên. */
    anonymous: boolean('anonymous').notNull().default(false),
    /** Khóa ván (G6c, Q637): khóa thì người mới không vào được; người đã vào vào lại bình thường. */
    locked: boolean('locked').notNull().default(false),
    /** Tự khóa khi bắt đầu Vòng 1 (mặc định bật; Người ra đề mở khóa tay được). */
    lockOnStart: boolean('lock_on_start').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    /** Người ra đề đã "xóa" ván có Vòng đã Hé lộ (G6a, Q633): ẩn khỏi mọi màn của họ nhưng giữ dữ liệu cho nhãn "Đã lộ đáp án" (ADR-0013). */
    hiddenAt: timestamp('hidden_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('live_games_open_code_uq').on(t.code).where(sql`${t.status} <> 'ended'`),
    index('live_games_owner_idx').on(t.ownerId, t.createdAt),
    check('live_games_code_ck', sql`${t.code} ~ '^[0-9]{6}$'`),
    check('live_games_round_seconds_ck', sql`${t.roundSeconds} between 5 and 120`),
    check('live_games_teams_ck', sql`${t.teams} is null or ${t.teams} between 2 and 6`),
  ],
);

/** Người bị Mời ra khỏi ván (G6c, Q638): không vào lại được ván đó. */
export const liveGameBans = pgTable(
  'live_game_bans',
  {
    gameId: uuid('game_id')
      .notNull()
      .references(() => liveGames.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    bannedAt: timestamp('banned_at', { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.userId] })],
);

/** Người chơi: một Người dự thi đã vào ván (Q605: tên hiển thị là họ tên tài khoản lúc vào). */
export const liveGamePlayers = pgTable(
  'live_game_players',
  {
    gameId: uuid('game_id')
      .notNull()
      .references(() => liveGames.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    displayName: text('display_name').notNull(),
    /** Đội (từ 1) khi ván chơi theo đội; rỗng khi chưa chia. */
    team: smallint('team'),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.userId] })],
);

/** Vòng: `deadline` do server đặt (+10 giây dời nó); `round_ms` là thời gian lúc mở, dùng tính thưởng nhanh. */
export const liveGameRounds = pgTable(
  'live_game_rounds',
  {
    id: idColumn(),
    gameId: uuid('game_id')
      .notNull()
      .references(() => liveGames.id, { onDelete: 'cascade' }),
    ordinal: smallint('ordinal').notNull(),
    examItemId: uuid('exam_item_id')
      .notNull()
      .references(() => examItems.id),
    /** Số thứ tự Mệnh đề (từ 0) khi Vòng là một Mệnh đề của Câu chùm đúng/sai; rỗng với Câu chọn một. */
    statement: smallint('statement'),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull(),
    roundMs: integer('round_ms').notNull(),
    deadline: timestamp('deadline', { withTimezone: true }).notNull(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    revealedAt: timestamp('revealed_at', { withTimezone: true }),
  },
  (t) => [unique('live_game_rounds_ordinal_uq').on(t.gameId, t.ordinal)],
);

/** Chốt của một Người chơi trong một vòng; `auto` là Chốt thay khi hết giờ. `correct`, `points` ghi lúc Hé lộ. */
export const liveGameCommits = pgTable(
  'live_game_commits',
  {
    roundId: uuid('round_id')
      .notNull()
      .references(() => liveGameRounds.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    optionId: text('option_id').notNull(),
    auto: boolean('auto').notNull(),
    committedAt: timestamp('committed_at', { withTimezone: true }).notNull(),
    changes: smallint('changes').notNull().default(0),
    correct: boolean('correct'),
    points: integer('points'),
  },
  (t) => [primaryKey({ columns: [t.roundId, t.userId] })],
);

/**
 * Đường đi của Lựa chọn tạm trong một vòng (docs/plan/van-choi-g3-g4.md mục 3.1): mỗi lần chạm một dòng, `at_ms` tính từ lúc
 * mở vòng. Chạm đi qua Redis; các dòng này chỉ được ghi một lần, lúc đóng vòng, để không thêm việc cho PostgreSQL trên đường chạm.
 */
export const liveGameMoves = pgTable(
  'live_game_moves',
  {
    roundId: uuid('round_id')
      .notNull()
      .references(() => liveGameRounds.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    atMs: integer('at_ms').notNull(),
    optionId: text('option_id').notNull(),
  },
  (t) => [index('live_game_moves_round_idx').on(t.roundId, t.atMs)],
);
