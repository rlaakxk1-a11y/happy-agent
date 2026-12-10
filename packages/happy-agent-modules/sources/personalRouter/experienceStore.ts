import { createClient } from "@libsql/client";
import { Value } from "@sinclair/typebox/value";
import { Type, type Static } from "@sinclair/typebox";
import { experienceSchema, type Experience } from "./experience.js";

export const experienceSettingsSchema = Type.Object({ minSamples: Type.Integer({ minimum: 2, maximum: 1000 }), minImprovement: Type.Number({ minimum: 0, exclusiveMaximum: 1 }), maxAgeMs: Type.Integer({ minimum: 1 }) }, { additionalProperties: false });
export type ExperienceSettings = Static<typeof experienceSettingsSchema>;
const defaultSettings: ExperienceSettings = { minSamples: 5, minImprovement: 0.2, maxAgeMs: 90 * 86400000 };

/** Independent local SQLite store. Callers own its lifecycle and authorization. */
export async function openExperienceStore(path: string) {
    if (!path.startsWith("/") || path.includes("?" ) || path.includes("#")) throw new Error("An absolute local SQLite path is required");
    const db = createClient({ url: `file:${path}` });
    await db.execute(`CREATE TABLE IF NOT EXISTS personal_router_experience (
        task_id TEXT NOT NULL, provider_id TEXT NOT NULL, model TEXT NOT NULL, effort TEXT NOT NULL,
        recorded_at INTEGER NOT NULL, payload TEXT NOT NULL,
        PRIMARY KEY (task_id, provider_id, model, effort))`);
    await db.execute("CREATE INDEX IF NOT EXISTS personal_router_experience_recent ON personal_router_experience(recorded_at)");
    await db.execute("CREATE TABLE IF NOT EXISTS personal_router_settings (id INTEGER PRIMARY KEY CHECK(id = 1), payload TEXT NOT NULL)");
    function validate(record: Experience) {
        if (!Value.Check(experienceSchema, record) || record.recordedAt === undefined) throw new TypeError("Invalid or undated router experience");
    }
    const statement = (record: Experience) => ({
        sql: "INSERT INTO personal_router_experience(task_id, provider_id, model, effort, recorded_at, payload) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(task_id, provider_id, model, effort) DO UPDATE SET recorded_at=excluded.recorded_at, payload=excluded.payload",
        args: [record.taskId, record.providerId, record.model, record.effort, record.recordedAt!, JSON.stringify(record)],
    });
    return {
        async getSettings(): Promise<ExperienceSettings> {
            const result = await db.execute("SELECT payload FROM personal_router_settings WHERE id = 1");
            if (!result.rows.length) return { ...defaultSettings };
            const data: unknown = JSON.parse(String(result.rows[0]!.payload));
            if (!Value.Check(experienceSettingsSchema, data)) throw new Error("Invalid stored router settings");
            return data;
        },
        async setSettings(settings: ExperienceSettings) {
            if (!Value.Check(experienceSettingsSchema, settings)) throw new TypeError("Invalid router settings");
            await db.execute({ sql: "INSERT INTO personal_router_settings(id, payload) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload", args: [JSON.stringify(settings)] });
        },
        async record(record: Experience) { validate(record); await db.execute(statement(record)); },
        async listRecent(since: number, limit = 1000): Promise<Experience[]> {
            if (!Number.isSafeInteger(since) || since < 0 || !Number.isInteger(limit) || limit < 1 || limit > 10000) throw new RangeError("Invalid experience query");
            const result = await db.execute({ sql: "SELECT payload FROM personal_router_experience WHERE recorded_at >= ? ORDER BY recorded_at DESC, task_id, provider_id, model, effort LIMIT ?", args: [since, limit] });
            return result.rows.map((row) => { const value: unknown = JSON.parse(String(row.payload)); if (!Value.Check(experienceSchema, value) || value.recordedAt === undefined) throw new Error("Invalid stored experience"); return value; });
        },
        async backup(): Promise<Experience[]> {
            const count = await db.execute("SELECT COUNT(*) AS count FROM personal_router_experience");
            if (Number(count.rows[0]?.count) > 10000) throw new RangeError("Backup exceeds 10000 records");
            return this.listRecent(0, 10000);
        },
        async restore(records: readonly Experience[]) {
            if (records.length > 10000) throw new RangeError("Backup exceeds 10000 records");
            for (const record of records) validate(record);
            if (records.length) await db.batch(records.map(statement), "write");
        },
        async backupBundle() {
            // A read transaction keeps the settings and records in one consistent snapshot.
            const tx = await db.transaction("read");
            try {
                const rows = await tx.execute("SELECT payload FROM personal_router_experience ORDER BY recorded_at DESC, task_id LIMIT 10001");
                if (rows.rows.length > 10000) throw new RangeError("Backup exceeds 10000 records");
                const records = rows.rows.map((row) => {
                    const data: unknown = JSON.parse(String(row.payload));
                    if (!Value.Check(experienceSchema, data) || data.recordedAt === undefined) throw new Error("Invalid stored experience");
                    return data;
                });
                const settingsRows = await tx.execute("SELECT payload FROM personal_router_settings WHERE id=1");
                const settings: unknown = settingsRows.rows.length ? JSON.parse(String(settingsRows.rows[0]!.payload)) : defaultSettings;
                if (!Value.Check(experienceSettingsSchema, settings)) throw new Error("Invalid stored router settings");
                await tx.commit();
                return { version: 1 as const, records, settings };
            } catch (error) { await tx.rollback(); throw error; }
        },
        async restoreBundle(bundle: { version: 1; records: readonly Experience[]; settings: ExperienceSettings }) {
            if (bundle.version !== 1 || !Array.isArray(bundle.records) || bundle.records.length > 10000 || !Value.Check(experienceSettingsSchema, bundle.settings)) throw new TypeError("Invalid router backup");
            for (const record of bundle.records) validate(record);
            await db.batch([...bundle.records.map(statement), { sql: "INSERT INTO personal_router_settings(id, payload) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload", args: [JSON.stringify(bundle.settings)] }], "write");
        },
        async reset() { await db.execute("DELETE FROM personal_router_experience"); },
        close() { db.close(); },
    };
}
