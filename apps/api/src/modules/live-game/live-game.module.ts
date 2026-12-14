import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { LeanStore } from './lean-store';
import { GamesController, PlayController } from './live-game.controller';
import { LiveGameService } from './live-game.service';
import { PlayService } from './play.service';

// Ván chơi tại lớp (docs/plan/van-choi-g1.md). Cổng EXAM_CATALOG, EXAM_CONTENT do các module nối dây cung cấp toàn cục;
// quyền truy cập (AuthGuard) do IdentityModule đăng ký toàn cục.
@Module({
  imports: [IdentityModule],
  controllers: [GamesController, PlayController],
  providers: [LiveGameService, PlayService, LeanStore],
})
export class LiveGameModule {}
