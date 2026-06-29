import { NextResponse } from 'next/server'

// Public collector config. OAuth client_ids are NOT secret — they are designed to
// be embedded in public clients — so exposing it here is safe. The matching
// client SECRET is never referenced (device flow needs none) and must never be
// returned from any endpoint.
export async function GET() {
  return NextResponse.json({
    githubOauthClientId: process.env.GITHUB_OAUTH_CLIENT_ID ?? null,
  })
}
