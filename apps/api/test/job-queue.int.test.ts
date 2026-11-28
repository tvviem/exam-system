import { Queue, Worker } from 'bullmq';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Env } from '../src/config/env';
import { BullMqJobQueue } from '../src/queue/bullmq-job-queue';
import { JobRegistry } from '../src/queue/job-queue';
import { JobWorker } from '../src/queue/job-worker';
import { bullmqConnection, JOB_QUEUE_NAME } from '../src/queue/redis-connection';
import { resetState } from './support/reset';

// Adapter BullMQ thật trên Redis test: các test khác dùng hàng đợi chạy tại chỗ.
const env = { REDIS_URL: process.env.REDIS_URL } as Env;

let queue: BullMqJobQueue;
let worker: JobWorker;

beforeEach(resetState);
afterEach(async () => {
  await worker?.onApplicationShutdown();
  await queue?.onApplicationShutdown();
});

async function until(condition: () => boolean, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('Hết thời gian chờ job');
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

describe('BullMQ job queue', () => {
  it('job xếp ở API được worker lấy và gọi đúng hàm xử lý với payload gốc', async () => {
    const received: string[] = [];
    const registry = new JobRegistry();
    registry.register('account-request.parse', async ({ requestId }) => {
      received.push(requestId);
    });
    queue = new BullMqJobQueue(env);
    worker = new JobWorker(env, registry, queue);
    worker.onApplicationBootstrap();

    await queue.enqueue('account-request.parse', { requestId: 'req-1' });
    await until(() => received.length === 1);
    expect(received).toEqual(['req-1']);
  });

  it('hàm xử lý ném lỗi thì job được ghi nhận lỗi và worker vẫn xử lý job sau', async () => {
    const received: string[] = [];
    const registry = new JobRegistry();
    registry.register('account-request.parse', async ({ requestId }) => {
      if (requestId === 'bad') throw new Error('hỏng');
      received.push(requestId);
    });
    queue = new BullMqJobQueue(env);
    worker = new JobWorker(env, registry, queue);
    worker.onApplicationBootstrap();

    await queue.enqueue('account-request.parse', { requestId: 'bad' });
    await queue.enqueue('account-request.parse', { requestId: 'good' });
    await until(() => received.includes('good'));
    expect(received).toEqual(['good']);
  });

  it('job đăng ký kèm cron được worker đặt lịch lặp trên Redis, gọi lại không nhân đôi', async () => {
    const registry = new JobRegistry();
    registry.register('maintenance.cleanup', async () => {}, { cron: '0 3 * * *' });
    queue = new BullMqJobQueue(env);
    worker = new JobWorker(env, registry, queue);
    worker.onApplicationBootstrap();
    await worker.onApplicationShutdown(); // đóng hẳn, không để worker thừa lấy job của bài sau
    worker.onApplicationBootstrap(); // khởi động lại worker: lịch vẫn chỉ một

    const inspector = new Queue(JOB_QUEUE_NAME, { connection: bullmqConnection(env.REDIS_URL) });
    try {
      await until(() => false, 300).catch(() => {});
      const schedulers = await inspector.getJobSchedulers();
      expect(schedulers.map((s) => [s.key, s.pattern])).toEqual([
        ['maintenance.cleanup', '0 3 * * *'],
      ]);
    } finally {
      await inspector.close();
    }
  });

  const inspecting = async <T>(read: (inspector: Queue) => Promise<T>) => {
    const inspector = new Queue(JOB_QUEUE_NAME, { connection: bullmqConnection(env.REDIS_URL) });
    try {
      return await read(inspector);
    } finally {
      await inspector.close();
    }
  };
  const finished = () => inspecting((q) => q.getJobCounts('completed', 'failed'));

  it('job theo lịch chạy xong không để lại bản ghi trong Redis (lịch 5 giây từng làm đầy bộ nhớ)', async () => {
    let runs = 0;
    const registry = new JobRegistry();
    registry.register(
      'attempt.sweep',
      async () => {
        runs++;
      },
      { cron: '* * * * * *' },
    );
    queue = new BullMqJobQueue(env);
    worker = new JobWorker(env, registry, queue);
    worker.onApplicationBootstrap();
    await until(() => runs >= 3, 8000);
    await worker.onApplicationShutdown(); // chờ lần đang chạy xong rồi mới đếm
    expect((await finished()).completed).toBe(0);
  });

  it('job theo lịch bị lỗi thì giữ lại để tra, nhưng có trần số lượng', async () => {
    let runs = 0;
    const registry = new JobRegistry();
    registry.register(
      'attempt.sweep',
      async () => {
        runs++;
        throw new Error('hỏng');
      },
      { cron: '* * * * * *' },
    );
    queue = new BullMqJobQueue(env);
    worker = new JobWorker(env, registry, queue);
    worker.onApplicationBootstrap();
    await until(() => runs >= 2, 8000);
    await worker.onApplicationShutdown();
    expect((await finished()).failed).toBeGreaterThanOrEqual(2);
    const [scheduler] = await inspecting((q) => q.getJobSchedulers());
    expect(scheduler?.template?.opts?.removeOnFail).toEqual({ count: 500 });
  });

  it('worker khởi động thì dọn bản ghi các lần chạy theo lịch còn tồn từ bản cũ', async () => {
    const connection = bullmqConnection(env.REDIS_URL);
    const old = new Queue(JOB_QUEUE_NAME, { connection });
    const drain = new Worker(JOB_QUEUE_NAME, async () => {}, { connection });
    const completedIds = () =>
      inspecting(async (q) => (await q.getCompleted()).map((job) => job.id as string));
    let backlog: string[] = [];
    try {
      // Như bản cũ: đặt lịch không kèm tùy chọn xóa, nên lần chạy nào cũng được giữ lại.
      await old.upsertJobScheduler('grading.sweep', { pattern: '* * * * * *' });
      await old.addBulk([{ name: 'account-request.parse', data: {} }]);
      const deadline = Date.now() + 8000;
      while (backlog.length < 4 && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        backlog = await completedIds();
      }
    } finally {
      await drain.close();
      await old.close();
    }
    expect(backlog.length).toBeGreaterThanOrEqual(4);
    expect(backlog.some((id) => id.startsWith('repeat:grading.sweep:'))).toBe(true);

    const registry = new JobRegistry();
    registry.register('grading.sweep', async () => {}, { cron: '* * * * * *' });
    queue = new BullMqJobQueue(env);
    worker = new JobWorker(env, registry, queue);
    worker.onApplicationBootstrap();
    const stale = async () => (await completedIds()).filter((id) => backlog.includes(id));
    const deadline = Date.now() + 5000;
    while ((await stale()).length > 0 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(await stale()).toEqual([]);
  });
});
