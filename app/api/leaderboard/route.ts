import { NextResponse } from 'next/server'
import { getSupabaseAdmin, type Maxxer } from '@/lib/db'

export async function GET() {
  try {
    const supabase = getSupabaseAdmin()
    const { data, error } = await supabase
      .from('maxxers')
      .select('*')
      .eq('suspicious', false)
      .order('total_tokens', { ascending: false })
      .order('github_username', { ascending: true })
      .limit(100)

    if (error) {
      console.error('Leaderboard error:', error)
      return NextResponse.json({ error: 'Failed to load leaderboard' }, { status: 500 })
    }

    return NextResponse.json({ data: (data ?? []) as Maxxer[] })
  } catch (err) {
    console.error('Leaderboard error:', err)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}
