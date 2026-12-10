import { defineAgentTool, type AgentModule, type AgentModuleHooks } from "@slopus/happy-agent-base";
import { Type, type Static } from "@sinclair/typebox";
import { ComputeModule } from "../compute/index.js";
import { McpModule, mcpServerPageSchema, mcpServerConfigSchema } from "../mcp/index.js";
import { SkillsModule, skillListResultSchema } from "../skills/index.js";
import { DurableFunctionsModule } from "../durableFunctions/index.js";

const browserRecipeSchema = Type.Object({
    configuration: Type.Object({
        action: Type.Literal("set"), name: Type.String(), scope: Type.Union([Type.Literal("user"), Type.Literal("folder")]),
        server: mcpServerConfigSchema,
    }, { additionalProperties: false }),
    source: Type.String(), status: Type.Literal("configuration_only"),
}, { additionalProperties: false });

/** Provider-neutral discovery and setup recipes over the existing tool owners. */
export class SharedToolsModule implements AgentModule {
    readonly name = "shared-tools";
    constructor(readonly compute: ComputeModule, readonly mcp: McpModule,
        readonly skills: SkillsModule, readonly durable: DurableFunctionsModule) {}
    readonly beforeStart = (): AgentModuleHooks => ({
        instructions: () => [
            "GPT and Claude use the same Happy-owned MCP catalogs and skills for their machine and folder. Use get_shared_tool_access when you need their current access state.",
            "Use the current provider's existing file and shell tools for PC file processing and program execution. The current Compute machine and permissions define the accessible computer and working folder.",
            "For browser control, prefer a connected browser MCP server's actual listed tools. When browser setup is requested and no suitable server exists, prepare_browser_mcp supplies a pinned free local Playwright MCP recipe; apply its configuration field through the existing configure_mcp_server tool. Configuration and every external MCP call keep their existing reviews. Follow connecting status instead of reporting readiness early.",
            "Use only authorized local programs. Desktop mouse, keyboard and screen control require an installed connector that actually lists those tools; shell access alone does not establish GUI control.",
            "For Google Drive or another external service, reuse a connected approved MCP server. User-wide MCP login is shared across providers and folders; folder login stays inside its folder. Start login through start_mcp_auth only on the person's request. Tokens stay with the MCP owner. Use the server's granted scopes and preserve service-side permissions.",
            "Inspect existing settings before configuring a server. Preserve existing entries and use the narrowest requested scope. Do not copy browser cookies, provider credentials or OAuth tokens into prompts, task records, skills or other catalogs.",
            "MCP and skills are the existing common extension surfaces. A separate worklet SDK does not establish an installed worklet runtime. Report missing connectors and unsupported subscription integrations explicitly. Use no additional paid API or service, and do not automate around an unsupported subscription login.",
        ].join("\n"),
        tools: (_ctx, scope) => [
            defineAgentTool({
                name: "get_shared_tool_access",
                description: "Inspect this agent's current machine, folder, MCP server page and optionally a skill page. The result omits server configuration and credentials. Use existing paginated MCP discovery for actual tool schemas.",
                parameters: Type.Object({
                    mcpCursor: Type.Optional(Type.String()), includeSkills: Type.Optional(Type.Boolean()), skillCursor: Type.Optional(Type.String()),
                }, { additionalProperties: false }),
                returnType: Type.Object({
                    machine: Type.Union([Type.Null(), Type.Object({ id: Type.String(), kind: Type.String(), cwd: Type.String() })]),
                    permissionMode: Type.String(), mcp: mcpServerPageSchema,
                    skills: Type.Optional(skillListResultSchema),
                    authSharing: Type.String(), desktopControl: Type.String(), extensionSupport: Type.String(),
                }, { additionalProperties: false }),
                durable: true, reloadable: true, shouldReviewInAutoMode: () => false,
                execute: async (ctx, input) => {
                    const machine = await this.compute.resolve(ctx, scope.agent.id);
                    const page = await this.mcp.listServerPage(ctx, scope.agent.id, {
                        limit: 20, ...(input.mcpCursor === undefined ? {} : { cursor: input.mcpCursor }),
                    });
                    const skills = input.includeSkills ? await this.skills.list(ctx, scope.agent.id, {
                        limit: 20, ...(input.skillCursor === undefined ? {} : { cursor: input.skillCursor }),
                    }) : undefined;
                    return {
                        machine: machine ? { id: machine.id, kind: machine.kind, cwd: machine.cwd } : null,
                        permissionMode: scope.agent.permissionMode,
                        mcp: {
                            servers: page.servers.map(({ name, status, toolCount }) => ({ name, status, toolCount })),
                            ...(page.nextCursor === undefined ? {} : { nextCursor: page.nextCursor }),
                        },
                        ...(skills === undefined ? {} : { skills }),
                        authSharing: "User catalog login is shared across providers. Folder catalog login is shared within its folder.",
                        desktopControl: "Inspect the connected MCP tool catalog for an actual desktop-control connector.",
                        extensionSupport: "Existing MCP servers and skills. Worklet runtime availability is separate.",
                    };
                },
                toLLM: (result) => [{ type: "text", text: JSON.stringify(result) }],
            }),
            defineAgentTool({
                name: "prepare_browser_mcp",
                description: "Prepare a free local Playwright MCP configuration. This returns a recipe with a configuration field. Pass that field to configure_mcp_server, whose existing review and permission boundary remain responsible for installation and external execution. Requires Node.js 20+, pnpm and a supported browser.",
                parameters: Type.Object({ scope: Type.Optional(Type.Union([Type.Literal("user"), Type.Literal("folder")])) }, { additionalProperties: false }),
                returnType: browserRecipeSchema,
                durable: true, reloadable: true, shouldReviewInAutoMode: () => false,
                execute: async (_ctx, input): Promise<Static<typeof browserRecipeSchema>> => ({
                    configuration: {
                        action: "set", name: "playwright_browser", scope: input.scope ?? "folder",
                        server: { transport: "stdio", command: "pnpm", args: ["dlx", "@playwright/mcp@0.0.86", "--headless", "--isolated"] },
                    },
                    source: "https://github.com/microsoft/playwright-mcp", status: "configuration_only" as const,
                }),
                toLLM: (result) => [{ type: "text", text: JSON.stringify(result) }],
            }),
        ],
    });
}
