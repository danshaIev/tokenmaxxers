// Server-side validation + sanitization of the UnifiedUsage payload.
//
// SECURITY / ANTI-CHEAT: the client computes usage locally, so the server treats
// every field as hostile. We (1) reject NaN/negative/over-cap numbers via zod,
// (2) clamp unbounded collections to the SANITY ceilings, and (3) RECOMPUTE all
// ranking-relevant totals from the per-tool blocks rather than trusting the
// client's `totals`. A forger would have to fabricate internally-consistent
// per-model data and still stay under the (generous) caps.

import { z } from 'zod'
import {
  SANITY,
  USAGE_SCHEMA_VERSION,
  type UnifiedUsage,
  type ToolId,
  type ModelTokens,
} from './usage'

// A non-negative, finite number bounded by `cap`. Rejects NaN/Infinity/negatives.
const bounded = (cap: number) =>
  z
    .number()
    .refine((n) => Number.isFinite(n) && n >= 0 && n <= cap, { message: 'out of range' })

const tok = () => bounded(SANITY.maxTokens)

const modelTokensSchema = z.object({
  input: tok(),
  output: tok(),
  cacheRead: tok(),
  cacheCreation: tok(),
  reasoning: tok(),
  messages: bounded(SANITY.maxMessages),
})

const dateStr = z.string().max(40).optional()

const claudeSchema = z.object({
  totalTokens: tok(),
  input: tok(),
  output: tok(),
  cacheRead: tok(),
  cacheCreation: tok(),
  messages: bounded(SANITY.maxMessages),
  sessions: bounded(SANITY.maxSessions),
  toolCalls: bounded(SANITY.maxToolCalls),
  projectCount: bounded(1_000_000),
  models: z
    .record(z.string().max(SANITY.maxKeyLength), modelTokensSchema)
    .refine((r) => Object.keys(r).length <= SANITY.maxRecordKeys, { message: 'too many keys' }),
  byExt: z
    .record(z.string().max(SANITY.maxKeyLength), bounded(50_000_000))
    .refine((r) => Object.keys(r).length <= SANITY.maxRecordKeys, { message: 'too many keys' })
    .optional(),
  firstDate: dateStr,
  lastDate: dateStr,
})

const codexSchema = z.object({
  totalTokens: tok(),
  input: tok(),
  output: tok(),
  reasoning: tok(),
  cachedInput: tok(),
  sessions: bounded(SANITY.maxSessions),
  toolCalls: bounded(SANITY.maxToolCalls),
  models: z
    .record(z.string().max(SANITY.maxKeyLength), modelTokensSchema)
    .refine((r) => Object.keys(r).length <= SANITY.maxRecordKeys, { message: 'too many keys' }),
  byExt: z
    .record(z.string().max(SANITY.maxKeyLength), bounded(50_000_000))
    .refine((r) => Object.keys(r).length <= SANITY.maxRecordKeys, { message: 'too many keys' })
    .optional(),
  firstDate: dateStr,
  lastDate: dateStr,
})

const cursorSchema = z.object({
  linesSuggested: bounded(SANITY.maxLinesAccepted),
  linesAccepted: bounded(SANITY.maxLinesAccepted),
  tabAccepted: bounded(SANITY.maxLinesAccepted),
  composerAccepted: bounded(SANITY.maxLinesAccepted),
  aiCodeBlocks: bounded(50_000_000),
  byExt: z
    .record(z.string().max(SANITY.maxKeyLength), bounded(50_000_000))
    .refine((r) => Object.keys(r).length <= SANITY.maxRecordKeys, { message: 'too many keys' }),
  firstDate: dateStr,
  lastDate: dateStr,
})

const dailyPointSchema = z.object({
  date: z.string().max(20),
  tokens: tok(),
  messages: bounded(SANITY.maxMessages),
  sessions: bounded(SANITY.maxSessions),
  toolCalls: bounded(SANITY.maxToolCalls),
  linesAccepted: bounded(SANITY.maxLinesAccepted),
})

export const usageSchema = z.object({
  schemaVersion: z.literal(USAGE_SCHEMA_VERSION),
  tools: z.object({
    claude: claudeSchema.optional(),
    codex: codexSchema.optional(),
    cursor: cursorSchema.optional(),
  }),
  // `totals` is accepted but ignored for ranking — we recompute it below.
  totals: z
    .object({
      tokens: tok(),
      input: tok(),
      output: tok(),
      cacheRead: tok(),
      cacheCreation: tok(),
      messages: bounded(SANITY.maxMessages),
      sessions: bounded(SANITY.maxSessions),
      toolCalls: bounded(SANITY.maxToolCalls),
      linesAccepted: bounded(SANITY.maxLinesAccepted),
    })
    .optional(),
  hourCounts: z
    .record(z.string().max(8), bounded(SANITY.maxMessages))
    .refine((r) => Object.keys(r).length <= 48, { message: 'too many keys' }),
  dailyActivity: z.array(dailyPointSchema).max(1000),
  topModel: z.string().max(60).optional(),
  toolsPresent: z.array(z.enum(['claude', 'codex', 'cursor'])),
  firstSessionDate: dateStr,
  lastComputedDate: dateStr,
})

function sumModelTokens(t: ModelTokens): number {
  return t.input + t.output + t.cacheRead + t.cacheCreation + t.reasoning
}

// Keep only the top-N record entries by score; protects against a payload that
// stuffs thousands of fake model/extension keys to bloat storage. Also drops any
// over-long keys (truncation defense) before applying the count cap.
function clampRecord<T>(rec: Record<string, T>, max: number, score: (v: T) => number): Record<string, T> {
  let keys = Object.keys(rec).filter((k) => k.length <= SANITY.maxKeyLength)
  if (keys.length > max) {
    keys = keys
      .map((k) => [k, score(rec[k] as T)] as const)
      .sort((a, b) => b[1] - a[1])
      .slice(0, max)
      .map(([k]) => k)
  }
  const out: Record<string, T> = {}
  for (const k of keys) out[k] = rec[k] as T
  return out
}

export type RecomputedTotals = {
  tokens: number
  input: number
  output: number
  cacheRead: number
  cacheCreation: number
  messages: number
  sessions: number
  toolCalls: number
  linesAccepted: number
}

/**
 * Recompute ranking totals from the per-MODEL blocks (the anti-cheat core). Each
 * token field is summed across claude.models + codex.models, so the client's
 * `tools.*.totalTokens` scalars and top-level `totals` cannot influence the
 * ranking number. `tokens` is the sum of every per-model token field, which is
 * exactly what a forger would have to fabricate consistently to inflate.
 * sessions/toolCalls stay tool-level counts; linesAccepted comes from cursor.
 */
export function recomputeTotals(usage: UnifiedUsage): RecomputedTotals {
  const c = usage.tools.claude
  const x = usage.tools.codex
  const u = usage.tools.cursor

  const sumField = (field: keyof ModelTokens): number => {
    let total = 0
    for (const m of Object.values(c?.models ?? {})) total += m[field]
    for (const m of Object.values(x?.models ?? {})) total += m[field]
    return total
  }

  const input = sumField('input')
  const output = sumField('output')
  const cacheRead = sumField('cacheRead')
  const cacheCreation = sumField('cacheCreation')
  const reasoning = sumField('reasoning')
  const messages = sumField('messages')
  const tokens = input + output + cacheRead + cacheCreation + reasoning

  const sessions = (c?.sessions ?? 0) + (x?.sessions ?? 0)
  const toolCalls = (c?.toolCalls ?? 0) + (x?.toolCalls ?? 0)
  const linesAccepted = u?.linesAccepted ?? 0

  return { tokens, input, output, cacheRead, cacheCreation, messages, sessions, toolCalls, linesAccepted }
}

/** Hard reject for the recomputed ranking total — blocks absurd forged numbers. */
export function exceedsHardCap(totals: RecomputedTotals): boolean {
  return totals.tokens > SANITY.maxTotalTokens
}

function deriveTopModel(usage: UnifiedUsage): string | undefined {
  let top: string | undefined
  let max = 0
  const all = { ...(usage.tools.claude?.models ?? {}), ...(usage.tools.codex?.models ?? {}) }
  for (const [name, t] of Object.entries(all)) {
    const s = sumModelTokens(t)
    if (s > max) {
      max = s
      top = name
    }
  }
  return top ? top.replace(/^claude-/, '').slice(0, 30) : undefined
}

/**
 * Validate the raw body against the schema, then clamp unbounded collections and
 * recompute server-authoritative `totals`, `toolsPresent` and `topModel`. Throws
 * a ZodError on malformed input (the route maps that to a 400).
 */
export function validateAndSanitizeUsage(raw: unknown): UnifiedUsage {
  const parsed = usageSchema.parse(raw)

  // Clamp the only-as-large-as-real collections.
  if (parsed.tools.claude) {
    parsed.tools.claude.models = clampRecord(parsed.tools.claude.models, SANITY.maxModels, sumModelTokens)
    if (parsed.tools.claude.byExt) {
      parsed.tools.claude.byExt = clampRecord(parsed.tools.claude.byExt, SANITY.maxExtensions, (n) => n)
    }
  }
  if (parsed.tools.codex) {
    parsed.tools.codex.models = clampRecord(parsed.tools.codex.models, SANITY.maxModels, sumModelTokens)
    if (parsed.tools.codex.byExt) {
      parsed.tools.codex.byExt = clampRecord(parsed.tools.codex.byExt, SANITY.maxExtensions, (n) => n)
    }
  }
  if (parsed.tools.cursor) {
    parsed.tools.cursor.byExt = clampRecord(parsed.tools.cursor.byExt, SANITY.maxExtensions, (n) => n)
  }

  // hourCounts: keep only canonical "0".."23" keys.
  const cleanHours: Record<string, number> = {}
  for (let h = 0; h < 24; h++) {
    const v = parsed.hourCounts[String(h)]
    if (typeof v === 'number') cleanHours[String(h)] = v
  }
  parsed.hourCounts = cleanHours

  // dailyActivity: chronological, last N points only.
  parsed.dailyActivity = parsed.dailyActivity
    .slice()
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .slice(-SANITY.maxDailyPoints)

  // Server-authoritative derived fields.
  const usage = parsed as UnifiedUsage
  usage.toolsPresent = (['claude', 'codex', 'cursor'] as ToolId[]).filter((t) => usage.tools[t])
  usage.topModel = deriveTopModel(usage)
  usage.totals = recomputeTotals(usage)

  return usage
}

/**
 * Cheap heuristic flag for obviously implausible data that still passes the caps
 * (e.g. millions of tokens with a single session). Not a hard reject — stored as
 * a `suspicious` boolean so the leaderboard can de-emphasize or audit later.
 */
export function isSuspicious(totals: RecomputedTotals): boolean {
  // > 50M tokens attributed to a single session is not realistic agentic use.
  const TPS_LIMIT = 50_000_000
  if (totals.sessions === 0 && totals.tokens > 0) return true
  if (totals.sessions > 0 && totals.tokens / totals.sessions > TPS_LIMIT) return true
  return false
}
