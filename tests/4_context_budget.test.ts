/**
 * Unit tests — Context budget logic (no network)
 */
import { buildContext } from "../src/context/contextManager";
import { estimateTokens, estimateMessageTokens } from "../src/utils/tokens";

describe("Context Budget Logic", () => {
  const baseInput = {
    userMessage: "Add MLOps to month 4 and save it.",
    sessionHistory: [],
    inRunMessages: [],
    tokenBudget: 3500,
    stepIndex: 0
  };

  it("always includes system_prompt", () => {
    const result = buildContext(baseInput);
    expect(result.contextIncluded).toContain("system_prompt");
    expect(result.messages.some(m => m.role === "system")).toBe(true);
  });

  it("always includes user_message_current", () => {
    const result = buildContext(baseInput);
    expect(result.contextIncluded).toContain("user_message_current");
    expect(result.messages.some(m => m.role === "user")).toBe(true);
  });

  it("tokens_used never exceeds token budget", () => {
    const largeHistory = Array.from({ length: 30 }, (_, i) => ({
      role: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
      content: "This is a message with substantial content. ".repeat(20)
    }));

    const result = buildContext({ ...baseInput, sessionHistory: largeHistory });
    expect(result.tokensUsed).toBeLessThanOrEqual(baseInput.tokenBudget);
  });

  it("evicts noisy session messages (transfer learning, housing)", () => {
    const history = [
      { role: "user" as const, content: "What is transfer learning?" },
      {
        role: "assistant" as const,
        content: "Transfer learning is a machine learning technique using pretrained weights and fine-tuning..."
      },
      { role: "user" as const, content: "What is housing like on campus?" },
      { role: "assistant" as const, content: "On-campus housing lottery opens in April." },
      { role: "user" as const, content: "Show me month 3." },
      { role: "assistant" as const, content: "Month 3 covers regression, classification." }
    ];

    const result = buildContext({ ...baseInput, sessionHistory: history });

    // Noisy messages should be evicted
    const evictedLabels = result.contextEvicted.join(" ");
    expect(evictedLabels).toContain("noisy");

    // Clean messages should be included
    expect(result.contextIncluded.some(c => c.includes("clean"))).toBe(true);
  });

  it("compacts roadmap JSON in in-run messages", () => {
    const roadmapToolResult = {
      role: "tool",
      tool_call_id: "call_001",
      content: JSON.stringify({
        success: true,
        roadmap: {
          id: "rdmp_9f2a",
          slug: "priya-ds-2026",
          title: "6-month Data Science Path",
          months: [
            { month: 1, title: "Python & data basics", activities: ["a", "b"] }
          ]
        }
      })
    };

    const result = buildContext({
      ...baseInput,
      inRunMessages: [roadmapToolResult]
    });

    expect(result.compactionApplied).toBe(true);
    expect(result.contextIncluded.some(c => c.includes("compacted"))).toBe(true);
    expect(result.contextDecisions.some(d => d.reason.includes("compact"))).toBe(true);
  });

  it("uses strict retry prompt when isRetry=true", () => {
    const result = buildContext({ ...baseInput, isRetry: true });
    const sysMsg = result.messages.find(m => m.role === "system");
    expect(sysMsg?.content).toContain("STRICT MODE");
  });

  it("token estimation is reasonable", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("hello world")).toBeGreaterThan(0);
    // 400 chars ≈ 100 tokens
    expect(estimateTokens("a".repeat(400))).toBe(100);

    const msg = { role: "user", content: "hello" };
    expect(estimateMessageTokens(msg)).toBeGreaterThan(4); // overhead + content
  });
});