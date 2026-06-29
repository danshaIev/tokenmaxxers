import Link from 'next/link'
import type { Maxxer } from '@/lib/db'
import { formatTokens } from '@/lib/stats'
import { aliasFor } from '@/lib/alias'
import { Avatar, Card, ToolBadges, VerifiedMark } from './ui'
import { formatInt } from './usage-format'

const MEDALS: Record<number, { fg: string; bg: string; bd: string }> = {
  1: { fg: 'var(--gold)', bg: 'rgba(255, 176, 0, 0.12)', bd: 'rgba(255, 176, 0, 0.38)' },
  2: { fg: 'var(--silver)', bg: 'rgba(205, 211, 216, 0.1)', bd: 'rgba(205, 211, 216, 0.3)' },
  3: { fg: 'var(--bronze)', bg: 'rgba(207, 138, 82, 0.12)', bd: 'rgba(207, 138, 82, 0.34)' },
}

function RankBadge({ rank }: { rank: number }) {
  const m = MEDALS[rank]
  if (!m) {
    return (
      <span className="inline-flex h-7 w-7 items-center justify-center text-sm tabular-nums text-tm-dim">
        {rank}
      </span>
    )
  }
  return (
    <span
      className="inline-flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold tabular-nums"
      style={{ color: m.fg, background: m.bg, boxShadow: `inset 0 0 0 1px ${m.bd}` }}
    >
      {rank}
    </span>
  )
}

function GithubLink({
  username,
  avatar,
  verified,
  alias,
  size = 32,
}: {
  username: string
  avatar: string | null
  verified: boolean
  alias?: string
  size?: number
}) {
  return (
    <a
      href={`https://github.com/${username}`}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex min-w-0 flex-1 items-center gap-2.5"
    >
      <Avatar src={avatar} username={username} size={size} />
      <span className="flex min-w-0 flex-col">
        <span className="flex items-center gap-1.5">
          <span className="truncate font-medium text-tm-text group-hover:text-tm-coral">
            @{username}
          </span>
          {verified && <VerifiedMark />}
        </span>
        {alias && (
          <span className="truncate text-xs text-tm-dim">{alias}</span>
        )}
      </span>
    </a>
  )
}

export function Leaderboard({ rows }: { rows: Maxxer[] }) {
  return (
    <>
      {/* Desktop: real table */}
      <Card className="hidden overflow-hidden md:block">
        <table className="w-full table-fixed border-collapse text-left">
          <thead>
            <tr className="text-xs uppercase tracking-wider text-tm-dim">
              <th className="w-14 py-3 pl-5 pr-2 font-medium">#</th>
              <th className="px-3 py-3 font-medium">Developer</th>
              <th className="w-28 px-3 py-3 text-right font-medium">Tokens</th>
              <th className="w-44 px-3 py-3 font-medium">Tools</th>
              <th className="w-24 px-3 py-3 text-right font-medium">Sessions</th>
              <th className="w-20 px-3 py-3 text-right font-medium">Lines</th>
              <th className="w-24 px-3 py-3" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const rank = i + 1
              return (
                <tr
                  key={row.id}
                  className="border-t border-tm-line transition-colors hover:bg-tm-surface-2"
                >
                  <td className="py-3.5 pl-5 pr-2">
                    <RankBadge rank={rank} />
                  </td>
                  <td className="px-3 py-3.5">
                    <GithubLink
                      username={row.github_username}
                      avatar={row.github_avatar_url}
                      verified={row.verified}
                      alias={aliasFor(row.github_username, row.usage).name}
                    />
                  </td>
                  <td className="px-3 py-3.5 text-right">
                    <span className="text-lg font-bold tabular-nums text-tm-text">
                      {formatTokens(Number(row.total_tokens))}
                    </span>
                  </td>
                  <td className="px-3 py-3.5">
                    <ToolBadges tools={row.tools} />
                  </td>
                  <td className="px-3 py-3.5 text-right tabular-nums text-tm-dim">
                    {formatInt(row.total_sessions)}
                  </td>
                  <td className="px-3 py-3.5 text-right tabular-nums text-tm-dim">
                    {formatInt(row.total_lines_accepted)}
                  </td>
                  <td className="px-3 py-3.5 text-right">
                    <Link
                      href={`/u/${row.github_username}`}
                      aria-label={`View ${row.github_username}'s profile`}
                      className="text-sm font-medium text-tm-dim hover:text-tm-coral"
                    >
                      Profile →
                    </Link>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Card>

      {/* Mobile: stacked cards */}
      <ul className="flex flex-col gap-3 md:hidden">
        {rows.map((row, i) => {
          const rank = i + 1
          return (
            <li key={row.id}>
              <Card className="p-4">
                <div className="flex items-center gap-3">
                  <RankBadge rank={rank} />
                  <GithubLink
                    username={row.github_username}
                    avatar={row.github_avatar_url}
                    verified={row.verified}
                    alias={aliasFor(row.github_username, row.usage).name}
                    size={36}
                  />
                </div>
                <div className="mt-4 flex items-end justify-between gap-3">
                  <div>
                    <div className="text-3xl font-bold leading-none tabular-nums text-tm-text">
                      {formatTokens(Number(row.total_tokens))}
                    </div>
                    <div className="mt-1.5 text-xs uppercase tracking-wide text-tm-dim">
                      tokens
                    </div>
                  </div>
                  <ToolBadges tools={row.tools} />
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-tm-line pt-3 text-sm text-tm-dim">
                  <span className="tabular-nums">
                    {formatInt(row.total_sessions)} sessions ·{' '}
                    {formatInt(row.total_lines_accepted)} lines
                  </span>
                  <Link
                    href={`/u/${row.github_username}`}
                    className="font-medium text-tm-coral"
                  >
                    Profile →
                  </Link>
                </div>
              </Card>
            </li>
          )
        })}
      </ul>
    </>
  )
}
