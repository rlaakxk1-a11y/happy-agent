/** Recognizes direct requests only. Quoted, negated and contextual requests stay with the agent. */
export function explicitMemoryAction(text: string): "remember" | "share" | undefined {
    const request = text.trim();
    if (/^(?:공통 기억에 (?:저장|등록)해\s*줘|다른 (?:채팅|프로젝트)(?:에서도|와) 공유해\s*줘)\s*[:：]\s*\S/u.test(request)
        || /^(?:share (?:this|the following) (?:across projects|with all chats))\s*:\s*\S/iu.test(request)) return "share";
    if (/^(?:기억해\s*줘|이 내용을 기억해\s*줘|다음을 기억해\s*줘)\s*[:：]\s*\S/u.test(request)
        || /^remember (?:this|the following)\s*:\s*\S/iu.test(request)) return "remember";
    return undefined;
}
