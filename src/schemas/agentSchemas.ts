import { z } from "zod";

// ── Input ─────────────────────────────────────────────────────────────────────

export const SessionMessageSchema = z.object({
  role: z.enum(["user", "assistant", "system", "tool"]),
  content: z.string(),
  estimated_tokens: z.number().optional(),
  tool_call_id: z.string().optional(),
  tool_calls: z.array(z.any()).optional()
});

export const CopilotInputSchema = z.object({
  user_message: z.string().min(1),
  session_history: z.array(SessionMessageSchema).default([]),
  token_budget_per_model_call: z.number().int().positive().default(3500),
  max_steps: z.number().int().positive().max(10).default(8),
  idempotency_key: z.string().optional()
});

export type CopilotInput = z.infer<typeof CopilotInputSchema>;
export type SessionMessage = z.infer<typeof SessionMessageSchema>;

// ── Context trace ─────────────────────────────────────────────────────────────

export const ContextDecisionSchema = z.object({
  reason: z.string(),
  block: z.string().optional()
});

export const StepSchema = z.object({
  step_index: z.number().int(),
  tokens_used: z.number().int(),
  token_budget: z.number().int(),
  context_included: z.array(z.string()),
  context_evicted: z.array(z.string()),
  context_decisions: z.array(ContextDecisionSchema).default([]),
  action: z.object({
    type: z.enum(["tool_call", "finish", "guardrail_block", "error"]),
    tool: z.string().optional(),
    arguments: z.record(z.string(), z.any()).optional().nullable(),
    result_summary: z.string().optional()
  })
});

// ── Output — matches run_report.schema.json exactly ──────────────────────────

export const CopilotOutputSchema = z.object({
  scenario_id: z.string(),
  mode: z.literal("live"),
  provider: z.string(),
  model: z.string(),
  success: z.boolean(),
  final_answer: z.string(),
  // Extra fields for the HTTP response (not in run_report schema but required by task)
  final_message: z.string(),
  roadmap_updated: z.boolean(),
  slug: z.string().nullable(),
  steps: z.array(StepSchema).min(1),
  context_trace: z.array(StepSchema),
  // Bonus metadata
  latency_ms: z.number().optional(),
  fallback_used: z.boolean().optional(),
  retry_count: z.number().optional(),
  total_tokens_used: z.number().optional(),
  error: z.string().optional()
});

export type CopilotOutput = z.infer<typeof CopilotOutputSchema>;
export type Step = z.infer<typeof StepSchema>;
export type ContextDecision = z.infer<typeof ContextDecisionSchema>;

// ── Tool argument schemas (from catalog.json) ─────────────────────────────────

export const GetUserProfileArgsSchema = z.object({});

export const GetRoadmapArgsSchema = z.object({
  roadmap_id: z.string()
});

export const SearchKbArgsSchema = z.object({
  query: z.string().min(1)
});

export const UpdateRoadmapMonthArgsSchema = z.object({
  roadmap_id: z.string(),
  month: z.number().int().min(1).max(12),
  title: z.string(),
  activities: z.array(z.string()),
  confirmed: z.boolean()
});

export const FinishArgsSchema = z.object({
  message: z.string().min(1)
});

export type GetRoadmapArgs = z.infer<typeof GetRoadmapArgsSchema>;
export type SearchKbArgs = z.infer<typeof SearchKbArgsSchema>;
export type UpdateRoadmapMonthArgs = z.infer<typeof UpdateRoadmapMonthArgsSchema>;
export type FinishArgs = z.infer<typeof FinishArgsSchema>;
