import { createClient, SupabaseClient } from '@supabase/supabase-js'
import type { UnifiedUsage } from './usage'

export type Maxxer = {
  id: string
  github_username: string
  github_avatar_url: string | null
  total_tokens: number
  total_sessions: number
  total_messages: number
  // Multi-tool columns (migration 003). Present on every row; default 0/{}/false.
  total_lines_accepted: number
  total_tool_calls: number
  tools: string[]
  verified: boolean
  usage_schema: number
  suspicious: boolean
  first_session_date: string | null
  busiest_hour: number | null
  longest_session_minutes: number | null
  synced_at: string
  usage: UnifiedUsage | null
}

let adminClient: SupabaseClient | null = null

export function getSupabaseAdmin(): SupabaseClient {
  if (adminClient) return adminClient

  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !key) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
  }

  adminClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  return adminClient
}

export function getSiteUrl(): string {
  return process.env.NEXT_PUBLIC_SITE_URL ?? 'https://tokenmaxxers.dev'
}
