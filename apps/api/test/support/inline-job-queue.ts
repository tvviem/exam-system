import type { Clock } from '../../src/common/clock';
import type {
  EnqueueOptions,
  JobName,
  JobPayloads,
  JobQueue,
  JobRegistry,
} from '../../src/queue/job-queue';

/**
 * Hàng đợi chạy tại chỗ cho test: `enqueue` chỉ xếp job, `drain()` chạy hết. Nhờ vậy test thấy được
 * trạng thái "đang xử lý" và không phải chờ worker thật.
 */
export class InlineJobQueue implements JobQueue {
  private jobs: { name: JobName; payload: JobPayloads[JobName]; dueAt: number }[] = [];
  /** Đồng hồ giả của test: job hẹn giờ chỉ chạy khi `drain()` lúc đồng hồ đã tới hạn của nó. */
  clock?: Clock;
  /** Mọi job đã xếp, để test chạy lại một job như BullMQ giao lại sau khi worker chết. */
  readonly history: {
    name: JobName;
    payload: JobPayloads[JobName];
    options?: EnqueueOptions;
  }[] = [];
  registry?: JobRegistry;
  /** Đặt true để lần `enqueue` kế tiếp ném lỗi (giả lập Redis hỏng). */
  failNextEnqueue = false;
  /** Đặt true để job chạy ngay trong `enqueue`, như BullMQ giao ngay cho một chỗ chạy job đang rảnh. */
  runImmediately = false;

  /** Test gọi job định kỳ trực tiếp qua JobRegistry, nên ở đây không cần lịch. */
  async schedule(): Promise<void> {}

  async purgeCompleted(): Promise<number> {
    return 0;
  }

  /** Job hẹn giờ (`delayMs`) cũng chỉ xếp: test tua đồng hồ giả qua hạn rồi `drain()`. */
  async enqueue<N extends JobName>(
    name: N,
    payload: JobPayloads[N],
    options?: EnqueueOptions,
  ): Promise<void> {
    if (this.failNextEnqueue) {
      this.failNextEnqueue = false;
      throw new Error('Redis không sẵn sàng');
    }
    this.history.push({ name, payload, options });
    if (this.runImmediately) {
      await this.registry?.run(name, payload);
      return;
    }
    // Job thường luôn tới hạn (test có thể đặt đồng hồ lùi lại sau khi xếp); chỉ job hẹn giờ tính theo đồng hồ.
    const dueAt = options?.delayMs ? this.now() + options.delayMs : Number.NEGATIVE_INFINITY;
    this.jobs.push({ name, payload, dueAt });
  }

  /** Bỏ hết job đang chờ, như thể worker không bao giờ nhận được chúng. */
  discard(): void {
    this.jobs = [];
  }

  get pending(): number {
    return this.jobs.length;
  }

  /** Chạy mọi job đã tới hạn (kể cả job do chính các job đó xếp thêm); job hẹn giờ chưa tới hạn thì để lại. */
  async drain(): Promise<void> {
    for (;;) {
      const index = this.jobs.findIndex((job) => job.dueAt <= this.now());
      if (index < 0) return;
      const [job] = this.jobs.splice(index, 1);
      if (job) await this.registry?.run(job.name, job.payload);
    }
  }

  private now(): number {
    return this.clock?.now().getTime() ?? 0;
  }
}
