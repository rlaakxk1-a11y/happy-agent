import { Type, type Static } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";

const tierSchema = Type.Union([Type.Literal("low"), Type.Literal("medium"), Type.Literal("high")]);
const modelPolicySchema = Type.Object({
    vendor: Type.Union([Type.Literal("codex"), Type.Literal("claude")]),
    model: Type.String(), effort: tierSchema,
    supportedEfforts: Type.Array(tierSchema),
    // These are advisory facts from the caller and cannot authenticate an account or prevent billing.
    modelAvailable: Type.Boolean(), subscriptionVerified: Type.Boolean(),
    exceptionEscalation: Type.Optional(Type.Boolean()),
});
export type ModelPolicyInput = Static<typeof modelPolicySchema>;

/** Applies the user's auto-selection ladder, without claiming that a caller's facts are verified. */
export function autoModelAllowed(input: ModelPolicyInput): boolean {
    if (!Value.Check(modelPolicySchema, input)) throw new TypeError("Invalid model policy input");
    if (!input.modelAvailable || !input.subscriptionVerified || !input.supportedEfforts.includes(input.effort)) return false;
    if (input.vendor === "codex") {
        if (input.model === "openai/gpt-6-luna" || input.model === "openai/gpt-6.1-terra") return input.effort !== "low";
        if (input.model === "openai/gpt-6.1-sol") return input.effort !== "high" || input.exceptionEscalation === true;
        return false;
    }
    if (input.model === "anthropic/haiku-5-5") return input.effort !== "low";
    return input.model === "anthropic/sonnet-5-5";
}

const failureSchema = Type.Union([Type.Literal("simple_error"), Type.Literal("instruction"), Type.Literal("capability"), Type.Literal("missing_information"), Type.Literal("permission"), Type.Literal("system"), Type.Literal("quota"), Type.Literal("unsupported"), Type.Literal("unknown")]);
const retrySchema = Type.Object({ failure: failureSchema, retriesUsed: Type.Integer({ minimum: 0 }), maxRetries: Type.Integer({ minimum: 0, maximum: 2 }) });
export type RetryInput = Static<typeof retrySchema>;

/** Advisory only. The caller must enforce one durable counter across retries and handoffs. */
export function recommendRecovery(input: RetryInput): "stop" | "repair" | "clarify" | "escalate" | "wait" {
    if (!Value.Check(retrySchema, input)) throw new TypeError("Invalid recovery input");
    if (input.retriesUsed >= input.maxRetries) return "stop";
    switch (input.failure) {
        case "simple_error": return "repair";
        case "instruction": case "missing_information": return "clarify";
        case "capability": return "escalate";
        case "system": case "quota": return "wait";
        default: return "stop";
    }
}

const handoffSchema = Type.Object({
    taskId: Type.String({ minLength: 1, maxLength: 128, pattern: "^[A-Za-z0-9_-]+$" }),
    objective: Type.String({ minLength: 1, maxLength: 4000 }), instructions: Type.String({ minLength: 1, maxLength: 8000 }),
    completed: Type.String({ maxLength: 4000 }), remaining: Type.String({ maxLength: 4000 }),
    files: Type.Array(Type.String({ maxLength: 512 }), { maxItems: 50 }),
    failures: Type.String({ maxLength: 4000 }), skills: Type.Array(Type.String({ maxLength: 128 }), { maxItems: 30 }),
    validation: Type.String({ maxLength: 4000 }), reason: Type.String({ minLength: 1, maxLength: 2000 }),
});
export type Handoff = Static<typeof handoffSchema>;
/** Renders only supplied task data. Persistence and concurrency are the caller's responsibility. */
export function renderHandoff(input: Handoff): string {
    if (!Value.Check(handoffSchema, input)) throw new TypeError("Invalid handoff");
    return `# Handoff: ${input.taskId}\n\n## Objective\n${input.objective}\n\n## Original instructions and constraints\n${input.instructions}\n\n## Completed\n${input.completed}\n\n## Remaining\n${input.remaining}\n\n## Files\n${input.files.map((f) => `- ${JSON.stringify(f)}`).join("\n")}\n\n## Failures\n${input.failures}\n\n## Skills\n${input.skills.map((s) => `- ${JSON.stringify(s)}`).join("\n")}\n\n## Validation\n${input.validation}\n\n## Reason\n${input.reason}\n`;
}
