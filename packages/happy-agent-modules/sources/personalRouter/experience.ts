import { Type, type Static } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";

const classification = Type.Object({
    type: Type.Union([Type.Literal("conversation"), Type.Literal("search"), Type.Literal("automation"), Type.Literal("files"), Type.Literal("coding"), Type.Literal("analysis")]),
    difficulty: Type.Union([Type.Literal("simple"), Type.Literal("standard"), Type.Literal("complex")]),
});
const nonnegative = Type.Number({ minimum: 0 });
export const experienceSchema = Type.Object({
    executionOutcome: Type.Optional(Type.Union([Type.Literal("failed"), Type.Literal("interrupted"), Type.Literal("response_received")])),
    taskId: Type.String({ minLength: 1 }),
    classification,
    providerId: Type.String({ minLength: 1 }),
    model: Type.String({ minLength: 1 }),
    effort: Type.Union([Type.Literal("low"), Type.Literal("medium"), Type.Literal("high")]),
    // Totals include all attempts attributed to this model on the task.
    tokens: Type.Union([nonnegative, Type.Null()]),
    subscriptionUsage: Type.Union([Type.Object({ value: nonnegative, unit: Type.String({ minLength: 1 }) }), Type.Null()]),
    durationMs: nonnegative,
    reworkCount: Type.Integer({ minimum: 0 }),
    handoffCount: Type.Integer({ minimum: 0 }),
    recordedAt: Type.Optional(Type.Integer({ minimum: 0 })),
    // Tokens for handoffs are known only if the caller measured them in the same provider units.
    handoffTokens: Type.Optional(Type.Union([nonnegative, Type.Null()])),
    verification: Type.Union([Type.Literal("passed"), Type.Literal("failed"), Type.Literal("not_run")]),
    userRating: Type.Union([Type.Literal("positive"), Type.Literal("negative"), Type.Literal("unrated")]),
});
export type Experience = Static<typeof experienceSchema>;

/** Bounded mock-friendly recording; the runtime integration must provide durable storage. */
export class ExperienceLog {
    readonly #records = new Map<string, Experience>();
    record(record: Experience): void {
        if (!Value.Check(experienceSchema, record)) throw new TypeError("Invalid router experience");
        const key = JSON.stringify([record.taskId, record.providerId, record.model, record.effort]);
        if (!this.#records.has(key) && this.#records.size >= 1000) throw new RangeError("Experience log is full");
        this.#records.set(key, structuredClone(record));
    }
    list(): Experience[] { return Array.from(this.#records.values(), (record) => structuredClone(record)); }
}

/** Cost per verified success, within one provider only. Unknown outcomes and token counts are excluded. */
export function experienceCost(records: readonly Experience[], filter: { providerId: string; model: string; effort: Experience["effort"]; classification: Experience["classification"]; now: number; minSamples: number; maxAgeMs: number }): number | null {
    const matching = records.filter((r) => Value.Check(experienceSchema, r) && r.providerId === filter.providerId && r.model === filter.model && r.effort === filter.effort && r.classification.type === filter.classification.type && r.classification.difficulty === filter.classification.difficulty && r.recordedAt !== undefined && r.recordedAt <= filter.now && filter.now - r.recordedAt <= filter.maxAgeMs && r.tokens !== null && (r.handoffCount === 0 || r.handoffTokens != null) && (r.verification !== "not_run" || r.userRating !== "unrated"));
    const samples = [...new Map(matching.map((record) => [record.taskId, record])).values()];
    if (samples.length < filter.minSamples) return null;
    const successes = samples.filter((r) => r.verification !== "failed" && r.userRating !== "negative" && (r.verification === "passed" || r.userRating === "positive")).length;
    if (successes === 0) return Infinity;
    return samples.reduce((sum, r) => sum + r.tokens! + (r.handoffTokens ?? 0), 0) / successes;
}
