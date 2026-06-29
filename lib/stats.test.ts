import { describe, expect, it } from 'vitest'
import { formatTokens, parseStatsCache, sumModelTokens } from './stats'

describe('stats', () => {
  it('sums all token fields per model', () => {
    const total = sumModelTokens({
      'claude-opus-4-8': {
        inputTokens: 100,
        outputTokens: 200,
        cacheReadInputTokens: 300,
        cacheCreationInputTokens: 400,
      },
    })
    expect(total).toBe(1000)
  })

  it('parses stats cache shape', () => {
    const parsed = parseStatsCache({
      totalSessions: 42,
      totalMessages: 1000,
      firstSessionDate: '2026-05-20T18:34:30.223Z',
      lastComputedDate: '2026-06-24',
      modelUsage: {
        'claude-opus-4-8': {
          inputTokens: 64151557,
          outputTokens: 18679462,
          cacheReadInputTokens: 2851591655,
          cacheCreationInputTokens: 213866207,
        },
      },
      hourCounts: { '15': 479, '10': 145 },
      longestSession: { duration: 545186405 },
    })

    expect(parsed.totalSessions).toBe(42)
    expect(parsed.totalMessages).toBe(1000)
    expect(parsed.totalTokens).toBe(
      64151557 + 18679462 + 2851591655 + 213866207,
    )
    expect(parsed.busiestHour).toBe(15)
    expect(parsed.longestSessionMinutes).toBe(9086)
  })

  it('formats large token counts', () => {
    expect(formatTokens(93600000)).toBe('93.6M')
    expect(formatTokens(1500)).toBe('1.5K')
  })
})
