import { Global, Module } from '@nestjs/common';
import { ANSWER_EXPOSURE } from './common/answer-exposure';
import { AnswerExposureService } from './modules/live-game/answer-exposure.service';
import { LiveGameModule } from './modules/live-game/live-game.module';

/** Nối cổng `ANSWER_EXPOSURE` (ADR-0013): `question-bank`, `exam` đòi cổng, `live-game` cài đặt, các module không import nhau. */
@Global()
@Module({
  imports: [LiveGameModule],
  providers: [{ provide: ANSWER_EXPOSURE, useExisting: AnswerExposureService }],
  exports: [ANSWER_EXPOSURE],
})
export class AnswerExposureWiringModule {}
