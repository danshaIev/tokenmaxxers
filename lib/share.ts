import { formatTokens } from './stats'

export function buildShareText(opts: {
  rank: number
  username: string
  tokens: number
  profileUrl: string
}): string {
  const t = formatTokens(opts.tokens)
  return `i burned ${t} claude tokens and i'm #${opts.rank} on tokenmaxxers.dev 🔥\n${opts.profileUrl}`
}

export function buildSmsUrl(text: string): string {
  return `sms:?&body=${encodeURIComponent(text)}`
}

export const HOME_QUIPS = [
  'how hard are you maxxing?',
  'context window goblin registry',
  'public shame, one curl away',
  'your cache reads are showing',
  'opus widows support group',
] as const

export function pickQuip(seed: string): string {
  let hash = 0
  for (let i = 0; i < seed.length; i++) hash = (hash + seed.charCodeAt(i) * (i + 1)) % HOME_QUIPS.length
  return HOME_QUIPS[hash] ?? HOME_QUIPS[0]
}

export function profileQuip(opts: {
  rank: number
  cachePct?: number
  busiestHour?: number | null
  topModel?: string
}): string {
  if (opts.rank === 1) return 'undisputed cache goblin'
  if (opts.cachePct && opts.cachePct > 80) return 'reads cache for sport'
  if (opts.busiestHour != null && (opts.busiestHour >= 22 || opts.busiestHour <= 4))
    return '3am token warlord'
  if (opts.topModel?.includes('opus')) return 'opus maxxer certified'
  return 'certified token maxxer'
}
