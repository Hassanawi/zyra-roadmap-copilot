import { Queue } from "bullmq";
import IORedis from "ioredis";
import { log } from "../utils/logger";
import { createJob, updateJob } from "./jobStore";
import { runAgentLoop } from "../agent/loop";
import { CopilotInputSchema } from "../schemas/agentSchemas";

let bullQueue: Queue | null = null;
let redis: IORedis | null = null;
let _useInMemory = false;

// Simple in-memory async queue
const memQueue: Array<{ jobId: string; input: any }> = [];
let memWorkerRunning = false;

async function memWorkerTick() {
  if (memWorkerRunning || memQueue.length === 0) return;
  memWorkerRunning = true;

  const item = memQueue.shift()!;
  try {
    updateJob(item.jobId, { status: "running" });
    const parsed = CopilotInputSchema.parse(item.input);
    const result = await runAgentLoop(parsed);
    updateJob(item.jobId, { status: "completed", result });
    log("info", "[mem-queue] job completed", { jobId: item.jobId });
  } catch (err: any) {
    updateJob(item.jobId, { status: "failed", error: err.message });
    log("error", "[mem-queue] job failed", { jobId: item.jobId, error: err.message });
  }

  memWorkerRunning = false;
  // Process next
  if (memQueue.length > 0) setImmediate(memWorkerTick);
}

export async function initQueue(): Promise<void> {
  const redisUrl = process.env.REDIS_URL || "redis://localhost:6379";

  try {
    redis = new IORedis(redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      lazyConnect: true,
      connectTimeout: 2000, retryStrategy: () => null
    });

    await redis.connect();
    await redis.ping();

    bullQueue = new Queue("roadmap-copilot", {
      connection: redis as any,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: "exponential", delay: 2000 },
        removeOnComplete: false,
        removeOnFail: false
      }
    });

    log("info", "[queue] Redis connected", { url: redisUrl });
  } catch (err: any) {
    log("warn", "[queue] Redis unavailable — using in-memory fallback", {
      error: err.message
    });
    _useInMemory = true;
    redis = null;
    bullQueue = null;
  }
}

export async function enqueueJob(jobId: string, input: any): Promise<void> {
  if (_useInMemory || !bullQueue) {
    memQueue.push({ jobId, input });
    setImmediate(memWorkerTick);
    return;
  }

  await bullQueue.add(`job:${jobId}`, { jobId, input }, { jobId });
}

export function getQueueMode(): "redis" | "in-memory" {
  return _useInMemory ? "in-memory" : "redis";
}

export { bullQueue as queue, redis };
