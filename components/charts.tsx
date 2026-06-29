import { formatTokens, formatHour } from '@/lib/stats'

/* ------------------------------------------------------------------ *
 * SegmentedBar — token composition as a single stacked bar + legend.
 * Cache reads get their own labeled segment so a ~90% share is honest
 * rather than hidden inside one "tokens" number.
 * ------------------------------------------------------------------ */
export type Segment = { label: string; value: number; color: string }

function pctLabel(pct: number): string {
  if (pct <= 0) return '0%'
  if (pct < 0.1) return '<0.1%'
  return `${pct < 10 ? pct.toFixed(1) : Math.round(pct)}%`
}

export function SegmentedBar({
  segments,
  ariaLabel,
}: {
  segments: Segment[]
  ariaLabel?: string
}) {
  const visible = segments.filter((s) => s.value > 0)
  const total = visible.reduce((s, x) => s + x.value, 0)
  if (total <= 0) return null

  return (
    <div>
      <div
        role="img"
        aria-label={ariaLabel}
        className="flex h-3.5 w-full overflow-hidden rounded-full bg-tm-surface-2"
      >
        {visible.map((s) => (
          <div
            key={s.label}
            style={{
              width: `${(s.value / total) * 100}%`,
              minWidth: 3,
              background: s.color,
            }}
          />
        ))}
      </div>
      <ul className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
        {visible.map((s) => (
          <li key={s.label} className="flex items-start gap-2.5">
            <span
              aria-hidden
              className="mt-1 h-2.5 w-2.5 shrink-0 rounded-sm"
              style={{ background: s.color }}
            />
            <span className="min-w-0">
              <span className="block text-xs uppercase tracking-wide text-tm-dim">
                {s.label}
              </span>
              <span className="block text-base font-semibold tabular-nums text-tm-text">
                {pctLabel((s.value / total) * 100)}
              </span>
              <span className="block font-mono text-xs tabular-nums text-tm-dim">
                {formatTokens(s.value)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * BarList — horizontal CSS bars. Used for model distribution and the
 * Cursor file-extension language mix.
 * ------------------------------------------------------------------ */
export function BarList({
  items,
  color = 'var(--coral)',
  format = formatTokens,
  limit = 6,
}: {
  items: Array<{ label: string; value: number }>
  color?: string
  format?: (n: number) => string
  limit?: number
}) {
  const top = items.filter((i) => i.value > 0).slice(0, limit)
  if (top.length === 0) return null
  const peak = Math.max(...top.map((i) => i.value), 1)

  return (
    <ul className="flex flex-col gap-3">
      {top.map((i) => (
        <li
          key={i.label}
          className="grid grid-cols-[minmax(0,6.5rem)_1fr_auto] items-center gap-3"
        >
          <span className="truncate text-sm text-tm-text" title={i.label}>
            {i.label}
          </span>
          <span className="h-2 w-full overflow-hidden rounded-full bg-tm-surface-2">
            <span
              className="block h-full rounded-full"
              style={{ width: `${Math.max(4, (i.value / peak) * 100)}%`, background: color }}
            />
          </span>
          <span className="font-mono text-xs tabular-nums text-tm-dim">
            {format(i.value)}
          </span>
        </li>
      ))}
    </ul>
  )
}

/* ------------------------------------------------------------------ *
 * Sparkline — inline SVG area chart for daily activity.
 * ------------------------------------------------------------------ */
export function Sparkline({
  points,
  label,
}: {
  points: number[]
  label?: string
}) {
  if (points.length < 2) return null
  const W = 600
  const H = 96
  const PAD = 4
  const max = Math.max(...points, 1)
  const stepX = W / (points.length - 1)
  const coords = points.map<[number, number]>((v, i) => [
    i * stepX,
    H - PAD - (v / max) * (H - PAD * 2),
  ])
  const line = coords
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ')
  const area = `${line} L${W},${H} L0,${H} Z`

  return (
    <figure className="m-0">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="h-24 w-full"
        role="img"
        aria-label={label}
      >
        <defs>
          <linearGradient id="tm-spark" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--coral)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--coral)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#tm-spark)" />
        <path
          d={line}
          fill="none"
          stroke="var(--coral)"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {label && <figcaption className="mt-2 text-xs text-tm-dim">{label}</figcaption>}
    </figure>
  )
}

/* ------------------------------------------------------------------ *
 * HourStrip — 24-cell hour-of-day heat strip.
 * ------------------------------------------------------------------ */
export function HourStrip({
  hourCounts,
}: {
  hourCounts?: Record<string, number>
}) {
  if (!hourCounts) return null
  const hours = Array.from({ length: 24 }, (_, h) => hourCounts[String(h)] ?? 0)
  const max = Math.max(...hours, 0)
  if (max <= 0) return null

  return (
    <div>
      <div className="flex gap-1" role="img" aria-label="Activity by hour of day">
        {hours.map((c, h) => {
          const t = c / max
          const alpha = c === 0 ? 0.05 : 0.16 + t * 0.84
          return (
            <div
              key={h}
              className="h-8 flex-1 rounded-md"
              style={{ background: `rgba(255, 140, 66, ${alpha})` }}
              title={`${formatHour(h)} · ${c.toLocaleString()}`}
            />
          )
        })}
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-tm-dim">
        <span>12am</span>
        <span>6am</span>
        <span>12pm</span>
        <span>6pm</span>
        <span>11pm</span>
      </div>
    </div>
  )
}
