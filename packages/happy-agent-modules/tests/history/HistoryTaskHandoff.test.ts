import { expect, it } from "vitest";
import { HistoryModule } from "../../sources/history/HistoryModule.js";
import { moduleDatabase } from "../support/moduleDatabase.js";
it("replaces snapshots, deduplicates recipient context, and rolls receipts back with failed delivery", async () => {
    const history = new HistoryModule();
    const database = moduleDatabase(history.migrations, "task-handoff-history");
    await database.ready;
    const ctx = database.context;
    try {
        await history.saveTaskHandoff(ctx, "source", "# Task\nVerified result and artifact.md");
        await expect(ctx.inTx(async (tx) => {
            expect(await history.taskHandoffForDelivery(tx, "source", "target")).toContain("artifact.md");
            throw new Error("Delivery failed");
        })).rejects.toThrow("Delivery failed");
        expect(await ctx.inTx((tx) => history.taskHandoffForDelivery(tx, "source", "target"))).toContain("artifact.md");
        expect(await ctx.inTx((tx) => history.taskHandoffForDelivery(tx, "source", "target"))).toBeUndefined();
        expect(await ctx.inTx((tx) => history.taskHandoffForDelivery(tx, "source", "another"))).toContain("artifact.md");
        await history.saveTaskHandoff(ctx, "source", "# Task\nRevised result");
        expect(await ctx.inTx((tx) => history.taskHandoffForDelivery(tx, "source", "target"))).toContain("Revised result");
        expect(JSON.stringify(await history.message(ctx, "source", "personal-task-delivery-target"))).not.toContain("Revised result");
    } finally { database.close(); }
});
