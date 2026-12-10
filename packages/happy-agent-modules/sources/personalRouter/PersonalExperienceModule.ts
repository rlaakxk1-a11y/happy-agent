import { join } from "node:path";
import { defineAgentTool, type AgentModule, type AgentModuleHooks } from "@slopus/happy-agent-base";
import { Type } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";
import { ConfigModule } from "../config/index.js";
import { DurableFunctionsModule } from "../durableFunctions/index.js";
import { TeamModule } from "../team/index.js";
import { experienceSchema, type Experience } from "./experience.js";
import { classifyTask } from "./personalRouter.js";
import { openExperienceStore } from "./experienceStore.js";
import { HistoryModule } from "../history/index.js";
import { isUserOriginMetadata, senderAgentIdOf } from "../impl/messageOrigin.js";

const FUNCTION = "personal-experience.record";
export class PersonalExperienceModule implements AgentModule {
    readonly name = "personal-experience";
    #store: ReturnType<typeof openExperienceStore> | undefined;
    constructor(readonly config: ConfigModule, readonly durable: DurableFunctionsModule, readonly team: TeamModule, readonly history?: HistoryModule) {
        durable.register({ name: FUNCTION, argumentsSchema: experienceSchema, resultSchema: Type.Null(),
            executor: async (_ctx, call) => { await (await this.store()).record(call.arguments); return null; } });
    }
    private store() { return this.#store ??= openExperienceStore(join(this.config.configuration.paths.happyHome, "personal-router-experience.db")); }
    async routingEvidence() {
        const store = await this.store();
        const policy = await store.getSettings();
        return { policy, records: await store.listRecent(Math.max(0, Date.now() - policy.maxAgeMs)) };
    }
    async close() { (await this.#store)?.close(); }
    readonly beforeStart = (): AgentModuleHooks => ({
        instructions: () => this.team.enabled ? "" : "When the person explicitly evaluates the previous task or asks for a correction, record their feedback with record_task_feedback. Preserve unknown verification and do not infer success from your own completion report.",
        tools: (_ctx, scope) => this.team.enabled ? [] : [defineAgentTool({
            name: "record_task_feedback",
            description: "Record the current user's explicit positive, negative, or revision feedback about the previous task. Use revision for a correction request. This records user feedback separately from verification.",
            parameters: Type.Object({ feedback: Type.Union([Type.Literal("positive"), Type.Literal("negative"), Type.Literal("revision")]) }, { additionalProperties: false }),
            returnType: Type.Object({ recorded: Type.Boolean() }), durable: true, transactional: true,
            shouldReviewInAutoMode: () => true,
            execute: async (ctx, input) => {
                const previous = await scope.runKV.read(ctx, "feedback-target");
                if (!Value.Check(experienceSchema, previous)) throw new Error("No previous task is available for feedback.");
                const recorded = await scope.runKV.read(ctx, "feedback-recorded");
                if (recorded === input.feedback) return { recorded: true };
                if (recorded !== undefined) throw new Error("Feedback is already recorded for this message.");
                const revised: Experience = { ...previous, userRating: input.feedback === "revision" ? previous.userRating : input.feedback,
                    reworkCount: previous.reworkCount + (input.feedback === "revision" ? 1 : 0), recordedAt: Date.now() };
                await this.durable.invoke(ctx, { function: FUNCTION, arguments: revised, lockKeys: [FUNCTION] });
                await scope.runKV.write(ctx, "feedback-recorded", input.feedback);
                return { recorded: true };
            },
            toLLM: () => [{ type: "text", text: "User feedback recorded." }],
        })],
        beforeToolCallTransact: async (ctx, scope, call) => {
            if (["create_agent", "send_agent_message", "create_task", "send_task_message", "create_subtask"].includes(call.name)) await scope.runKV.write(ctx, `handoff-${call.callId}`, true);
        },
        afterToolCallTransact: async (ctx, scope, result) => {
            if (result.isError || await scope.runKV.read(ctx, `handoff-${result.callId}`) !== true) return;
            const count = await scope.runKV.read(ctx, "handoffs");
            await scope.runKV.write(ctx, "handoffs", (typeof count === "number" ? count : 0) + 1);
            await scope.runKV.write(ctx, `handoff-${result.callId}`, false);
        },
        messageAcceptedTransact: async (ctx, scope, accepted) => {
            if (this.team.enabled) return;
            const normalUser = isUserOriginMetadata(accepted.metadata) && accepted.metadata?.["personalMemoryMode"] === "normal";
            const sender = senderAgentIdOf(accepted.metadata);
            const delegated = sender === undefined ? undefined : await this.history?.message(ctx, sender, "personal-task-handoff");
            if (!normalUser && delegated?.role !== "service") return;
            if (!normalUser) await scope.runKV.write(ctx, "handoffs", 1);
            const feedback = normalUser ? accepted.metadata?.["taskFeedback"] : undefined;
            const previous = await scope.kv.read(ctx, "last");
            await scope.runKV.write(ctx, "feedback-target", normalUser && Value.Check(experienceSchema, previous) ? previous : null);
            if (Value.Check(experienceSchema, previous) && (feedback === "positive" || feedback === "negative" || feedback === "revision")) {
                const revised: Experience = { ...previous, userRating: feedback === "revision" ? previous.userRating : feedback,
                    reworkCount: previous.reworkCount + (feedback === "revision" ? 1 : 0), recordedAt: Date.now() };
                await scope.kv.write(ctx, "last", revised);
                await scope.runKV.write(ctx, "feedback-recorded", feedback);
                await this.durable.invoke(ctx, { function: FUNCTION, arguments: revised, lockKeys: [FUNCTION] });
            }
            const text = accepted.message.content.flatMap((block) => block.type === "text" ? [block.text] : []).join(" ").slice(0, 4000);
            await scope.runKV.write(ctx, "task", { classification: classifyTask(text), startedAt: Date.now(), ...(feedback === "revision" && Value.Check(experienceSchema, previous) ? { taskId: previous.taskId, base: { ...previous, reworkCount: previous.reworkCount + 1 } } : {}) });
        },
        afterInferenceTransact: async (ctx, scope, inference) => {
            const task = await scope.runKV.read(ctx, "task");
            const taskSchema = Type.Object({ classification: experienceSchema.properties.classification, startedAt: Type.Number(), taskId: Type.Optional(Type.String()), base: Type.Optional(experienceSchema) });
            if (!Value.Check(taskSchema, task)) return;
            const effort = scope.agent.effort;
            if (effort !== "low" && effort !== "medium" && effort !== "high") return;
            const key = `experience-${JSON.stringify([scope.agent.provider, scope.agent.model, effort])}`;
            const previous = await scope.runKV.read(ctx, key) ?? task.base;
            const same = Value.Check(experienceSchema, previous) && previous.providerId === scope.agent.provider && previous.model === scope.agent.model && previous.effort === effort;
            const tokens = inference.tokens ? inference.tokens.input + inference.tokens.output : null;
            const handoffs = await scope.runKV.read(ctx, "handoffs");
            const record: Experience = { taskId: task.taskId ?? inference.loopId, classification: task.classification, providerId: scope.agent.provider,
                model: scope.agent.model ?? "unselected", effort, tokens: same ? (previous.tokens === null || tokens === null ? null : previous.tokens + tokens) : tokens,
                subscriptionUsage: null, durationMs: (task.base?.durationMs ?? 0) + Math.max(0, Date.now() - task.startedAt), reworkCount: same ? previous.reworkCount : 0,
                handoffCount: (typeof handoffs === "number" ? handoffs : 0) + (Value.Check(experienceSchema, previous) && !same ? previous.handoffCount + 1 : 0),
                handoffTokens: null, recordedAt: Date.now(), verification: "not_run", userRating: "unrated",
                executionOutcome: inference.state === "error" || inference.errorMessage ? "failed" : inference.state === "normal" || inference.state === "tool_call" ? "response_received" : "interrupted" };
            await scope.runKV.write(ctx, key, record);
            await scope.kv.write(ctx, "last", record);
            await this.durable.invoke(ctx, { function: FUNCTION, arguments: record, lockKeys: [FUNCTION] });
        },
    });
}
