import type { ModelTokens } from '@/lib/usage'

export type ToolKey = 'claude' | 'codex' | 'cursor'

/** Display metadata for each tool. The dot color differentiates tools at a
 *  glance while staying inside the warm palette (one cool accent for Cursor). */
export const TOOL_META: Record<ToolKey, { label: string; dot: string }> = {
  claude: { label: 'Claude', dot: '#ff8c42' },
  codex: { label: 'Codex', dot: '#ffb000' },
  cursor: { label: 'Cursor', dot: '#7aa2ff' },
}

export function isToolKey(t: string): t is ToolKey {
  return t === 'claude' || t === 'codex' || t === 'cursor'
}

export function formatInt(n: number | null | undefined): string {
  return (n ?? 0).toLocaleString('en-US')
}

/** Strip provider prefixes so model names read cleanly (e.g. "opus-4-8"). */
export function prettyModel(name: string): string {
  return name.replace(/^(claude-|anthropic\/|openai\/)/, '')
}

export function modelTokenTotal(m: ModelTokens): number {
  return m.input + m.output + m.cacheRead + m.cacheCreation + m.reasoning
}

/** Aggregate one or more model maps into a sorted, non-zero token ranking. */
export function topModels(
  ...maps: Array<Record<string, ModelTokens> | undefined>
): Array<{ name: string; tokens: number }> {
  const agg: Record<string, number> = {}
  for (const map of maps) {
    if (!map) continue
    for (const [name, m] of Object.entries(map)) {
      agg[name] = (agg[name] ?? 0) + modelTokenTotal(m)
    }
  }
  return Object.entries(agg)
    .map(([name, tokens]) => ({ name: prettyModel(name), tokens }))
    .filter((e) => e.tokens > 0)
    .sort((a, b) => b.tokens - a.tokens)
}

export function topModelName(
  map: Record<string, ModelTokens> | undefined,
): string | undefined {
  return topModels(map)[0]?.name
}
