import { openExperienceStore } from "../../sources/personalRouter/experienceStore.js";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

import { AgentProviders, withAgentDatabase } from "@slopus/happy-agent-base";
import { HappyAgentApiError, HappyAgentClient } from "@slopus/happy-agent-client";
import type { SessionEvent } from "@slopus/happy-providers";
import { afterEach, expect, it, vi } from "vitest";

import {
    startHappyAgentRuntime,
    type HappyAgentRuntime,
} from "../../sources/runtime/startHappyAgentRuntime.js";
import { ScriptedProvider } from "../support/ScriptedProvider.js";

// This test deliberately substitutes inference; no real credential or network call is used.
vi.mock("../../sources/config/index.js", async (importOriginal) => {
    const actual = await importOriginal<typeof import("../../sources/config/index.js")>();
    const { ScriptedProvider: TestProvider } = await import("../support/ScriptedProvider.js");
    return { ...actual, isNativeSubscriptionProvider: (provider: unknown) => provider instanceof TestProvider || actual.isNativeSubscriptionProvider(provider as never) };
});

let runtime: HappyAgentRuntime | undefined;
let server: Server | undefined;
let root: string | undefined;

afterEach(async () => {
    server?.closeAllConnections();
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = undefined;
    await runtime?.close();
    runtime = undefined;
    if (root) await rm(root, { recursive: true, force: true });
    root = undefined;
});

const done: SessionEvent[] = [
    { type: "text_start" },
    { type: "text_delta", delta: "Done." },
    { type: "text_end" },
    { type: "done", state: "normal", tokens: { input: 1, output: 1 } },
];

const mode = {
    providerId: "gym",
    modelId: "gym/model",
    effort: "medium",
    serviceTier: null,
    permissionMode: "auto",
} as const;

it("rejects unverified automatic routes and runs an explicitly selected mock route", async () => {
    const provider = new ScriptedProvider([done]);
    const { client } = await start(provider);
    const agent = (await client.listBots()).bots.find((bot) => bot.isAdmin)!.agent;
    await expect(client.sendMessage(agent.id, { text: "자동 선택", mode })).rejects.toThrow();
    expect(provider.sessions.flatMap((session) => session.requests)).toHaveLength(0);
    const paidTier = { text: "유료 등급", mode: { ...mode, serviceTier: "priority" }, routing: "manual" as const };
    await expect(client.sendMessage(agent.id, paidTier)).rejects.toThrow();
    expect(provider.sessions.flatMap((session) => session.requests)).toHaveLength(0);
    const request = { text: "직접 선택", mode, routing: "manual" as const };
    await client.sendMessage(agent.id, request);
    await vi.waitFor(() => expect(provider.sessions.flatMap((session) => session.requests)).toHaveLength(1), { timeout: 20_000, interval: 20 });
});

it("keeps temporary mode across retries, omitted mode, and the normal client default", async () => {
    const provider = new ScriptedProvider([done, done, done]);
    const { client } = await start(provider);
    const agent = (await client.listBots()).bots.find((bot) => bot.isAdmin)!.agent;
    const ctx = withAgentDatabase(runtime!.ctx.named("test.memory-mode"), runtime!.database);
    const first = { id: "memorymodeone", text: "임시 대화", mode, routing: "manual" as const, memoryMode: "temporary" as const };
    await client.sendMessage(agent.id, first);
    expect((await runtime!.system.config(ctx, agent.id))?.metadata?.["personalMemoryMode"]).toBe("temporary");
    const retry = { ...first, memoryMode: "normal" as const };
    await client.sendMessage(agent.id, retry);
    expect((await runtime!.system.config(ctx, agent.id))?.metadata?.["personalMemoryMode"]).toBe("temporary");
    const unknown = { id: "memorymodetwo", text: "구분 없음", mode, routing: "manual" as const };
    await client.sendMessage(agent.id, unknown);
    expect((await runtime!.system.config(ctx, agent.id))?.metadata?.["personalMemoryMode"]).toBe("temporary");
    const normal = { id: "memorymodethree", text: "일반 대화", mode, routing: "manual" as const, memoryMode: "normal" as const };
    await client.sendMessage(agent.id, normal);
    expect((await runtime!.system.config(ctx, agent.id))?.metadata?.["personalMemoryMode"]).toBe("temporary");
});

async function start(provider: ScriptedProvider, claude?: ScriptedProvider, withHaiku = false) {
    root = await mkdtemp(join(tmpdir(), "user-environment-api-"));
    const providers = new AgentProviders();
    providers.add("gym", provider, "codex");
    if (claude) providers.add("claude", claude, "claude");
    let endpoint = "";
    runtime = await startHappyAgentRuntime({
        happyHome: join(root, ".happy"),
        inference: {
            providers,
            models: [
                {
                    id: claude ? "openai/gpt-6-luna" : "gym/model",
                    providerId: "gym",
                    name: "Gym",
                    defaultEffort: "medium",
                    effortLevels: ["medium"],
                },
                ...(claude ? [{ id: "anthropic/sonnet-5-5", providerId: "claude", name: "Claude", defaultEffort: "medium" as const, effortLevels: ["low", "medium", "high"] as ("low" | "medium" | "high")[] }] : []),
                ...(withHaiku ? [{ id: "anthropic/haiku-5-5", providerId: "claude", name: "Haiku", defaultEffort: "medium" as const, effortLevels: ["medium"] as ("low" | "medium" | "high")[] }] : []),
            ],
        },
        onPrepared: async (prepared) => {
            server = createServer((request, response) => {
                void prepared.api.handleRequest(prepared.context("test.http"), request, response);
            });
            await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
            const address = server.address();
            if (!address || typeof address === "string") throw new Error("Missing address.");
            endpoint = `http://127.0.0.1:${address.port}`;
        },
    });
    const token = runtime.api.token()!;
    const client = new HappyAgentClient({ endpoint, token });
    /** A report the client's types refuse, sent as raw JSON. */
    const reportRaw = async (body: unknown) => {
        const response = await fetch(`${endpoint}/v0/environment`, {
            method: "PUT",
            headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
            body: JSON.stringify(body),
        });
        return {
            status: response.status,
            body: (await response.json()) as Record<string, unknown>,
        };
    };
    return { client, reportRaw };
}

it("routes a mock GPT message and transfers context to Claude and back", async () => {
    const gpt = new ScriptedProvider([done, done]);
    const claude = new ScriptedProvider([done]);
    const { client } = await start(gpt, claude);
    const now = Date.now();
    vi.spyOn(runtime!.modules.providerUsage, "list").mockReturnValue(["gym", "claude"].map((id) => ({
        providerId: id, checkedAt: now, refreshedAt: now, error: null, refreshError: null, retryAt: null, refreshing: false, signIn: "signed_in" as const,
        usage: { providerId: id, vendor: id === "gym" ? "codex" as const : "claude" as const, capturedAt: now, planName: null, exhausted: false, credits: null, windows: { fiveHour: { usedPercent: 5, resetsAt: now + 60_000, startsAt: null, durationMs: null }, weekly: null, monthly: null } },
    })));
    const agent = (await client.listBots()).bots.find((bot) => bot.isAdmin)!.agent;
    const gptMode = { ...mode, modelId: "openai/gpt-6-luna" };
    const first = { text: "간단 요약 최초 지시", mode: gptMode, routing: "auto" as const };
    await client.sendMessage(agent.id, first);
    await vi.waitFor(() => expect(gpt.sessions.flatMap((s) => s.requests)).toHaveLength(1), { timeout: 20_000, interval: 20 });
    const next = { text: "Claude가 이어서 작업", mode: { ...gptMode, providerId: "claude", modelId: "anthropic/sonnet-5-5" }, routing: "manual" as const };
    await client.sendMessage(agent.id, next);
    await vi.waitFor(() => expect(claude.sessions.flatMap((s) => s.requests)).toHaveLength(1), { timeout: 20_000, interval: 20 });
    expect(JSON.stringify(claude.sessions.flatMap((s) => s.requests)[0]!.context.messages)).toContain("최초 지시");
    const back = { text: "GPT가 다시 이어서 작업", mode: gptMode, routing: "manual" as const };
    await client.sendMessage(agent.id, back);
    await vi.waitFor(() => expect(gpt.sessions.flatMap((s) => s.requests)).toHaveLength(2), { timeout: 20_000, interval: 20 });
    expect(JSON.stringify(gpt.sessions.flatMap((s) => s.requests)[1]!.context.messages)).toContain("Claude가 이어서 작업");
});

it("automatically selects the mock Claude route when the work needs a standard model", async () => {
    const gpt = new ScriptedProvider([]);
    const claude = new ScriptedProvider([done]);
    const { client } = await start(gpt, claude);
    const now = Date.now();
    vi.spyOn(runtime!.modules.providerUsage, "list").mockReturnValue(["gym", "claude"].map((id) => ({
        providerId: id, checkedAt: now, refreshedAt: now, error: null, refreshError: null, retryAt: null, refreshing: false, signIn: "signed_in" as const,
        usage: { providerId: id, vendor: id === "gym" ? "codex" as const : "claude" as const, capturedAt: now, planName: null, exhausted: false, credits: null, windows: { fiveHour: { usedPercent: 5, resetsAt: now + 60_000, startsAt: null, durationMs: null }, weekly: null, monthly: null } },
    })));
    const agent = (await client.listBots()).bots.find((bot) => bot.isAdmin)!.agent;
    const request = { text: "코드 개발 작업", mode: { ...mode, modelId: "openai/gpt-6-luna" }, routing: "auto" as const };
    const sent = await client.sendMessage(agent.id, request);
    expect(sent.message.mode).toMatchObject({ providerId: "claude", modelId: "anthropic/sonnet-5-5", effort: "medium" });
    await vi.waitFor(() => expect(claude.sessions.flatMap((s) => s.requests)).toHaveLength(1), { timeout: 20_000, interval: 20 });
    expect(gpt.sessions.flatMap((s) => s.requests)).toHaveLength(0);
});

it.runIf(process.platform !== "win32")("shares a real working folder and native file/program tools across GPT and Claude", async () => {
    const tool = (id: string, name: string, args: unknown): SessionEvent[] => [
        { type: "toolcall_start", callId: id, name },
        { type: "toolcall_end", callId: id, arguments: JSON.stringify(args) },
        { type: "done", state: "tool_call", tokens: { input: 1, output: 1 } },
    ];
    const script: SessionEvent[][] = [];
    const gpt = new ScriptedProvider(script);
    const claude = new ScriptedProvider([
        tool("claudeaccess", "get_shared_tool_access", {}),
        tool("clauderead", "Bash", { command: "cat shared-control.txt" }), done,
    ]);
    const { client } = await start(gpt, claude);
    const folder = join(root!, "shared-pc-work");
    await mkdir(folder);
    const project = (await client.registerProject({ path: folder })).project;
    const source = (await client.createAgent({ workspaceId: project.id, title: "Write" })).agent;
    const target = (await client.createAgent({ workspaceId: project.id, title: "Read" })).agent;
    script.push(tool("gptaccess", "get_shared_tool_access", {}),
        tool("gptwrite", "exec_command", { cmd: "printf 'shared-pc-marker' > shared-control.txt", workdir: folder }), done);
    const first = { text: "Write the shared local file using the existing program execution tools.", mode: { ...mode, modelId: "openai/gpt-6-luna", permissionMode: "full_access" as const }, routing: "manual" as const, memoryMode: "normal" as const };
    await client.sendMessage(source.id, first);
    await vi.waitFor(() => expect(gpt.sessions.flatMap((session) => session.requests)).toHaveLength(3), { timeout: 20000 });
    expect(await readFile(join(folder, "shared-control.txt"), "utf8")).toBe("shared-pc-marker");
    const next = { text: "Read the shared local file using the existing tools.", mode: { ...first.mode, providerId: "claude", modelId: "anthropic/sonnet-5-5" }, routing: "manual" as const, memoryMode: "normal" as const };
    await client.sendMessage(target.id, next);
    await vi.waitFor(() => expect(claude.sessions.flatMap((session) => session.requests)).toHaveLength(3), { timeout: 20000 });
    const context = JSON.stringify(claude.sessions.flatMap((session) => session.requests)[2]!.context.messages);
    expect(context).toContain("shared-pc-marker");
    expect(context).toContain(folder);
}, 40000);

it("refuses an unverified explicit feature before either automatic or manual inference", async () => {
    const gpt = new ScriptedProvider([]);
    const { client } = await start(gpt);
    const agent = (await client.listBots()).bots.find((bot) => bot.isAdmin)!.agent;
    for (const routing of ["auto", "manual"] as const) {
        const request = { text: "Use official Deep Research", mode, routing, requestedFeature: "deep_research" as const };
        await expect(client.sendMessage(agent.id, request)).rejects.toThrow("subscription-covered adapter is unverified");
    }
    expect(gpt.sessions.flatMap((session) => session.requests)).toHaveLength(0);
    expect(JSON.stringify(await client.getMessages(agent.id))).not.toContain("Use official Deep Research");
});

it("plans capability assignments in the real loop and blocks unavailable dependent steps", async () => {
    const plan = { steps: [
        { id: "ordinary", feature: "general_work", task: "간단 요약", dependsOn: [], continueCurrent: true },
        { id: "research", feature: "deep_research", task: "Use official Deep Research", dependsOn: [] },
        { id: "report", feature: "local_artifact", task: "Make a report from research", dependsOn: ["research"] },
    ] };
    const gpt = new ScriptedProvider([[
        { type: "toolcall_start", callId: "featureplan", name: "plan_ai_work" },
        { type: "toolcall_end", callId: "featureplan", arguments: JSON.stringify(plan) },
        { type: "done", state: "tool_call", tokens: { input: 1, output: 1 } },
    ], done]);
    const { client } = await start(gpt, new ScriptedProvider([]));
    const now = Date.now();
    vi.spyOn(runtime!.modules.providerUsage, "list").mockReturnValue([{
        providerId: "gym", checkedAt: now, refreshedAt: now, error: null, refreshError: null, retryAt: null, refreshing: false, signIn: "signed_in",
        usage: { providerId: "gym", vendor: "codex", capturedAt: now, planName: null, exhausted: false, credits: null, windows: { fiveHour: { usedPercent: 5, resetsAt: now + 60000, startsAt: null, durationMs: null }, weekly: null, monthly: null } },
    }]);
    const agent = (await client.listBots()).bots.find((bot) => bot.isAdmin)!.agent;
    const request = { text: "Plan the ordinary and research work, preserving unsupported steps.", mode: { ...mode, modelId: "openai/gpt-6-luna" }, routing: "manual" as const, memoryMode: "normal" as const };
    await client.sendMessage(agent.id, request);
    await vi.waitFor(() => expect(gpt.sessions.flatMap((session) => session.requests)).toHaveLength(2), { timeout: 20000 });
    const context = JSON.stringify(gpt.sessions.flatMap((session) => session.requests)[1]!.context.messages);
    expect(context).toContain("current_session");
    expect(context).toContain("unavailable");
    expect(context).toContain("blocked");
    expect(context).toContain("subscription-covered adapter is unverified");
}, 30000);

it("uses persisted evaluated experience in the actual automatic message route", async () => {
    const claude = new ScriptedProvider([done, done]);
    const { client } = await start(new ScriptedProvider([]), claude, true);
    const now = Date.now();
    vi.spyOn(runtime!.modules.providerUsage, "list").mockReturnValue([{
        providerId: "claude", checkedAt: now, refreshedAt: now, error: null, refreshError: null, retryAt: null, refreshing: false, signIn: "signed_in",
        usage: { providerId: "claude", vendor: "claude", capturedAt: now, planName: null, exhausted: false, credits: null, windows: { fiveHour: { usedPercent: 5, resetsAt: now + 60000, startsAt: null, durationMs: null }, weekly: null, monthly: null } },
    }]);
    const home = (await client.registerProject({ path: homedir() })).project;
    const first = (await client.createAgent({ workspaceId: home.id, title: "Before learning" })).agent;
    const request = { text: "간단 요약", mode: { ...mode, providerId: "claude", modelId: "anthropic/haiku-5-5" }, routing: "auto" as const, memoryMode: "normal" as const };
    expect((await client.sendMessage(first.id, request)).message.mode.modelId).toBe("anthropic/haiku-5-5");
    const store = await openExperienceStore(join(root!, ".happy", "personal-router-experience.db"));
    try {
        for (const model of ["anthropic/haiku-5-5", "anthropic/sonnet-5-5"]) for (let index = 0; index < 5; index++) await store.record({
            taskId: `${model}-${index}`, classification: { type: "conversation", difficulty: "simple" }, providerId: "claude", model, effort: "medium", tokens: model.includes("haiku") ? 1000 : 100,
            subscriptionUsage: null, durationMs: 10, reworkCount: 0, handoffCount: 0, recordedAt: Date.now(), verification: "passed", userRating: "unrated",
        });
    } finally { store.close(); }
    const second = (await client.createAgent({ workspaceId: home.id, title: "After learning" })).agent;
    expect((await client.sendMessage(second.id, request)).message.mode.modelId).toBe("anthropic/sonnet-5-5");
}, 30000);

it("imports uploaded ChatGPT history and exports task Markdown through real tools", async () => {
    const script: SessionEvent[][] = [];
    const gpt = new ScriptedProvider(script);
    const claude = new ScriptedProvider([done]);
    const { client } = await start(gpt, claude);
    const home = (await client.registerProject({ path: homedir() })).project;
    const source = (await client.createAgent({ workspaceId: home.id, title: "Import" })).agent;
    const target = (await client.createAgent({ workspaceId: home.id, title: "Recall" })).agent;
    const data = new TextEncoder().encode(JSON.stringify([{ id: "export-conversation", title: "Preferences", mapping: {
        n: { message: { id: "export-message", author: { role: "user" }, create_time: 1700000000, content: { parts: ["Concise reports with whale words"] } } },
    } }]));
    const uploaded = await client.uploadAttachment(source.id, { name: "conversations.json", contentType: "application/json", data });
    const tool = (id: string, name: string, args: unknown): SessionEvent[] => [
        { type: "toolcall_start", callId: id, name },
        { type: "toolcall_end", callId: id, arguments: JSON.stringify(args) },
        { type: "done", state: "tool_call", tokens: { input: 1, output: 1 } },
    ];
    script.push(tool("importone", "import_chatgpt_export", { attachmentId: uploaded.attachment.id, confirmNormalScope: true }),
        tool("importtwo", "import_chatgpt_export", { attachmentId: uploaded.attachment.id, confirmNormalScope: true }),
        tool("recordresult", "update_task_record", { results: "Import checked", remaining: "Review preferences", artifacts: ["conversations.json"] }),
        tool("exportrecord", "export_task_record", {}), done);
    const request = { text: "Import this confirmed normal ChatGPT export and make a Markdown handoff file.", mode: { ...mode, modelId: "openai/gpt-6-luna", permissionMode: "full_access" as const }, routing: "manual" as const, memoryMode: "normal" as const };
    await client.sendMessage(source.id, request);
    await vi.waitFor(() => expect(gpt.sessions.flatMap((session) => session.requests)).toHaveLength(5), { timeout: 20000 });
    const ctx = withAgentDatabase(runtime!.ctx.named("test.import-export"), runtime!.database);
    await vi.waitFor(async () => {
        const snapshot = await runtime!.modules.history.message(ctx, source.id, "personal-task-handoff");
        expect(JSON.stringify(snapshot)).toContain("Import checked");
        expect(JSON.stringify(await client.getMessages(source.id))).toContain("TASK_HANDOFF.md");
    }, { timeout: 20000 });
    const context = JSON.stringify(gpt.sessions.flatMap((session) => session.requests)[2]!.context.messages);
    expect(context).toContain("Skipped 1 existing messages");
    const recall = { text: "Concise report preferences", mode: { ...mode, providerId: "claude", modelId: "anthropic/sonnet-5-5" }, routing: "manual" as const, memoryMode: "normal" as const };
    await client.sendMessage(target.id, recall);
    await vi.waitFor(() => expect(claude.sessions.flatMap((session) => session.requests)).toHaveLength(1), { timeout: 20000 });
    expect(JSON.stringify(claude.sessions.flatMap((session) => session.requests)[0]!.context.messages)).toContain("whale words");
}, 40000);

it("shares general GPT history with a new Claude project chat", async () => {
    const gpt = new ScriptedProvider([done]);
    const claude = new ScriptedProvider([done]);
    const { client } = await start(gpt, claude);
    const home = (await client.registerProject({ path: homedir() })).project;
    const folder = join(root!, "recall-project");
    await mkdir(folder);
    const project = (await client.registerProject({ path: folder })).project;
    const source = (await client.createAgent({ workspaceId: home.id, title: "GPT" })).agent;
    const target = (await client.createAgent({ workspaceId: project.id, title: "Claude" })).agent;
    const sourceRequest = { text: "고래문장 보고서 선호", mode: { ...mode, modelId: "openai/gpt-6-luna" }, routing: "manual" as const, memoryMode: "normal" as const };
    await client.sendMessage(source.id, sourceRequest);
    await vi.waitFor(() => expect(gpt.sessions.flatMap((s) => s.requests)).toHaveLength(1), { timeout: 20_000 });
    const targetRequest = { text: "고래문장 보고서 알려줘", mode: { ...mode, providerId: "claude", modelId: "anthropic/sonnet-5-5" }, routing: "manual" as const, memoryMode: "normal" as const };
    await client.sendMessage(target.id, targetRequest);
    await vi.waitFor(() => expect(claude.sessions.flatMap((s) => s.requests)).toHaveLength(1), { timeout: 20_000 });
    expect(JSON.stringify(claude.sessions.flatMap((s) => s.requests)[0]!.context.messages)).toContain("고래문장 보고서 선호");
}, 30_000);

it("recalls a seven-day-old normal GPT message in a new Claude chat without temporary or other-project messages", async () => {
    const gpt = new ScriptedProvider([done, done, done, done]);
    const claude = new ScriptedProvider([done, done, done]);
    const { client } = await start(gpt, claude);
    const folder = join(root!, "memory-project");
    const otherFolder = join(root!, "other-project");
    await mkdir(folder); await mkdir(otherFolder);
    const project = (await client.registerProject({ path: folder })).project;
    const other = (await client.registerProject({ path: otherFolder })).project;
    const source = (await client.createAgent({ workspaceId: project.id, title: "GPT" })).agent;
    const tempSource = (await client.createAgent({ workspaceId: project.id, title: "Temporary source" })).agent;
    const unknownSourceAgent = (await client.createAgent({ workspaceId: project.id, title: "Unknown source" })).agent;
    const isolated = (await client.createAgent({ workspaceId: other.id, title: "Other" })).agent;
    const target = (await client.createAgent({ workspaceId: project.id, title: "Claude" })).agent;
    const tempTarget = (await client.createAgent({ workspaceId: project.id, title: "Temporary" })).agent;
    const unknownTarget = (await client.createAgent({ workspaceId: project.id, title: "Unknown" })).agent;
    const gptMode = { ...mode, modelId: "openai/gpt-6-luna" };
    const recordedAt = Date.now() - 7 * 86_400_000;
    const clock = vi.spyOn(Date, "now").mockReturnValue(recordedAt);
    try {
        const normal = { id: "pastmemoryone", text: "보고서 규칙: 고래문장으로 작성해", mode: gptMode, routing: "manual" as const, memoryMode: "normal" as const };
        await client.sendMessage(source.id, normal);
        await vi.waitFor(() => expect(gpt.sessions.flatMap((s) => s.requests)).toHaveLength(1), { timeout: 20_000, interval: 20 });
        await client.sendMessage(source.id, normal);
        expect(gpt.sessions.flatMap((s) => s.requests)).toHaveLength(1);
        const switchToTemp = { ...normal, id: "cannotmaketemp", memoryMode: "temporary" as const };
        await expect(client.sendMessage(source.id, switchToTemp)).rejects.toThrow();
    } finally { clock.mockRestore(); }
    const temp = { text: "보고서 규칙: 임시비밀단어", mode: gptMode, routing: "manual" as const, memoryMode: "temporary" as const };
    await client.sendMessage(tempSource.id, temp);
    const unknownSource = { text: "보고서 규칙: 미확인비밀", mode: gptMode, routing: "manual" as const };
    await client.sendMessage(unknownSourceAgent.id, unknownSource);
    const outsider = { text: "보고서 규칙: 다른프로젝트비밀", mode: gptMode, routing: "manual" as const, memoryMode: "normal" as const };
    await client.sendMessage(isolated.id, outsider);
    await vi.waitFor(async () => {
        expect(JSON.stringify(await client.getMessages(tempSource.id))).toContain("임시비밀단어");
        expect(JSON.stringify(await client.getMessages(unknownSourceAgent.id))).toContain("미확인비밀");
        expect(JSON.stringify(await client.getMessages(isolated.id))).toContain("다른프로젝트비밀");
    }, { timeout: 20_000, interval: 20 });
    const request = { text: "보고서 규칙 다시 알려줘", mode: { ...gptMode, providerId: "claude", modelId: "anthropic/sonnet-5-5" }, routing: "manual" as const, memoryMode: "normal" as const };
    await client.sendMessage(target.id, request);
    await vi.waitFor(() => expect(claude.sessions.flatMap((s) => s.requests)).toHaveLength(1), { timeout: 20_000, interval: 20 });
    const context = JSON.stringify(claude.sessions.flatMap((s) => s.requests)[0]!.context.messages);
    expect(context).toContain("고래문장");
    expect(context).toContain(new Date(recordedAt).toISOString().slice(0, 10));
    expect(context).not.toContain("임시비밀단어");
    expect(context).not.toContain("미확인비밀");
    expect(context).not.toContain("다른프로젝트비밀");
    const temporaryRequest = { ...request, memoryMode: "temporary" as const };
    await client.sendMessage(tempTarget.id, temporaryRequest);
    const unknownRequest = { text: request.text, mode: request.mode, routing: "manual" as const };
    await client.sendMessage(unknownTarget.id, unknownRequest);
    await vi.waitFor(() => expect(claude.sessions.flatMap((s) => s.requests)).toHaveLength(3), { timeout: 20_000, interval: 20 });
    for (const req of claude.sessions.flatMap((s) => s.requests).slice(1)) {
        expect(JSON.stringify(req.context.messages)).not.toContain("고래문장");
    }
}, 30_000);

it("lets a mock Claude request the existing image tool and receive its mock result", async () => {
    const claude = new ScriptedProvider([
        [
            { type: "toolcall_start", callId: "mockimage", name: "codex_imagegen" },
            { type: "toolcall_end", callId: "mockimage", arguments: JSON.stringify({ prompt: "Create a game character asset" }) },
            { type: "done", state: "tool_call", tokens: { input: 1, output: 1 } },
        ],
        done,
    ]);
    const { client } = await start(new ScriptedProvider([]), claude);
    vi.spyOn(runtime!.modules.imageGeneration, "accountCount", "get").mockReturnValue(1);
    const generate = vi.spyOn(runtime!.modules.imageGeneration, "generate").mockResolvedValue({
        bytes: 8, media_type: "image/png", path: "/mock/hero.png", image_base64: "iVBORw0KGgo=",
    });
    const agent = (await client.listBots()).bots.find((bot) => bot.isAdmin)!.agent;
    const request = { text: "게임 캐릭터를 만들어 줘", mode: { ...mode, providerId: "claude", modelId: "anthropic/sonnet-5-5", permissionMode: "full_access" as const }, routing: "manual" as const };
    await client.sendMessage(agent.id, request);
    await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(1), { timeout: 20_000, interval: 20 });
    await vi.waitFor(() => expect(claude.sessions.flatMap((s) => s.requests)).toHaveLength(2), { timeout: 20_000, interval: 20 });
    expect(JSON.stringify(claude.sessions.flatMap((s) => s.requests)[1]!.context.messages)).toContain("/mock/hero.png");
});

it("stores each device's report, announces it, and tells the agent through a send", async () => {
    const provider = new ScriptedProvider([done, done]);
    const { client } = await start(provider);
    const health = await client.getHealth();
    expect(health.capabilities).toMatchObject({ userEnvironment: true });

    const cursor = (await client.getEvents()).latestCursor;
    const reported = await client.reportEnvironment({
        mutationId: "report-1",
        deviceId: "laptop",
        deviceKind: "desktop",
        timeZone: "europe/berlin",
        utcOffsetMinutes: 60,
        languages: ["de-de", "en-US"],
        hourCycle: "h23",
    });
    const environment = {
        deviceId: "laptop",
        deviceKind: "desktop",
        timeZone: "Europe/Berlin",
        languages: ["de-DE", "en-US"],
        hourCycle: "h23",
        updatedAt: expect.any(Number),
        reportedAt: expect.any(Number),
    };
    expect(reported).toEqual({ environment });
    expect(reported.environment).not.toHaveProperty("utcOffsetMinutes");

    // Another device keeps its own record; a report leaving fields out keeps what is stored.
    const phone = await client.reportEnvironment({
        deviceId: "phone",
        timeZone: "America/New_York",
    });
    expect(phone).toEqual({
        environment: {
            deviceId: "phone",
            timeZone: "America/New_York",
            updatedAt: expect.any(Number),
            reportedAt: expect.any(Number),
        },
    });

    const events = (await client.getEvents({ after: cursor })).events.filter(
        (event) => event.type === "user_environment.updated",
    );
    expect(events.map((event) => event.payload)).toEqual([
        { environment: reported.environment, mutationId: "report-1" },
        { environment: phone.environment },
    ]);

    const agent = (await client.listBots()).bots.find((bot) => bot.isAdmin)!.agent;
    const userRequest = {
        text: "What time is it for me?",
        mode,
        deviceId: "laptop",
        routing: "manual" as const,
    };
    const sent = await client.sendMessage(agent.id, userRequest);
    // The device stays internal: it is not public message metadata.
    expect(JSON.stringify(sent)).not.toContain("laptop");
    await vi.waitFor(() => expect(provider.sessions.flatMap((s) => s.requests)).toHaveLength(1), {
        timeout: 20_000,
        interval: 20,
    });
    const notices = provider.sessions
        .flatMap((session) => session.requests)[0]!
        .context.messages.flatMap((message) =>
            message.role === "system"
                ? message.content.flatMap((block) =>
                      block.type === "text" && block.text.startsWith("User environment")
                          ? [block.text]
                          : [],
                  )
                : [],
        );
    expect(notices).toEqual([
        expect.stringMatching(
            /^User environment \(computer\): time zone Europe\/Berlin \(UTC\+[12]\), language de-DE, 24-hour clock\. /,
        ),
    ]);
}, 180_000);

it("refuses a malformed report or send and stores nothing", async () => {
    const { client, reportRaw } = await start(new ScriptedProvider([]));
    const before = (await client.getEvents()).latestCursor;
    for (const body of [
        { timeZone: "Europe/Berlin" },
        { deviceId: "my laptop" },
        { deviceId: "laptop", timeZone: null },
        { deviceId: "laptop", country: "DE" },
        { deviceId: "laptop", timeZone: "Mars/Olympus" },
        { deviceId: "laptop", languages: ["??"] },
        { deviceId: "laptop", firstDayOfWeek: 8 },
        { deviceId: "laptop", calendar: "gregorian" },
    ]) {
        const refused = await reportRaw(body);
        expect(refused, JSON.stringify(body)).toMatchObject({
            status: 400,
            body: { code: "invalid_request" },
        });
    }
    const agent = (await client.listBots()).bots.find((bot) => bot.isAdmin)!.agent;
    const refused = await client
        .sendMessage(agent.id, { text: "Hello", mode, deviceId: "not a device" })
        .catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(HappyAgentApiError);
    expect(refused).toMatchObject({ status: 400, code: "invalid_request" });
    const page = await client.getEvents({ after: before });
    expect(page.events.filter((event) => event.type === "user_environment.updated")).toEqual([]);
    expect(page.events.filter((event) => event.type === "message.created")).toEqual([]);
}, 180_000);
