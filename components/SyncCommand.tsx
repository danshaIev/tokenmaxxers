'use client'

import { CopyButton } from './CopyButton'

const SYNC_CMD = 'curl -fsSL https://tokenmaxxers.dev/sync.sh | bash'

export function SyncCommand() {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-tm-line bg-tm-surface px-4 py-3 shadow-card">
      <span aria-hidden className="select-none font-mono text-tm-coral">
        $
      </span>
      <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-sm text-tm-text">
        {SYNC_CMD}
      </code>
      <CopyButton text={SYNC_CMD} />
    </div>
  )
}
