import { createClient } from "@libsql/client";
import { Type, type Static } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";

const id = Type.String({ minLength: 1, maxLength: 128, pattern: "^[a-zA-Z0-9_-]+$" });
const text = Type.String({ maxLength: 16000 });
export const taskContextSchema = Type.Object({
    taskId: id, projectId: id, originalInstructions: Type.String({ minLength: 1, maxLength: 64000 }),
    objective: text, constraints: text, owner: text, model: text, changes: text, completed: text,
    validation: text, remaining: text, decisions: text, errors: text, files: text, skills: text, status: text,
    automaticRetries: Type.Integer({ minimum: 0, maximum: 2 }),
    automaticHandoffs: Type.Integer({ minimum: 0, maximum: 1 }),
}, { additionalProperties: false });
export type TaskContext = Static<typeof taskContextSchema>;
const memorySchema = Type.Object({
    id, projectId: id, text: Type.String({ minLength: 1, maxLength: 16000 }),
    source: Type.String({ minLength: 1, maxLength: 256 }), conversationId: id,
    timestamp: Type.Integer({ minimum: 0 }), temporary: Type.Boolean(),
}, { additionalProperties: false });
export type SharedMemory = Static<typeof memorySchema>;

/** Isolated storage primitive; the caller must enforce authenticated project access. */
export async function openSharedContext(path: string) {
    if (!path.startsWith("/") || path.includes("?") || path.includes("#")) throw new Error("An absolute local SQLite path is required");
    const db = createClient({ url: `file:${path}` });
    await db.execute("CREATE TABLE IF NOT EXISTS router_task_context (project_id TEXT NOT NULL, task_id TEXT NOT NULL, version INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(project_id, task_id))");
    await db.execute("CREATE TABLE IF NOT EXISTS router_memory (project_id TEXT NOT NULL, id TEXT NOT NULL, timestamp INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(project_id, id))");
    await db.execute("CREATE INDEX IF NOT EXISTS router_memory_date ON router_memory(project_id, timestamp DESC)");
    const parse = <T>(schema: Parameters<typeof Value.Check>[0], raw: unknown): T => {
        const parsed: unknown = JSON.parse(String(raw));
        if (!Value.Check(schema, parsed)) throw new Error("Invalid stored shared context");
        return parsed as T;
    };
    return {
        async createTask(task: TaskContext) {
            if (!Value.Check(taskContextSchema, task)) throw new TypeError("Invalid task context");
            await db.execute({ sql: "INSERT INTO router_task_context VALUES (?, ?, 1, ?)", args: [task.projectId, task.taskId, JSON.stringify(task)] });
        },
        async readTask(projectId: string, taskId: string) {
            if (!Value.Check(id, projectId) || !Value.Check(id, taskId)) throw new TypeError("Invalid task identity");
            const result = await db.execute({ sql: "SELECT version, payload FROM router_task_context WHERE project_id=? AND task_id=?", args: [projectId, taskId] });
            const row = result.rows[0];
            return row ? { version: Number(row.version), task: parse<TaskContext>(taskContextSchema, row.payload) } : null;
        },
        async updateTask(task: TaskContext, version: number) {
            if (!Value.Check(taskContextSchema, task) || !Number.isSafeInteger(version) || version < 1) throw new TypeError("Invalid task update");
            // The original request and automatic budgets cannot be silently rewritten or reduced.
            const result = await db.execute({ sql: "UPDATE router_task_context SET payload=?, version=version+1 WHERE project_id=? AND task_id=? AND version=? AND json_extract(payload, '$.originalInstructions')=? AND json_extract(payload, '$.automaticRetries')<=? AND json_extract(payload, '$.automaticHandoffs')<=?", args: [JSON.stringify(task), task.projectId, task.taskId, version, task.originalInstructions, task.automaticRetries, task.automaticHandoffs] });
            if (result.rowsAffected !== 1) throw new Error("Task changed, does not exist, or violates task invariants");
            return version + 1;
        },
        async saveMemory(memory: SharedMemory) {
            if (!Value.Check(memorySchema, memory)) throw new TypeError("Invalid memory");
            if (memory.temporary) throw new Error("Temporary conversations cannot be saved as memory");
            await db.execute({ sql: "INSERT INTO router_memory VALUES (?, ?, ?, ?) ON CONFLICT(project_id, id) DO UPDATE SET timestamp=excluded.timestamp, payload=excluded.payload WHERE excluded.timestamp > router_memory.timestamp", args: [memory.projectId, memory.id, memory.timestamp, JSON.stringify(memory)] });
        },
        async searchMemory(input: { projectId: string; query: string; from: number; to: number; limit: number }): Promise<SharedMemory[]> {
            if (!Value.Check(id, input.projectId) || typeof input.query !== "string" || input.query.length > 256 || !Number.isSafeInteger(input.from) || !Number.isSafeInteger(input.to) || input.from < 0 || input.to < input.from || !Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100) throw new TypeError("Invalid memory search");
            const q = input.query.replace(/\s/g, "").toLowerCase().replace(/[\\%_]/g, "\\$&");
            const rows = await db.execute({ sql: "SELECT payload FROM router_memory WHERE project_id=? AND timestamp>=? AND timestamp<=? AND replace(lower(json_extract(payload, '$.text')), ' ', '') LIKE ? ESCAPE '\\' ORDER BY timestamp DESC, id LIMIT ?", args: [input.projectId, input.from, input.to, `%${q}%`, input.limit] });
            return rows.rows.map((row) => parse<SharedMemory>(memorySchema, row.payload));
        },
        async deleteMemory(projectId: string, memoryId: string) {
            if (!Value.Check(id, projectId) || !Value.Check(id, memoryId)) throw new TypeError("Invalid memory identity");
            await db.execute({ sql: "DELETE FROM router_memory WHERE project_id=? AND id=?", args: [projectId, memoryId] });
        },
        close() { db.close(); },
    };
}

/** Markdown is rendered from the authoritative SQLite state and is never authorization. */
export function renderTaskDocuments(task: TaskContext): { project: string; handoff: string; history: string } {
    if (!Value.Check(taskContextSchema, task)) throw new TypeError("Invalid task context");
    return {
        project: `# Project ${task.taskId}\n\n## Original user instructions\n${task.originalInstructions}\n\n## Objective\n${task.objective}\n\n## Constraints\n${task.constraints}\n`,
        handoff: `# Handoff ${task.taskId}\n\n## Owner and model\n${task.owner} ${task.model}\n\n## Changes\n${task.changes}\n\n## Completed (verification: ${task.validation})\n${task.completed}\n\n## Remaining\n${task.remaining}\n\n## Errors\n${task.errors}\n\n## Files\n${task.files}\n\n## Skills\n${task.skills}\n\n## Status\n${task.status}\n`,
        history: `# History ${task.taskId}\n\n## Decisions\n${task.decisions}\n\n## Errors and attempts\n${task.errors}\n`,
    };
}
