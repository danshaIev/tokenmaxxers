import { getSupabaseAdmin, type Maxxer } from '@/lib/db'
import { SyncCommand } from '@/components/SyncCommand'
import { Leaderboard } from '@/components/Leaderboard'
import { Card, SectionLabel } from '@/components/ui'

// Render live on every request instead of freezing the leaderboard at build time
// (that static prerender was the "stuck cache"). If traffic ever gets heavy,
// swap this for ISR: `export const revalidate = 10`.
export const dynamic = 'force-dynamic'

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

const REPO_URL = 'https://github.com/danshaIev/tokenmaxxers'
const SCRIPT_URL = 'https://github.com/danshaIev/tokenmaxxers/blob/main/public/sync.sh'

function Hero() {
  return (
    <header>
      <h1 className="text-5xl font-bold tracking-tight text-tm-text sm:text-7xl">
        tokenmaxxers<span className="text-tm-dim">.dev</span>
      </h1>
      <p className="mt-5 max-w-xl text-lg text-tm-dim sm:text-xl">
        Stop larping your token spend. Run the command and join the leaderboard.
      </p>
      <div className="mt-8 max-w-xl">
        <SyncCommand />
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-tm-dim">
          <a
            href={SCRIPT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-tm-coral"
          >
            see exactly what it runs →
          </a>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-tm-coral"
          >
            open source ↗
          </a>
        </div>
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
      <Hero />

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
        Counts only. No prompts, code, or file names ever leave your machine.
      </footer>
    </main>
  )
}
