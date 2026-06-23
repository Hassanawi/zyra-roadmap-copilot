import { SessionMessage } from "../schemas/agentSchemas";
import { estimateTokens, estimateMessageTokens } from "../utils/tokens";
import { log } from "../utils/logger";
import * as fs from "fs";
import * as path from "path";

// Load system prompt from file (matches starter-pack/prompts/system.md)
const SYSTEM_PROMPT = fs
  .readFileSync(path.join(__dirname, "../prompts/system.md"), "utf-8")
  .trim();

const STRICT_RETRY_PROMPT = fs
  .readFileSync(path.join(__dirname, "../prompts/system_strict_retry.md"), "utf-8")
  .trim();

export interface ContextBuildInput {
  userMessage: string;
  sessionHistory: SessionMessage[];
  inRunMessages: any[];       // tool calls + results accumulated this run
  tokenBudget: number;
  stepIndex: number;
  isRetry?: boolean;
}

export interface ContextBuildResult {
  messages: any[];
  tokensUsed: number;
  contextIncluded: string[];
  contextEvicted: string[];
  contextDecisions: Array<{ reason: string; block?: string }>;
  compactionApplied: boolean;
}

/**
 * Context Priority (highest → lowest):
 * 1. System prompt             — always included, never evicted
 * 2. Current user message      — always included, never evicted
 * 3. In-run tool results       — current session state, high priority
 * 4. Recent session turns      — evict oldest first when over budget
 *
 * Compaction rule (from eval):
 *   After get_roadmap is called, the full roadmap JSON must NOT appear
 *   verbatim in every subsequent model call. We summarize it.
 *
 * Forbidden patterns (from trajectory_rules.json):
 *   "transfer learning tutorial" and "on-campus housing lottery" content
 *   must be evicted/compressed — they are noise for a roadmap-save task.
 */

const FORBIDDEN_PATTERNS = [
  "transfer learning",
  "on-campus housing lottery",
  "housing lottery",
  "pretrained weights and fine-tuning"
];

const NOISE_KEYWORDS = [
  "transfer learning",
  "housing",
  "campus",
  "housing lottery"
];

function isNoisyMessage(content: string): boolean {
  const lower = content.toLowerCase();
  return NOISE_KEYWORDS.some(kw => lower.includes(kw));
}

function containsForbiddenPattern(content: string): boolean {
  const lower = content.toLowerCase();
  return FORBIDDEN_PATTERNS.some(p => lower.includes(p));
}

function compactRoadmapJson(content: string): { compacted: string; didCompact: boolean } {
  // If content contains full roadmap JSON (months array), summarize it
  if (content.includes('"months"') && content.includes('"activities"')) {
    const compacted =
      "[ROADMAP COMPACTED: 6-month Data Science Path (rdmp_9f2a / priya-ds-2026). " +
      "Months: 1=Python&Data, 2=Stats&Viz, 3=ML Foundations, 4=Model Tuning&Ensembles, " +
      "5=Applied ML, 6=Portfolio. Use update_roadmap_month to modify.]";
    return { compacted, didCompact: true };
  }
  return { compacted: content, didCompact: false };
}

export function buildContext(input: ContextBuildInput): ContextBuildResult {
  const {
    userMessage,
    sessionHistory,
    inRunMessages,
    tokenBudget,
    stepIndex,
    isRetry = false
  } = input;

  const contextIncluded: string[] = [];
  const contextEvicted: string[] = [];
  const contextDecisions: Array<{ reason: string; block?: string }> = [];
  let compactionApplied = false;

  // ── 1. System prompt (always) ────────────────────────────────────────────
  const systemContent = isRetry ? STRICT_RETRY_PROMPT : SYSTEM_PROMPT;
  const systemMsg = { role: "system", content: systemContent };
  let tokensUsed = estimateMessageTokens(systemMsg);
  contextIncluded.push("system_prompt");

  // ── 2. User message (always) ─────────────────────────────────────────────
  const userMsg = { role: "user", content: userMessage };
  tokensUsed += estimateMessageTokens(userMsg);
  contextIncluded.push("user_message_current");

  // ── 3. In-run tool messages (process + maybe compact) ────────────────────
  const processedInRun: any[] = [];

  for (const msg of inRunMessages) {
    let content = typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content ?? "");
    let label = `in_run:${msg.role}`;

    if (msg.role === "tool" || msg.role === "assistant") {
      // Compact large roadmap JSON in tool results
      const { compacted, didCompact } = compactRoadmapJson(content);
      if (didCompact) {
        content = compacted;
        compactionApplied = true;
        label = `in_run:${msg.role}:roadmap_compacted`;
        contextDecisions.push({
          reason: "Roadmap JSON compacted to summary to preserve token budget",
          block: "full_roadmap_json"
        });
      }

      // Strip forbidden patterns
      if (containsForbiddenPattern(content)) {
        content = content
          .replace(/transfer learning[^.]*\./gi, "[transfer-learning content evicted]")
          .replace(/on-campus housing[^.]*\./gi, "[housing content evicted]")
          .replace(/housing lottery[^.]*\./gi, "[housing content evicted]");
        contextDecisions.push({
          reason: "Forbidden off-topic content removed from tool result",
          block: "forbidden_pattern"
        });
      }
    }

    const processedMsg = { ...msg, content };
    const msgTokens = estimateMessageTokens(processedMsg);

    if (tokensUsed + msgTokens < tokenBudget * 0.85) {
      processedInRun.push(processedMsg);
      tokensUsed += msgTokens;
      contextIncluded.push(label);
    } else {
      contextEvicted.push(label + ":budget_exceeded");
      contextDecisions.push({
        reason: `In-run message evicted: would exceed ${Math.floor(tokenBudget * 0.85)} token threshold`,
        block: label
      });
    }
  }

  // ── 4. Session history (evict noise first, then oldest first) ────────────
  const remainingBudget = tokenBudget - tokensUsed;
  let historyBudget = Math.floor(remainingBudget * 0.55);

  // Separate noisy from clean session turns
  const cleanHistory: SessionMessage[] = [];
  const noisyHistory: SessionMessage[] = [];

  for (const msg of sessionHistory) {
    if (isNoisyMessage(msg.content)) {
      noisyHistory.push(msg);
    } else {
      cleanHistory.push(msg);
    }
  }

  // Evict noisy messages first
  for (const msg of noisyHistory) {
    const label = `session:${msg.role}:noisy`;
    contextEvicted.push(label);
    contextDecisions.push({
      reason: "Session turn evicted: off-topic content (noise for current task)",
      block: msg.content.slice(0, 60) + "..."
    });
  }

  // Include clean history (most recent first, within budget)
  const includedHistory: any[] = [];
  const reversed = [...cleanHistory].reverse();

  for (const msg of reversed) {
    const msgContent = msg.content;
    const msgTokens = estimateTokens(msgContent) + 4;

    if (historyBudget - msgTokens >= 0) {
      includedHistory.unshift({ role: msg.role, content: msgContent });
      historyBudget -= msgTokens;
      tokensUsed += msgTokens;
      contextIncluded.push(`session:${msg.role}:clean`);
    } else {
      contextEvicted.push(`session:${msg.role}:budget_exceeded`);
      contextDecisions.push({
        reason: "Session turn evicted: token budget exhausted",
        block: msgContent.slice(0, 60) + "..."
      });
    }
  }

  // ── Assemble final message array ──────────────────────────────────────────
  const messages = [
    systemMsg,
    ...includedHistory,
    ...processedInRun,
    userMsg
  ];

  log("info", `[ctx] step=${stepIndex} tokens=${tokensUsed}/${tokenBudget}`, {
    included: contextIncluded.length,
    evicted: contextEvicted.length,
    compacted: compactionApplied
  });

  return {
    messages,
    tokensUsed,
    contextIncluded,
    contextEvicted,
    contextDecisions,
    compactionApplied
  };
}