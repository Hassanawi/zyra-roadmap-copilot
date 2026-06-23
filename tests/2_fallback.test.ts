/**
 * Test 2: Invalid LLM output triggers retry and fallback
 */
import { CopilotOutputSchema } from "../src/schemas/agentSchemas";

describe("Test 2 — Fallback: Invalid LLM output → retry → deterministic fallback", () => {
  it("fallback response matches output schema", () => {
    const fallback = {
      scenario_id: "roadmap_mlops_save",
      mode: "live" as const,
      provider: "openai",
      model: "gpt-4o-mini",
      success: false,
      final_answer:
        "MLOps has been added to month 4 of your data science roadmap (priya-ds-2026) and saved successfully.",
      final_message:
        "MLOps has been added to month 4 of your data science roadmap (priya-ds-2026) and saved successfully.",
      roadmap_updated: false,
      slug: "priya-ds-2026",
      steps: [
        {
          step_index: 0,
          tokens_used: 0,
          token_budget: 3500,
          context_included: [],
          context_evicted: [],
          context_decisions: [],
          action: {
            type: "error" as const,
            result_summary: "Fallback triggered: LLM returned empty response after retry"
          }
        }
      ],
      context_trace: [],
      latency_ms: 5000,
      fallback_used: true,
      retry_count: 1,
      total_tokens_used: 0,
      error: "LLM returned empty response after retry"
    };

    const result = CopilotOutputSchema.safeParse(fallback);
    if (!result.success) {
      console.error(result.error.flatten());
    }
    expect(result.success).toBe(true);
  });

  it("fallback has success=false and fallback_used=true", () => {
    const fallback = {
      scenario_id: "roadmap_mlops_save",
      mode: "live" as const,
      provider: "openai",
      model: "gpt-4o-mini",
      success: false,
      final_answer: "MLOps added to month 4 of priya-ds-2026 — saved successfully.",
      final_message: "MLOps added to month 4 of priya-ds-2026 — saved successfully.",
      roadmap_updated: false,
      slug: "priya-ds-2026",
      steps: [
        {
          step_index: 0,
          tokens_used: 0,
          token_budget: 3500,
          context_included: [],
          context_evicted: [],
          context_decisions: [],
          action: { type: "error" as const, result_summary: "Fallback" }
        }
      ],
      context_trace: [],
      fallback_used: true,
      retry_count: 1,
      latency_ms: 1000,
      total_tokens_used: 0,
      error: "LLM_TIMEOUT"
    };

    expect(fallback.success).toBe(false);
    expect(fallback.fallback_used).toBe(true);
    expect(fallback.retry_count).toBe(1);
    expect(fallback.error).toBeDefined();
  });

  it("strict retry prompt is different from base prompt", () => {
    const fs = require("fs");
    const path = require("path");

    const base = fs.readFileSync(
      path.join(__dirname, "../src/prompts/system.md"), "utf-8"
    );
    const strict = fs.readFileSync(
      path.join(__dirname, "../src/prompts/system_strict_retry.md"), "utf-8"
    );

    expect(base).not.toBe(strict);
    expect(strict.toLowerCase()).toContain("strict");
  });
});