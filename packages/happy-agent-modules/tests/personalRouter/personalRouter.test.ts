import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ProviderUsageEntry } from "../../sources/providerUsage/index.js";
import { captureUsage, chooseRoute, classifyTask, ExperienceLog, openExperienceStore, type Experience, type RouterRequest } from "../../sources/personalRouter/index.js";

const now = 1_000_000;
const candidates: RouterRequest["candidates"] = [
    { providerId: "gpt", vendor: "codex", model: "small", capability: "simple", highestTier: false, billing: "verified_subscription", efforts: ["low", "medium", "high"] },
    { providerId: "claude", vendor: "claude", model: "small", capability: "simple", highestTier: false, billing: "verified_subscription", efforts: ["low", "medium", "high"] },
    { providerId: "gpt", vendor: "codex", model: "top", capability: "complex", highestTier: true, billing: "verified_subscription", efforts: ["high"] },
];
function entry(id: "gpt" | "claude", used: number): ProviderUsageEntry {
    return { providerId: id, checkedAt: now, refreshedAt: now, error: null, refreshError: null, retryAt: null, refreshing: false, signIn: "signed_in", usage: { providerId: id, vendor: id === "gpt" ? "codex" : "claude", capturedAt: now, planName: null, exhausted: false, windows: { fiveHour: { usedPercent: used, resetsAt: now + 1000, startsAt: null, durationMs: null }, weekly: null, monthly: null }, credits: { available: false, unlimited: false, remainingCents: null, usedPercent: null } } };
}
const request: RouterRequest = { task: "간단 요약", mode: "auto", candidates, now, maxUsageAgeMs: 5000 };

describe("personal router advisory decisions", () => {
    it("uses the default tier without comparing different providers' quota as equivalent", () => {
        expect(chooseRoute(request, [entry("gpt", 20), entry("claude", 80)])).toMatchObject({ status: "selected", providerId: "claude", model: "small", effort: "low" });
    });
    it("keeps the existing eligible session", () => {
        expect(chooseRoute({ ...request, session: { providerId: "gpt", model: "small", effort: "low", sameTask: true } }, [entry("gpt", 80), entry("claude", 20)])).toMatchObject({ status: "selected", providerId: "gpt" });
    });
    it("rejects highest tier automatically but accepts explicit manual selection", () => {
        expect(chooseRoute({ ...request, task: "복잡한 보안 아키텍처" }, [entry("gpt", 10)])).toMatchObject({ status: "unavailable" });
        expect(chooseRoute({ ...request, mode: "manual", manual: { providerId: "gpt", model: "top", effort: "high" } }, [entry("gpt", 10)])).toMatchObject({ status: "selected", model: "top" });
    });
    it("fails closed for paid, unknown, missing, stale, and exhausted routes", () => {
        for (const billing of ["paid", "unknown"] as const) {
            expect(chooseRoute({ ...request, candidates: [{ ...candidates[0]!, billing }] }, [entry("gpt", 10)]).status).toBe("unavailable");
        }
        expect(chooseRoute(request, []).status).toBe("unavailable");
        expect(chooseRoute({ ...request, now: now + 6000 }, [entry("gpt", 10)]).status).toBe("unavailable");
        expect(chooseRoute(request, [entry("gpt", 100)]).status).toBe("unavailable");
        expect(chooseRoute({ ...request, mode: "manual", manual: { providerId: "gpt", model: "small", effort: "low" }, candidates: [{ ...candidates[0]!, billing: "paid" }] }, [entry("gpt", 10)]).status).toBe("unavailable");
        const unknown = entry("gpt", 10);
        unknown.usage!.credits = null;
        expect(chooseRoute(request, [unknown]).status).toBe("selected");
        const overage = entry("gpt", 10);
        overage.usage!.credits!.available = true;
        expect(chooseRoute(request, [overage]).status).toBe("selected");
    });
    it("does not let an unsuitable effort mask another candidate", () => {
        const opts: RouterRequest["candidates"] = [
            { ...candidates[0]!, capability: "standard", efforts: ["low"] },
            { ...candidates[1]!, capability: "standard", efforts: ["medium"] },
        ];
        expect(chooseRoute({ ...request, task: "작업", candidates: opts }, [entry("gpt", 5), entry("claude", 30)])).toMatchObject({ status: "selected", providerId: "claude", effort: "medium" });
    });
    it("accounts for file size and structured media when assigning task difficulty", () => {
        const rows: RouterRequest["candidates"] = [
            candidates[0]!, { ...candidates[0]!, model: "standard", capability: "standard" },
            { ...candidates[0]!, model: "complex", capability: "complex" },
        ];
        const usage = [entry("gpt", 5)];
        expect(chooseRoute({ ...request, candidates: rows, attachments: [{ name: "a.txt", mimeType: "text/plain", size: 50 }] }, usage)).toMatchObject({ model: "standard", classification: { difficulty: "standard" } });
        expect(chooseRoute({ ...request, candidates: rows, attachments: [{ name: "a.zip", mimeType: "application/zip", size: 10 }] }, usage)).toMatchObject({ model: "complex", classification: { difficulty: "complex" } });
    });
});

describe("experience-based routing", () => {
    const routes: RouterRequest["candidates"] = [candidates[0]!, { ...candidates[0]!, model: "middle", capability: "standard" }];
    const req = { ...request, candidates: routes };
    const record = (id: number, model: string, passed: boolean): Experience => ({ taskId: `${model}-${id}`, classification: classifyTask(req.task), providerId: "gpt", model, effort: "low", tokens: model === "small" ? 400 : 200, subscriptionUsage: { value: 1, unit: "provider-specific" }, durationMs: 100, reworkCount: model === "small" ? 2 : 0, handoffCount: 0, recordedAt: now, verification: passed ? "passed" : "failed", userRating: "unrated" });
    it("classifies the requested task categories without inference", () => {
        expect(["안녕", "검색해줘", "반복 자동화", "파일 정리", "코드 수정", "복합 분석"].map((s) => classifyTask(s).type)).toEqual(["conversation", "search", "automation", "files", "coding", "analysis"]);
    });
    it("uses sufficiently supported experience to avoid expensive rework", () => {
        const history = [...Array.from({ length: 5 }, (_, i) => record(i, "small", i === 0)), ...Array.from({ length: 5 }, (_, i) => record(i, "middle", true))];
        expect(chooseRoute(req, [entry("gpt", 10)], history)).toMatchObject({ status: "selected", model: "middle", reasons: [expect.stringContaining("20% lower")] });
    });
    it("does not infer success from completion, sparse or duplicated evidence", () => {
        const weak = [...Array.from({ length: 5 }, (_, i) => record(i, "small", false)), ...Array.from({ length: 2 }, (_, i) => record(i, "middle", true))];
        expect(chooseRoute(req, [entry("gpt", 10)], weak)).toMatchObject({ model: "small" });
        const noEvaluation = Array.from({ length: 5 }, (_, i) => ({ ...record(i, "middle", true), verification: "not_run" as const }));
        expect(chooseRoute(req, [entry("gpt", 10)], [...weak, ...noEvaluation]).status).toBe("selected");
        expect(chooseRoute(req, [entry("gpt", 10)], [...weak, ...noEvaluation])).toMatchObject({ model: "small" });
        const repeated = [...weak.slice(0, 5), ...Array(5).fill(record(1, "middle", true))];
        expect(chooseRoute(req, [entry("gpt", 10)], repeated)).toMatchObject({ model: "small" });
    });
    it("records independent validation and feedback, rejects invalid input and copies data", () => {
        const log = new ExperienceLog();
        const item = { ...record(1, "middle", true), userRating: "negative" as const };
        log.record(item);
        expect(log.list()[0]).toMatchObject({ verification: "passed", userRating: "negative", reworkCount: 0, handoffCount: 0 });
        expect(() => log.record({ ...item, tokens: -1 })).toThrow();
    });
    it("applies configurable evidence and excludes old and unmeasured handoffs", () => {
        const history = [...Array.from({ length: 3 }, (_, i) => record(i, "small", false)), ...Array.from({ length: 3 }, (_, i) => record(i, "middle", true))];
        const configured = { ...req, experiencePolicy: { minSamples: 3, minImprovement: 0.2, maxAgeMs: 5000 } };
        expect(chooseRoute(configured, [entry("gpt", 10)], history)).toMatchObject({ model: "middle" });
        expect(chooseRoute(configured, [entry("gpt", 10)], history.map((r) => ({ ...r, recordedAt: now - 6000 })))).toMatchObject({ model: "small" });
        expect(chooseRoute(configured, [entry("gpt", 10)], history.map((r) => ({ ...r, handoffCount: 1 })))).toMatchObject({ model: "small" });
    });
    it("persists, deduplicates, backs up, resets and restores across reopening", async () => {
        const dir = await mkdtemp(join(tmpdir(), "router-test-"));
        const path = join(dir, "experience.db");
        try {
            const first = await openExperienceStore(path);
            await first.record(record(1, "small", true));
            await first.record({ ...record(1, "small", true), tokens: 99 });
            first.close();
            const second = await openExperienceStore(path);
            expect(await second.listRecent(0)).toHaveLength(1);
            const backup = await second.backup();
            expect(backup[0]?.tokens).toBe(99);
            await second.reset();
            expect(await second.listRecent(0)).toHaveLength(0);
            await second.restore(backup);
            expect(await second.listRecent(0)).toEqual(backup);
            second.close();
        } finally { await rm(dir, { recursive: true, force: true }); }
    });
    it("captures existing run totals once per run and preserves unknown outcomes", () => {
        const run = { agentId: "agent", runId: "run", costUsd: null, usage: { gpt: { small: { input: 60, output: 40, cacheRead: 20, cacheWrite: 0 } } } };
        expect(captureUsage({ ...record(1, "small", true), verification: "not_run" }, [run, run])).toMatchObject({ tokens: 100, verification: "not_run" });
        expect(captureUsage(record(2, "middle", true), [run]).tokens).toBeNull();
    });
});
