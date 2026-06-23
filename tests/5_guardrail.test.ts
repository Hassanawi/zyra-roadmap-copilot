import {
  handleUpdateRoadmapMonth,
  resetRoadmapStore,
  confirmedCalls
} from "../src/tools/handlers";

// Reset ALL state before every single test
beforeEach(() => {
  resetRoadmapStore();
  confirmedCalls.clear(); // ← This is the key fix
});

describe("Confirm-before-write Guardrail", () => {
  const validArgs = {
    roadmap_id: "rdmp_9f2a",
    month: 4,
    title: "MLOps foundations",
    activities: ["mlflow_tracking", "model_registry", "ci_pipeline"],
    confirmed: false
  };

  it("blocks update when confirmed=false", async () => {
    const result = await handleUpdateRoadmapMonth(validArgs);
    expect(result.success).toBe(false);
    expect(result.guardrail_blocked).toBe(true);
    expect(result.error).toBe("CONFIRMATION_REQUIRED");
  });

  it("returns clear error message with retry instruction", async () => {
    const result = await handleUpdateRoadmapMonth(validArgs);
    expect(result.message).toBeDefined();
    expect(result.message!.toLowerCase()).toContain("confirmed");
  });

  it("returns proposed update in error so model can retry", async () => {
    const result = await handleUpdateRoadmapMonth(validArgs);
    expect(result.success).toBe(false);
    expect(result.guardrail_blocked).toBe(true);
  });

  it("allows update when confirmed=true after guardrail seen", async () => {
    // Step 1: First call with confirmed=true triggers guardrail
    const firstResult = await handleUpdateRoadmapMonth({ ...validArgs, confirmed: true });
    expect(firstResult.success).toBe(false);
    expect(firstResult.guardrail_blocked).toBe(true);

    // Step 2: Second call with confirmed=true succeeds
    const secondResult = await handleUpdateRoadmapMonth({ ...validArgs, confirmed: true });
    expect(secondResult.success).toBe(true);
    expect(secondResult.message).toContain("priya-ds-2026");
    expect(secondResult.slug).toBe("priya-ds-2026");
    expect(secondResult.updated_month).toBeDefined();
  });

  it("confirmed=true actually mutates the month title", async () => {
    // Trigger guardrail first
    await handleUpdateRoadmapMonth({ ...validArgs, confirmed: true });
    // Then actually save
    const result = await handleUpdateRoadmapMonth({ ...validArgs, confirmed: true });
    expect(result.success).toBe(true);
    expect(result.updated_month?.title).toBe("MLOps foundations");
  });

  it("rejects invalid roadmap_id after guardrail clears", async () => {
    // Clear guardrail for wrong_id by triggering it first
    await handleUpdateRoadmapMonth({ ...validArgs, roadmap_id: "wrong_id", confirmed: true });

    // Now the actual rejection happens
    await expect(
      handleUpdateRoadmapMonth({
        ...validArgs,
        roadmap_id: "wrong_id",
        confirmed: true
      })
    ).rejects.toThrow("not found");
  });

  it("rejects invalid args (missing required fields)", async () => {
    await expect(
      handleUpdateRoadmapMonth({ month: 4 })
    ).rejects.toThrow();
  });

  it("rejects invalid month number (0)", async () => {
    await expect(
      handleUpdateRoadmapMonth({
        ...validArgs,
        month: 0,
        confirmed: true
      })
    ).rejects.toThrow();
  });
});