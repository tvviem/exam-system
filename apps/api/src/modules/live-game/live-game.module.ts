import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { IdentityModule } from '../identity/identity.module';
import { AnswerExposureService } from './answer-exposure.service';
import { GameMediaService } from './game-media.service';
import { JoinRateLimiter } from './join-rate-limiter';
import { LeanStore } from './lean-store';
import { LiveEvents } from './live-events';
import { GamesController, PlayController } from './live-game.controller';
import { LiveGameGateway } from './live-game.gateway';
import { LiveGameJobs } from './live-game.jobs';
import { LiveGameService } from './live-game.service';
import { PlayService } from './play.service';
import { SummaryService } from './summary.service';
import { SummaryExportService } from './summary-export.service';
import { TeamsService } from './teams.service';

// Ván chơi tại lớp (docs/plan/van-choi-g1.md). Cổng EXAM_CATALOG, EXAM_CONTENT do các module nối dây cung cấp toàn cục;
// quyền truy cập (AuthGuard) do IdentityModule đăng ký toàn cục. Cổng socket dùng chung máy chủ Socket.IO của
// `RealtimeModule` (bước bắt tay ở đó); ở worker (không có máy chủ HTTP) cổng không chạy.
@Module({
  imports: [AuditModule, IdentityModule],
  controllers: [GamesController, PlayController],
  providers: [
    LiveGameService,
    PlayService,
    LeanStore,
    JoinRateLimiter,
    LiveEvents,
    LiveGameGateway,
    LiveGameJobs,
    GameMediaService,
    SummaryService,
    TeamsService,
    AnswerExposureService,
    SummaryExportService,
  ],
  exports: [GameMediaService, AnswerExposureService],
})
export class LiveGameModule {}
