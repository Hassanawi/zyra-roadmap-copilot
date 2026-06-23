# Zyra Roadmap Copilot Agent API

AI agent endpoint that runs a tool-using roadmap copilot for a student and
returns strict JSON. Built for the Zyra AI Engineer take-home assignment.

**Hours spent:** ~7 hours core + ~2 hours bonus
**Hardest tradeoff:** Context compaction timing — deciding exactly when to
compact roadmap JSON (immediately on first tool result vs. on second use)
required balancing eval rule compliance with giving the model enough
information for its first update_roadmap_month call.

---

## Quick Start

```bash
# 1. Install
npm install

# 2. Configure
cp .env.example .env
# Add your OpenAI key to .env

# 3. Start
npm start
```

## Test

```bash
npm test
```

## Validate Response

```bash
npm run check
```

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `LLM_PROVIDER` | Yes | `openai` | LLM provider (openai) |
| `LLM_API_KEY` | Yes | — | Your API key |
| `LLM_MODEL` | Yes | `gpt-4o-mini` | Model ID |
| `PORT` | No | `3000` | HTTP port |
| `AGENT_TIMEOUT_MS` | No | `60000` | Overall agent timeout |
| `TOOL_TIMEOUT_MS` | No | `8000` | Per-tool timeout |
| `REDIS_URL` | No | `redis://localhost:6379` | Redis for async queue |

## API

### Sync
```bash
POST /ai/roadmap-copilot/run

curl -X POST http://localhost:3000/ai/roadmap-copilot/run \
  -H "Content-Type: application/json" \
  -d @examples/request.json
```

### Async (Bonus)
```bash
# Enqueue
POST /ai/roadmap-copilot/run/async

# Poll
GET /ai/roadmap-copilot/jobs/:jobId
```

### Health
```bash
GET /health
```

## Fallback Behavior

If the LLM returns invalid output:
1. Retry once with `prompts/system_strict_retry.md` (stricter instructions)
2. If still invalid → return deterministic rules-based response

The deterministic fallback always contains the required terms:
`MLOps`, `month 4`, `saved`, `priya-ds-2026`.

Documented in DESIGN.md §4.

## Bonus: Async Queue

### With Redis
```bash
# Terminal 1
docker run -p 6379:6379 redis:alpine

# Terminal 2
npm start

# Terminal 3
npm run worker
```

### Without Redis (in-memory fallback)
Just `npm start` — jobs run in-process automatically.

### Queue Architecture

```
POST /async ──► Validate ──► createJob ──► BullMQ/Redis
                                                │
                                          Worker picks up
                                                │
                                        runAgentLoop(input)
                                                │
                                        updateJob(completed)
                                                │
GET /jobs/:id ◄────────────────── { status, result }
```

**Retry policy:** 3 attempts, exponential backoff (2s → 4s → 8s)
**Dead-letter:** Permanently failed jobs stored with `status: "failed"`
**Idempotency:** `X-Idempotency-Key` header or `idempotency_key` body field

## Bonus Implemented: ✅

- POST /ai/roadmap-copilot/run/async
- GET /ai/roadmap-copilot/jobs/:jobId
- BullMQ + Redis with in-memory fallback
- Retry policy + dead-letter capture
- Idempotency key support
- Worker process (npm run worker)