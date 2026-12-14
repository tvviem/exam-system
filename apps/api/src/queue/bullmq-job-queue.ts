import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { Queue } from 'bullmq';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import type { EnqueueOptions, JobName, JobPayloads, JobQueue } from './job-queue';
import { bullmqConnection, JOB_QUEUE_NAME } from './redis-connection';

const DAY_SECONDS = 24 * 60 * 60;
/** Số lần chạy theo lịch bị lỗi được giữ lại để tra. */
const KEPT_SCHEDULED_FAILURES = 500;
const PURGE_BATCH = 5000;

@Injectable()
export class BullMqJobQueue implements JobQueue, OnApplicationShutdown {
  private queue?: Queue;

  constructor(@Inject(ENV) private readonly env: Env) {}

  async enqueue<N extends JobName>(
    name: N,
    payload: JobPayloads[N],
    options: EnqueueOptions = {},
  ): Promise<void> {
    this.queue ??= new Queue(JOB_QUEUE_NAME, { connection: bullmqConnection(this.env.REDIS_URL) });
    await this.queue.add(name, payload, {
      attempts: 1, // job phân tích tự bắt lỗi và ghi trạng thái; chạy lại vô ích
      ...(options.delayMs ? { delay: options.delayMs } : {}),
      removeOnComplete: { age: DAY_SECONDS },
      removeOnFail: { age: 7 * DAY_SECONDS },
    });
  }

  async schedule<N extends JobName>(name: N, cron: string, payload: JobPayloads[N]): Promise<void> {
    this.queue ??= new Queue(JOB_QUEUE_NAME, { connection: bullmqConnection(this.env.REDIS_URL) });
    // Lịch chạy vài giây một lần: giữ bản ghi của lần đã xong thì Redis đầy bộ nhớ sau vài ngày. BullMQ mặc định giữ mãi.
    await this.queue.upsertJobScheduler(
      name,
      { pattern: cron },
      {
        name,
        data: payload,
        opts: { removeOnComplete: true, removeOnFail: { count: KEPT_SCHEDULED_FAILURES } },
      },
    );
  }

  async purgeCompleted(): Promise<number> {
    this.queue ??= new Queue(JOB_QUEUE_NAME, { connection: bullmqConnection(this.env.REDIS_URL) });
    let total = 0;
    // Theo từng lô để Redis không bị giữ lâu khi tồn đọng lớn.
    for (;;) {
      const removed = await this.queue.clean(0, PURGE_BATCH, 'completed');
      total += removed.length;
      if (removed.length < PURGE_BATCH) return total;
    }
  }

  async onApplicationShutdown() {
    await this.queue?.close();
  }
}
