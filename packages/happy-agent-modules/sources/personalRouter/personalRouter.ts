import { Type, type Static } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";
import type { ProviderUsageEntry } from "../providerUsage/index.js";
import { experienceCost, type Experience } from "./experience.js";

const effort = Type.Union([Type.Literal("low"), Type.Literal("medium"), Type.Literal("high")]);
const candidate = Type.Object({
    providerId: Type.String({ minLength: 1 }),
    vendor: Type.Union([Type.Literal("codex"), Type.Literal("claude")]),
    model: Type.String({ minLength: 1 }),
    capability: Type.Union([Type.Literal("simple"), Type.Literal("standard"), Type.Literal("complex")]),
    highestTier: Type.Boolean(),
    // A caller-supplied assertion for this advisory engine, not an authorization or billing proof.
    billing: Type.Union([Type.Literal("verified_subscription"), Type.Literal("paid"), Type.Literal("unknown")]),
    efforts: Type.Array(effort, { minItems: 1 }),
});
const requestSchema = Type.Object({
    task: Type.String({ minLength: 1 }),
    mode: Type.Union([Type.Literal("auto"), Type.Literal("manual")]),
    candidates: Type.Array(candidate),
    manual: Type.Optional(Type.Object({ providerId: Type.String(), model: Type.String(), effort })),
    session: Type.Optional(Type.Object({ providerId: Type.String(), model: Type.String(), effort, sameTask: Type.Boolean() })),
    now: Type.Number(),
    maxUsageAgeMs: Type.Number({ minimum: 0 }),
    attachments: Type.Optional(Type.Array(Type.Object({ mimeType: Type.String({ maxLength: 256 }), size: Type.Integer({ minimum: 0 }), name: Type.String({ maxLength: 255 }) }), { maxItems: 64 })),
    experiencePolicy: Type.Optional(Type.Object({ minSamples: Type.Integer({ minimum: 2, maximum: 1000 }), minImprovement: Type.Number({ minimum: 0, exclusiveMaximum: 1 }), maxAgeMs: Type.Integer({ minimum: 1 }) })),
});
export type RouterRequest = Static<typeof requestSchema>;
type Candidate = Static<typeof candidate>;
type Effort = Static<typeof effort>;
type Difficulty = Candidate["capability"];
export type RouterDecision =
    | { status: "selected"; providerId: string; model: string; effort: Effort; classification: ReturnType<typeof classifyTask>; reasons: string[] }
    | { status: "unavailable"; classification: ReturnType<typeof classifyTask>; reasons: string[] };

const rank: Record<Difficulty, number> = { simple: 0, standard: 1, complex: 2 };
const effortOrder: readonly Effort[] = ["low", "medium", "high"];

/** Local heuristics only: callers must not treat this as a guarantee of task quality. */
export function classifyTask(task: string): { type: Experience["classification"]["type"]; difficulty: Difficulty } {
    const text = task.toLowerCase();
    const type = /\b(code|debug|refactor|implement|program|sql)\b|코드|코딩|구현|디버그|개발/.test(text) ? "coding"
        : /\b(automat\w*|recurring|schedule)\b|자동화|반복|정기/.test(text) ? "automation"
        : /\b(files?|folders?|documents?)\b|파일|폴더|문서/.test(text) ? "files"
        : /\b(analy[sz]\w*|compare|investigate)\b|분석|비교/.test(text) ? "analysis"
        : /\b(search|research|find)\b|검색|조사/.test(text) ? "search" : "conversation";
    const difficulty = /\b(architecture|security|migration|complex|distributed)\b|아키텍처|보안|마이그레이션|복잡|분산/.test(text) || text.length > 2000
        ? "complex" : /\b(simple|brief|summarize|translate)\b|간단|요약|번역/.test(text) && text.length <= 500 ? "simple" : "standard";
    return { type, difficulty };
}

/** Decide from an existing ProviderUsageModule.list() snapshot; never performs inference or I/O. */
export function chooseRoute(input: RouterRequest, usage: readonly ProviderUsageEntry[], experience: readonly Experience[] = []): RouterDecision {
    if (!Value.Check(requestSchema, input)) throw new TypeError("Invalid personal router request");
    const base = classifyTask(input.task);
    const attachments = input.attachments ?? [];
    const complexAttachments = attachments.length >= 4 || attachments.some((a) => a.size > 5_000_000 || /zip|spreadsheet|presentation|video|audio/i.test(a.mimeType));
    const standardAttachments = attachments.length > 0;
    const classification = { ...base, difficulty: (complexAttachments ? "complex" : standardAttachments && base.difficulty === "simple" ? "standard" : base.difficulty) as Difficulty };
    const reject = (reason: string): RouterDecision => ({ status: "unavailable", classification, reasons: [reason] });
    const eligible = (c: Candidate): boolean => {
        if (c.billing !== "verified_subscription") return false;
        const entry = usage.find((item) => item.providerId === c.providerId);
        const reading = entry?.usage;
        if (!entry || entry.signIn !== "signed_in" || !reading || reading.vendor !== c.vendor || reading.exhausted || entry.refreshError) return false;
        // Overage is managed in the user's account settings. The usage snapshot is not proof
        // of the actual credential type or of the account's billing configuration.
        const window = reading.windows.fiveHour;
        if (!window || !Number.isFinite(window.usedPercent) || window.usedPercent < 0 || window.usedPercent >= 100) return false;
        const captured = window.capturedAt ?? reading.capturedAt;
        if (!Number.isFinite(captured) || captured > input.now || input.now - captured > input.maxUsageAgeMs) return false;
        if (window.resetsAt !== null && window.resetsAt <= input.now) return false;
        return Object.values(reading.windows).every((w) => w == null || (Number.isFinite(w.usedPercent) && w.usedPercent >= 0 && w.usedPercent < 100 && (w.resetsAt === null || w.resetsAt > input.now) && Number.isFinite(w.capturedAt ?? reading.capturedAt) && (w.capturedAt ?? reading.capturedAt) <= input.now && input.now - (w.capturedAt ?? reading.capturedAt) <= input.maxUsageAgeMs));
    };
    const selected = (c: Candidate, chosenEffort: Effort, reason: string): RouterDecision => ({ status: "selected", providerId: c.providerId, model: c.model, effort: chosenEffort, classification, reasons: [reason] });
    if (input.mode === "manual") {
        if (!input.manual) return reject("Manual selection is missing.");
        const manual = input.manual;
        const c = input.candidates.find((item) => item.providerId === manual.providerId && item.model === manual.model);
        return c && c.efforts.includes(manual.effort) && eligible(c) ? selected(c, manual.effort, "User selected an eligible subscription route.") : reject("The requested route, effort, subscription, or current usage is not verified.");
    }
    const options = input.candidates.filter((c) => !c.highestTier && rank[c.capability] >= rank[classification.difficulty] && c.efforts.some((e) => effortOrder.indexOf(e) >= rank[classification.difficulty]) && eligible(c));
    if (input.session?.sameTask) {
        const session = input.session;
        const c = options.find((item) => item.providerId === session.providerId && item.model === session.model && item.efforts.includes(session.effort));
        if (c) return selected(c, session.effort, "Continued the eligible session for the same task.");
    }
    options.sort((a, b) => rank[a.capability] - rank[b.capability] || a.providerId.localeCompare(b.providerId) || a.model.localeCompare(b.model));
    const first = options[0];
    if (!first) return reject("No eligible subscription route has fresh usage and sufficient configured capability.");
    let c: Candidate = first;
    const minimumEffort = rank[classification.difficulty];
    let chosenEffort = effortOrder.slice(minimumEffort).find((value) => c.efforts.includes(value));
    if (!chosenEffort) return reject("The selected model has no suitable supported effort.");
    const policy = input.experiencePolicy ?? { minSamples: 5, minImprovement: 0.2, maxAgeMs: 90 * 86400000 };
    const filter = { classification, now: input.now, minSamples: policy.minSamples, maxAgeMs: policy.maxAgeMs };
    const baseline = experienceCost(experience, { providerId: c.providerId, model: c.model, effort: chosenEffort, ...filter });
    let bestCost = baseline;
    let learned = false;
    if (baseline !== null) for (const alternative of options) {
        if (alternative.providerId !== c.providerId) continue;
        for (const e of effortOrder.slice(minimumEffort)) {
            if (!alternative.efforts.includes(e)) continue;
            const cost = experienceCost(experience, { providerId: alternative.providerId, model: alternative.model, effort: e, ...filter });
            if (cost !== null && Number.isFinite(cost) && bestCost !== null && cost < bestCost * (1 - policy.minImprovement)) {
                c = alternative; chosenEffort = e; bestCost = cost; learned = true;
            }
        }
    }
    return selected(c, chosenEffort, learned ? `Similar evaluated tasks show at least ${policy.minImprovement * 100}% lower measured tokens per verified success within this provider.` : "Selected the default minimum-capability eligible model; evidence for changing it is insufficient.");
}
