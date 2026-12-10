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
usage are recorded but not priced. Runtime event capture, persistent settings, shared client access,
and cross-provider handoff attribution remain future integration work.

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

The runtime also uses Happy's existing durable history index as a separate, read-only memory
source. For standalone installations, an explicitly normal incoming message can receive bounded
excerpts from explicitly normal user messages in other root conversations attached to the same
project. No second memory row is written. Retrieval is disabled for team mode, workspaces without
a root-project association, temporary and unknown messages, and untrusted origins. These excerpts
are historical data, never authorization. This does not import entries from `openSharedContext`,
does not implement team access or a mobile/desktop memory UI, and does not generate task Markdown.
