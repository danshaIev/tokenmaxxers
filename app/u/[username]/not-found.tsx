import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center px-5 text-center">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-tm-coral">
        404
      </p>
      <h1 className="mt-3 text-3xl font-bold text-tm-text">No maxxer here</h1>
      <p className="mt-2 text-tm-dim">
        We couldn’t find that profile. They might not have synced yet.
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex items-center gap-1.5 rounded-lg border border-tm-line bg-tm-surface px-4 py-2 text-sm font-medium text-tm-text transition-colors hover:border-tm-coral hover:text-tm-coral"
      >
        <span aria-hidden>←</span> Back to leaderboard
      </Link>
    </main>
  )
}
