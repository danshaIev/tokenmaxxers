// Unified, privacy-safe usage contract shared across the collector (sync.sh),
// the /api/sync ingest route, and the UI.
//
// HARD RULE: counts and categories ONLY. This shape can carry token totals,
// message/session counts, model names, file extensions, hour/day buckets and
// line-acceptance numbers. It must NEVER carry prompt text, code, file
// contents, file paths, project names, or anything that reveals *what* the
// user worked on. The collector is responsible for never reading content.

export type ToolId = 'claude' | 'codex' | 'cursor'

/** Per-model token rollup. cacheRead/cacheCreation are Claude-specific;
 *  reasoning is Codex-specific. Fields default to 0 when a tool lacks them. */
export interface ModelTokens {
  input: number
  output: number
  cacheRead: number
  cacheCreation: number
  reasoning: number
  messages: number
}

export interface ClaudeUsage {
  totalTokens: number // input + output + cacheRead + cacheCreation
  input: number
  output: number
  cacheRead: number
  cacheCreation: number
  messages: number
  sessions: number
  toolCalls: number
  projectCount: number
  models: Record<string, ModelTokens>
  byExt?: Record<string, number> // file-extension -> edit count (language mix only)
  firstDate?: string // YYYY-MM-DD
  lastDate?: string
}

export interface CodexUsage {
  totalTokens: number // input + output + reasoning (cachedInput already inside input)
  input: number
  output: number
  reasoning: number
  cachedInput: number
  sessions: number
  toolCalls: number
  models: Record<string, ModelTokens>
  byExt?: Record<string, number> // file-extension -> apply_patch count (language mix only)
  firstDate?: string
  lastDate?: string
}

export interface CursorUsage {
  linesSuggested: number
  linesAccepted: number
  tabAccepted: number
  composerAccepted: number
  aiCodeBlocks: number
  byExt: Record<string, number> // file-extension -> accepted AI block count (language mix only)
  firstDate?: string
  lastDate?: string
}

export interface DailyPoint {
  date: string // YYYY-MM-DD
  tokens: number
  messages: number
  sessions: number
  toolCalls: number
  linesAccepted: number
}

/** The full per-user usage object stored in maxxers.usage (jsonb). */
export interface UnifiedUsage {
  schemaVersion: 2
  tools: {
    claude?: ClaudeUsage
    codex?: CodexUsage
    cursor?: CursorUsage
  }
  totals: {
    tokens: number // claude + codex
    input: number
    output: number
    cacheRead: number
    cacheCreation: number
    messages: number
    sessions: number
    toolCalls: number
    linesAccepted: number // cursor
  }
  hourCounts: Record<string, number> // "0".."23" -> activity-event count (claude + codex)
  dailyActivity: DailyPoint[] // chronological, trimmed to last 90 days
  topModel?: string
  toolsPresent: ToolId[]
  firstSessionDate?: string
  lastComputedDate?: string
}

export const USAGE_SCHEMA_VERSION = 2 as const

/** Plausibility ceilings used by the API to reject obviously-forged payloads.
 *  Generous on purpose — real power users are large; the goal is to block the
 *  absurd (10^15 tokens), not to police legitimate heavy use. */
export const SANITY = {
  maxTokens: 1e12,
  maxTotalTokens: 2e13,
  maxRecordKeys: 4096,
  maxKeyLength: 64,
  maxSessions: 5_000_000,
  maxMessages: 50_000_000,
  maxToolCalls: 50_000_000,
  maxLinesAccepted: 500_000_000,
  maxDailyPoints: 400,
  maxModels: 80,
  maxExtensions: 200,
} as const
