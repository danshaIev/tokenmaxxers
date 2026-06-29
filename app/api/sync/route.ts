import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getSiteUrl, getSupabaseAdmin } from '@/lib/db'
import {
  verifyIdentityToken,
  fetchPublicProfile,
  isValidGitHubUsername,
  scopesAcceptable,
} from '@/lib/github'
import {
  validateAndSanitizeUsage,
  recomputeTotals,
  isSuspicious,
  exceedsHardCap,
} from '@/lib/validation'
import { buildShareText } from '@/lib/share'

// Reject a second sync from the same user within this window. Cheap rate limit,
// keyed on the existing row's synced_at, to blunt spam/score-thrashing.
const MIN_SYNC_INTERVAL_MS = 20_000

type Identity = { login: string; avatarUrl: string | null; verified: boolean }

/**
 * Resolve who this sync belongs to. Two paths:
 *  - Bearer token: verify via GitHub /user and read granted scopes. Reject any
 *    token that can touch code/admin (we only need read:user). -> verified=true.
 *  - X-Github-Username: trust the on-device gh login, confirm it exists publicly.
 *    No token is transmitted in this path. -> verified=false.
 * Returns a NextResponse on failure (caller returns it), or an Identity.
 */
async function resolveIdentity(request: Request): Promise<Identity | NextResponse> {
  const auth = request.headers.get('authorization')

  if (auth?.startsWith('Bearer ')) {
    const token = auth.slice(7).trim()
    const identity = await verifyIdentityToken(token)
    // SECURITY: never log the token; only the resolved login/scopes.
    if (!identity) {
      return NextResponse.json({ error: 'Invalid GitHub token' }, { status: 401 })
    }
    if (!scopesAcceptable(identity.scopes)) {
      return NextResponse.json(
        { error: 'over-privileged token; this endpoint only needs read:user' },
        { status: 400 },
      )
    }
    return { login: identity.login, avatarUrl: identity.avatarUrl, verified: true }
  }

  const headerName = request.headers.get('x-github-username')?.trim()
  if (headerName) {
    // Verified-only by default. The unverified username path is opt-in via env.
    if (process.env.ALLOW_UNVERIFIED !== 'true') {
      return NextResponse.json(
        { error: 'Verification required — sync uses GitHub device-flow' },
        { status: 401 },
      )
    }
    if (!isValidGitHubUsername(headerName)) {
      return NextResponse.json({ error: 'Invalid GitHub username' }, { status: 400 })
    }
    const profile = await fetchPublicProfile(headerName)
    if (!profile) {
      return NextResponse.json({ error: 'GitHub user not found' }, { status: 404 })
    }
    return { login: profile.login, avatarUrl: profile.avatarUrl, verified: false }
  }

  return NextResponse.json({ error: 'Missing identity' }, { status: 401 })
}

async function computeRank(totalTokens: number): Promise<number> {
  const supabase = getSupabaseAdmin()
  const { count, error } = await supabase
    .from('maxxers')
    .select('*', { count: 'exact', head: true })
    .eq('suspicious', false)
    .gt('total_tokens', totalTokens)

  if (error) throw error
  return (count ?? 0) + 1
}

export async function POST(request: Request) {
  try {
    // Body-size guard before parsing: reject oversized payloads up front.
    const contentLength = Number(request.headers.get('content-length'))
    if (Number.isFinite(contentLength) && contentLength > 262144) {
      return NextResponse.json({ error: 'Payload too large' }, { status: 413 })
    }

    const identity = await resolveIdentity(request)
    if (identity instanceof NextResponse) return identity

    // Validate + sanitize the usage payload (recomputes totals/topModel/tools).
    let body: unknown
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }
    const usage = validateAndSanitizeUsage(body)
    const totals = recomputeTotals(usage)
    if (exceedsHardCap(totals)) {
      return NextResponse.json({ error: 'Implausible totals' }, { status: 400 })
    }

    const supabase = getSupabaseAdmin()

    // Rate limit: reject if this user synced very recently.
    const { data: existing } = await supabase
      .from('maxxers')
      .select('synced_at, verified')
      .eq('github_username', identity.login)
      .maybeSingle()

    if (existing?.synced_at) {
      const last = new Date(existing.synced_at).getTime()
      if (Number.isFinite(last) && Date.now() - last < MIN_SYNC_INTERVAL_MS) {
        return NextResponse.json(
          { error: 'Syncing too frequently; try again shortly' },
          { status: 429 },
        )
      }
    }

    // A verified profile can only be updated by a verified sync (signed-in user).
    if (existing?.verified === true && identity.verified === false) {
      return NextResponse.json(
        { error: 'This profile is verified; sign in to update it.' },
        { status: 403 },
      )
    }

    const suspicious = isSuspicious(totals)

    const row = {
      github_username: identity.login,
      github_avatar_url: identity.avatarUrl,
      // Ranking totals are recomputed server-side from the per-tool blocks.
      total_tokens: totals.tokens,
      total_sessions: totals.sessions,
      total_messages: totals.messages,
      total_lines_accepted: totals.linesAccepted,
      total_tool_calls: totals.toolCalls,
      tools: usage.toolsPresent,
      verified: identity.verified,
      usage_schema: usage.schemaVersion,
      suspicious,
      first_session_date: usage.firstSessionDate ?? null,
      busiest_hour: pickBusiestHour(usage.hourCounts),
      longest_session_minutes: null,
      usage,
      synced_at: new Date().toISOString(),
    }

    const { error: upsertError } = await supabase
      .from('maxxers')
      .upsert(row, { onConflict: 'github_username' })

    if (upsertError) {
      console.error('Upsert error:', upsertError)
      return NextResponse.json({ error: 'Failed to save stats' }, { status: 500 })
    }

    const siteUrl = getSiteUrl()
    const profileUrl = `${siteUrl}/u/${identity.login}`
    const rank = await computeRank(totals.tokens)
    const { count: totalOnBoard } = await supabase
      .from('maxxers')
      .select('*', { count: 'exact', head: true })

    const shareText = buildShareText({
      rank,
      username: identity.login,
      tokens: totals.tokens,
      profileUrl,
    })

    return NextResponse.json({
      rank,
      totalOnBoard: totalOnBoard ?? 1,
      profileUrl,
      githubUsername: identity.login,
      shareText,
      verified: identity.verified,
    })
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
    }
    console.error('Sync error:', err)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}

function pickBusiestHour(hourCounts: Record<string, number>): number | null {
  let hour: number | null = null
  let max = -1
  for (const [h, c] of Object.entries(hourCounts)) {
    if (c > max) {
      max = c
      hour = Number(h)
    }
  }
  return hour
}
