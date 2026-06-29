import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/db'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const tokensParam = searchParams.get('tokens')

  if (!tokensParam) {
    return NextResponse.json({ error: 'Missing tokens param' }, { status: 400 })
  }

  const tokens = Number(tokensParam)
  if (!Number.isFinite(tokens) || tokens < 0) {
    return NextResponse.json({ error: 'Invalid tokens param' }, { status: 400 })
  }

  try {
    const supabase = getSupabaseAdmin()
    const { count, error } = await supabase
      .from('maxxers')
      .select('*', { count: 'exact', head: true })
      .eq('suspicious', false)
      .gt('total_tokens', tokens)

    if (error) {
      return NextResponse.json({ error: 'Failed to compute rank' }, { status: 500 })
    }

    return NextResponse.json({ estimatedRank: (count ?? 0) + 1 })
  } catch {
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}
