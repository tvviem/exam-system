import { Global, Module } from '@nestjs/common';
import { GAME_MEDIA } from './common/game-media';
import { GameMediaService } from './modules/live-game/game-media.service';
import { LiveGameModule } from './modules/live-game/live-game.module';

/** Nối các cổng do `live-game` cài đặt (ảnh trong Ván chơi cho `question-bank`). */
@Global()
@Module({
  imports: [LiveGameModule],
  providers: [{ provide: GAME_MEDIA, useExisting: GameMediaService }],
  exports: [GAME_MEDIA],
})
export class LiveGamePortsWiringModule {}
