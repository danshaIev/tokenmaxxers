import type { ReactNode } from 'react'
import { TOOL_META, isToolKey } from './usage-format'

export function Card({
  className = '',
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={`rounded-2xl border border-tm-line bg-tm-surface shadow-card ${className}`}
    >
      {children}
    </div>
  )
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-tm-dim">
      {children}
    </h2>
  )
}

export function Avatar({
  src,
  username,
  size = 40,
}: {
  src?: string | null
  username: string
  size?: number
}) {
  const initial = username.slice(0, 1).toUpperCase()
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        className="shrink-0 rounded-full border border-tm-line bg-tm-surface-2 object-cover"
      />
    )
  }
  return (
    <div
      aria-hidden
      className="flex shrink-0 items-center justify-center rounded-full border border-tm-line bg-tm-surface-2 font-semibold text-tm-dim"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
    >
      {initial}
    </div>
  )
}

export function VerifiedMark() {
  return (
    <span
      title="Verified"
      aria-label="Verified"
      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-tm-coral"
      style={{ background: 'rgba(255, 140, 66, 0.16)' }}
    >
      <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" aria-hidden>
        <path
          d="M2.6 6.3l2.1 2.1 4.7-4.9"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  )
}

export function ToolBadges({ tools }: { tools?: string[] }) {
  const list = (tools ?? []).filter(isToolKey)
  if (list.length === 0) return null
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {list.map((t) => (
        <span
          key={t}
          className="inline-flex items-center gap-1.5 rounded-full border border-tm-line bg-tm-surface-2 px-2 py-0.5 text-xs text-tm-dim"
        >
          <span
            aria-hidden
            className="h-1.5 w-1.5 rounded-full"
            style={{ background: TOOL_META[t].dot }}
          />
          {TOOL_META[t].label}
        </span>
      ))}
    </span>
  )
}
