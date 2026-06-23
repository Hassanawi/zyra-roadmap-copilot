import "dotenv/config";
import { Worker, Job } from "bullmq";
import IORedis from "ioredis";
import { runAgentLoop } from "../agent/loop";
import { CopilotInputSchema } from "../schemas/agentSchemas";
import { updateJob } from "./jobStore";
import { log } from "../utils/logger";

const redisUrl = process.env.REDIS_URL || "redis://localhost:6379";

const connection = new IORedis(redisUrl, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false
});

const worker = new Worker(
  "roadmap-copilot",
  async (job: Job) => {
    const { jobId, input } = job.data;

    log("info", "[worker] processing job", { jobId, attempt: job.attemptsMade + 1 });
    updateJob(jobId, { status: "running", attempts: job.attemptsMade + 1 });

    const parsed = CopilotInputSchema.parse(input);
    const result = await runAgentLoop(parsed);

    updateJob(jobId, { status: "completed", result });
    log("info", "[worker] job completed", { jobId, success: result.success });

    return result;
  },
  {
    connection: connection as any,
    concurrency: 3
  }
);

worker.on("failed", (job, err) => {
  if (job) {
    log("error", "[worker] job failed", {
      jobId: job.data?.jobId,
      error: err.message,
      attempt: job.attemptsMade
    });
    updateJob(job.data?.jobId, {
      status: job.attemptsMade >= 3 ? "failed" : "pending",
      error: err.message
    });
  }
});

log("info", "[worker] started", { redis: redisUrl });

process.on("SIGTERM", async () => {
  await worker.close();
  process.exit(0);
});
