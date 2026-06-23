import OpenAI from "openai";
import { TOOL_DEFINITIONS } from "../tools/definitions";
import { log } from "../utils/logger";

let _client: OpenAI | null = null;

function getClient(): OpenAI {
  if (!_client) {
    const apiKey = process.env.LLM_API_KEY;
    if (!apiKey) throw new Error("LLM_API_KEY is not set");

    // This is the key fix: read the base URL from env
    // This makes it work with Groq, Anthropic, or any OpenAI-compatible API
    const baseURL = process.env.OPENAI_BASE_URL || undefined;

    log("info", "[llm] initializing client", {
      provider: process.env.LLM_PROVIDER,
      model: process.env.LLM_MODEL,
      baseURL: baseURL || "default (openai)"
    });

    _client = new OpenAI({
      apiKey,
      baseURL  // ← This is what was missing!
    });
  }
  return _client;
}

export interface LLMResponse {
  content: string | null;
  tool_calls: OpenAI.Chat.ChatCompletionMessageToolCall[] | null;
  tokens_used: number;
  model: string;
  finish_reason: string;
  raw_message: any;
}

export async function callLLM(
  messages: any[],
  opts: { timeoutMs?: number; maxTokens?: number } = {}
): Promise<LLMResponse> {
  const model = process.env.LLM_MODEL || "llama-3.3-70b-versatile";
  const timeoutMs = opts.timeoutMs ?? 30000;
  const maxTokens = opts.maxTokens ?? 1500;

  const client = getClient();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    log("info", "[llm] calling model", {
      model,
      messages: messages.length,
      maxTokens
    });

    const resp = await client.chat.completions.create(
      {
        model,
        messages,
        tools: TOOL_DEFINITIONS,
        tool_choice: "auto",
        max_tokens: maxTokens,
        temperature: 0.0
      },
      { signal: controller.signal }
    );

    clearTimeout(timer);

    const choice = resp.choices[0];
    const tokensUsed = resp.usage?.total_tokens ?? 0;

    log("info", "[llm] response received", {
      finish_reason: choice.finish_reason,
      tokens: tokensUsed,
      has_tool_calls: !!choice.message.tool_calls?.length,
      tool_names: choice.message.tool_calls?.map(t => t.function.name) ?? []
    });

    return {
      content: choice.message.content ?? null,
      tool_calls: choice.message.tool_calls ?? null,
      tokens_used: tokensUsed,
      model: resp.model,
      finish_reason: choice.finish_reason ?? "unknown",
      raw_message: choice.message
    };
  } catch (err: any) {
    clearTimeout(timer);

    if (err.name === "AbortError" || err.code === "ABORT_ERR") {
      throw new Error("LLM_TIMEOUT");
    }

    // Log the full error so we can see exactly what Groq is returning
    log("error", "[llm] API error", {
      message: err.message,
      status: err.status,
      code: err.code,
      type: err.type
    });

    throw err;
  }
}