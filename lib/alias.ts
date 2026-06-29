// Witty per-user titles. Every maxxer gets a unique, stable, funny name.
//
// How it stays unique AND usage-flavored:
//   - The THEME (archetype) is chosen from how the person actually uses agents
//     (cache hog, reasoning addict, night owl, tab-complete cowboy, ...).
//   - The exact wording is seeded off their GitHub handle via a hash, so two
//     cache hogs still read differently and each person's title is stable.
// 64 adjectives x ~70 nouns ~= 4,400 base combos before tiers, so collisions
// are rare; identical handles are impossible (handles are unique).

import type { UnifiedUsage } from './usage'

// ---------- deterministic seeding (FNV-1a, 32-bit) ----------
function hash(input: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}
// independent stream so adjective and noun picks aren't correlated
function rotl(x: number, r: number): number {
  return ((x << r) | (x >>> (32 - r))) >>> 0
}
function pick<T>(arr: T[], seed: number): T {
  return arr[seed % arr.length]!
}

// ---------- word pools ----------
const ADJECTIVES = [
  'Feral', 'Unhinged', 'Caffeinated', 'Sleep-Deprived', 'Sweaty', 'Rabid',
  'Terminally Online', 'Galaxy-Brained', 'Deranged', 'Ravenous', 'Insatiable',
  'Shameless', 'Reckless', 'Twitchy', 'Relentless', 'Possessed', 'Industrial-Grade',
  'Weapons-Grade', 'Free-Range', 'Artisanal', 'Certified', 'Self-Taught',
  'Battle-Hardened', 'Overcaffeinated', 'Underslept', 'Gremlin-Coded', 'Cracked',
  'Locked-In', 'Touch-Grass-Averse', 'No-Sleep', 'Big-Spending', 'High-Variance',
  'Goblin-Mode', 'Maximum-Effort', 'Zero-Chill', 'Bloodthirsty', 'Menacing',
  'Unsupervised', 'Heroic', 'Tragic', 'Legendary', 'Notorious',
  'Suspiciously Productive', 'Aggressively Agentic', 'Pathologically Curious',
  'Dangerously Online', 'Chronically Prompting', 'Borderline Sentient',
  'Vaguely Threatening', 'Highly Caffeinated', 'Emotionally Invested',
  'Recklessly Optimistic', 'Quietly Unhinged', 'Loudly Confident',
  'Mostly Functional', 'Barely Containerized', 'Fully Committed',
  'Spiritually Exhausted', 'Habitually Late-Night', 'Surgically Precise',
  'Wildly Inefficient', 'Endearingly Obsessed', 'Professionally Distracted',
] // 64

// Archetype -> nouns. Theme is chosen from usage; wording from the handle seed.
const NOUNS: Record<string, string[]> = {
  cache: ['Cache Goblin', 'Cache Gremlin', 'Cache Vampire', 'Cache Hoarder', 'Cache Whisperer', 'Context Recycler'],
  glutton: ['Token Glutton', 'Context-Window Glutton', 'Token Black Hole', 'Compute Furnace', 'Token Devourer', 'Context Inhaler'],
  reasoning: ['Overthinker', 'Reasoning Addict', 'Chain-of-Thought Casualty', 'Thinking-Budget Burner', 'Galaxy-Brain Gambler', 'Deliberation Junkie'],
  tools: ['Tool-Call Tyrant', 'Agent Wrangler', 'Function-Call Fiend', 'Automation Gremlin', 'Toolchain Cowboy', 'Side-Effect Enjoyer'],
  cursor: ['Tab-Complete Cowboy', 'Autocomplete Outlaw', 'Line Smuggler', 'Ghost-Text Goblin', 'Accept-All Bandit', 'Suggestion Glutton'],
  polyglot: ['Model Hopper', 'Model-Hopping Menace', 'LLM Polygamist', 'Serial Model Cheater', 'Benchmark Tourist', 'Router Roulette Player'],
  loyalist: ['One-Model Monk', 'Single-Model Maximalist', 'Devoted Disciple', 'Brand Loyalist', 'Ride-or-Die Operator'],
  nightowl: ['3AM Prompt Goblin', 'Nocturnal Maxxer', 'Moonlight Token Burner', 'Insomnia-Driven Developer', 'Graveyard-Shift Grinder', 'After-Hours Operator'],
  chatterbox: ['Chronic Re-Prompter', 'Prompt Machine Gun', 'Conversation Marathoner', 'Yap-Tier Operator', 'Context Filibusterer'],
  scatter: ['Context-Switch Casualty', 'Repo Nomad', 'Side-Quest Specialist', 'Tab Hoarder', 'Multitasking Hazard'],
  default: ['Token Maxxer', 'Agentic Operator', 'Prompt Artisan', 'Vibe Coder', 'Context Engineer', 'Spec Whisperer', 'Diff Merchant'],
} // ~62 nouns

// Reserved for the absolute whales — these feel earned, not random.
const LEGENDARY = [
  'The Anthropic Retirement Plan',
  'Single-Handedly Funding a Datacenter',
  'Personally Responsible for a Water Shortage',
  'The Reason Your API Bill Exists',
  'Local GPU Cluster Heat Source',
  'Compute Singularity (Pending)',
  'Patient Zero of Token Inflation',
  'A Threat to Quarterly Margins',
]

// Token tiers -> short class label for a badge (separate from the witty name).
const TIERS: { min: number; label: string }[] = [
  { min: 100_000_000_000, label: 'Singularity' },
  { min: 10_000_000_000, label: 'Whale' },
  { min: 1_000_000_000, label: 'Maxxer' },
  { min: 100_000_000, label: 'Grinder' },
  { min: 10_000_000, label: 'Regular' },
  { min: 1_000_000, label: 'Dabbler' },
  { min: 0, label: 'Tourist' },
]

export function tierFor(totalTokens: number): string {
  return (TIERS.find((t) => totalTokens >= t.min) ?? TIERS[TIERS.length - 1]!).label
}

// ---------- archetype detection ----------
type Archetype = keyof typeof NOUNS

function archetypeFor(usage: UnifiedUsage | null | undefined, seed: number): Archetype {
  // Defensive: a row may carry a partial or legacy `usage` blob with no totals.
  if (!usage || !usage.totals) return 'default'
  const t = usage.totals
  const tools = usage.tools ?? {}
  const tokens = Math.max(1, t.tokens)
  const cacheShare = t.cacheRead / tokens
  const reasoning = tools.codex?.reasoning ?? 0
  const reasoningShare = reasoning / tokens
  const toolsPerSession = t.toolCalls / Math.max(1, t.sessions)
  const msgsPerSession = t.messages / Math.max(1, t.sessions)
  const modelCount =
    Object.keys(tools.claude?.models ?? {}).length +
    Object.keys(tools.codex?.models ?? {}).length
  const projects = tools.claude?.projectCount ?? 0
  const linesAccepted = t.linesAccepted
  const cursorHeavy = linesAccepted > 0 && linesAccepted * 50_000 > tokens // line-led, not token-led

  // peak activity hour
  let peakHour = -1
  let peakVal = -1
  for (const [h, v] of Object.entries(usage.hourCounts ?? {})) {
    if (v > peakVal) {
      peakVal = v
      peakHour = Number(h)
    }
  }
  const nightOwl = peakHour >= 0 && (peakHour >= 22 || peakHour <= 4)

  // Collect every archetype the user qualifies for, then let the handle seed
  // choose among them — keeps variety when someone fits several.
  const hits: Archetype[] = []
  if (reasoningShare > 0.1) hits.push('reasoning')
  if (cursorHeavy) hits.push('cursor')
  if (cacheShare > 0.85) hits.push('cache')
  if (toolsPerSession > 25) hits.push('tools')
  if (modelCount >= 4) hits.push('polyglot')
  if (modelCount === 1 && t.messages > 200) hits.push('loyalist')
  if (nightOwl) hits.push('nightowl')
  if (msgsPerSession > 60) hits.push('chatterbox')
  if (projects >= 15) hits.push('scatter')
  if (t.tokens > 5_000_000_000) hits.push('glutton')

  if (hits.length === 0) return 'default'
  return pick(hits, rotl(seed, 9))
}

export interface Alias {
  /** The witty, unique display name, e.g. "Feral Cache Goblin". */
  name: string
  /** Short rank class for a badge, e.g. "Whale". */
  tier: string
  archetype: Archetype | 'legendary'
}

/**
 * Deterministic, unique-per-handle, usage-flavored title.
 * Stable: same handle + usage always yields the same name.
 */
export function aliasFor(username: string, usage?: UnifiedUsage | null): Alias {
  const seed = hash(username.toLowerCase())
  const totalTokens = usage?.totals?.tokens ?? 0
  const tier = tierFor(totalTokens)

  // Whales occasionally draw a hand-written legendary title (still seeded/stable).
  if (totalTokens >= 50_000_000_000 && seed % 3 === 0) {
    return { name: pick(LEGENDARY, rotl(seed, 13)), tier, archetype: 'legendary' }
  }

  const archetype = archetypeFor(usage, seed)
  const adjective = pick(ADJECTIVES, seed)
  let noun = pick(NOUNS[archetype]!, rotl(seed, 7))

  // Loyalist nouns get personalized with the user's top model when we have it.
  if (archetype === 'loyalist' && usage?.topModel) {
    const model = usage.topModel.replace(/^claude-/, '').replace(/^gpt-/, 'GPT-')
    noun = `${model} Loyalist`
  }

  return { name: `${adjective} ${noun}`, tier, archetype }
}
