import { describe, expect, it, vi } from "vitest";
import { PersonalMemoryModule } from "../../sources/personalRouter/PersonalMemoryModule.js";
import { USER_MESSAGE_ORIGIN_METADATA } from "../../sources/impl/messageOrigin.js";

describe("personal memory authorization boundary", () => {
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
