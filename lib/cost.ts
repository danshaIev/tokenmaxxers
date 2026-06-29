// Cost estimation. No tool stores a real cost figure (Claude costUSD is always 0,
// Codex has no pricing, Cursor has no tokens), so we derive an ESTIMATE from
// public list prices. These numbers are approximate and easy to get wrong; keep
// them centralized here so a single edit updates every consumer.
//
// Prices are USD per 1,000,000 tokens. `cacheRead` / `cacheCreation` apply to
// Anthropic prompt-cache traffic; for models without published cache pricing we
// fall back to the input price for cache writes and a small fraction for reads.

import type { UnifiedUsage, ModelTokens } from './usage'

export interface ModelPrice {
  input: number
  output: number
  cacheRead: number
  cacheCreation: number
}

// NOTE: estimates only — verify against current vendor pricing before relying on
// these for anything but a fun leaderboard number.
const PRICES: Record<string, ModelPrice> = {
  // --- Anthropic Claude (cache read ≈ 0.1x input, cache write ≈ 1.25x input) ---
  'claude-opus': { input: 15, output: 75, cacheRead: 1.5, cacheCreation: 18.75 },
  'claude-sonnet': { input: 3, output: 15, cacheRead: 0.3, cacheCreation: 3.75 },
  'claude-haiku': { input: 0.8, output: 4, cacheRead: 0.08, cacheCreation: 1.0 },
  'claude-fable': { input: 3, output: 15, cacheRead: 0.3, cacheCreation: 3.75 },
  // --- OpenAI GPT-5.x family (no prompt-cache write concept; cached input cheaper) ---
  'gpt-5': { input: 1.25, output: 10, cacheRead: 0.125, cacheCreation: 1.25 },
}

// Fallback when a model name does not match any family above. Mid-range so the
// estimate is neither absurdly high nor zero for unknown models.
const FALLBACK_PRICE: ModelPrice = { input: 3, output: 15, cacheRead: 0.3, cacheCreation: 3.75 }

/** Map a raw model id to a price family by prefix matching (longest match wins). */
export function priceForModel(model: string): ModelPrice {
  const name = model.toLowerCase()
  let best: { key: string; price: ModelPrice } | null = null
  for (const [key, price] of Object.entries(PRICES)) {
    if (name.includes(key) && (!best || key.length > best.key.length)) {
      best = { key, price }
    }
  }
  return best?.price ?? FALLBACK_PRICE
}

function costForModelTokens(model: string, t: ModelTokens): number {
  const p = priceForModel(model)
  // Codex reports `cachedInput` separately but it is a subset already counted in
  // `input`; ModelTokens.cacheRead carries the cached portion, and per-model
  // `input` is the full input — so we price `input` at input rate and add the
  // cache discount only via cacheRead/cacheCreation which default to 0 for Codex.
  return (
    (t.input / 1_000_000) * p.input +
    (t.output / 1_000_000) * p.output +
    (t.reasoning / 1_000_000) * p.output +
    (t.cacheRead / 1_000_000) * p.cacheRead +
    (t.cacheCreation / 1_000_000) * p.cacheCreation
  )
}

/**
 * Estimate total USD spend across all tools from per-model token rollups.
 * Cursor contributes nothing (no token data). Returns a rounded dollar figure.
 */
export function estimateCostUSD(usage: UnifiedUsage): number {
  let cost = 0
  const claudeModels = usage.tools.claude?.models ?? {}
  const codexModels = usage.tools.codex?.models ?? {}

  for (const [model, t] of Object.entries(claudeModels)) cost += costForModelTokens(model, t)
  for (const [model, t] of Object.entries(codexModels)) cost += costForModelTokens(model, t)

  return Math.round(cost * 100) / 100
}
