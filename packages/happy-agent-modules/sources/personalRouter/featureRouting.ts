import { Type, type Static } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";
import type { ProviderUsageEntry } from "../providerUsage/index.js";
import type { Experience } from "./experience.js";
import { chooseRoute, type RouterRequest } from "./personalRouter.js";

export const featureSchema = Type.Union([
    Type.Literal("general_work"), Type.Literal("local_artifact"), Type.Literal("chatgpt_chat"),
    Type.Literal("gpt_image"), Type.Literal("deep_research"), Type.Literal("gpt_work"),
    Type.Literal("claude_cowork"), Type.Literal("claude_artifacts"),
]);
export type Feature = Static<typeof featureSchema>;
export const featureCatalog = [
    { id: "general_work", name: "General agent work", status: "existing_router", source: "https://developers.openai.com/codex/auth/", reason: "Uses the existing subscription credential and quota checks. Account entitlement remains account-specific." },
    { id: "local_artifact", name: "Local artifacts", status: "existing_router", source: "local:artifacts", reason: "Uses this application's existing artifact tools with either eligible provider." },
    { id: "chatgpt_chat", name: "ChatGPT basic Chat", status: "unverified", source: "https://developers.openai.com/siwc", reason: "Official plan-sharing integration requires a registered client and user-approved allowance sharing. This app has no verified basic Chat adapter." },
    { id: "gpt_image", name: "GPT image generation", status: "unverified", source: "https://developers.openai.com/codex/image-generation", reason: "Native Codex image generation is documented under included usage. The plan-sharing Responses preview excludes hosted image generation. This app's direct image adapter and account entitlement remain unverified." },
    { id: "deep_research", name: "Deep Research", status: "unverified", source: "https://developers.openai.com/api/docs/guides/deep-research", reason: "The documented programmatic research API uses separately billed API credentials. A subscription-covered adapter is unverified." },
    { id: "gpt_work", name: "ChatGPT Work", status: "unverified", source: "https://help.openai.com/en/articles/20001275-chatgpt-work-and-codex", reason: "Work is an official product. Personal-plan remote execution and result retrieval through this app are unverified. Workspace Agent triggers have separate workspace credentials and credits." },
    { id: "claude_cowork", name: "Claude Cowork", status: "unverified", source: "https://support.claude.com/en/articles/13345190-getting-started-with-cowork", reason: "Cowork is documented in Claude apps. An external Pro-covered task adapter is unverified; Agent SDK third-party claude.ai login requires Anthropic approval." },
    { id: "claude_artifacts", name: "Claude Artifacts", status: "unverified", source: "https://code.claude.com/docs/en/artifacts", reason: "Official Claude Code artifacts are documented. This app has no verified adapter for that hosted feature. Local artifacts are available through the existing tools." },
] as const;
const stepId = Type.String({ minLength: 1, maxLength: 64, pattern: "^[a-zA-Z0-9_-]+$" });
export const featurePlanSchema = Type.Object({
    steps: Type.Array(Type.Object({
        id: stepId, task: Type.String({ minLength: 1, maxLength: 4000 }), feature: featureSchema,
        dependsOn: Type.Array(stepId, { maxItems: 8 }),
        continueCurrent: Type.Optional(Type.Boolean()),
    }, { additionalProperties: false }), { minItems: 1, maxItems: 8 }),
}, { additionalProperties: false });
export type FeaturePlan = Static<typeof featurePlanSchema>;
export const featureAssignmentSchema = Type.Object({
    id: stepId, feature: featureSchema, dependsOn: Type.Array(stepId),
    status: Type.Union([Type.Literal("ready"), Type.Literal("unavailable"), Type.Literal("blocked")]),
    reason: Type.String(), providerId: Type.Optional(Type.String()), model: Type.Optional(Type.String()),
    effort: Type.Optional(Type.Union([Type.Literal("low"), Type.Literal("medium"), Type.Literal("high")])),
    execution: Type.Optional(Type.Union([Type.Literal("current_session"), Type.Literal("existing_collaboration")])),
    alternative: Type.Optional(Type.Union([Type.Literal("general_work"), Type.Literal("local_artifact")])),
}, { additionalProperties: false });
export type FeatureAssignment = Static<typeof featureAssignmentSchema>;

/** The current agent supplies the meaningful decomposition. Code enforces dependencies and availability. */
export function planFeatureWork(input: FeaturePlan, routing: Omit<RouterRequest, "task" | "mode">, usage: readonly ProviderUsageEntry[], experience: readonly Experience[] = []): FeatureAssignment[] {
    if (!Value.Check(featurePlanSchema, input)) throw new Error("Invalid feature plan.");
    const steps = new Map(input.steps.map((step) => [step.id, step]));
    if (steps.size !== input.steps.length) throw new Error("Step IDs must be unique.");
    for (const step of steps.values()) for (const dependency of step.dependsOn) {
        if (!steps.has(dependency) || dependency === step.id) throw new Error("Invalid step dependency.");
    }
    const pending = new Map(steps);
    const assigned = new Map<string, FeatureAssignment>();
    while (pending.size) {
        const next = [...pending.values()].find((step) => step.dependsOn.every((id) => assigned.has(id)));
        if (!next) throw new Error("Step dependencies contain a cycle.");
        pending.delete(next.id);
        const base = { id: next.id, feature: next.feature, dependsOn: next.dependsOn };
        if (next.dependsOn.some((id) => assigned.get(id)?.status !== "ready")) {
            assigned.set(next.id, { ...base, status: "blocked", reason: "A required earlier step is unavailable." });
            continue;
        }
        const capability = featureCatalog.find((entry) => entry.id === next.feature)!;
        if (capability.status !== "existing_router") {
            assigned.set(next.id, { ...base, status: "unavailable", reason: capability.reason,
                ...(["claude_artifacts", "gpt_image"].includes(next.feature) ? { alternative: "local_artifact" as const } : { alternative: "general_work" as const }) });
            continue;
        }
        const { session, ...rest } = routing;
        const decision = chooseRoute({ ...rest, ...(next.continueCurrent && session ? { session } : {}), task: next.task, mode: "auto" }, usage, experience);
        if (decision.status !== "selected") {
            assigned.set(next.id, { ...base, status: "unavailable", reason: decision.reasons.join(" ") });
            continue;
        }
        const same = next.continueCurrent && routing.session?.sameTask && routing.session.providerId === decision.providerId && routing.session.model === decision.model && routing.session.effort === decision.effort;
        assigned.set(next.id, { ...base, status: "ready", reason: decision.reasons.join(" "),
            providerId: decision.providerId, model: decision.model, effort: decision.effort,
            execution: same ? "current_session" : "existing_collaboration" });
    }
    return [...assigned.values()];
}
