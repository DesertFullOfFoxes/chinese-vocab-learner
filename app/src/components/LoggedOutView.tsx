'use client'

import { useEffect, useState } from 'react'

function FigmaMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 15 15" fill="none" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M7.00005 2.04999H5.52505C4.71043 2.04999 4.05005 2.71037 4.05005 3.52499C4.05005 4.33961 4.71043 4.99999 5.52505 4.99999H7.00005V2.04999ZM7.00005 1.04999H8.00005H9.47505C10.842 1.04999 11.95 2.15808 11.95 3.52499C11.95 4.33163 11.5642 5.04815 10.9669 5.49999C11.5642 5.95184 11.95 6.66836 11.95 7.475C11.95 8.8419 10.842 9.95 9.47505 9.95C8.92236 9.95 8.41198 9.76884 8.00005 9.46266V9.95L8.00005 11.425C8.00005 12.7919 6.89195 13.9 5.52505 13.9C4.15814 13.9 3.05005 12.7919 3.05005 11.425C3.05005 10.6183 3.43593 9.90184 4.03317 9.44999C3.43593 8.99814 3.05005 8.28163 3.05005 7.475C3.05005 6.66836 3.43594 5.95184 4.03319 5.5C3.43594 5.04815 3.05005 4.33163 3.05005 3.52499C3.05005 2.15808 4.15814 1.04999 5.52505 1.04999H7.00005ZM8.00005 2.04999V4.99999H9.47505C10.2897 4.99999 10.95 4.33961 10.95 3.52499C10.95 2.71037 10.2897 2.04999 9.47505 2.04999H8.00005ZM5.52505 8.94998H7.00005L7.00005 7.4788L7.00005 7.475L7.00005 7.4712V6H5.52505C4.71043 6 4.05005 6.66038 4.05005 7.475C4.05005 8.28767 4.70727 8.94684 5.5192 8.94999L5.52505 8.94998ZM4.05005 11.425C4.05005 10.6123 4.70727 9.95315 5.5192 9.94999L5.52505 9.95H7.00005L7.00005 11.425C7.00005 12.2396 6.33967 12.9 5.52505 12.9C4.71043 12.9 4.05005 12.2396 4.05005 11.425ZM8.00005 7.47206C8.00164 6.65879 8.66141 6 9.47505 6C10.2897 6 10.95 6.66038 10.95 7.475C10.95 8.28962 10.2897 8.95 9.47505 8.95C8.66141 8.95 8.00164 8.29121 8.00005 7.47794V7.47206Z"
        fill="currentColor"
      />
    </svg>
  )
}

interface LoggedOutViewProps {
  authError?: string | null
}

export function LoggedOutView({ authError }: LoggedOutViewProps) {
  const [authorizeUrl, setAuthorizeUrl] = useState<string | null>(null)
  const [loadingUrl, setLoadingUrl] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(authError ?? null)

  const fetchAuthorizeUrl = async (): Promise<string | null> => {
    try {
      const origin = window.location.origin
      const res = await fetch(
        `/api/users/sso/meta?serverURL=${encodeURIComponent(origin)}&redirect=${encodeURIComponent(`${origin}/`)}&failedRedirect=${encodeURIComponent(`${origin}/?authError=1`)}`,
        { cache: 'no-store' },
      )
      if (!res.ok) return null
      const data = (await res.json()) as { authorizeURL?: string }
      return typeof data.authorizeURL === 'string' && data.authorizeURL ? data.authorizeURL : null
    } catch {
      return null
    }
  }

  useEffect(() => {
    let cancelled = false
    void fetchAuthorizeUrl().then((url) => {
      if (!cancelled && url) setAuthorizeUrl(url)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const handleSignIn = async () => {
    setErrorMsg(null)
    if (authorizeUrl) {
      window.location.href = authorizeUrl
      return
    }
    setLoadingUrl(true)
    const url = await fetchAuthorizeUrl()
    setLoadingUrl(false)
    if (url) {
      window.location.href = url
    } else {
      setErrorMsg('Could not start Figma sign-in. Try refreshing or signing in via /admin.')
    }
  }

  return (
    <div className="logged-out-page">
      <main className="logged-out-card">
        <div className="logged-out-seals" aria-hidden="true">
          <span className="logged-out-seal hanzi">汉</span>
          <span className="logged-out-seal vocab">词汇</span>
        </div>

        <h1 className="logged-out-title">Chinese Vocab</h1>
        <p className="logged-out-subtitle">
          Progressive HSK 3.0 Hanzi &amp; vocabulary trainer with day-based FSRS scheduling,
          tone-aware Pinyin quizzes, and personal cloud sync.
        </p>

        <ul className="logged-out-features">
          <li>
            <strong>Hanzi before Vocab</strong>
            <span>Learn each character and its components before the words that use it.</span>
          </li>
          <li>
            <strong>Day-based FSRS</strong>
            <span>Auto-graded reviews scheduled cleanly by day with configurable retention.</span>
          </li>
          <li>
            <strong>Your own definitions</strong>
            <span>Add personal synonyms inline and keep your progress synced per account.</span>
          </li>
        </ul>

        <div className="logged-out-actions">
          <button
            type="button"
            className="btn btn-dark logged-out-signin-btn"
            disabled={loadingUrl}
            onClick={handleSignIn}
          >
            <FigmaMark />
            <span>{loadingUrl ? 'Connecting to Figma…' : 'Sign in with Figma'}</span>
          </button>

          {errorMsg && <p className="logged-out-error">{errorMsg}</p>}

          <p className="logged-out-footnote">
            Sign in required — each account keeps its own FSRS schedule, settings, and custom
            definitions.
          </p>
        </div>
      </main>
    </div>
  )
}
