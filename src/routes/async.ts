import { Router, Request, Response } from "express";
import { CopilotInputSchema } from "../schemas/agentSchemas";
import { createJob, getJob } from "../queue/jobStore";
import { enqueueJob, getQueueMode } from "../queue/queue";
import { log } from "../utils/logger";

const router = Router();

// POST /ai/roadmap-copilot/run/async
router.post("/roadmap-copilot/run/async", async (req: Request, res: Response) => {
  const idempotencyKey =
    (req.headers["x-idempotency-key"] as string) ||
    req.body.idempotency_key;

  const inputParse = CopilotInputSchema.safeParse(req.body);
  if (!inputParse.success) {
    return res.status(400).json({
      success: false,
      error: "INVALID_INPUT",
      details: inputParse.error.flatten()
    });
  }

  try {
    const job = createJob(inputParse.data, idempotencyKey);

    // Idempotency: if job already exists and is past pending, return it
    if (idempotencyKey && job.status !== "pending") {
      return res.status(200).json({
        jobId: job.jobId,
        status: job.status,
        message: "Idempotent: existing job returned",
        poll_url: `/ai/roadmap-copilot/jobs/${job.jobId}`,
        queue_mode: getQueueMode()
      });
    }

    await enqueueJob(job.jobId, inputParse.data);

    log("info", "Job enqueued", { jobId: job.jobId, mode: getQueueMode() });

    return res.status(202).json({
      jobId: job.jobId,
      status: "pending",
      message: "Job enqueued successfully",
      poll_url: `/ai/roadmap-copilot/jobs/${job.jobId}`,
      queue_mode: getQueueMode()
    });
  } catch (err: any) {
    log("error", "Enqueue failed", { error: err.message });
    return res.status(500).json({
      success: false,
      error: "ENQUEUE_FAILED",
      message: err.message
    });
  }
});

// GET /ai/roadmap-copilot/jobs/:jobId
router.get("/roadmap-copilot/jobs/:jobId", (req: Request, res: Response) => {
  const jobId = req.params.jobId as string;
  const job = getJob(jobId);

  if (!job) {
    return res.status(404).json({
      success: false,
      error: "JOB_NOT_FOUND",
      jobId
    });
  }

  const response: any = {
    jobId: job.jobId,
    status: job.status,
    queue_mode: getQueueMode(),
    createdAt: job.createdAt,
    updatedAt: job.updatedAt
  };

  if (job.status === "completed") response.result = job.result;
  if (job.status === "failed") response.error = job.error;

  return res.status(200).json(response);
});

export default router;
