import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { autoModelAllowed, recommendRecovery, renderHandoff, openExperienceStore, type ModelPolicyInput } from "../../sources/personalRouter/index.js";

const base: ModelPolicyInput = { vendor: "codex", model: "openai/gpt-6-luna", effort: "medium", supportedEfforts: ["medium", "high"], modelAvailable: true, subscriptionVerified: true };
describe("personal router integration policies", () => {
    it("blocks unavailable, unverified and highest-tier automatic choices", () => {
        expect(autoModelAllowed(base)).toBe(true);
        expect(autoModelAllowed({ ...base, subscriptionVerified: false })).toBe(false);
        expect(autoModelAllowed({ ...base, modelAvailable: false })).toBe(false);
        expect(autoModelAllowed({ ...base, model: "openai/gpt-6-astra" })).toBe(false);
        expect(autoModelAllowed({ ...base, vendor: "claude", model: "anthropic/opus-5-5" })).toBe(false);
        expect(autoModelAllowed({ ...base, model: "openai/gpt-6.1-sol", effort: "high" })).toBe(false);
        expect(autoModelAllowed({ ...base, model: "openai/gpt-6.1-sol", effort: "high", exceptionEscalation: true })).toBe(true);
    });
    it("shares a bounded retry budget and does not escalate environmental failures", () => {
        expect(recommendRecovery({ failure: "system", retriesUsed: 0, maxRetries: 2 })).toBe("wait");
        expect(recommendRecovery({ failure: "capability", retriesUsed: 1, maxRetries: 2 })).toBe("escalate");
        expect(recommendRecovery({ failure: "capability", retriesUsed: 2, maxRetries: 2 })).toBe("stop");
        expect(() => recommendRecovery({ failure: "system", retriesUsed: 0, maxRetries: 3 })).toThrow();
    });
    it("renders bounded task-specific handoff and rejects unsafe task identifiers", () => {
        const data = { taskId: "task_1", objective: "goal", instructions: "constraints", completed: "done", remaining: "next", files: ["src/a.ts"], failures: "none", skills: [], validation: "test", reason: "quota" };
        expect(renderHandoff(data)).toContain("constraints");
        expect(renderHandoff(data)).toContain("src/a.ts");
        expect(() => renderHandoff({ ...data, taskId: "../other" })).toThrow();
    });
    it("persists settings across store reopening and rejects invalid settings", async () => {
        const dir = await mkdtemp(join(tmpdir(), "router-settings-"));
        try {
            const path = join(dir, "db.sqlite");
            const first = await openExperienceStore(path);
            expect((await first.getSettings()).minSamples).toBe(5);
            await first.setSettings({ minSamples: 8, minImprovement: 0.3, maxAgeMs: 9000 });
            await expect(first.setSettings({ minSamples: 1, minImprovement: 0.2, maxAgeMs: 1 })).rejects.toThrow();
            first.close();
            const second = await openExperienceStore(path);
            expect(await second.getSettings()).toEqual({ minSamples: 8, minImprovement: 0.3, maxAgeMs: 9000 });
            const bundle = await second.backupBundle();
            await second.setSettings({ minSamples: 5, minImprovement: 0.2, maxAgeMs: 100 });
            await second.restoreBundle(bundle);
            expect(await second.getSettings()).toEqual(bundle.settings);
            second.close();
        } finally { await rm(dir, { recursive: true, force: true }); }
    });
});
