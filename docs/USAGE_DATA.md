# LLM Agentic-Coding Usage Data — Local Data Dictionary

Reverse-engineered from this Mac on 2026-06-29. Covers three tools: **OpenAI Codex CLI**, **Claude Code**, and **Cursor**. All paths absolute. All inspection was READ-ONLY (SQLite opened with `?immutable=1`).

> **Token-availability TL;DR:** Claude Code and Codex record full token usage. **Cursor records NO token counts** (its `tokenCount` field exists but is always `{0,0}` for the `composer-2.5` model) — Cursor only exposes **lines suggested/accepted** and **AI-code-block counts**. **No tool stores a populated cost figure** (Claude `costUSD`=0, Codex `models_cache.json` has no pricing); cost must be derived from an external price table.

---

## A) OpenAI Codex CLI — `/Users/dan/.codex/`

Local Codex footprint is small for *usage*: exactly **1 session / 1 thread**. (The 2.8 GB dir size is mostly `claude-import/` (2.3 GB, a mirror of `~/.claude`) and `skills/` (442 MB) — not Codex usage data.)

### A1. `state_5.sqlite` — primary usage store (authoritative per-thread totals)
Open read-only: `sqlite3 "file:/Users/dan/.codex/state_5.sqlite?immutable=1"`

Table **`threads`** — one row per Codex session.

| field | type | meaning |
|---|---|---|
| `id` | TEXT | thread/session UUID (matches rollout filename + history `session_id`) |
| `rollout_path` | TEXT | absolute path to the session's `rollout-*.jsonl` |
| `created_at` / `updated_at` | INTEGER (unix **sec**) | session start / last activity |
| `created_at_ms`/`updated_at_ms` | INTEGER (unix ms) | ms-precision variants |
| `source` / `thread_source` | TEXT | e.g. `cli` |
| `model` | TEXT | e.g. `gpt-5.5` |
| `model_provider` | TEXT | e.g. `openai` |
| `reasoning_effort` | TEXT | e.g. `xhigh` |
| `cwd` | TEXT | working dir (project) |
| `tokens_used` | INTEGER | **cumulative total tokens for the thread** |
| `title` / `first_user_message` | TEXT | session title + first prompt (⚠ prompt text) |
| `git_branch` / `git_sha` / `git_origin_url` | TEXT | repo context |
| `cli_version` | TEXT | e.g. `0.130.0` |
| `archived`, `has_user_event`, `agent_nickname`, `agent_role`, `agent_path`, `memory_mode` | mixed | agent/archival metadata |

Other tables (agent/skillify infra, not usage): `agent_jobs`, `agent_job_items`, `jobs`, `thread_dynamic_tools`, `thread_goals`, `thread_spawn_edges`, `stage1_outputs`, `backfill_state`, `remote_control_enrollments`.

**Volume:** 1 thread. `gpt-5.5` / `openai`, `tokens_used = 14,401,658`, cwd `/Users/dan`, reasoning `xhigh`, cli `0.130.0`. Date range 2026-05-16 → 2026-05-20 (created→updated).

### A2. `sessions/YYYY/MM/DD/rollout-*.jsonl` — granular event stream (token time-series)
Glob: `/Users/dan/.codex/sessions/**/rollout-*.jsonl`. Currently **1 file**, **908 lines**, 1.6 MB, dated `2026-05-16`.

Every line: `{ "timestamp": ISO8601, "type": <str>, "payload": {...} }`.

`type` distribution: `session_meta`(1), `turn_context`(22), `response_item`(571), `event_msg`(313), `compacted`(1).

**`event_msg` payloads** (`payload.type`): `token_count`(136), `agent_message`(61), `task_started`(23), `task_complete`(21), `web_search_end`(34), `patch_apply_end`(6), `user_message`(27), `mcp_tool_call_end`(2), `turn_aborted`(2), `context_compacted`(1).

**`token_count` payload** — the usage signal, emitted per turn (cumulative + delta):
```
payload.info.total_token_usage = { input_tokens, cached_input_tokens, output_tokens, reasoning_output_tokens, total_tokens }
payload.info.last_token_usage  = { ...same fields, this-turn delta... }
payload.info.model_context_window
payload.rate_limits = { limit_id, plan_type, credits{...}, primary, secondary }   // plan_type e.g. "business"
```
Each carries the line's ISO `timestamp` → a true per-turn token time-series is reconstructable. (First `token_count` of a session has null totals.)

**`response_item` payloads** (`payload.type`): `function_call`(154) + `function_call_output`(154) → **tool calls**; `message`(97); `reasoning`(120); `web_search_call`(34); `custom_tool_call`(6)+output(6).

**`session_meta` payload:** `{ id, timestamp, cwd, originator (codex-tui), cli_version, source, thread_source, model_provider, base_instructions, instructions }`.

### A3. Smaller Codex files
| path | format | content |
|---|---|---|
| `history.jsonl` | JSONL, 28 lines | prompt history: `{session_id, ts(unix sec), text}` ⚠ prompt text. ts 2026-05-16→05-20 |
| `models_cache.json` | JSON, 196 KB | model catalog: `models[].{slug, display_name, context_window, max_context_window, supported_reasoning_levels, service_tiers, ...}`. **No pricing/cost fields.** |
| `version.json` | JSON | `{latest_version, last_checked_at, dismissed_version}` |
| `hooks.json` | JSON | skillify/post-edit hook config (no usage) |
| `skillify/ledger.jsonl` | JSONL, 1 line | skill-candidate log: `{ts, session_id, project, cwd, intent, action_count, tools, files, summary_line}` (same schema across all 3 tools) |
| `logs_2.sqlite` | SQLite, 8 MB | debug `logs` table (`ts, level, target, feedback_log_body, module_path, file, line, thread_id, process_uuid`). Diagnostic, not usage; could mine for activity timing but noisy. |
| `claude-import/full/` | dir, 2.3 GB | **mirror of `~/.claude`** imported into Codex; its `history.jsonl` (3991 lines) is Claude Code prompt history, not Codex. Treat as duplicate/derived — ignore for Codex metrics. |

**Codex gotchas:** only 1 local session exists. Authoritative total is `threads.tokens_used`; the per-turn breakdown (input/cached/output/reasoning) lives only in the rollout `token_count` events. Codex separates `cached_input_tokens` and `reasoning_output_tokens` (the latter has no Claude/Cursor equivalent). No cost stored.

---

## B) Claude Code — `/Users/dan/.claude/`

The richest source. Full per-message token usage on every assistant message, **plus** a pre-aggregated stats cache.

### B1. `projects/<encoded-cwd>/<sessionId|agent-*>.jsonl` — session transcripts
Glob: `/Users/dan/.claude/projects/*/*.jsonl`. Encoded-cwd dir name = absolute project path with `/`→`-` (e.g. `-Users-dan-clearway-backend`).

**Volume:** 32 project dirs, **5,779 `.jsonl` files**, **230,072 lines**, **1.6 GB**. Live transcript date range **2026-06-09 → 2026-06-29** (older sessions pruned from disk; see B2 for longer history). Largest projects: `-Users-dan` (930 MB), `-Users-dan-clearway-backend` (359 MB), `-Users-dan-yc-research` (178 MB), `-Users-dan-andy` (92 MB).

**Per-line common fields:** `{ parentUuid, isSidechain, userType, cwd, sessionId, version, gitBranch, agentId?, type, message, uuid, timestamp(ISO), requestId? }`.

**`type` distribution (all 230k lines):**
`assistant`(104,468), `user`(66,794), `attachment`(33,427), `last-prompt`(7,286), `queue-operation`(6,175), `started`(2,320), `result`(2,120), `ai-title`(1,984), `permission-mode`(1,780), `mode`(1,780), `system`(1,070), `file-history-snapshot`(919).

**`assistant` line — the token source.** `message` object keys: `{model, id, role, content[], stop_reason, stop_sequence, stop_details, usage}`.

`message.usage` (present on **every** assistant line):
| field | type | meaning |
|---|---|---|
| `input_tokens` | int | non-cached input tokens |
| `output_tokens` | int | generated tokens |
| `cache_creation_input_tokens` | int | tokens written to prompt cache |
| `cache_read_input_tokens` | int | tokens read from prompt cache (dominant) |
| `cache_creation.ephemeral_5m_input_tokens` / `ephemeral_1h_input_tokens` | int | cache-TTL breakdown |
| `service_tier` | str | e.g. `standard` |
| `inference_geo` | str | e.g. `not_available` |

`message.model` examples: `claude-opus-4-8`, `claude-fable-5`, `claude-opus-4-5-20251101`, `claude-sonnet-4-6`, `claude-sonnet-4-5-20250929`, `claude-haiku-4-5-20251001`, `<synthetic>` (no tokens). `message.content[].type` → `text`, `tool_use`, `thinking`, etc. (count `tool_use` for tool-call metrics). `user` lines: `message.content` is a string or an array (with `tool_result` items closing tool calls). Sidechains/subagents are flagged by `isSidechain=true` / `agentId` / filenames `agent-*.jsonl`.

**Headline aggregate (full scan of all 230k lines):**
- 104,468 assistant messages.
- Tokens: **input 148,647,433 · output 49,875,853 · cache_creation 783,169,063 · cache_read 11,747,862,768 · grand 12,729,555,117**.
- By model (msgs / cache_read): `opus-4-8` 93,242 / 10.90 B · `fable-5` 8,065 / 817 M · `opus-4-5` 1,196 / 8.49 M · `haiku-4-5` 916 · `sonnet-4-6` 477 · `sonnet-4-5` 216 · `<synthetic>` 356 (0 tokens).

### B2. `stats-cache.json` — Claude Code's own pre-aggregated usage (`/stats`)
`/Users/dan/.claude/stats-cache.json` (~7 KB). Top keys: `version, lastComputedDate, dailyActivity, dailyModelTokens, modelUsage, totalSessions, totalMessages, longestSession, firstSessionDate, hourCounts`.

| key | shape | notes |
|---|---|---|
| `dailyActivity` | `[{date, messageCount, sessionCount, toolCallCount}]` | 18 days, 2026-05-20→06-24 |
| `dailyModelTokens` | `[{date, tokensByModel:{<model>:tokens}}]` | per-day per-model token totals |
| `modelUsage` | `{<model>:{inputTokens, outputTokens, cacheReadInputTokens, cacheCreationInputTokens, webSearchRequests, costUSD, contextWindow}}` | **`costUSD` always 0** |
| `totalSessions` | int | 2,149 |
| `totalMessages` | int | 48,724 |
| `firstSessionDate` | ISO | **2026-05-20** (earlier than on-disk transcripts) |
| `lastComputedDate` | str | **2026-06-24** (⚠ stale vs live transcripts to 06-29) |
| `longestSession` | `{sessionId, duration, messageCount, timestamp}` | — |
| `hourCounts` | hour→count | activity-by-hour histogram |

**Gotcha:** this cache is *stale* (computed 06-24) and counts differently than the raw scan (`totalSessions` 2,149 vs 5,779 files because subagent sidechains are separate files; `totalMessages` 48,724 counts a narrower set). Use it for fast daily/hour rollups + history before 06-09, but recompute from transcripts (B1) for current, authoritative numbers. `modelUsage` here lists `opus-4-7` (not seen in live transcripts) — confirms it predates the current on-disk window.

### B3. Other Claude files
| path | content |
|---|---|
| `history.jsonl` (4,994 lines) | global prompt history across all projects/machines: `{display(⚠prompt), pastedContents, timestamp(ms epoch), project, sessionId}`. Spans further back than transcripts (older `/Users/danshalev/...` paths). Good for prompt counts / project list. |
| `settings.json` | hooks + `cleanupPeriodDays:365` (transcript retention) |
| `statsig/` | feature-flag/session SDK files — **not usage** |
| `telemetry/` | failed-telemetry-event dump — not usage |

---

## C) Cursor — `/Users/dan/Library/Application Support/Cursor/` + `/Users/dan/.cursor/`

**Cursor was onboarded today (2026-06-29 02:39 UTC); all Cursor usage data is from this single day.** Plan: `pro_plus`, subscription `active`. **No token counts available** — metrics are line-acceptance + AI-code-block counts + thinking time.

### C1. `~/.cursor/ai-tracking/ai-code-tracking.db` — primary AI-code tracking DB
SQLite, 968 KB. Open: `sqlite3 "file:/Users/dan/.cursor/ai-tracking/ai-code-tracking.db?immutable=1"`.

Table **`ai_code_hashes`** (3,578 rows) — one row per AI-generated code block:
| field | type | meaning |
|---|---|---|
| `hash` | TEXT PK | content hash of the AI-written block |
| `source` | TEXT | `composer` or `tab` (all current rows `composer`) |
| `fileExtension` / `fileName` | TEXT | target file |
| `requestId` / `conversationId` | TEXT | links to composer conversation |
| `model` | TEXT | e.g. `composer-2.5` |
| `timestamp` / `createdAt` | INTEGER (ms) | when generated |

Aggregates: 3,578 blocks, all today, all `composer` / `composer-2.5`. By file ext: tsx 940, py 850, ts 537, sh 521, json 240, md 230, css 136, applescript 85, …

Other tables (**all currently empty** but schema-relevant for a dashboard):
- **`scored_commits`** — per-commit AI attribution: `{commitHash, branchName, scoredAt, linesAdded/Deleted, tabLinesAdded/Deleted, composerLinesAdded/Deleted, humanLinesAdded/Deleted, blankLines…, commitMessage, commitDate, v1AiPercentage, v2AiPercentage}`. Populates once Cursor scores git commits → the eventual "% AI-written code" source.
- `conversation_summaries` `{conversationId, title, tldr, overview, summaryBullets, model, mode, updatedAt}`.
- `tracked_file_content`, `ai_deleted_files`.
- `tracking_state` → `{trackingStartTime:{timestamp:1782700789503}}` = 2026-06-29.

### C2. `globalStorage/state.vscdb` — line-acceptance daily stats + composer chats
SQLite, 29 MB. Tables: `ItemTable`(key,value) 173 rows; `cursorDiskKV`(key,value) 2,551 rows; `composerHeaders` 0.

**`aiCodeTracking.dailyStats.v1.5.<YYYY-MM-DD>`** in `ItemTable` — **one key per day** (only `2026-06-29` present). Value (NOT secret):
```
{ date, tabSuggestedLines, tabAcceptedLines, composerSuggestedLines, composerAcceptedLines }
```
2026-06-29 → `tabSuggestedLines 0, tabAcceptedLines 0, composerSuggestedLines 4276, composerAcceptedLines 4276`. **This is the daily line-acceptance time-series** (will grow one key/day).

**`cursorDiskKV`** holds composer conversations:
- `composerData:<id>` (5) — `{composerId, createdAt(ms), modelConfig:{modelName, maxMode, selectedModels[]}, totalLinesAdded, totalLinesRemoved, usageData(null), status, todos, queueItems, isAgentic, …}`. `usageData` is null in all 5. One composer with real work: `modelName composer-2.5`, `totalLinesAdded 2721, totalLinesRemoved 61`.
- `bubbleId:<composerId>:<bubbleId>` (579) — per message: `{type (1=user, 2=assistant), tokenCount:{inputTokens,outputTokens}, thinkingDurationMs, requestId, text(⚠), toolResults, createdAt, isRefunded, …}`. Types: 549 assistant, 30 user. **`tokenCount` is `{0,0}` for ALL 579 bubbles** (composer-2.5 reports no tokens client-side). `thinkingDurationMs` sums to 135,317 ms (usable secondary signal).
- Also `composer.content.<hash>` (rich-text), `inlineDiff:<ws>`, `checkpointId`, `ofsContent`.

**Non-secret config keys in `ItemTable`:** `cursorAuth/stripeMembershipType`=`pro_plus`, `cursorAuth/stripeSubscriptionStatus`=`active`, `cursorAuth/onboardingDate`=`2026-06-29T02:39:55Z`, `cursorai/donotchange/privacyMode`=`false`, `telemetry.currentSessionDate`.

**⚠ SECRET keys present in `ItemTable` — names only, values redacted, never read/print:**
`cursorAuth/accessToken` `<redacted>`, `cursorAuth/refreshToken` `<redacted>`, `secret://{"extensionId":"vscode.git",...git-ipc-auth-token...}` `<redacted>`.

### C3. `workspaceStorage/<id>/state.vscdb`
1 workspace DB. Keys: `composer.composerData`, `cursor/needsComposerInitialOpening`, `workbench.backgroundComposer.workspacePersistentData`. No `aiCodeTracking` here.

### C4. `~/.cursor/argv.json` & `~/.cursor/hooks.json`
- `argv.json` (non-secret): `{enable-crash-reporter:true, crash-reporter-id:"f98251bc-…"}`.
- `hooks.json` (non-secret): skillify hooks (`sessionStart`/`postToolUse`/`afterFileEdit`/`stop` → `python3 ./hooks/*.py`).

**Cursor gotchas:** no token usage anywhere (`tokenCount` always 0). Only one day of data (onboarded today). `scored_commits` empty until commits are scored. Daily line-acceptance is the one clean time-series; `ai_code_hashes` gives per-file/per-block granularity.

---

## D) Proposed Unified Normalized Schema (cross-tool dashboard)

### D1. Per-event fact table (`usage_events`)
One row per assistant turn (Codex/Claude) or per AI-code block / composer message (Cursor).

| column | type | Codex | Claude Code | Cursor | notes |
|---|---|---|---|---|---|
| `tool` | enum | `codex` | `claude_code` | `cursor` | — |
| `event_id` | str | rollout line uuid | line `uuid` | bubbleId / hash | — |
| `ts` | timestamptz | rollout `timestamp` | line `timestamp` | `createdAt` | normalize to UTC |
| `date` | date | derived | derived | derived | day bucket |
| `session_id` | str | `session_id` | `sessionId` | `conversationId`/`composerId` | — |
| `project` | str | thread `cwd` | decoded dir / `cwd` | (workspace) | — |
| `git_branch` | str | thread `git_branch` | line `gitBranch` | — | — |
| `model` | str | `gpt-5.5` | `claude-*` | `composer-2.5` | — |
| `role` | enum | from event type | `type` | bubble `type` | assistant/user/tool |
| `input_tokens` | int | `last.input_tokens` | `usage.input_tokens` | **null** | — |
| `output_tokens` | int | `last.output_tokens` | `usage.output_tokens` | **null** | — |
| `cache_creation_tokens` | int | — | `cache_creation_input_tokens` | **null** | Codex has no equiv |
| `cache_read_tokens` | int | `last.cached_input_tokens` | `cache_read_input_tokens` | **null** | naming differs |
| `reasoning_tokens` | int | `last.reasoning_output_tokens` | **null** | **null** | Codex-only |
| `total_tokens` | int | `last.total_tokens` | sum of above | **null** | — |
| `lines_suggested` | int | **null** | **null** | composer/tab SuggestedLines | Cursor-only |
| `lines_accepted` | int | **null** | **null** | composer/tab AcceptedLines | Cursor-only |
| `tool_calls` | int | `function_call` count | `tool_use` count | toolResults | — |
| `thinking_ms` | int | — | — | `thinkingDurationMs` | Cursor-only secondary |
| `cost_estimate_usd` | float | derived | derived | derived | **none stored** — apply external price table to tokens (Cursor → null) |
| `source_path` | str | file path | file path | db path | provenance |

### D2. Pre-aggregated daily rollup (`usage_daily`) — fast path
Union of: Claude `stats-cache.json` (`dailyModelTokens` + `dailyActivity`), Codex per-day token_count rollup, Cursor `aiCodeTracking.dailyStats.*` + `ai_code_hashes` grouped by day. Columns: `tool, date, model, messages, sessions, tool_calls, input/output/cache_*/total tokens, lines_suggested, lines_accepted, ai_code_blocks, cost_estimate_usd`.

### D3. What's reliably computable
| metric | Codex | Claude Code | Cursor |
|---|---|---|---|
| timestamp / date series | ✅ | ✅ | ✅ (1 day) |
| model attribution | ✅ | ✅ | ✅ |
| project / cwd | ✅ | ✅ | ⚠ workspace-level |
| session count | ✅ (1) | ✅ | ✅ |
| message / turn count | ✅ | ✅ | ✅ |
| tool-call count | ✅ | ✅ | ⚠ partial |
| **input/output tokens** | ✅ | ✅ | ❌ (always 0) |
| **cache tokens** | ✅ (read only) | ✅ (read+create) | ❌ |
| reasoning tokens | ✅ | ❌ | ❌ |
| **lines suggested/accepted** | ❌ | ❌ | ✅ |
| AI-% of commits | ❌ | ❌ | ⚠ (`scored_commits`, empty now) |
| **cost (stored)** | ❌ | ❌ (costUSD=0) | ❌ |

**Cross-tool common denominators:** date, model, session/message counts, project. **Tokens:** Codex + Claude only. **Lines accepted:** Cursor only. **Cost:** never stored — derive from tokens (Codex/Claude) via an external per-model price table; Cursor has no cost basis (no tokens).

---

## E) Read-only access cheatsheet
```bash
# SQLite (NEVER write to Cursor/Codex DBs)
sqlite3 "file:/Users/dan/.codex/state_5.sqlite?immutable=1" "SELECT model,tokens_used FROM threads;"
sqlite3 "file:/Users/dan/.cursor/ai-tracking/ai-code-tracking.db?immutable=1" "SELECT source,count(*) FROM ai_code_hashes GROUP BY source;"
sqlite3 "file:/Users/dan/Library/Application Support/Cursor/User/globalStorage/state.vscdb?immutable=1" \
  "SELECT key,value FROM ItemTable WHERE key LIKE 'aiCodeTracking%';"

# Claude Code token aggregate (stream; do NOT cat whole files into memory)
find /Users/dan/.claude/projects -name '*.jsonl' -print0 | xargs -0 cat \
 | jq -rc 'select(.type=="assistant")|[.message.model,.message.usage.input_tokens,.message.usage.output_tokens,.message.usage.cache_read_input_tokens]|@tsv'

# Codex per-turn token time-series
jq -c 'select(.payload.type=="token_count")|{ts:.timestamp,total:.payload.info.total_token_usage.total_tokens}' \
  /Users/dan/.codex/sessions/2026/05/16/rollout-*.jsonl
```
**Redaction:** never emit `cursorAuth/accessToken`, `cursorAuth/refreshToken`, `secret://…git-ipc-auth-token`, Codex `auth.json`, or verbatim prompt text (`history.jsonl.display`, `threads.first_user_message`, bubble/message `text`).
