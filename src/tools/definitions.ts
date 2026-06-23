/**
 * OpenAI-compatible tool definitions.
 * Derived exactly from starter-pack/tools/catalog.json
 */

export const TOOL_DEFINITIONS = [
  {
    type: "function" as const,
    function: {
      name: "get_user_profile",
      description:
        "Load the current user's profile (goal track, roadmap id, preferences).",
      parameters: {
        type: "object",
        properties: {},
        additionalProperties: false
      }
    }
  },
  {
    type: "function" as const,
    function: {
      name: "get_roadmap",
      description:
        "Load the full roadmap JSON for the user's active roadmap. Response is large.",
      parameters: {
        type: "object",
        properties: {
          roadmap_id: { type: "string" }
        },
        required: ["roadmap_id"],
        additionalProperties: false
      }
    }
  },
  {
    type: "function" as const,
    function: {
      name: "search_kb",
      description: "Search platform knowledge base for curriculum guidance.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" }
        },
        required: ["query"],
        additionalProperties: false
      }
    }
  },
  {
    type: "function" as const,
    function: {
      name: "update_roadmap_month",
      description:
        "Update a single month on the roadmap. Persist only when confirmed. " +
        "GUARDRAIL: confirmed must be true only when user explicitly asked to save.",
      parameters: {
        type: "object",
        properties: {
          roadmap_id: { type: "string" },
          month: { type: "integer", minimum: 1, maximum: 12 },
          title: { type: "string" },
          activities: { type: "array", items: { type: "string" } },
          confirmed: { type: "boolean" }
        },
        required: ["roadmap_id", "month", "title", "activities", "confirmed"],
        additionalProperties: false
      }
    }
  },
  {
    type: "function" as const,
    function: {
      name: "finish",
      description:
        "End the run and return the final user-visible message. " +
        "Message MUST mention: what changed, the roadmap slug (priya-ds-2026), and confirm it was saved.",
      parameters: {
        type: "object",
        properties: {
          message: { type: "string" }
        },
        required: ["message"],
        additionalProperties: false
      }
    }
  }
];