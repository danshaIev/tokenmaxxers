import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getSiteUrl, getSupabaseAdmin, type Maxxer } from '@/lib/db'
import { formatTokens, badgeForRank } from '@/lib/stats'
import { buildShareText, profileQuip } from '@/lib/share'
import { aliasFor } from '@/lib/alias'
import { isValidGitHubUsername } from '@/lib/github'
import { ShareButtons } from '@/components/ShareButtons'
import { Avatar, Card, SectionLabel, ToolBadges, VerifiedMark } from '@/components/ui'
import { ToolCard } from '@/components/ToolCard'
import { BarList, HourStrip, SegmentedBar, Sparkline } from '@/components/charts'
import { TOOL_META, formatInt, topModelName, topModels } from '@/components/usage-format'

type Props = { params: Promise<{ username: string }> }

async function getMaxxer(username: string): Promise<Maxxer | null> {
  // Validation guarantees no %/_ wildcard chars reach ilike, so it behaves as
  // case-insensitive equality (not a pattern match).
  if (!isValidGitHubUsername(username)) return null
  const supabase = getSupabaseAdmin()
  const { data } = await supabase
    .from('maxxers')
    .select('*')
    .ilike('github_username', username)
    .maybeSingle()
  return data as Maxxer | null
}

async function getRank(totalTokens: number): Promise<number> {
  const supabase = getSupabaseAdmin()
  const { count } = await supabase
    .from('maxxers')
    .select('*', { count: 'exact', head: true })
    .eq('suspicious', false)
    .gt('total_tokens', totalTokens)
  return (count ?? 0) + 1
}

export async function generateMetadata({ params }: Props) {
  const { username } = await params
  const maxxer = await getMaxxer(username)
  const tokens = maxxer ? formatTokens(Number(maxxer.total_tokens)) : '?'

  return {
    title: `@${username} — tokenmaxxers.dev`,
    description: `${tokens} tokens maxxed`,
    openGraph: {
      title: `@${username} on tokenmaxxers.dev`,
      description: `${tokens} tokens · AI coding maxxer`,
      images: [`/u/${username}/opengraph-image`],
    },
    twitter: {
      card: 'summary_large_image',
      title: `@${username} on tokenmaxxers.dev`,
      description: `${tokens} tokens maxxed`,
      images: [`/u/${username}/opengraph-image`],
    },
  }
}

/** file-extension counts -> sorted ".ext" BarList items (language mix). */
function toExtItems(
  byExt: Record<string, number> | undefined,
): Array<{ label: string; value: number }> {
  return byExt
    ? Object.entries(byExt)
        .map(([ext, count]) => ({ label: `.${ext}`, value: count }))
        .sort((a, b) => b.value - a.value)
    : []
}

/** "Language mix" bar shared by every tool card. Renders nothing when empty. */
function LanguageMix({
  items,
  color,
}: {
  items: Array<{ label: string; value: number }>
  color: string
}) {
  if (items.length === 0) return null
  return (
    <div className="mt-6 border-t border-tm-line pt-5">
      <p className="mb-4 text-xs uppercase tracking-wide text-tm-dim">Language mix</p>
      <BarList items={items} color={color} format={(n) => n.toLocaleString('en-US')} />
    </div>
  )
}

function ChartCard({
  title,
  hint,
  span,
  children,
}: {
  title: string
  hint?: string
  span?: boolean
  children: React.ReactNode
}) {
  return (
    <Card className={`p-6 ${span ? 'lg:col-span-2' : ''}`}>
      <h3 className="text-sm font-semibold text-tm-text">{title}</h3>
      {hint && <p className="mt-1 text-xs text-tm-dim">{hint}</p>}
      <div className="mt-5">{children}</div>
    </Card>
  )
}

export default async function ProfilePage({ params }: Props) {
  const { username } = await params
  const maxxer = await getMaxxer(username)
  if (!maxxer) notFound()

  const totalTokens = Number(maxxer.total_tokens)
  const rank = await getRank(totalTokens)

  const usage = maxxer.usage
  const alias = aliasFor(username, usage)
  const totals = usage?.totals
  const claude = usage?.tools?.claude
  const codex = usage?.tools?.codex
  const cursor = usage?.tools?.cursor

  const linesAccepted = maxxer.total_lines_accepted ?? totals?.linesAccepted ?? 0

  const cachePct =
    totals && totals.tokens > 0
      ? Math.round(((totals.cacheRead + totals.cacheCreation) / totals.tokens) * 100)
      : undefined

  const quip = profileQuip({
    rank,
    cachePct,
    busiestHour: maxxer.busiest_hour,
    topModel: usage?.topModel,
  })
  const badge = badgeForRank(rank)

  const siteUrl = getSiteUrl()
  const profileUrl = `${siteUrl}/u/${username}`
  const shareText = buildShareText({ rank, username, tokens: totalTokens, profileUrl })

  // Headline: tokens, unless this is a tokens-free (e.g. Cursor-only) user.
  const tokensZero = totalTokens <= 0 && (!totals || totals.tokens <= 0)
  const showLinesHeadline = tokensZero && linesAccepted > 0
  const headlineValue = showLinesHeadline
    ? formatInt(linesAccepted)
    : formatTokens(totalTokens)
  const headlineLabel = showLinesHeadline ? 'lines accepted' : 'tokens'
  const headlineExact = showLinesHeadline
    ? `${formatInt(linesAccepted)} lines`
    : `${formatInt(totalTokens)} tokens`

  // Token composition (cache reads shown honestly as their own segment).
  const composition =
    totals && totals.tokens > 0
      ? [
          { label: 'Input', value: totals.input, color: '#ff8c42' },
          { label: 'Output', value: totals.output, color: '#c44d2a' },
          { label: 'Cache writes', value: totals.cacheCreation, color: '#ffb000' },
          { label: 'Cache reads', value: totals.cacheRead, color: '#6b5440' },
        ]
      : null

  const models = topModels(claude?.models, codex?.models)

  const daily = usage?.dailyActivity ?? []
  const messages = daily.map((d) => d.messages)
  const showSpark = messages.filter((v) => v > 0).length >= 2

  const claudeExtItems = toExtItems(claude?.byExt)
  const codexExtItems = toExtItems(codex?.byExt)
  const extItems = toExtItems(cursor?.byExt)

  const hasHours =
    !!usage?.hourCounts && Object.values(usage.hourCounts).some((v) => v > 0)

  const hasCharts = !!composition || models.length > 0 || showSpark || hasHours

  return (
    <main className="mx-auto w-full max-w-5xl px-5 pb-24 pt-10 sm:px-8 sm:pt-16">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm text-tm-dim hover:text-tm-coral"
      >
        <span aria-hidden>←</span> Leaderboard
      </Link>

      {/* Header */}
      <header className="mt-8 flex items-center gap-4">
        <Avatar src={maxxer.github_avatar_url} username={username} size={64} />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <a
              href={`https://github.com/${username}`}
              target="_blank"
              rel="noopener noreferrer"
              className="truncate text-xl font-semibold text-tm-text hover:text-tm-coral"
            >
              @{username}
            </a>
            {maxxer.verified && <VerifiedMark />}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-tm-dim">
            <span>Rank #{rank}</span>
            {badge && (
              <>
                <span aria-hidden>·</span>
                <span className="rounded-full border border-tm-line bg-tm-surface-2 px-2 py-0.5 text-xs text-tm-gold">
                  {badge}
                </span>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Witty title */}
      <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-xl font-bold tracking-tight text-tm-gold sm:text-2xl">
          {alias.name}
        </span>
        <span className="rounded-full border border-tm-line bg-tm-surface-2 px-2.5 py-0.5 text-xs uppercase tracking-wide text-tm-dim">
          {alias.tier}
        </span>
      </div>

      {/* Headline */}
      <div className="mt-8">
        <div className="text-6xl font-bold leading-none tracking-tight tabular-nums text-tm-text sm:text-8xl">
          {headlineValue}
        </div>
        <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-sm uppercase tracking-wide text-tm-dim">
            {headlineLabel}
          </span>
          <span className="font-mono text-xs text-tm-dim">{headlineExact}</span>
        </div>
        <p className="mt-3 text-base text-tm-coral">{quip}</p>
        <div className="mt-4">
          <ToolBadges tools={usage?.toolsPresent ?? maxxer.tools} />
        </div>
      </div>

      {/* Per-tool cards */}
      {(claude || codex || cursor) && (
        <section className="mt-12">
          <SectionLabel>By tool</SectionLabel>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {claude && (
              <ToolCard
                tool="claude"
                primary={formatTokens(claude.totalTokens)}
                primaryLabel="tokens"
                topModel={topModelName(claude.models)}
                stats={[
                  { label: 'Sessions', value: formatInt(claude.sessions) },
                  { label: 'Messages', value: formatInt(claude.messages) },
                  { label: 'Tool calls', value: formatInt(claude.toolCalls) },
                  { label: 'Projects', value: formatInt(claude.projectCount) },
                ]}
              >
                <LanguageMix items={claudeExtItems} color={TOOL_META.claude.dot} />
              </ToolCard>
            )}
            {codex && (
              <ToolCard
                tool="codex"
                primary={formatTokens(codex.totalTokens)}
                primaryLabel="tokens"
                topModel={topModelName(codex.models)}
                stats={[
                  { label: 'Sessions', value: formatInt(codex.sessions) },
                  { label: 'Tool calls', value: formatInt(codex.toolCalls) },
                  { label: 'Output', value: formatTokens(codex.output) },
                  { label: 'Reasoning', value: formatTokens(codex.reasoning) },
                ]}
              >
                <LanguageMix items={codexExtItems} color={TOOL_META.codex.dot} />
              </ToolCard>
            )}
            {cursor && (
              <ToolCard
                tool="cursor"
                primary={formatInt(cursor.linesAccepted)}
                primaryLabel="lines accepted"
                stats={[
                  { label: 'AI blocks', value: formatInt(cursor.aiCodeBlocks) },
                  { label: 'Composer', value: formatInt(cursor.composerAccepted) },
                  { label: 'Tab', value: formatInt(cursor.tabAccepted) },
                  { label: 'Suggested', value: formatInt(cursor.linesSuggested) },
                ]}
              >
                <LanguageMix items={extItems} color={TOOL_META.cursor.dot} />
              </ToolCard>
            )}
          </div>
        </section>
      )}

      {/* Charts */}
      {usage && hasCharts ? (
        <section className="mt-12">
          <SectionLabel>Breakdown</SectionLabel>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {composition && (
              <ChartCard
                title="Token composition"
                hint="Cache reads are reused context. Shown as their own segment, not hidden."
                span
              >
                <SegmentedBar segments={composition} ariaLabel="Token composition" />
              </ChartCard>
            )}
            {models.length > 0 && (
              <ChartCard title="Models">
                <BarList items={models.map((m) => ({ label: m.name, value: m.tokens }))} />
              </ChartCard>
            )}
            {showSpark && (
              <ChartCard title="Activity">
                <Sparkline
                  points={messages}
                  label={`Daily messages · last ${messages.length} days`}
                />
              </ChartCard>
            )}
            {hasHours && (
              <ChartCard title="When they code" span>
                <HourStrip hourCounts={usage.hourCounts} />
              </ChartCard>
            )}
          </div>
        </section>
      ) : !usage ? (
        <Card className="mt-12 px-6 py-10 text-center text-sm text-tm-dim">
          Sync again to load detailed charts.
        </Card>
      ) : null}

      {/* Share */}
      <section className="mt-12">
        <SectionLabel>Share</SectionLabel>
        <div className="mt-4">
          <ShareButtons shareText={shareText} profileUrl={profileUrl} />
        </div>
      </section>
    </main>
  )
}
