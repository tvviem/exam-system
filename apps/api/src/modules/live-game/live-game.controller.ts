import { LIVE_SCENES } from '@exam/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Res,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import type { Actor } from '../../common/actor';
import { CurrentActor, CurrentUser, RequireTag } from '../identity/auth/auth.decorators';
import type { AuthenticatedUser } from '../identity/auth/auth.types';
import { LiveGameService } from './live-game.service';
import { PlayService } from './play.service';
import { SummaryService } from './summary.service';
import { SummaryExportService, XLSX_CONTENT_TYPE } from './summary-export.service';
import { TeamsService } from './teams.service';

const createSchema = z.strictObject({
  examId: z.uuid(),
  roundSeconds: z.number().int().min(5).max(120).default(20),
  leaderboard: z.enum(['off', 'top5', 'full']).default('top5'),
  scene: z.enum(LIVE_SCENES).default('ben-dao'),
  /** Chế độ đội (Q622): 2 đến 6 đội; không nêu là chơi cá nhân. */
  teams: z.number().int().min(2).max(6).optional(),
  /** Tự khóa khi bắt đầu Vòng 1 (G6c, Q637); không nêu là bật. */
  lockOnStart: z.boolean().optional(),
  /** Câu hỏi được chọn (theo Chủ đề, tag); không nêu là lấy mọi Câu chọn một của Bộ đề. */
  questionIds: z
    .array(z.uuid())
    .min(1)
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length, { message: 'duplicate' })
    .optional(),
});
const stageSettingsSchema = z
  .strictObject({
    fog: z.boolean().optional(),
    anonymous: z.boolean().optional(),
    scene: z.enum(LIVE_SCENES).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'empty' });
const lockSchema = z.strictObject({ locked: z.boolean() });
const joinSchema = z.strictObject({ code: z.string().regex(/^\d{6}$/) });
const choiceSchema = z.strictObject({
  round: z.number().int().min(1).max(10_000),
  option: z.string().min(1).max(64),
});

/** Bảng điều khiển ván của Người ra đề (docs/plan/van-choi-g1.md mục 3). */
@RequireTag('examiner')
@Controller('games')
export class GamesController {
  constructor(
    private readonly games: LiveGameService,
    private readonly summary: SummaryService,
    private readonly exporter: SummaryExportService,
    private readonly teams: TeamsService,
  ) {}

  @Post()
  create(@Body() body: unknown, @CurrentUser() user: AuthenticatedUser) {
    return this.games.create(user.id, createSchema.parse(body));
  }

  @Post(':id/again')
  again(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.games.again(user.id, id);
  }

  /** "Xóa" ván đã Kết thúc: xóa cứng nếu chưa Hé lộ Vòng nào, ngược lại ẩn (G6a, Q633). */
  @Delete(':id')
  @HttpCode(200)
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentActor() actor: Actor) {
    return this.games.remove(actor, id);
  }

  /** Khóa hoặc mở khóa ván: người mới không vào được khi khóa (G6c, Q637). */
  @Patch(':id/lock')
  lock(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.games.setLocked(user.id, id, lockSchema.parse(body).locked);
  }

  /** Mời một Người chơi ra khỏi ván và cấm vào lại (G6c, Q638). */
  @Delete(':id/players/:userId')
  @HttpCode(200)
  removePlayer(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentActor() actor: Actor,
  ) {
    return this.games.removePlayer(actor, id, userId);
  }

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.games.listOwned(user.id);
  }

  @Get(':id/host')
  host(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.games.hostState(user.id, id);
  }

  /** Tổng kết cho Người ra đề: chỉ các vòng đã Hé lộ (docs/plan/van-choi-g3-g4.md mục 3). */
  @Get(':id/summary')
  summaryOf(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.summary.forHost(user.id, id);
  }

  /** Phát lại đường đi của một câu đã Hé lộ. */
  @Get(':id/rounds/:ordinal/replay')
  replay(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('ordinal', ParseIntPipe) ordinal: number,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.summary.replay(user.id, id, ordinal);
  }

  /** Excel tổng kết: *Tổng hợp*, *Người chơi*, *Từng câu*. */
  @Get(':id/summary.xlsx')
  async summaryXlsx(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { file, filename } = await this.exporter.build(user.id, id);
    reply
      .header('content-type', XLSX_CONTENT_TYPE)
      .header('content-disposition', `attachment; filename="${filename}"`);
    return file;
  }

  /** Màn chiếu: chỉ dữ liệu dành cho cả lớp (docs/plan/van-choi-g2.md mục 3). */
  @Get(':id/stage')
  stage(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.games.stageState(user.id, id);
  }

  @Patch(':id/stage-settings')
  stageSettings(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.games.setStageSettings(user.id, id, stageSettingsSchema.parse(body));
  }

  /** Chia (hoặc chia lại) đội ngẫu nhiên cân bằng ở sảnh. */
  @Post(':id/teams/split')
  @HttpCode(200)
  async splitTeams(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    await this.teams.split(await this.games.owned(user.id, id));
    return this.games.hostState(user.id, id);
  }

  @Post(':id/rounds')
  @HttpCode(200)
  startRound(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.games.startRound(user.id, id);
  }

  @Post(':id/rounds/current/extend')
  @HttpCode(200)
  extend(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.games.extend(user.id, id);
  }

  @Post(':id/rounds/current/reveal')
  @HttpCode(200)
  reveal(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.games.reveal(user.id, id);
  }

  @Post(':id/end')
  @HttpCode(200)
  end(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.games.end(user.id, id);
  }
}

/** Điện thoại của Người chơi: phải đăng nhập tài khoản Người dự thi (Q585). */
@RequireTag('candidate')
@Controller('play')
export class PlayController {
  constructor(
    private readonly play: PlayService,
    private readonly summary: SummaryService,
  ) {}

  @Post('join')
  @HttpCode(200)
  join(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser,
    @CurrentActor() actor: Actor,
  ) {
    return this.play.join(user, joinSchema.parse(body).code, actor.ip);
  }

  @Get(':gameId')
  state(@Param('gameId', ParseUUIDPipe) gameId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.play.state(user.id, gameId);
  }

  /** Tổng kết của chính mình, sau khi ván kết thúc. */
  @Get(':gameId/summary')
  summaryOf(
    @Param('gameId', ParseUUIDPipe) gameId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.summary.forPlayer(user.id, gameId);
  }

  @Put(':gameId/lean')
  @HttpCode(204)
  async lean(
    @Param('gameId', ParseUUIDPipe) gameId: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const { round, option } = choiceSchema.parse(body);
    await this.play.lean(user.id, gameId, round, option);
  }

  @Post(':gameId/commit')
  @HttpCode(200)
  commit(
    @Param('gameId', ParseUUIDPipe) gameId: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const { round, option } = choiceSchema.parse(body);
    return this.play.commit(user.id, gameId, round, option);
  }
}
