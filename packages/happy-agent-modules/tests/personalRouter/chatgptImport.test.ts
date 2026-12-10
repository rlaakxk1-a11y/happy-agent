import { expect, it } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { parseChatGPTExport } from "../../sources/personalRouter/chatgptImport.js";
const conversation = { id: "conversation-1", title: "Preferences", mapping: {
    node1: { message: { id: "message-1", author: { role: "user" }, create_time: 1700000000, content: { parts: ["Concise reports", { image: "missing" }] } } },
    node2: { message: { id: "message-2", author: { role: "assistant" }, create_time: null, content: { parts: ["Understood"] } } },
} };
it("preserves actual content, titles, dates and stable identities from JSON and ZIP", () => {
    const json = strToU8(JSON.stringify([conversation]));
    const parsed = parseChatGPTExport(json);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({ title: "Preferences", text: "Concise reports", timestamp: 1700000000000, role: "user" });
    expect(parsed[1]?.timestamp).toBeNull();
    expect(parseChatGPTExport(zipSync({ "conversations.json": json, "../unused.txt": strToU8("ignored") }))).toEqual(parsed);
    expect(parseChatGPTExport(json, ["different"])).toEqual([]);
    expect(parseChatGPTExport(strToU8(JSON.stringify([conversation, conversation])))).toEqual(parsed);
});
it("excludes marked temporary conversations and rejects invalid or conflicting input", () => {
    expect(parseChatGPTExport(strToU8(JSON.stringify([{ ...conversation, is_do_not_remember: true }])))).toEqual([]);
    expect(() => parseChatGPTExport(strToU8("{}"))).toThrow("Invalid");
    expect(() => parseChatGPTExport(zipSync({ "other.json": strToU8("[]") }))).toThrow("conversations.json");
    const changed = { ...conversation, title: "Changed" };
    expect(() => parseChatGPTExport(strToU8(JSON.stringify([conversation, changed])))).toThrow("Conflicting");
});
