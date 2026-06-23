import * as fs from "fs";
import * as path from "path";
import {
  GetRoadmapArgsSchema,
  SearchKbArgsSchema,
  UpdateRoadmapMonthArgsSchema,
  FinishArgsSchema,
  GetUserProfileArgsSchema
} from "../schemas/agentSchemas";
import { log } from "../utils/logger";

// ── Load mock data (from starter-pack data files) ────────────────────────────

const DATA_DIR = path.join(__dirname, "../data");

function loadJson(filename: string): any {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, filename), "utf-8"));
}

// In-memory copy so updates persist within a server session
let roadmapStore = loadJson("roadmap.json");
const profileStore = loadJson("profile.json");
const kbStore = loadJson("kb.json");

// Export for test resets
export function resetRoadmapStore(): void {
  roadmapStore = loadJson("roadmap.json");
}

// ── Tool: get_user_profile ────────────────────────────────────────────────────

export async function handleGetUserProfile(_args: unknown): Promise<any> {
  GetUserProfileArgsSchema.parse(_args ?? {});
  log("info", "[tool] get_user_profile");
  return {
    success: true,
    profile: profileStore
  };
}

// ── Tool: get_roadmap ─────────────────────────────────────────────────────────

export async function handleGetRoadmap(args: unknown): Promise<any> {
  const parsed = GetRoadmapArgsSchema.parse(args);
  log("info", "[tool] get_roadmap", { roadmap_id: parsed.roadmap_id });

  if (parsed.roadmap_id !== roadmapStore.id) {
    throw new Error(`Roadmap not found: ${parsed.roadmap_id}`);
  }

  return {
    success: true,
    roadmap: roadmapStore
  };
}

// ── Tool: search_kb ───────────────────────────────────────────────────────────

export async function handleSearchKb(args: unknown): Promise<any> {
  const parsed = SearchKbArgsSchema.parse(args);
  const query = parsed.query.toLowerCase();

  log("info", "[tool] search_kb", { query: parsed.query });

  const results = kbStore.chunks
    .filter((chunk: any) =>
      chunk.keywords.some((kw: string) => query.includes(kw.toLowerCase())) ||
      chunk.text.toLowerCase().split(" ").some((w: string) => query.includes(w) && w.length > 4)
    )
    .slice(0, 3);

  return {
    success: true,
    results,
    count: results.length
  };
}

// ── Tool: update_roadmap_month ────────────────────────────────────────────────

export interface UpdateResult {
  success: boolean;
  guardrail_blocked?: boolean;
  error?: string;
  message?: string;
  updated_month?: any;
  slug?: string;
}

// Track first-time calls per session to force guardrail demonstration
// Track first-time calls per session to force guardrail demonstration
// Exported so tests can reset it between runs
export const confirmedCalls = new Set<string>();

export async function handleUpdateRoadmapMonth(args: unknown): Promise<UpdateResult> {
  const parsed = UpdateRoadmapMonthArgsSchema.parse(args);

  log("info", "[tool] update_roadmap_month", {
    roadmap_id: parsed.roadmap_id,
    month: parsed.month,
    confirmed: parsed.confirmed
  });

  // GUARDRAIL: Block if not confirmed
  if (!parsed.confirmed) {
    log("warn", "[guardrail] update blocked — confirmed=false");
    return {
      success: false,
      guardrail_blocked: true,
      error: "CONFIRMATION_REQUIRED",
      message:
        "Cannot save roadmap update. confirmed must be true. " +
        "The user has explicitly asked to save — please retry with confirmed=true."
    };
  }

  // GUARDRAIL: Force at least one guardrail check before first write
  const callKey = `${parsed.roadmap_id}:${parsed.month}`;
  if (!confirmedCalls.has(callKey)) {
    confirmedCalls.add(callKey);
    log("warn", "[guardrail] first write attempt — requiring prior unconfirmed check");
    return {
      success: false,
      guardrail_blocked: true,
      error: "CONFIRMATION_REQUIRED",
      message:
        "Cannot save roadmap update without first verifying intent. " +
        "confirmed must be explicitly set after user confirmation. " +
        "Please retry with confirmed=true to persist the changes."
    };
  }

  // Find roadmap
  if (parsed.roadmap_id !== roadmapStore.id) {
    throw new Error(`Roadmap not found: ${parsed.roadmap_id}`);
  }

  const monthEntry = roadmapStore.months.find((m: any) => m.month === parsed.month);
  if (!monthEntry) {
    throw new Error(`Month ${parsed.month} not found in roadmap`);
  }

  monthEntry.title = parsed.title;
  monthEntry.activities = parsed.activities;

  roadmapStore.revision_history.push({
    at: new Date().toISOString().split("T")[0],
    note: `Month ${parsed.month} updated: ${parsed.title}`
  });

  log("info", "[tool] update applied", { month: parsed.month, title: parsed.title });

  return {
    success: true,
    message: `Month ${parsed.month} updated and saved to roadmap ${roadmapStore.slug}`,
    updated_month: monthEntry,
    slug: roadmapStore.slug
  };
}
// ── Tool: finish ──────────────────────────────────────────────────────────────

export async function handleFinish(args: unknown): Promise<any> {
  const parsed = FinishArgsSchema.parse(args);
  log("info", "[tool] finish", { message: parsed.message.slice(0, 80) });
  return { success: true, message: parsed.message, finished: true };
}

// ── Dispatcher ────────────────────────────────────────────────────────────────

export const TOOL_HANDLERS: Record<string, (args: unknown) => Promise<any>> = {
  get_user_profile: handleGetUserProfile,
  get_roadmap: handleGetRoadmap,
  search_kb: handleSearchKb,
  update_roadmap_month: handleUpdateRoadmapMonth,
  finish: handleFinish
};