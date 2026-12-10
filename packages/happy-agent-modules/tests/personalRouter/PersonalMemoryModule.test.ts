import { describe, expect, it, vi } from "vitest";
import { PersonalMemoryModule } from "../../sources/personalRouter/PersonalMemoryModule.js";
import { USER_MESSAGE_ORIGIN_METADATA } from "../../sources/impl/messageOrigin.js";

describe("personal memory authorization boundary", () => {
    it("retrieves only shared outside-project records and prioritizes explicit memories", async () => {
        const projects = {
            projectForAgent: vi.fn().mockResolvedValue({ id: "current", kind: "regular" }),
            listAgents: vi.fn(async (_ctx, id) => id === "current" ? [{ agentId: "current-chat" }, { agentId: "project-chat" }] : [{ agentId: `${id}-chat` }]),
            listCatalogPage: vi.fn().mockResolvedValue({ projects: [{ id: "home", kind: "home" }, { id: "other", kind: "regular" }] }),
        };
        const searchMessages = vi.fn().mockResolvedValue([
            { agentId: "other-chat", messageId: "private", snippet: "private secret" },
            { agentId: "other-chat", messageId: "shared", snippet: "shared preference" },
            { agentId: "home-chat", messageId: "ordinary", snippet: "ordinary preference" },
        ]);
        const message = vi.fn(async (_ctx, _agent, id) => ({ role: "user", personalMemoryMode: "normal", at: id === "ordinary" ? 100 : 0, ...(id === "shared" ? { personalMemoryAction: "share" } : {}) }));
        const module = new PersonalMemoryModule({ searchMessages, message } as never, projects as never, { enabled: false } as never, {} as never);
        const hook = module.beforeStart({} as never, {} as never);
        const notices = await hook.systemNotificationsTransact!({} as never, { agent: { id: "current-chat" } } as never, {
            type: "message", accepted: { message: { role: "user", content: [{ type: "text", text: "search term" }] }, metadata: { ...USER_MESSAGE_ORIGIN_METADATA, personalMemoryMode: "normal" } },
        } as never);
        const text = JSON.stringify(notices);
        expect(text).not.toContain("private secret");
        expect(text).toContain("shared preference");
        expect(text.indexOf("shared preference")).toBeLessThan(text.indexOf("ordinary preference"));
        expect(searchMessages).toHaveBeenCalled();
        expect(searchMessages.mock.calls[0]![2]).toEqual(new Set(["project-chat", "home-chat", "other-chat"]));
        expect(projects.listAgents).toHaveBeenCalledWith(expect.anything(), "other");
    });
    it("does not inspect project or history for team, temporary, unknown, or synthetic messages", async () => {
        const projectForAgent = vi.fn();
        const searchMessages = vi.fn();
        const projects = { projectForAgent } as never;
        const history = { searchMessages } as never;
        const boundary = (memoryMode: string | undefined, origin = USER_MESSAGE_ORIGIN_METADATA) => ({ type: "message", accepted: { message: { role: "user", content: [{ type: "text", text: "보고서 규칙" }] }, metadata: { ...origin, ...(memoryMode === undefined ? {} : { personalMemoryMode: memoryMode }) } } }) as never;
        const team = new PersonalMemoryModule(history, projects, { enabled: true } as never, {} as never).beforeStart({} as never, {} as never);
        await expect(team.systemNotificationsTransact!({} as never, {} as never, boundary("normal"))).resolves.toBeUndefined();
        const personal = new PersonalMemoryModule(history, projects, { enabled: false } as never, {} as never).beforeStart({} as never, {} as never);
        for (const mode of ["temporary", "unknown", undefined]) await expect(personal.systemNotificationsTransact!({} as never, {} as never, boundary(mode))).resolves.toBeUndefined();
        await expect(personal.systemNotificationsTransact!({} as never, {} as never, boundary("normal", {} as typeof USER_MESSAGE_ORIGIN_METADATA))).resolves.toBeUndefined();
        expect(projectForAgent).not.toHaveBeenCalled();
        expect(searchMessages).not.toHaveBeenCalled();
    });
});

it("lets the current agent register a normal message once and rejects temporary sources", async () => {
    let action: string | undefined;
    const replace = vi.fn(async (_ctx, _agent, record) => { action = record.personalMemoryAction; });
    const history = { message: vi.fn(async () => ({ role: "user", personalMemoryMode: "normal", personalMemoryAction: action })), replace };
    const hooks = new PersonalMemoryModule(history as never, {} as never, { enabled: false } as never, {} as never).beforeStart({} as never, {} as never);
    const scope = { agent: { id: "current" }, runKV: { read: async () => "source" } };
    const tools = await hooks.tools!({} as never, scope as never);
    await tools[0]!.execute({} as never, { action: "share" }, {} as never);
    await tools[0]!.execute({} as never, { action: "share" }, {} as never);
    expect(replace).toHaveBeenCalledTimes(1);
    history.message.mockResolvedValue({ role: "user", personalMemoryMode: "temporary", personalMemoryAction: undefined });
    await expect(tools[0]!.execute({} as never, { action: "share" }, {} as never)).rejects.toThrow("normal user message");
});
