/**
 * Token estimation utilities.
 * Uses ~4 chars/token approximation (fast, no native bindings needed).
 * Production would use tiktoken per model.
 */

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

export function estimateMessageTokens(msg: {
  role: string;
  content?: string | null;
  tool_calls?: any[];
  tool_call_id?: string;
  name?: string;
}): number {
  let tokens = 4; // per-message overhead
  if (msg.content) tokens += estimateTokens(msg.content);
  if (msg.name) tokens += estimateTokens(msg.name) + 1;
  if (msg.tool_calls) tokens += estimateTokens(JSON.stringify(msg.tool_calls));
  if (msg.tool_call_id) tokens += 4;
  return tokens;
}

export function estimateMessagesTotal(messages: any[]): number {
  return messages.reduce((sum, m) => sum + estimateMessageTokens(m), 0) + 3; // reply priming
}