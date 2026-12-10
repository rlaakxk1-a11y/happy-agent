import { isUserOriginMetadata } from "../impl/messageOrigin.js";
import { defineAgentTool, type AgentModule, type AgentModuleHooks } from "@slopus/happy-agent-base";
import { Type } from "@sinclair/typebox";
import { ConfigModule } from "../config/index.js";
import { ProviderUsageModule } from "../providerUsage/index.js";
import { DurableFunctionsModule } from "../durableFunctions/index.js";
import { PersonalExperienceModule } from "./PersonalExperienceModule.js";
import { subscriptionCandidates } from "./subscriptionCandidates.js";
import { featureCatalog, featurePlanSchema, featureAssignmentSchema, planFeatureWork } from "./featureRouting.js";

/** Uses current-turn judgement for decomposition, with local routing and the existing execution tools. */
export class FeatureRoutingModule implements AgentModule {
    readonly name = "feature-routing";
    constructor(readonly config: ConfigModule, readonly usage: ProviderUsageModule,
        readonly experience: PersonalExperienceModule, readonly durable: DurableFunctionsModule) {}
    readonly beforeStart = (): AgentModuleHooks => ({
        instructions: () => [
            "For a provider-specific capability or mixed-capability task, inspect get_ai_capabilities and use plan_ai_work before execution.",
            "Interpret the user's requested feature in the current turn. ChatGPT basic Chat, Work, Deep Research, Cowork, and hosted Claude Artifacts are distinct products. Local artifacts use this app's existing artifact tools.",
            "Split only necessary subtasks, keep related work together, and supply explicit dependencies. Set continueCurrent only when the same work should retain its session.",
            "For ready assignments, continue in the current session when selected, otherwise use the existing create_agent/send_agent_message or task tools with the returned model/provider/effort. Keep existing permission and collaboration limits.",
            "Wait for actual prerequisite results before starting a dependent step. Reuse collaborators and recorded artifact links; update_task_record and the existing handoff delivery carry relevant context.",
            "Unavailable capabilities remain unavailable even if another tool or mock appears to offer them. Explain the missing official subscription adapter. Alternatives are proposals: ordinary research, local file work and local artifacts have their own names. Preserve an exact product request and its blocked dependent work.",
            "Do not use metered API keys, buy credits, or make extra model calls only to classify or plan. Both-provider work uses the existing difficulty and evaluated-experience router.",
        ].join("\n"),
        systemNotificationsTransact: (_ctx, _scope, boundary) => {
            if (boundary.type !== "message" || !isUserOriginMetadata(boundary.accepted.metadata) || boundary.accepted.metadata?.["requestedFeature"] !== "local_artifact") return;
            return [{ role: "system", content: [{ type: "text", text: "The person selected local artifacts for this request. Use the existing artifact tools within the current permissions." }] }];
        },
        tools: (_ctx, scope) => [
            defineAgentTool({
                name: "get_ai_capabilities",
                description: "Read the reviewed provider-feature catalog, official documentation and this app's integration status. Product documentation and an installed adapter do not prove account entitlement.",
                parameters: Type.Object({}, { additionalProperties: false }),
                returnType: Type.Array(Type.Object({ id: Type.String(), name: Type.String(), status: Type.String(), source: Type.String(), reason: Type.String() })),
                durable: true, reloadable: true, shouldReviewInAutoMode: () => false,
                execute: async () => featureCatalog.map((entry) => ({ ...entry })),
                toLLM: (result) => [{ type: "text", text: JSON.stringify(result) }],
            }),
            defineAgentTool({
                name: "plan_ai_work",
                description: "Route a bounded set of necessary capability-specific steps through subscription eligibility, quota, difficulty and measured experience. Returns eligibility assignments, not completed work. Dependencies must finish before dependent execution. Original task text stays in the input instead of being repeated in the result.",
                parameters: featurePlanSchema,
                returnType: Type.Array(featureAssignmentSchema),
                durable: true, reloadable: true, shouldReviewInAutoMode: () => false,
                execute: async (ctx, input) => {
                    const candidates = await subscriptionCandidates(this.config);
                    let evidence: Awaited<ReturnType<PersonalExperienceModule["routingEvidence"]>> | undefined;
                    try { evidence = await this.experience.routingEvidence(); }
                    catch { ctx.log.warn("Feature routing is using default selection because experience is unavailable."); }
                    const effort = scope.agent.effort;
                    const session = (effort === "low" || effort === "medium" || effort === "high") && scope.agent.model
                        ? { providerId: scope.agent.provider, model: scope.agent.model, effort, sameTask: true }
                        : undefined;
                    return planFeatureWork(input, { candidates, now: Date.now(), maxUsageAgeMs: 15 * 60000,
                        ...(session === undefined ? {} : { session }),
                        ...(evidence === undefined ? {} : { experiencePolicy: evidence.policy }) }, this.usage.list(), evidence?.records);
                },
                toLLM: (result) => [{ type: "text", text: JSON.stringify(result) }],
            }),
        ],
    });
}
