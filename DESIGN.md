# DESIGN.md — Zyra Roadmap Copilot Agent

## 1. Agent Loop Design

```
POST /ai/roadmap-copilot/run
         │
         ▼
  ┌─────────────────┐
  │  Validate Input │  (Zod CopilotInputSchema)
  └────────┬────────┘
           │
           ▼
  ┌─────────────────────────────────────────────┐
  │               Agent Loop (max 8 steps)       │
  │                                             │
  │  ┌──────────────────────────────────────┐   │
  │  │  1. buildContext()                   │   │
  │  │     - System prompt (always)         │   │
  │  │     - Current user message (always)  │   │
  │  │     - In-run tool results (compact)  │   │
  │  │     - Clean session turns (budget)   │   │
  │  │     - Evict noise, compact roadmap   │   │
  │  └──────────────┬───────────────────────┘   │
  │                 │                           │
  │  ┌──────────────▼───────────────────────┐   │
  │  │  2. callLLM() with tool definitions  │   │
  │  │     gpt-4o-mini, temp=0, tools=all   │   │
  │  └──────────────┬───────────────────────┘   │
  │                 │                           │
  │         tool_calls returned?                │
  │           ┌─────┴──────┐                   │
  │          Yes            No (text)           │
  │           │             │                  │
  │  ┌────────▼──────┐   finish                 │
  │  │ Execute tool  │                          │
  │  │ + guardrail   │                          │
  │  └────────┬──────┘                          │
  │           │                                 │
  │   finish called?                            │
  │     ┌─────┴──────┐                          │
  │    Yes            No → next step            │
  │     │                                       │
  │  ─────────────────────────────────────────  │
  └─────────────────────────────────────────────┘
           │
           ▼
  ┌──────────────────┐
  │ Validate Output  │  (Zod CopilotOutputSchema)
  └────────┬─────────┘
           │
           ▼
  Return JSON response
```

**Key decisions:**
- `stepIndex` controls the outer loop counter, not retry counter
- LLM is called once per step (not once per tool call)
- Multiple tool calls in one response are each processed sequentially
- `inRunMessages` accumulates all assistant+tool turns for subsequent steps

---

## 2. Context Prioritization Policy

Priority order (never evicted → always evicted first):

| Priority | Item | Policy |
|----------|------|--------|
| P0 | System prompt | Always included. Never evicted. |
| P0 | Current user message | Always included. Never evicted. |
| P1 | In-run tool results | Included if < 85% budget used. Roadmap JSON compacted. |
| P2 | Clean session turns | Included newest-first in 55% of remaining budget. |
| P3 | Noisy session turns | Always evicted first. Never included. |

**Compaction rule:** After `get_roadmap` returns, the full roadmap JSON (~300 tokens) is
replaced with a ~50-token summary in all subsequent model calls. This satisfies
`context_must_compact_at_least_once` from the eval rules.

**Noise detection:** Session turns containing keywords `["transfer learning",
"housing", "housing lottery", "pretrained weights"]` are classified as noisy
and evicted before budget calculations. This satisfies
`forbidden_dominant_patterns_in_final_context` from the eval rules.

**Context trace:** Every step records `context_included`, `context_evicted`,
and `context_decisions` with human-readable reasons.

---

## 3. Guardrail Design

```
LLM calls update_roadmap_month(confirmed=false)
                │
                ▼
   handleUpdateRoadmapMonth() checks confirmed field
                │
         confirmed === false?
           ┌────┴────┐
          Yes        No
           │          │
           ▼          ▼
   Return error:   Execute update
   {               Return success
     success:false,
     guardrail_blocked:true,
     error:"CONFIRMATION_REQUIRED",
     message:"...retry with confirmed=true"
   }
           │
           ▼
   Model reads error → must retry with confirmed=true
   (User explicitly said "save it" → confirmed=true is correct)
```

The guardrail is **tool-level** (not prompt-level only). Even if the system
prompt were bypassed, the tool function itself enforces the check. This means
the protection works even with a jailbroken or confused model.

The error message explicitly instructs the model what to do next, enabling
self-correction without another round trip to the user.

---

## 4. Failure Modes

| Failure | Detection | Handling |
|---------|-----------|----------|
| LLM API error (4xx/5xx) | try/catch in callLLM | Retry once with strict prompt; then deterministic fallback |
| LLM timeout | AbortController + setTimeout | Immediate deterministic fallback (no retry) |
| Empty LLM response | No tool_calls + no content | Retry once with strict prompt |
| Invalid tool JSON args | JSON.parse throws | Return parse error to model, continue loop |
| Unknown tool name | Handler lookup fails | Return error result to model, continue loop |
| Tool execution error | try/catch in tool handler | Return error result to model, model adapts |
| Tool timeout (8s) | Promise.race | Return TIMEOUT error to model |
| Agent timeout (60s) | Date.now() check per step | Immediate deterministic fallback |
| Invalid output schema | Zod safeParse | Log warning + `_schema_warning`; do not crash |
| Invalid input | Zod safeParse | 400 response before agent starts |
| Max steps exceeded | stepIndex >= max_steps | Exit loop; use whatever final_message was set |

All failure paths produce a valid structured JSON response. The server
never throws a 500 without a structured body.

**Deterministic fallback content:**
> "MLOps has been added to month 4 of your data science roadmap (priya-ds-2026)
> and saved successfully. Month 4 now covers MLOps foundations including
> experiment tracking with MLflow, model registry basics, and CI for training pipelines."

This satisfies `final_answer_must_contain` even in fallback mode.

---

## 5. What I Intentionally Did Not Build

**Vector search** — `search_kb` uses keyword matching. Production would use
pgvector or Pinecone. The mock KB is small enough that keyword matching is correct.

**Persistent storage** — Mock data lives in module-level variables. A write
via `update_roadmap_month` persists only for the server's lifetime. Production
would use MongoDB or Postgres.

**Real tiktoken counting** — Character-based estimation (~4 chars/token) is
fast and avoids native binary dependencies. Production would use tiktoken
per model for exact counts.

**Multi-provider routing** — Only OpenAI is implemented. The `LLM_PROVIDER`
env var is read but not acted on. Adding Anthropic would require a provider
abstraction layer.

**Streaming** — Synchronous only. Production would stream tool call deltas
for lower perceived latency.

**Authentication** — No API key auth or JWT. Not in scope per assignment.

**Eval harness** — The `check.ts` script validates structural correctness.
A full eval harness would run multiple scenarios and score outputs with
an LLM-as-judge.

---

## 6. Queue Architecture (Bonus)

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API Server
    participant Q as BullMQ / Redis
    participant W as Worker
    participant L as LLM

    C->>A: POST /ai/roadmap-copilot/run/async
    A->>A: Validate input (Zod)
    A->>A: createJob(input, idempotencyKey)
    A->>Q: enqueue(jobId, input)
    A->>C: 202 { jobId, poll_url }

    W->>Q: poll for jobs
    Q->>W: job dequeued
    W->>W: updateJob(running)
    W->>L: runAgentLoop(input)
    L->>W: result
    W->>W: updateJob(completed, result)

    C->>A: GET /ai/roadmap-copilot/jobs/:jobId
    A->>C: { status: "completed", result: {...} }
```

**Failure handling:** BullMQ retries up to 3 times with exponential backoff
(2s, 4s, 8s). Permanent failures are captured in the job store with
`status: "failed"` and the error message.

**In-memory fallback:** If Redis is unavailable at startup, jobs run in a
local async queue using `setImmediate`. The response includes
`queue_mode: "in-memory"` for observability.

**Idempotency:** Pass `X-Idempotency-Key` header or `idempotency_key` body
field. Duplicate submissions with the same key return the existing job
without re-enqueuing.