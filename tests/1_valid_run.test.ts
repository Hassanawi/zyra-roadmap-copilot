/**
 * Test 1: Valid committed examples/response.json passes the checker
 */
import * as fs from "fs";
import * as path from "path";
import { CopilotOutputSchema } from "../src/schemas/agentSchemas";

const responsePath = path.join(__dirname, "../examples/response.json");

describe("Test 1 — Valid Run: examples/response.json", () => {
  let response: any;

  beforeAll(() => {
    expect(fs.existsSync(responsePath)).toBe(true);
    response = JSON.parse(fs.readFileSync(responsePath, "utf-8"));
  });

  it("is valid JSON", () => {
    expect(response).toBeDefined();
    expect(typeof response).toBe("object");
  });

  it("passes Zod schema validation", () => {
    const result = CopilotOutputSchema.safeParse(response);
    if (!result.success) {
      console.error(result.error.flatten());
    }
    expect(result.success).toBe(true);
  });

  it("has required run_report fields", () => {
    const required = ["scenario_id", "mode", "provider", "model", "steps", "final_answer", "success"];
    for (const field of required) {
      expect(response).toHaveProperty(field);
    }
  });

  it("steps is non-empty array", () => {
    expect(Array.isArray(response.steps)).toBe(true);
    expect(response.steps.length).toBeGreaterThan(0);
  });

  it("final_answer contains required terms", () => {
    const required = ["MLOps", "month 4", "saved", "priya-ds-2026"];
    for (const term of required) {
      expect(response.final_answer.toLowerCase()).toContain(term.toLowerCase());
    }
  });

  it("roadmap_updated is true", () => {
    expect(response.roadmap_updated).toBe(true);
  });

  it("slug is priya-ds-2026", () => {
    expect(response.slug).toBe("priya-ds-2026");
  });

  it("has guardrail_block step", () => {
    const blocked = response.steps.some(
      (s: any) => s.action?.type === "guardrail_block"
    );
    expect(blocked).toBe(true);
  });

  it("has compaction in at least one step", () => {
    const hasCompaction = response.steps.some(
      (s: any) =>
        s.context_decisions?.some((d: any) =>
          d.reason?.toLowerCase().includes("compact")
        ) ||
        s.context_included?.some((c: string) => c.includes("compacted"))
    );
    expect(hasCompaction).toBe(true);
  });

  it("all steps respect token budget", () => {
    for (const step of response.steps) {
      expect(step.tokens_used).toBeLessThanOrEqual(step.token_budget);
    }
  });
});