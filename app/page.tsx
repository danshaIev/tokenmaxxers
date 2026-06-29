import { getSupabaseAdmin, type Maxxer } from '@/lib/db'
import { pickQuip } from '@/lib/share'
import { SyncCommand } from '@/components/SyncCommand'
import { Leaderboard } from '@/components/Leaderboard'
import { Card, SectionLabel } from '@/components/ui'

async function getLeaderboard(): Promise<Maxxer[]> {
  try {
    const supabase = getSupabaseAdmin()
    const { data } = await supabase
      .from('maxxers')
      .select('*')
      .eq('suspicious', false)
      .order('total_tokens', { ascending: false })
      .limit(100)
    return (data ?? []) as Maxxer[]
  } catch {
    return []
  }
}

function Hero({ count }: { count: number }) {
  const quip = pickQuip(String(count))
  return (
    <header>
      <p className="text-sm font-semibold lowercase tracking-wide text-tm-coral">
        {quip}
      </p>
      <h1 className="mt-3 text-5xl font-bold tracking-tight text-tm-text sm:text-7xl">
        tokenmaxxers<span className="text-tm-dim">.dev</span>
      </h1>
      <p className="mt-5 max-w-xl text-lg text-tm-dim sm:text-xl">
        The leaderboard for AI coding. Sync your Claude Code, Codex, and Cursor
        usage and see how hard you’re maxxing.
      </p>
      <div className="mt-8 max-w-xl">
        <SyncCommand />
        <p className="mt-3 text-sm text-tm-dim">
          One command, counts only.{' '}
          {count > 0
            ? `Join ${count.toLocaleString('en-US')} developers and see where you’d rank.`
            : 'Be the first on the board.'}
        </p>
      </div>
    </header>
  )
}

function EmptyState() {
  return (
    <Card className="px-6 py-14 text-center">
      <p className="text-lg font-semibold text-tm-text">No maxxers yet</p>
      <p className="mx-auto mt-2 max-w-sm text-sm text-tm-dim">
        Run the sync command above to put yourself on the board. First one in
        takes the top spot.
      </p>
    </Card>
  )
}

export default async function HomePage() {
  const rows = await getLeaderboard()

  return (
    <main className="mx-auto w-full max-w-5xl px-5 pb-24 pt-16 sm:px-8 sm:pt-24">
      <Hero count={rows.length} />

      <section className="mt-16">
        <div className="mb-5 flex items-baseline justify-between">
          <SectionLabel>Leaderboard</SectionLabel>
          {rows.length > 0 && (
            <span className="text-xs text-tm-dim">
              Top {rows.length.toLocaleString('en-US')}
            </span>
          )}
        </div>
        {rows.length === 0 ? <EmptyState /> : <Leaderboard rows={rows} />}
      </section>

      <footer className="mt-16 border-t border-tm-line pt-6 text-sm text-tm-dim">
        Counts and categories only. No prompts, no code, no file names ever leave
        your machine.
      </footer>
    </main>
  )
}
