import type { ReactNode } from 'react'
import { Card } from './ui'
import { TOOL_META, type ToolKey } from './usage-format'

/** Presentational per-tool card. The page builds the metric data so this
 *  stays a dumb renderer that works for Claude, Codex and Cursor alike. */
export function ToolCard({
  tool,
  primary,
  primaryLabel,
  topModel,
  stats,
  children,
}: {
  tool: ToolKey
  primary: string
  primaryLabel: string
  topModel?: string
  stats: Array<{ label: string; value: string }>
  children?: ReactNode
}) {
  const meta = TOOL_META[tool]
  return (
    <Card className="flex flex-col p-6">
      <div className="flex items-center gap-2">
        <span
          aria-hidden
          className="h-2.5 w-2.5 rounded-full"
          style={{ background: meta.dot }}
        />
        <h3 className="text-sm font-semibold text-tm-text">{meta.label}</h3>
        {topModel && (
          <span className="ml-auto truncate rounded-full border border-tm-line bg-tm-surface-2 px-2.5 py-0.5 font-mono text-xs text-tm-dim">
            {topModel}
          </span>
        )}
      </div>

      <div className="mt-5">
        <div className="text-4xl font-bold leading-none tracking-tight tabular-nums text-tm-text">
          {primary}
        </div>
        <div className="mt-2 text-xs uppercase tracking-wide text-tm-dim">
          {primaryLabel}
        </div>
      </div>

      {stats.length > 0 && (
        <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-3.5">
          {stats.map((s) => (
            <div key={s.label}>
              <dt className="text-xs text-tm-dim">{s.label}</dt>
              <dd className="mt-0.5 text-sm font-semibold tabular-nums text-tm-text">
                {s.value}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {children}
    </Card>
  )
}
