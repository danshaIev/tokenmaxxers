'use client'

import { useState } from 'react'
import { buildSmsUrl } from '@/lib/share'

const SECONDARY =
  'inline-flex items-center gap-1.5 rounded-lg border border-tm-line bg-tm-surface px-4 py-2 text-sm font-medium text-tm-text transition-colors hover:border-tm-coral hover:text-tm-coral'

const PRIMARY =
  'inline-flex items-center gap-1.5 rounded-lg border border-transparent bg-tm-coral px-4 py-2 text-sm font-semibold text-[#1b0f07] transition-opacity hover:opacity-90'

export function ShareButtons({
  shareText,
  profileUrl,
}: {
  shareText: string
  profileUrl: string
}) {
  const [copied, setCopied] = useState(false)
  const smsUrl = buildSmsUrl(shareText)

  async function copyShare() {
    await navigator.clipboard.writeText(shareText)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  async function nativeShare() {
    if (typeof navigator !== 'undefined' && navigator.share) {
      await navigator.share({ text: shareText, url: profileUrl })
    } else {
      await copyShare()
    }
  }

  return (
    <div className="flex flex-wrap gap-3">
      <button type="button" onClick={nativeShare} className={PRIMARY}>
        Share
      </button>
      <button type="button" onClick={copyShare} className={SECONDARY}>
        {copied ? 'Copied' : 'Copy link'}
      </button>
      <a href={smsUrl} className={SECONDARY}>
        Text a friend
      </a>
    </div>
  )
}
