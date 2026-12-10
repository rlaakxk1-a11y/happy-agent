import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { openSharedContext, renderTaskDocuments, type TaskContext } from "../../sources/personalRouter/index.js";

const task: TaskContext = { taskId: "task1", projectId: "project1", originalInstructions: "중요 원문 유지", objective: "목표", constraints: "필수 조건", owner: "GPT", model: "model1", changes: "", completed: "진행", validation: "not verified", remaining: "남은 일", decisions: "판단", errors: "", files: "a.ts", skills: "", status: "active", automaticRetries: 0, automaticHandoffs: 0 };
describe("local shared task context", () => {
    it("restores a task and refuses stale changes, rewritten instructions or reset counters", async () => {
        const dir = await mkdtemp(join(tmpdir(), "shared-context-"));
        try {
            const path = join(dir, "state.db");
            const a = await openSharedContext(path);
            await a.createTask(task);
            const b = await openSharedContext(path);
            expect(await b.readTask("project1", "task1")).toMatchObject({ version: 1, task });
            await a.updateTask({ ...task, owner: "Claude", automaticRetries: 1, automaticHandoffs: 1 }, 1);
            await expect(b.updateTask(task, 1)).rejects.toThrow();
            await expect(b.updateTask({ ...task, originalInstructions: "changed", automaticRetries: 1, automaticHandoffs: 1 }, 2)).rejects.toThrow();
            await expect(b.updateTask(task, 2)).rejects.toThrow();
            const current = await b.readTask("project1", "task1");
            expect(renderTaskDocuments(current!.task).project).toContain("중요 원문 유지");
            expect(renderTaskDocuments(current!.task).handoff).toContain("not verified");
            a.close(); b.close();
            const reopened = await openSharedContext(path);
            expect((await reopened.readTask("project1", "task1"))?.task.owner).toBe("Claude");
            reopened.close();
        } finally { await rm(dir, { recursive: true, force: true }); }
    });
    it("isolates projects, finds Korean text, prefers newer updates, excludes temporary data and deletes search results", async () => {
        const dir = await mkdtemp(join(tmpdir(), "shared-memory-"));
        try {
            const store = await openSharedContext(join(dir, "state.db"));
            const memory = { id: "m1", projectId: "project1", text: "업무 규칙은 한국어 보고", source: "user", conversationId: "chat1", timestamp: 100, temporary: false };
            await store.saveMemory(memory);
            await store.saveMemory({ ...memory, text: "오래된 규칙", timestamp: 99 });
            await expect(store.saveMemory({ ...memory, id: "temporary", temporary: true })).rejects.toThrow();
            const query = { projectId: "project1", query: "업무규칙", from: 0, to: 1000, limit: 10 };
            expect((await store.searchMemory(query))[0]?.text).toBe(memory.text);
            expect(await store.searchMemory({ ...query, projectId: "project2" })).toHaveLength(0);
            await store.deleteMemory("project1", "m1");
            expect(await store.searchMemory(query)).toHaveLength(0);
            store.close();
        } finally { await rm(dir, { recursive: true, force: true }); }
    });
});
