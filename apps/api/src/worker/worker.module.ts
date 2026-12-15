import { Module } from '@nestjs/common';
import { AnswerExposureWiringModule } from '../answer-exposure-wiring.module';
import { AttemptPortsWiringModule } from '../attempt-ports-wiring.module';
import { ClockModule } from '../common/clock';
import { ConfigModule } from '../config/config.module';
import { DbModule } from '../db/db.module';
import { ExamUsageWiringModule } from '../exam-usage-wiring.module';
import { LiveGamePortsWiringModule } from '../live-game-ports-wiring.module';
import { PinoLoggerModule } from '../logger';
import { MediaModule } from '../media/media-store';
import { AuditModule } from '../modules/audit/audit.module';
import { BackupModule } from '../modules/backup/backup.module';
import { IdentityModule } from '../modules/identity/identity.module';
import { LiveGameModule } from '../modules/live-game/live-game.module';
import { MailModule } from '../modules/mail/mail.module';
import { NotificationsModule } from '../modules/notifications/notifications.module';
import { QuestionBankModule } from '../modules/question-bank/question-bank.module';
import { RealtimeNotifierModule } from '../modules/realtime/realtime-notifier.module';
import { OwnedContentWiringModule } from '../owned-content-wiring.module';
import { QueueModule } from '../queue/job-queue';
import { JobWorker } from '../queue/job-worker';
import { RedisModule } from '../redis/redis.module';
import { SessionPortsWiringModule } from '../session-ports-wiring.module';
import { SessionUsageWiringModule } from '../session-usage-wiring.module';

// Các module nghiệp vụ tự đăng ký hàm xử lý job vào JobRegistry khi khởi động; JobWorker lấy job từ BullMQ
// và gọi chúng. Thêm module có job mới thì import ở đây.
@Module({
  imports: [
    ConfigModule,
    ClockModule.forRoot(),
    PinoLoggerModule,
    DbModule,
    RedisModule,
    RealtimeNotifierModule,
    MediaModule,
    QueueModule,
    AuditModule,
    BackupModule,
    NotificationsModule,
    IdentityModule,
    MailModule,
    QuestionBankModule,
    LiveGameModule,
    LiveGamePortsWiringModule,
    OwnedContentWiringModule,
    ExamUsageWiringModule,
    AnswerExposureWiringModule,
    SessionUsageWiringModule,
    SessionPortsWiringModule,
    AttemptPortsWiringModule,
  ],
  providers: [JobWorker],
})
export class WorkerModule {}
