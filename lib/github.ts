// GitHub identity helpers.
//
// SECURITY: this server only ever needs to know WHO a sync belongs to. It must
// never accept, store, or log a token that can read code, push, or delete. The
// collector sends a `read:user`-scoped OAuth device-flow token; we verify it and
// reject anything broader. Tokens are used in-memory only and never persisted.

// Strict GitHub username format. Used to gate every interpolation into a GitHub
// API URL, preventing SSRF / path-injection via crafted X-Github-Username values.
// GitHub logins: 1-39 chars, alphanumeric or single hyphens, no leading/trailing hyphen.
const GH_USERNAME_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/

export function isValidGitHubUsername(name: string): boolean {
  return GH_USERNAME_RE.test(name)
}

// Allowlist of identity-only scopes. A token is acceptable ONLY if every granted
// scope is in this set (and at least one is present). This rejects empty-scope
// fine-grained tokens AND any over-privileged classic token, rather than trying
// to enumerate every dangerous scope.
const ACCEPTABLE_SCOPES = ['read:user', 'user:email']

/** True only if the token carries identity-only scopes and nothing broader. */
export function scopesAcceptable(scopes: string[]): boolean {
  return (
    scopes.length > 0 &&
    scopes.every((s) => ACCEPTABLE_SCOPES.includes(s.trim().toLowerCase()))
  )
}

// GitHub avatars are always served from this host over https. Reject anything
// else so a forged token response can't smuggle an arbitrary URL into the UI.
const AVATAR_HOST = 'avatars.githubusercontent.com'

function safeAvatarUrl(u: string | null | undefined): string | null {
  if (!u) return null
  try {
    const url = new URL(u)
    if (url.protocol === 'https:' && url.hostname === AVATAR_HOST) return u
  } catch {
    // not a parseable URL
  }
  return null
}

export type IdentityResult = {
  login: string
  avatarUrl: string | null
  scopes: string[]
}

/**
 * Verify a bearer token by calling GET /user and reading the granted scopes from
 * the `X-OAuth-Scopes` response header. Returns identity + scopes, or null if the
 * token is invalid. The caller decides whether the scopes are acceptable.
 */
export async function verifyIdentityToken(bearer: string): Promise<IdentityResult | null> {
  let res: Response
  try {
    res = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${bearer}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'tokenmaxxers-dev',
      },
      signal: AbortSignal.timeout(5000),
    })
  } catch {
    // network error / timeout — treat as unverifiable.
    return null
  }

  if (!res.ok) return null

  // X-OAuth-Scopes is comma-separated. Empty means a fine-grained/no-scope token,
  // which scopesAcceptable now rejects (we require the read:user device token).
  const scopeHeader = res.headers.get('x-oauth-scopes') ?? ''
  const scopes = scopeHeader
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  const data = (await res.json()) as { login?: string; avatar_url?: string }
  if (!data.login || !isValidGitHubUsername(data.login)) return null

  return {
    login: data.login,
    avatarUrl: safeAvatarUrl(data.avatar_url),
    scopes,
  }
}

export type PublicProfile = {
  login: string
  avatarUrl: string | null
}

/**
 * Look up a PUBLIC GitHub profile (no auth) to confirm a username exists and to
 * grab its avatar. Used for the unverified fallback path. The username MUST be
 * validated before calling — we re-check here as defense in depth.
 */
export async function fetchPublicProfile(username: string): Promise<PublicProfile | null> {
  if (!isValidGitHubUsername(username)) return null

  let res: Response
  try {
    res = await fetch(`https://api.github.com/users/${username}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'tokenmaxxers-dev',
      },
      signal: AbortSignal.timeout(5000),
    })
  } catch {
    // network error / timeout — treat as not found.
    return null
  }

  if (!res.ok) return null

  const data = (await res.json()) as { login?: string; avatar_url?: string }
  if (!data.login || !isValidGitHubUsername(data.login)) return null

  return { login: data.login, avatarUrl: safeAvatarUrl(data.avatar_url) }
}
