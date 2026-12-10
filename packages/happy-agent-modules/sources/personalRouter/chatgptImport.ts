import { createHash } from "node:crypto";
import { unzipSync, strFromU8 } from "fflate";
import { Type, type Static } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";

const messageSchema = Type.Object({
    id: Type.Optional(Type.String()),
    author: Type.Object({ role: Type.String() }),
    create_time: Type.Optional(Type.Union([Type.Number(), Type.Null()])),
    content: Type.Object({ text: Type.Optional(Type.String()), parts: Type.Optional(Type.Array(Type.Unknown())) }),
});
const conversationSchema = Type.Object({
    id: Type.Optional(Type.String({ minLength: 1, maxLength: 1024 })), conversation_id: Type.Optional(Type.String({ minLength: 1, maxLength: 1024 })),
    title: Type.Optional(Type.String({ maxLength: 1024 })),
    is_do_not_remember: Type.Optional(Type.Boolean()),
    mapping: Type.Record(Type.String(), Type.Object({ message: Type.Optional(Type.Union([messageSchema, Type.Null()])) })),
});
const exportSchema = Type.Array(conversationSchema, { maxItems: 10000 });
export interface ImportedMessage { id: string; conversationId: string; title: string; role: "user" | "assistant"; text: string; timestamp: number | null; }
const MAX_BYTES = 20 * 1024 * 1024;
/** Reads only conversations.json from ZIP, without extracting paths onto disk. */
export function parseChatGPTExport(bytes: Uint8Array, conversationIds?: readonly string[]): ImportedMessage[] {
    if (bytes.byteLength > MAX_BYTES) throw new Error("Export exceeds 20 MiB.");
    let json: string;
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
        let total = 0;
        const entries = unzipSync(bytes, { filter: (entry) => {
            if (entry.name !== "conversations.json") return false;
            total += entry.originalSize;
            if (total > MAX_BYTES) throw new Error("Expanded conversations exceed 20 MiB.");
            return true;
        } });
        if (!entries["conversations.json"]) throw new Error("ZIP must contain conversations.json.");
        json = strFromU8(entries["conversations.json"]);
    } else json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const data: unknown = JSON.parse(json);
    if (!Value.Check(exportSchema, data)) throw new Error("Invalid ChatGPT conversation export.");
    const selected = conversationIds === undefined ? undefined : new Set(conversationIds);
    const records = new Map<string, ImportedMessage>();
    for (const conversation of data as Static<typeof exportSchema>) {
        if (conversation.is_do_not_remember === true) continue;
        const conversationId = conversation.id ?? conversation.conversation_id;
        if (!conversationId) throw new Error("Conversation identity is missing.");
        if (selected && !selected.has(conversationId)) continue;
        for (const [nodeId, node] of Object.entries(conversation.mapping)) {
            const message = node.message;
            if (!message || (message.author.role !== "user" && message.author.role !== "assistant")) continue;
            const text = (message.content.parts ?? []).filter((part) => typeof part === "string").join("\n") || message.content.text || "";
            if (!text.trim()) continue;
            if (text.length > 16000) throw new Error("A message exceeds 16000 characters.");
            const rawTime = message.create_time;
            const timestamp = rawTime == null ? null : Math.round(rawTime * 1000);
            if (timestamp !== null && (!Number.isSafeInteger(timestamp) || timestamp < 0 || timestamp > 8_640_000_000_000_000)) throw new Error("Invalid message date.");
            const id = `chatgpt-${createHash("sha256").update(JSON.stringify([conversationId, message.id ?? nodeId])).digest("hex")}`;
            const record: ImportedMessage = { id, conversationId, title: conversation.title ?? "Untitled conversation", role: message.author.role, text, timestamp };
            const prior = records.get(id);
            if (prior && JSON.stringify(prior) !== JSON.stringify(record)) throw new Error("Conflicting duplicate export messages.");
            records.set(id, record);
            if (records.size > 10000) throw new Error("Import exceeds 10000 messages.");
        }
    }
    return [...records.values()];
}
