import { ConfigModule, isNativeSubscriptionProvider } from "../config/index.js";
import { autoModelAllowed } from "./integrationPolicy.js";
import type { RouterRequest } from "./personalRouter.js";

/** Shared subscription eligibility and curated-model filtering for all personal routing. */
export async function subscriptionCandidates(config: ConfigModule): Promise<RouterRequest["candidates"]> {
    const candidates: RouterRequest["candidates"] = [];
    const checked = new Map<string, boolean>();
    for (const model of config.visibleModels) {
        const vendor = config.providerType(model.providerId);
        if (vendor !== "codex" && vendor !== "claude") continue;
        let verified = checked.get(model.providerId);
        if (verified === undefined) {
            const provider = await config.resolveProviderUnchecked(model.providerId, model.id).catch(() => null);
            verified = isNativeSubscriptionProvider(provider);
            checked.set(model.providerId, verified);
        }
        const efforts = model.effortLevels.filter((effort): effort is "low" | "medium" | "high" =>
            (effort === "low" || effort === "medium" || effort === "high") &&
            autoModelAllowed({ vendor, model: model.id, effort, supportedEfforts: [effort], modelAvailable: true, subscriptionVerified: verified }));
        if (!efforts.length) continue;
        const capability = /luna|haiku/i.test(model.id) ? "simple" : /terra|sonnet/i.test(model.id) ? "standard" : "complex";
        candidates.push({ providerId: model.providerId, vendor, model: model.id, capability, efforts, highestTier: false, billing: "verified_subscription" });
    }
    return candidates;
}
