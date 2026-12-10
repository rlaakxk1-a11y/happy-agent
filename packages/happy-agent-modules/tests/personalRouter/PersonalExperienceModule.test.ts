import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { PersonalExperienceModule } from "../../sources/personalRouter/PersonalExperienceModule.js";
import { chooseRoute, type RouterRequest } from "../../sources/personalRouter/personalRouter.js";
import { USER_MESSAGE_ORIGIN_METADATA } from "../../sources/impl/messageOrigin.js";
import type { ProviderUsageEntry } from "../../sources/providerUsage/index.js";
it("captures real inference usage and feedback durably and changes the next fresh routing decision", async () => {
    const root = await mkdtemp(join(tmpdir(), "experience-runtime-"));
    let executor: (ctx: unknown, call: { arguments: unknown }) => Promise<unknown>;
    const queue: unknown[] = [];
    const durable = { register: (definition: { executor: typeof executor }) => { executor = definition.executor; }, invoke: async (_ctx: unknown, input: { arguments: unknown }) => { queue.push(input.arguments); } };
    const module = new PersonalExperienceModule({ configuration: { paths: { happyHome: root } } } as never, durable as never, { enabled: false } as never);
    const hooks = module.beforeStart();
    const kv = new Map<string, unknown>();
    let run = new Map<string, unknown>();
    const scope = { agent: { provider: "gpt", model: "a", effort: "medium" }, kv: { read: async (_ctx: unknown, key: string) => kv.get(key), write: async (_ctx: unknown, key: string, value: unknown) => { kv.set(key, value); } }, runKV: { read: async (_ctx: unknown, key: string) => run.get(key), write: async (_ctx: unknown, key: string, value: unknown) => { run.set(key, value); } } };
    const message = (feedback?: string) => ({ message: { role: "user", content: [{ type: "text", text: "implement reports" }] }, metadata: { ...USER_MESSAGE_ORIGIN_METADATA, personalMemoryMode: "normal", ...(feedback ? { taskFeedback: feedback } : {}) } });
    try {
        for (const model of ["a", "b"]) for (let i = 0; i < 5; i++) {
            run = new Map();
            scope.agent.model = model;
            await hooks.messageAcceptedTransact!({} as never, scope as never, message() as never);
            await hooks.afterInferenceTransact!({} as never, scope as never, { loopId: `${model}-${i}`, state: "normal", tokens: { input: model === "a" ? 1000 : 100, output: 10 } } as never);
            await hooks.messageAcceptedTransact!({} as never, scope as never, message("positive") as never);
        }
        for (const record of queue) await executor!({}, { arguments: record });
        const evidence = await module.routingEvidence();
        expect(evidence.records).toHaveLength(10);
        expect(evidence.records.every((record) => record.userRating === "positive" && record.verification === "not_run")).toBe(true);
        const now = Date.now();
        const candidates: RouterRequest["candidates"] = ["a", "b"].map((model) => ({ providerId: "gpt", vendor: "codex", model, capability: "standard", highestTier: false, billing: "verified_subscription", efforts: ["medium"] }));
        const usage = [{ providerId: "gpt", signIn: "signed_in", refreshError: null, usage: { vendor: "codex", capturedAt: now, exhausted: false, windows: { fiveHour: { usedPercent: 1, resetsAt: now + 60000 } } } }] as unknown as ProviderUsageEntry[];
        const request: RouterRequest = { task: "implement reports", mode: "auto", candidates, now, maxUsageAgeMs: 1000, experiencePolicy: evidence.policy };
        expect(chooseRoute(request, usage)).toMatchObject({ model: "a" });
        expect(chooseRoute(request, usage, evidence.records)).toMatchObject({ model: "b" });
        queue.length = 0;
        run = new Map();
        await hooks.messageAcceptedTransact!({} as never, scope as never, message() as never);
        await hooks.afterInferenceTransact!({} as never, scope as never, { loopId: "failed-loop", state: "error" } as never);
        run = new Map();
        await hooks.messageAcceptedTransact!({} as never, scope as never, message("revision") as never);
        await hooks.afterInferenceTransact!({} as never, scope as never, { loopId: "revision-loop", state: "normal", tokens: { input: 10, output: 1 } } as never);
        for (const record of queue) await executor!({}, { arguments: record });
        const revised = (await module.routingEvidence()).records.find((record) => record.taskId === "failed-loop");
        expect(revised).toMatchObject({ tokens: null, reworkCount: 1, verification: "not_run", userRating: "unrated" });
    } finally { await module.close(); await rm(root, { recursive: true, force: true }); }
});
