import { expect, it } from "vitest";
import { PersonalTaskRecordModule } from "../../sources/personalRouter/PersonalTaskRecordModule.js";
import { USER_MESSAGE_ORIGIN_METADATA } from "../../sources/impl/messageOrigin.js";
it("persists execution Markdown and supplies it after a provider handoff", async () => {
    let stored: unknown;
    let delivered: unknown;
    const hooks = new PersonalTaskRecordModule({ enabled: false } as never, {} as never).beforeStart();
    const scope = { historyKV: { read: async () => delivered, write: async (_ctx: unknown, _key: string, value: unknown) => { delivered = value; } }, agent: { id: "task", provider: "gpt", model: "model" }, kv: { read: async () => stored, write: async (_ctx: unknown, _key: string, value: unknown) => { stored = value; } } };
    const accepted = { message: { role: "user", content: [{ type: "text", text: "Build reports" }] }, metadata: { ...USER_MESSAGE_ORIGIN_METADATA, personalMemoryMode: "normal" } };
    await hooks.messageAcceptedTransact!({} as never, scope as never, accepted as never);
    await hooks.afterInferenceTransact!({} as never, scope as never, { state: "tool_call" } as never);
    expect(JSON.stringify(stored)).toContain("Executing tools");
    scope.agent.provider = "claude";
    await hooks.messageAcceptedTransact!({} as never, scope as never, { ...accepted, message: { ...accepted.message, content: [{ type: "text", text: "Continue reports" }] } } as never);
    const notice = await hooks.systemNotificationsTransact!({} as never, scope as never, { type: "message", accepted } as never);
    expect(JSON.stringify(notice)).toContain("Build reports");
    expect(JSON.stringify(notice)).toContain("Continue reports");
    expect(JSON.stringify(notice)).toContain("# Task record");
    expect(await hooks.systemNotificationsTransact!({} as never, scope as never, { type: "message", accepted } as never)).toBeUndefined();
    await hooks.afterInferenceTransact!({} as never, scope as never, { state: "normal" } as never);
    expect(await hooks.systemNotificationsTransact!({} as never, scope as never, { type: "message", accepted } as never)).toBeUndefined();
});

it("creates a real export only on demand and reuses an unchanged attachment", async () => {
    const values = new Map<string, unknown>();
    let created = 0;
    let exported = "";
    const attachments = {
        upload: async (_ctx: unknown, _agent: string, _owner: null, _info: unknown, body: AsyncIterable<Uint8Array>) => {
            created++;
            for await (const bytes of body) exported += new TextDecoder().decode(bytes);
            return { id: "md-hash", name: "TASK_HANDOFF.md" };
        },
        send: async () => [], content: async () => ({ name: "TASK_HANDOFF.md" }),
    };
    const hooks = new PersonalTaskRecordModule({ enabled: false } as never, {} as never, attachments as never).beforeStart();
    const scope = { agent: { id: "task", provider: "gpt", model: "model" }, kv: {
        read: async (_ctx: unknown, key: string) => values.get(key),
        write: async (_ctx: unknown, key: string, value: unknown) => { values.set(key, value); },
    } };
    await hooks.messageAcceptedTransact!({} as never, scope as never, { message: { role: "user", content: [{ type: "text", text: "Build reports" }] }, metadata: { ...USER_MESSAGE_ORIGIN_METADATA, personalMemoryMode: "normal" } } as never);
    expect(created).toBe(0);
    const tools = await hooks.tools!({} as never, scope as never);
    const first = await tools[1]!.execute({} as never, {}, {} as never);
    expect(await tools[1]!.execute({} as never, {}, {} as never)).toEqual(first);
    expect(created).toBe(1);
    expect(exported).toContain("# Task record");
    expect(exported).toContain("Build reports");
});
