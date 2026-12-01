import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { IdentityModule } from '../identity/identity.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AppealFinalizeService } from './appeal-finalize.service';
import { AppealsController, CandidateAppealsController } from './appeals.controller';
import { AppealsService } from './appeals.service';
import { AttemptPrintsService } from './attempt-prints.service';
import { AutogradeService } from './autograde.service';
import { CandidateAppealsService } from './candidate-appeals.service';
import { CandidateResultController } from './candidate-result.controller';
import { CandidateResultService } from './candidate-result.service';
import { DelegationService } from './delegation.service';
import { EffectiveContentService } from './effective-content.service';
import { ExportPeopleService } from './export-people.service';
import { GradingController } from './grading.controller';
import { GradingJobs } from './grading.jobs';
import { GradingAccessService } from './grading-access.service';
import { GradingContextService } from './grading-context.service';
import { AdminDelegateController, OwnerDelegateController } from './grading-delegate.controller';
import { GradingHooksService } from './grading-hooks.service';
import { GradingStatusService } from './grading-status.service';
import { KeyCorrectionsController } from './key-corrections.controller';
import { KeyCorrectionsService } from './key-corrections.service';
import { KeyRecorrectService } from './key-recorrect.service';
import { ManualGradingService } from './manual-grading.service';
import { PenaltiesService } from './penalties.service';
import { PersonResultsService } from './person-results.service';
import { ReleaseService } from './release.service';
import { ResultMediaService } from './result-media.service';
import { ResultSheetsService } from './result-sheets.service';
import { ResultsService } from './results.service';
import { ResultsExportService } from './results-export.service';

// Cổng GRADING_SOURCE, GRADING_SESSIONS, EXAM_CONTENT, CANDIDATE_DIRECTORY, EXAMINER_DIRECTORY, VIOLATION_PENALTIES do các
// module `*PortsWiringModule` cung cấp. Quyền truy cập (AuthGuard) do IdentityModule đăng ký toàn cục.
@Module({
  imports: [AuditModule, NotificationsModule, IdentityModule],
  controllers: [
    GradingController,
    OwnerDelegateController,
    AdminDelegateController,
    CandidateResultController,
    CandidateAppealsController,
    AppealsController,
    KeyCorrectionsController,
  ],
  providers: [
    AutogradeService,
    GradingJobs,
    GradingHooksService,
    GradingAccessService,
    GradingContextService,
    ManualGradingService,
    ResultsService,
    PenaltiesService,
    DelegationService,
    GradingStatusService,
    ReleaseService,
    CandidateResultService,
    PersonResultsService,
    ExportPeopleService,
    AttemptPrintsService,
    ResultSheetsService,
    ResultsExportService,
    ResultMediaService,
    AppealsService,
    CandidateAppealsService,
    AppealFinalizeService,
    EffectiveContentService,
    KeyCorrectionsService,
    KeyRecorrectService,
  ],
  exports: [
    AutogradeService,
    GradingHooksService,
    GradingStatusService,
    EffectiveContentService,
    ResultMediaService,
  ],
})
export class GradingModule {}
