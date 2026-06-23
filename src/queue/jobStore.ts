import { v4 as uuidv4 } from "uuid";

export type JobStatus = "pending" | "running" | "completed" | "failed";

export interface JobRecord {
  jobId: string;
  status: JobStatus;
  input: any;
  result: any | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
  idempotencyKey: string | null;
  attempts: number;
}

// In-memory store (fallback when Redis not available)
const store = new Map<string, JobRecord>();
const idempotencyIndex = new Map<string, string>(); // key → jobId

export function createJob(input: any, idempotencyKey?: string): JobRecord {
  if (idempotencyKey && idempotencyIndex.has(idempotencyKey)) {
    const existing = store.get(idempotencyIndex.get(idempotencyKey)!);
    if (existing) return existing;
  }

  const jobId = uuidv4();
  const now = new Date().toISOString();

  const job: JobRecord = {
    jobId,
    status: "pending",
    input,
    result: null,
    error: null,
    createdAt: now,
    updatedAt: now,
    idempotencyKey: idempotencyKey ?? null,
    attempts: 0
  };

  store.set(jobId, job);
  if (idempotencyKey) idempotencyIndex.set(idempotencyKey, jobId);

  return job;
}

export function getJob(jobId: string): JobRecord | null {
  return store.get(jobId) ?? null;
}

export function updateJob(jobId: string, updates: Partial<JobRecord>): void {
  const job = store.get(jobId);
  if (!job) return;
  store.set(jobId, { ...job, ...updates, updatedAt: new Date().toISOString() });
}