import { Injectable, type OnModuleInit } from '@nestjs/common';
import { JobRegistry } from '../../queue/job-queue';
import { LiveGameService } from './live-game.service';

// Cron 6 trường có giây.
const EVERY_10_MINUTES = '0 */10 * * * *';

/** Job của Ván chơi, chạy ở worker. */
@Injectable()
export class LiveGameJobs implements OnModuleInit {
  constructor(
    private readonly registry: JobRegistry,
    private readonly games: LiveGameService,
  ) {}

  onModuleInit() {
    this.registry.register('live-game.close-round', ({ roundId }) =>
      this.games.closeIfDue(roundId),
    );
    this.registry.register('live-game.sweep', () => this.games.endIdle().then(() => undefined), {
      cron: EVERY_10_MINUTES,
    });
  }
}
