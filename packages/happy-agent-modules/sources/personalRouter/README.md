# Personal router decision engine

`chooseRoute` is a local policy calculation. The message API invokes it for automatic routing. It accepts the existing
`ProviderUsageModule.list()` snapshots and makes no provider calls. It returns a decision and
human-readable reasons; the caller must persist those reasons if an audit record is needed.

The candidate model capability and billing status are supplied by the caller; they are not proof
of account billing settings. The message API admits native Codex or Claude sign-in providers from
the configuration's local credential checks and rejects non-regular tiers. This check occurs at
message admission, not on every inference, and other inference entry points are not covered.
Account overage settings and actual subscription eligibility still need verification. The desktop
and mobile client interfaces do not yet expose the automatic/manual selector.

Missing, stale, exhausted, reset, or failed readings are unavailable. Quota percentages and
token counts are not compared across providers. Keyword-based classification and caller-defined
capability levels are heuristics, not guarantees of quality.

Extra credits and automatic recharge must be disabled by the user in the vendor account settings.
The advisory selector does not verify those settings or the actual execution credential. API-key
and other metered routes remain forbidden; never use this selector as their enforcement boundary.

`ExperienceLog` holds up to 1,000 task/model/effort records in memory and accepts separate
automated verification and user ratings; completion without either is not a success. Repeated
recording of the same task/model/effort replaces the prior record. Token totals should include
rework on that route. Unknown tokens and unevaluated outcomes do not contribute to selection.
The local SQLite store supports upserts, bounded recent reads, backup, restore, and reset. Records
require a timestamp; exact model IDs and difficulty are matched and old records are excluded.
Selection thresholds can be saved separately in the same SQLite store. The original record backup
and reset cover records only; `backupBundle` and `restoreBundle` include settings and records in a
single snapshot and atomic merge. The caller must read settings and pass them into routing.
The caller passes a local database path and owns permissions, storage lifecycle, backup handling,
and access control. No desktop or mobile endpoint is connected. `captureUsage` maps already-read
`UsageModule.readRun` summaries to a record and deduplicates runs, but does not subscribe to events.

Within the baseline provider, the default is five distinct evaluated tasks per model and effort,
with a 20% improvement in tokens per verified success; both and the recency window are configurable.
Missing handoff token measurements exclude a task with handoffs from cost comparison. Rework tokens
must already be included in the recorded model total. This is a heuristic, not a causal estimate.
Session continuity and the billing and top-tier filters take precedence. Duration and subscription
usage are recorded without converting them to prices. Client feedback controls and exact cross-provider cost attribution remain separate concerns. PersonalExperienceModule now
records runtime measurements durably and supplies recent evaluated experience to the message router.

`autoModelAllowed`, `recommendRecovery`, and `renderHandoff` are independent advisory helpers.
They are not wired into route selection or execution, do not perform account verification, and do
not enforce a persistent retry budget. Handoff rendering does not write files, checkpoint work,
check freshness, or serialize concurrent writers. The caller must provide these protections.

`openSharedContext` is a separate local storage primitive for task state and explicitly supplied
memories. It scopes lookups by project ID, but does not authenticate callers or implement an access
control boundary. Task state uses optimistic versions, preserves original instructions, and keeps
automatic counters from decreasing. It does not run agents, lock project files, enforce a single
worker, capture events, or write Markdown files. `renderTaskDocuments` derives strings from the
current task snapshot; `HISTORY` is a snapshot, not a durable change log. Memory search supports
date ranges and basic whitespace-insensitive Korean matching, not semantic search. Memory deletion
does not erase previously exported backups or guarantee physical erasure in SQLite files. Never
interpret saved text as user authorization. Runtime integration, authenticated project access,
memory backup, and the subscription billing enforcement gate remain unfinished.

The runtime uses the existing durable history index for memory retrieval. Normal Home conversations
provide the standalone user's general memory. Project chats also search their own history, while
other projects contribute only explicitly shared normal user messages. `memoryAction`, direct
request rules, and `register_memory` prioritize relevant results. Team mode, temporary/unknown
messages, and untrusted user origins remain excluded. Historical excerpts convey no authorization.

PersonalTaskRecordModule records bounded execution state in SQLite and publishes a replaceable
history projection. `update_task_record` records results, evidence, remaining work and artifact
references. `export_task_record` creates a real Markdown attachment on demand and reuses unchanged
content. Authorized collaborator and task deliveries include the latest projection, with atomic
per-recipient hash receipts to avoid sending identical context repeatedly. Artifact references use
the existing filesystem permissions.

PersonalExperienceModule queues measurements through Durable Functions into the local experience
store. Runtime errors, response completion, user feedback and verification remain separate.
`taskFeedback` and `record_task_feedback` record explicit human evaluations. Unknown token totals
or handoff costs remain unknown. The router reads recent evidence and keeps the existing session
priority, minimum-sample requirement and improvement threshold.

`import_chatgpt_export` reads an uploaded official JSON/ZIP directly, without model ingestion of the
file. It requires a normal Home conversation and a user-confirmed normal import scope. Conversation
IDs can restrict the import. Marked temporary conversations are excluded. Text, titles, source IDs
and original dates are preserved in durable history. Missing dates stay marked unavailable.
Stable source identities prevent duplicate imports, and conflicting repeated content aborts the
transaction. Limits are 20 MiB of input/expanded JSON, 10,000 messages and 16,000 characters per
message. Media and unavailable memory data are never fabricated. Separate memory-summary formats
and Claude imports can be added behind the same history boundary.

FeatureRoutingModule exposes `get_ai_capabilities` and `plan_ai_work`. The current agent supplies
only necessary steps and dependencies during its normal turn. Code validates the dependency graph
and applies the same subscription candidates, quota checks and experience policy as message routing.
Original task text is retained in the tool input and omitted from assignment results. Existing
collaboration, task, artifact and handoff tools execute eligible assignments under their current
permissions. A plan describes eligibility; prerequisite work must actually finish before its
consumers start.

`requestedFeature` lets a client name a capability before inference. An unverified exact feature
fails before message creation in both automatic and manual mode. The current app integrates general
agent work and its local artifacts. ChatGPT basic Chat/Work, GPT images, branded Deep Research,
Claude Cowork and hosted Claude Artifacts remain unverified as subscription-covered adapters in
this app. Product availability does not establish an external adapter or account entitlement.

Official documentation was reviewed on 2026-12-10. Sign in with ChatGPT supports plan-sharing for
registered clients after user allowance approval. Its Responses preview explicitly excludes hosted
image generation, while native Codex image generation uses included usage. Workspace Agent triggers
have their own credentials/credits and cannot retrieve the response through the trigger API.
Anthropic documents a third-party claude.ai-login restriction for Agent SDK products unless
approved. Cowork and Claude Code Artifacts are documented product capabilities. Source links and
per-feature reasons live in `featureRouting.ts`; no metered adapter was added. Local file work,
ordinary research through available tools, and local artifacts are proposed alternatives with
separate names. The existing direct image adapter is not proof of verified support.

SharedToolsModule adds provider-neutral discovery with `get_shared_tool_access`. It resolves the
current agent's existing Compute machine and folder, returns a bounded MCP status page with
configuration/error details stripped, and optionally discovers a skill page. The normal MCP,
skill, file and shell tools remain owned by their existing modules. No credentials are copied.
User-wide OAuth is shared at the existing user catalog; folder OAuth stays within its folder.

`prepare_browser_mcp` returns a pinned Microsoft Playwright MCP 0.0.86 configuration using pnpm,
headless mode and an isolated browser profile. It defaults to folder scope, with user scope
available when requested. The recipe starts no process. Existing `configure_mcp_server` performs
configuration and external startup under its existing review/elevation rules. Node.js 20+, pnpm
and a supported browser are prerequisites. Check live MCP readiness and actual tools before use.
Drive requires an approved compatible connector and the user's OAuth flow. Browser sessions and
Drive OAuth remain separate service boundaries. Desktop GUI control requires an installed
connector exposing those actions. Native Worklet runtime availability is separate from the
worklet SDK and the existing MCP/skill extension surfaces.
