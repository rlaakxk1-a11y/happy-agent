import { readFile } from "node:fs/promises";
import { defineAgentTool, type AgentModuleScope } from "@slopus/happy-agent-base";
import { Type } from "@sinclair/typebox";
import { AttachmentsModule } from "../attachments/index.js";
import { HistoryModule } from "../history/index.js";
import { ProjectsModule } from "../projects/index.js";
import { parseChatGPTExport } from "./chatgptImport.js";

export function importChatGPTTool(attachments: AttachmentsModule, history: HistoryModule, projects: ProjectsModule, scope: AgentModuleScope) {
    return defineAgentTool({
        name: "import_chatgpt_export",
        description: "Import a user-uploaded official ChatGPT ZIP or conversations JSON into this general conversation's searchable history. Use only when the user requests import. The user must confirm the selected import scope contains normal conversations. Optionally restrict conversation IDs. The attachment is read directly without sending its contents to a model.",
        parameters: Type.Object({ confirmNormalScope: Type.Literal(true), attachmentId: Type.String({ minLength: 1 }), conversationIds: Type.Optional(Type.Array(Type.String(), { maxItems: 10000 })) }, { additionalProperties: false }),
        returnType: Type.Object({ imported: Type.Integer(), skipped: Type.Integer() }),
        durable: true,
        shouldReviewInAutoMode: () => true,
        execute: async (ctx, input) => {
            if (typeof await scope.runKV.read(ctx, "memory-source") !== "string") throw new Error("Import requires a normal user conversation.");
            const project = await projects.projectForAgent(ctx, scope.agent.id);
            if (project?.kind !== "home") throw new Error("Import requires a general Home conversation.");
            const attachment = await attachments.content(ctx, scope.agent.id, input.attachmentId);
            if (attachment.size > 20 * 1024 * 1024) throw new Error("Export exceeds 20 MiB.");
            const records = parseChatGPTExport(await readFile(attachment.contentPath), input.conversationIds);
            return await ctx.inTx(async (tx) => {
                let imported = 0;
                let skipped = 0;
                for (const record of records) {
                    const existing = await history.message(tx, scope.agent.id, record.id);
                    const text = `[Imported from ChatGPT | ${record.title} | conversation ${record.conversationId} | ${record.timestamp === null ? "original date unavailable" : new Date(record.timestamp).toISOString()}]\n${record.text}`;
                    if (existing) {
                        if (existing.blocks.length !== 1 || existing.blocks[0]?.type !== "text" || existing.blocks[0].text !== text) throw new Error("An imported message changed. Import was cancelled.");
                        skipped++;
                        continue;
                    }
                    await history.record(tx, scope.agent.id, { recordId: record.id, at: record.timestamp ?? 0, role: record.role, personalMemoryMode: "normal", blocks: [{ type: "text", text }] });
                    imported++;
                }
                return { imported, skipped };
            });
        },
        toLLM: (result) => [{ type: "text", text: `Imported ${result.imported} messages. Skipped ${result.skipped} existing messages.` }],
    });
}
