import { usageRunSummarySchema, type UsageRunSummary } from "../usage/index.js";
import { Value } from "@sinclair/typebox/value";
import { experienceSchema, type Experience } from "./experience.js";

/** Prepare an experience from existing per-run accounting; the caller owns event subscriptions. */
export function captureUsage(record: Experience, runs: readonly UsageRunSummary[]): Experience {
    if (!Value.Check(experienceSchema, record)) throw new TypeError("Invalid experience");
    const seen = new Set<string>();
    let total = 0;
    let matched = false;
    for (const run of runs) {
        if (!Value.Check(usageRunSummarySchema, run)) throw new TypeError("Invalid usage summary");
        const key = JSON.stringify([run.agentId, run.runId]);
        if (seen.has(key)) continue;
        seen.add(key);
        const tokens = run.usage[record.providerId]?.[record.model];
        if (tokens) { total += tokens.input + tokens.output; matched = true; }
    }
    if (!Number.isSafeInteger(total)) throw new RangeError("Usage total exceeds safe integer");
    return { ...record, tokens: matched ? total : null };
}
