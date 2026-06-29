export type ModelUsageEntry = {
  inputTokens?: number
  outputTokens?: number
  cacheReadInputTokens?: number
  cacheCreationInputTokens?: number
}

export type StatsCache = {
  version?: number
  lastComputedDate?: string
  totalSessions?: number
  totalMessages?: number
  firstSessionDate?: string
  modelUsage?: Record<string, ModelUsageEntry>
  hourCounts?: Record<string, number>
  longestSession?: {
    duration?: number
    messageCount?: number
  }
}

export type ParsedStats = {
  totalTokens: number
  totalSessions: number
  totalMessages: number
  firstSessionDate?: string
  lastComputedDate?: string
  busiestHour?: number
  longestSessionMinutes?: number
}

export function sumModelTokens(modelUsage: Record<string, ModelUsageEntry>): number {
  let total = 0

  for (const entry of Object.values(modelUsage)) {
    total +=
      (entry.inputTokens ?? 0) +
      (entry.outputTokens ?? 0) +
      (entry.cacheReadInputTokens ?? 0) +
      (entry.cacheCreationInputTokens ?? 0)
  }

  return total
}

export function findBusiestHour(hourCounts: Record<string, number>): number | undefined {
  let maxHour: number | undefined
  let maxCount = -1

  for (const [hour, count] of Object.entries(hourCounts)) {
    if (count > maxCount) {
      maxCount = count
      maxHour = Number(hour)
    }
  }

  return maxHour
}

export function parseStatsCache(raw: StatsCache): ParsedStats {
  const totalTokens = raw.modelUsage ? sumModelTokens(raw.modelUsage) : 0
  const longestMs = raw.longestSession?.duration ?? 0

  return {
    totalTokens,
    totalSessions: raw.totalSessions ?? 0,
    totalMessages: raw.totalMessages ?? 0,
    firstSessionDate: raw.firstSessionDate,
    lastComputedDate: raw.lastComputedDate,
    busiestHour: raw.hourCounts ? findBusiestHour(raw.hourCounts) : undefined,
    longestSessionMinutes: longestMs > 0 ? Math.round(longestMs / 60_000) : undefined,
  }
}

export function formatTokens(n: number): string {
  // Coerce defensively: never throw on undefined/null/NaN/Infinity.
  const num = Number(n)
  const v = Number.isFinite(num) ? num : 0
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)}B`
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`
  return v.toLocaleString()
}

export function formatHour(hour: number): string {
  const h = hour % 24
  if (h === 0) return '12am'
  if (h === 12) return '12pm'
  return h < 12 ? `${h}am` : `${h - 12}pm`
}

export const BADGES = ['Cache Goblin', 'Context Window Enthusiast', 'Opus Maxxer'] as const

export function badgeForRank(rank: number): string | null {
  if (rank >= 1 && rank <= BADGES.length) {
    return BADGES[rank - 1] ?? null
  }
  return null
}
