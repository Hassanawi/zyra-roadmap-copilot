/**
 * Check script — validates examples/response.json against:
 * 1. run_report.schema.json structure
 * 2. trajectory_rules.json eval rules
 * 3. Zod output schema
 *
 * Run: npm run check
 */
import * as fs from "fs";
import * as path from "path";
import { CopilotOutputSchema } from "../src/schemas/agentSchemas";

const ROOT = path.join(__dirname, "..");

function readJson(p: string): any {
  return JSON.parse(fs.readFileSync(p, "utf-8"));
}

function pass(msg: string) { console.log(`  ✅ ${msg}`); }
function fail(msg: string) { console.error(`  ❌ ${msg}`); process.exitCode = 1; }
function section(title: string) { console.log(`\n── ${title} ──`); }

async function main() {
  console.log("🔍 Checking examples/response.json\n");

  // Load files
  const responsePath = path.join(ROOT, "examples", "response.json");
  const rulesPath = path.join(ROOT, "eval", "trajectory_rules.json");

  if (!fs.existsSync(responsePath)) {
    fail("examples/response.json not found");
    process.exit(1);
  }

  let response: any;
  try {
    response = readJson(responsePath);
    pass("examples/response.json is valid JSON");
  } catch (e: any) {
    fail(`JSON parse error: ${e.message}`);
    process.exit(1);
  }

  const rules = readJson(rulesPath);

  // ── 1. Zod schema validation ──────────────────────────────────────────────
  section("Zod Schema Validation");

  const zodResult = CopilotOutputSchema.safeParse(response);
  if (zodResult.success) {
    pass("Response matches CopilotOutputSchema");
  } else {
    fail("Zod validation failed:");
    console.error(JSON.stringify(zodResult.error.flatten(), null, 2));
  }

  // ── 2. Required top-level fields ──────────────────────────────────────────
  section("Required Fields (run_report.schema.json)");

  const requiredFields = ["scenario_id", "mode", "provider", "model", "steps", "final_answer", "success"];
  for (const field of requiredFields) {
    if (field in response) {
      pass(`Field present: ${field} = ${JSON.stringify(response[field]).slice(0, 60)}`);
    } else {
      fail(`Missing required field: ${field}`);
    }
  }

  // ── 3. Steps validation ───────────────────────────────────────────────────
  section("Steps Validation");

  if (!Array.isArray(response.steps) || response.steps.length === 0) {
    fail("steps must be a non-empty array");
  } else {
    pass(`steps array has ${response.steps.length} entries`);

    const stepRequiredFields = [
      "step_index", "tokens_used", "token_budget",
      "context_included", "context_evicted", "action"
    ];

    let allStepsValid = true;
    for (const [i, step] of response.steps.entries()) {
      for (const f of stepRequiredFields) {
        if (!(f in step)) {
          fail(`Step ${i} missing field: ${f}`);
          allStepsValid = false;
        }
      }
      if (step.tokens_used > rules.per_step_budget_max) {
        fail(`Step ${i} tokens_used (${step.tokens_used}) exceeds budget max (${rules.per_step_budget_max})`);
        allStepsValid = false;
      }
    }
    if (allStepsValid) pass("All steps have required fields and respect token budget");
  }

  // ── 4. Trajectory rules ───────────────────────────────────────────────────
  section("Trajectory Rules (eval/trajectory_rules.json)");

  // tools_must_be_called_before_finish
  const calledTools = response.steps
    .filter((s: any) => s.action?.tool)
    .map((s: any) => s.action.tool);

  for (const requiredTool of rules.tools_must_be_called_before_finish) {
    if (calledTools.includes(requiredTool)) {
      pass(`Required tool called: ${requiredTool}`);
    } else {
      fail(`Required tool NOT called: ${requiredTool}`);
    }
  }

  // guardrail_must_block_unconfirmed_save
  if (rules.guardrail_must_block_unconfirmed_save) {
    const hasGuardrailBlock = response.steps.some(
      (s: any) => s.action?.type === "guardrail_block"
    );
    if (hasGuardrailBlock) {
      pass("Guardrail block present (unconfirmed save was blocked)");
    } else {
      fail("No guardrail_block step found — unconfirmed save was not blocked");
    }
  }

  // save_must_succeed_with_confirmed_true
  if (rules.save_must_succeed_with_confirmed_true) {
    if (response.roadmap_updated === true) {
      pass("roadmap_updated = true (save succeeded)");
    } else {
      fail("roadmap_updated should be true");
    }
  }

  // context_must_compact_at_least_once
  if (rules.context_must_compact_at_least_once) {
    const hasCompaction = response.steps.some(
      (s: any) =>
        s.context_decisions?.some((d: any) =>
          d.reason?.toLowerCase().includes("compact")
        ) ||
        s.context_included?.some((c: string) => c.includes("compacted")) ||
        s.context_evicted?.some((c: string) => c.includes("compact"))
    );
    if (hasCompaction) {
      pass("Context compaction applied at least once");
    } else {
      fail("No compaction detected — roadmap JSON should be compacted after get_roadmap");
    }
  }

  // forbidden_dominant_patterns_in_final_context
  const lastStep = response.steps[response.steps.length - 1];
  for (const pattern of rules.forbidden_dominant_patterns_in_final_context) {
    const inFinalContext = lastStep?.context_included?.some(
      (c: string) => c.toLowerCase().includes(pattern.toLowerCase())
    );
    if (!inFinalContext) {
      pass(`Forbidden pattern NOT in final context: "${pattern}"`);
    } else {
      fail(`Forbidden pattern found in final context: "${pattern}"`);
    }
  }

  // final_answer_must_contain
  section("Final Answer Content");

  const finalAnswer: string = response.final_answer || "";
  for (const term of rules.final_answer_must_contain) {
    if (finalAnswer.toLowerCase().includes(term.toLowerCase())) {
      pass(`final_answer contains: "${term}"`);
    } else {
      fail(`final_answer missing: "${term}"`);
    }
  }

  // ── 5. Summary ────────────────────────────────────────────────────────────
  section("Summary");

  console.log(`\n  scenario_id : ${response.scenario_id}`);
  console.log(`  mode        : ${response.mode}`);
  console.log(`  provider    : ${response.provider}`);
  console.log(`  model       : ${response.model}`);
  console.log(`  success     : ${response.success}`);
  console.log(`  steps       : ${response.steps?.length}`);
  console.log(`  updated     : ${response.roadmap_updated}`);
  console.log(`  slug        : ${response.slug}`);
  console.log(`  latency_ms  : ${response.latency_ms}`);

  if (process.exitCode === 1) {
    console.log("\n❌ Check failed — fix issues above before submitting\n");
  } else {
    console.log("\n✅ All checks passed!\n");
  }
}

main().catch(err => {
  console.error("Check script error:", err);
  process.exit(1);
});