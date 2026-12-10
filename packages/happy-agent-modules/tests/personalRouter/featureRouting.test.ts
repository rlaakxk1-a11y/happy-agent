import { expect, it } from "vitest";
import type { ProviderUsageEntry } from "../../sources/providerUsage/index.js";
import { featureCatalog, planFeatureWork } from "../../sources/personalRouter/featureRouting.js";
import type { RouterRequest } from "../../sources/personalRouter/personalRouter.js";
const now = 1000000;
const routing: Omit<RouterRequest, "task" | "mode"> = {
    now, maxUsageAgeMs: 1000,
    candidates: [{ providerId: "gpt", vendor: "codex", model: "a", capability: "standard", highestTier: false, billing: "verified_subscription", efforts: ["medium"] }],
};
const usage = [{ providerId: "gpt", signIn: "signed_in", refreshError: null, usage: { vendor: "codex", capturedAt: now, exhausted: false, windows: { fiveHour: { usedPercent: 5, resetsAt: now + 10000 } } } }] as unknown as ProviderUsageEntry[];
it("routes existing local capabilities and keeps an eligible current session", () => {
    const input = { steps: [{ id: "artifact", task: "Make a report", feature: "local_artifact" as const, dependsOn: [], continueCurrent: true }] };
    expect(planFeatureWork(input, { ...routing, session: { providerId: "gpt", model: "a", effort: "medium", sameTask: true } }, usage)).toEqual([
        expect.objectContaining({ id: "artifact", status: "ready", execution: "current_session", providerId: "gpt", model: "a" }),
    ]);
    expect(planFeatureWork(input, routing, [])[0]?.status).toBe("unavailable");
    expect(planFeatureWork(input, routing, usage)[0]).not.toHaveProperty("task");
});
it("blocks unverified branded features and dependent work without substituting a product", () => {
    for (const entry of featureCatalog.filter((item) => item.status === "unverified")) {
        const result = planFeatureWork({ steps: [
            { id: "exclusive", task: "Use the exact requested feature", feature: entry.id, dependsOn: [] },
            { id: "report", task: "Make a report from its results", feature: "local_artifact", dependsOn: ["exclusive"] },
        ] }, routing, usage);
        expect(result[0]).toMatchObject({ feature: entry.id, status: "unavailable" });
        expect(result[0]).not.toHaveProperty("model");
        expect(result[1]?.status).toBe("blocked");
    }
});
it("rejects duplicated, missing and cyclic dependencies", () => {
    const step = { id: "a", task: "Work", feature: "general_work" as const, dependsOn: [] as string[] };
    expect(() => planFeatureWork({ steps: [step, step] }, routing, usage)).toThrow("unique");
    expect(() => planFeatureWork({ steps: [{ ...step, dependsOn: ["missing"] }] }, routing, usage)).toThrow("dependency");
    expect(() => planFeatureWork({ steps: [{ ...step, dependsOn: ["b"] }, { ...step, id: "b", dependsOn: ["a"] }] }, routing, usage)).toThrow("cycle");
});
