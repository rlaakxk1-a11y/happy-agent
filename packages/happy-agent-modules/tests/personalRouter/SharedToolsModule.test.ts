import { expect, it, vi } from "vitest";
import { SharedToolsModule } from "../../sources/personalRouter/SharedToolsModule.js";

it("uses the same agent-owned machine and MCP catalog across providers without exposing config or errors", async () => {
    const resolve = vi.fn().mockResolvedValue({ id: "host", kind: "host", cwd: "/shared/project" });
    const listServerPage = vi.fn().mockResolvedValue({ servers: [{ name: "drive", status: "connected", toolCount: 2, errorMessage: "secret-token", env: { TOKEN: "secret-token" } }], nextCursor: "next" });
    const list = vi.fn().mockResolvedValue({ skills: [] });
    const module = new SharedToolsModule({ resolve } as never, { listServerPage } as never, { list } as never, {} as never);
    const hooks = module.beforeStart();
    const scope = { agent: { id: "same-agent", provider: "gpt", permissionMode: "workspace_write" } };
    const gpt = await hooks.tools!({} as never, scope as never);
    const first = await gpt[0]!.execute({} as never, {}, {} as never);
    scope.agent.provider = "claude";
    const claude = await hooks.tools!({} as never, scope as never);
    expect(await claude[0]!.execute({} as never, {}, {} as never)).toEqual(first);
    expect(first).toMatchObject({ machine: { cwd: "/shared/project" }, mcp: { nextCursor: "next" } });
    expect(JSON.stringify(first)).not.toContain("secret-token");
    expect(list).not.toHaveBeenCalled();
    await claude[0]!.execute({} as never, { includeSkills: true, skillCursor: "skill-page", mcpCursor: "server-page" }, {} as never);
    expect(list).toHaveBeenCalledWith(expect.anything(), "same-agent", { limit: 20, cursor: "skill-page" });
    expect(listServerPage).toHaveBeenLastCalledWith(expect.anything(), "same-agent", { limit: 20, cursor: "server-page" });
});

it("returns a pinned browser setup through the existing configuration tool without starting processes", async () => {
    const module = new SharedToolsModule({} as never, {} as never, {} as never, {} as never);
    const tools = await module.beforeStart().tools!({} as never, { agent: { id: "agent" } } as never);
    expect(await tools[1]!.execute({} as never, {}, {} as never)).toMatchObject({
        status: "configuration_only", configuration: {
            action: "set", scope: "folder",
            server: { command: "pnpm", args: ["dlx", "@playwright/mcp@0.0.86", "--headless", "--isolated"] },
        },
    });
});
