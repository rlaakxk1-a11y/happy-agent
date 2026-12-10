import { expect, it } from "vitest";
import { explicitMemoryAction } from "../../sources/personalRouter/memoryRequest.js";
it("recognizes explicit requests without classifying quoted or negated prose", () => {
    expect(explicitMemoryAction("기억해줘: 보고서는 짧게")).toBe("remember");
    expect(explicitMemoryAction("Remember this: I prefer concise reports")).toBe("remember");
    expect(explicitMemoryAction("공통 기억에 저장해줘: 보고서는 짧게")).toBe("share");
    expect(explicitMemoryAction("Share this across projects: concise reports")).toBe("share");
    for (const text of ['"기억해줘: 비밀"', "기억하지 마: 비밀", "Do not remember this: secret", "What does remember this mean?", "기억해줘:"]) {
        expect(explicitMemoryAction(text)).toBeUndefined();
    }
});
