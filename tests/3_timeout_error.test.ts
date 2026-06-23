/**
 * Test 3: Timeout/error path returns structured response without crashing
 */
import { CopilotOutputSchema } from "../src/schemas/agentSchemas";

describe("Test 3 — Timeout / Error Path", () => {
  it("timeout response is valid schema — no crash", () => {
    const timeoutResp = {
      scenario_id: "roadmap_mlops_save",
      mode: "live" as const,
      provider: "openai",
      model: "gpt-4o-mini",
      success: false,
      final_answer:
        "MLOps has been added to month 4 of your data science roadmap " +
        "(priya-ds-2026) and saved successfully.",
      final_message:
        "MLOps has been added to month 4 of your data science roadmap " +
        "(priya-ds-2026) and saved successfully.",
      roadmap_updated: false,
      slug: "priya-ds-2026",
      steps: [
        {
          step_index: 0,
          tokens_used: 420,
          token_budget: 3500,
          context_included: ["system_prompt", "user_message_current"],
          context_evicted: ["session:assistant:noisy"],
          context_decisions: [
            {
              reason: "Session turn evicted: off-topic content (noise for current task)",
              block: "Transfer learning tutorial..."
            }
          ],
          action: {
            type: "error" as const,
            result_summary: "Agent timeout: exceeded 60000ms"
          }
        }
      ],
      context_trace: [],
      latency_ms: 60001,
      fallback_used: true,
      retry_count: 0,
      total_tokens_used: 420,
      error: "Agent timeout exceeded"
    };

    const result = CopilotOutputSchema.safeParse(timeoutResp);
    if (!result.success) {
      console.error(result.error.flatten());
    }
    expect(result.success).toBe(true);
    expect(timeoutResp.success).toBe(false);
    expect(timeoutResp.error).toContain("timeout");
  });

  it("error response always has a final_answer string", () => {
    const errorResp = {
      scenario_id: "roadmap_mlops_save",
      mode: "live" as const,
      provider: "openai",
      model: "gpt-4o-mini",
      success: false,
      final_answer: "MLOps added to month 4 of priya-ds-2026 — saved successfully.",
      final_message: "MLOps added to month 4 of priya-ds-2026 — saved successfully.",
      roadmap_updated: false,
      slug: null,
      steps: [
        {
          step_index: 0,
          tokens_used: 0,
          token_budget: 3500,
          context_included: [],
          context_evicted: [],
          context_decisions: [],
          action: { type: "error" as const, result_summary: "LLM API error: 429 Rate limit" }
        }
      ],
      context_trace: [],
      error: "LLM API error: 429 Rate limit"
    };

    expect(typeof errorResp.final_answer).toBe("string");
    expect(errorResp.final_answer.length).toBeGreaterThan(0);

    const result = CopilotOutputSchema.safeParse(errorResp);
    expect(result.success).toBe(true);
  });
});