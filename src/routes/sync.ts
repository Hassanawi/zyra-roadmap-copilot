import { Router, Request, Response } from "express";
import { CopilotInputSchema, CopilotOutputSchema } from "../schemas/agentSchemas";
import { runAgentLoop } from "../agent/loop";
import { log } from "../utils/logger";

const router = Router();

router.post("/roadmap-copilot/run", async (req: Request, res: Response) => {
  const reqId = `req_${Date.now()}`;
  log("info", "POST /ai/roadmap-copilot/run", { reqId });

  // Validate input
  const inputParse = CopilotInputSchema.safeParse(req.body);
  if (!inputParse.success) {
    return res.status(400).json({
      success: false,
      error: "INVALID_INPUT",
      details: inputParse.error.flatten()
    });
  }

  try {
    const result = await runAgentLoop(inputParse.data);

    // Validate output
    const outputParse = CopilotOutputSchema.safeParse(result);
    if (!outputParse.success) {
      log("warn", "Output schema mismatch", {
        reqId,
        errors: outputParse.error.flatten()
      });
      // Return result with warning — do not crash
      return res.status(200).json({
        ...result,
        _schema_warning: "Output shape mismatch — check DESIGN.md"
      });
    }

    return res.status(200).json(result);

  } catch (err: any) {
    log("error", "Unhandled agent error", { reqId, error: err.message });
    return res.status(500).json({
      success: false,
      error: "INTERNAL_ERROR",
      message: err.message,
      scenario_id: "roadmap_mlops_save",
      mode: "live",
      provider: process.env.LLM_PROVIDER || "openai",
      model: process.env.LLM_MODEL || "gpt-4o-mini",
      final_answer: "An internal error occurred. Please try again.",
      final_message: "An internal error occurred. Please try again.",
      roadmap_updated: false,
      slug: null,
      steps: [],
      context_trace: []
    });
  }
});

export default router;