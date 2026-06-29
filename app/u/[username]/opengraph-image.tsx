import { ImageResponse } from 'next/og'
import { getSupabaseAdmin } from '@/lib/db'
import { formatTokens } from '@/lib/stats'

export const runtime = 'nodejs'
export const alt = 'tokenmaxxers.dev profile'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

type Props = { params: Promise<{ username: string }> }

export default async function Image({ params }: Props) {
  const { username } = await params
  const supabase = getSupabaseAdmin()
  const { data: maxxer } = await supabase
    .from('maxxers')
    .select('total_tokens, total_sessions, total_lines_accepted')
    .eq('github_username', username)
    .maybeSingle()

  const tokens = Number(maxxer?.total_tokens ?? 0)
  const lines = Number(maxxer?.total_lines_accepted ?? 0)
  const useLines = tokens <= 0 && lines > 0
  const big = useLines ? lines.toLocaleString('en-US') : formatTokens(tokens)
  const label = useLines ? 'lines accepted' : 'tokens'
  const sessions = (maxxer?.total_sessions ?? 0).toLocaleString('en-US')

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: '#0f0b09',
          color: '#f3ebe0',
          padding: 80,
          borderTop: '10px solid #c44d2a',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 30, color: '#a08070' }}>
          <div style={{ width: 16, height: 16, borderRadius: 99, background: '#ff8c42' }} />
          tokenmaxxers.dev
        </div>

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 48, fontWeight: 700, color: '#ff8c42' }}>@{username}</div>
          <div
            style={{
              fontSize: 168,
              fontWeight: 800,
              lineHeight: 1,
              letterSpacing: '-0.03em',
              marginTop: 10,
              color: '#f3ebe0',
            }}
          >
            {big}
          </div>
          <div style={{ fontSize: 34, color: '#a08070', marginTop: 18 }}>
            {label} · {sessions} sessions
          </div>
        </div>

        <div style={{ fontSize: 26, color: '#7a6253' }}>see where you rank →</div>
      </div>
    ),
    { ...size },
  )
}
