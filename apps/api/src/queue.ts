import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import type { Update } from "./telegram.ts";

const QUEUE = "telegram";
const ATTEMPTS = 5;
const FIRST_RETRY_MS = 1_000;
const KEEP_FAILED_SECONDS = 24 * 3600;

/** For work inside a request: gives up at once instead of holding the person while Valkey is away. */
export function quickRedis(url: string): Redis {
  return new Redis(url, {
    connectTimeout: 1_000,
    commandTimeout: 500,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
  });
}

/** Takes the webhook's work out of the request and repeats it when it fails. */
export class UpdateQueue {
  readonly #connections: Redis[];
  readonly #queue: Queue<Update>;
  readonly #worker: Worker<Update>;

  constructor(
    url: string,
    handle: (update: Update) => Promise<void>,
    onError: (error: Error) => void,
    retryMs = FIRST_RETRY_MS,
  ) {
    const sender = quickRedis(url);
    const receiver = new Redis(url, { maxRetriesPerRequest: null });
    this.#connections = [sender, receiver];
    for (const connection of this.#connections) connection.on("error", onError);
    this.#queue = new Queue(QUEUE, {
      connection: sender,
      defaultJobOptions: {
        attempts: ATTEMPTS,
        backoff: { type: "exponential", delay: retryMs },
        // Messages are personal, so nothing stays after success.
        removeOnComplete: true,
        removeOnFail: { age: KEEP_FAILED_SECONDS },
      },
    });
    this.#worker = new Worker(QUEUE, (job) => handle(job.data), {
      connection: receiver,
      concurrency: 5,
    });
    this.#queue.on("error", onError);
    this.#worker.on("error", onError);
    this.#worker.on("failed", (_job, error) => onError(error));
  }

  /** Throws when Valkey is away. Telegram then gets an error and sends the update again. */
  async add(update: Update): Promise<void> {
    await this.#queue.add("update", update, { jobId: `update-${update.update_id}` });
  }

  async close(): Promise<void> {
    await this.#worker.close();
    await this.#queue.close();
    for (const connection of this.#connections) connection.disconnect();
  }
}
