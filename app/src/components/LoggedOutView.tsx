'use client'

import { useEffect, useState } from 'react'
import { BrandSeal, IconArrowRight, IconFigmaMark } from './Icons'
import { TianzigeSpecimen } from './TianzigeSpecimen'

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
    <div className="auth-page">
      <section className="auth-showcase" aria-label="Curriculum overview">
        <div className="auth-brand-row">
          <BrandSeal size={34} />
          <div>
            <div className="rail-brand-name" style={{ fontSize: '1.05rem' }}>
              Chinese Vocab
            </div>
            <div className="rail-brand-sub">HSK 3.0 · Progressive Mandarin Trainer</div>
          </div>
        </div>

        <div className="auth-specimen-demo">
          <div className="auth-demo-strip">
            <TianzigeSpecimen term="学" kind="hanzi" size="stage" />
            <IconArrowRight size={22} />
            <TianzigeSpecimen term="学习" kind="vocab" size="stage" />
          </div>

          <div className="auth-demo-card">
            <span className="term-seal term-seal--hanzi">学</span>
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.94rem' }}>xué · study, learn</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--rail-text-muted)' }}>
                Characters before compounds
              </div>
            </div>
          </div>

          <div className="auth-demo-card">
            <span className="term-seal term-seal--vocab">学习</span>
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.94rem' }}>xuéxí · to study</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--rail-text-muted)' }}>
                FSRS-5 · Meaning + Pinyin
              </div>
            </div>
          </div>
        </div>

        <div style={{ fontSize: '0.8rem', color: 'var(--rail-text-faint)' }}>
          3,062 Hanzi · 11,427 Vocab · HSK 3.0
        </div>
      </section>

      <main className="auth-panel">
        <div className="auth-card">
          <div>
            <h1 className="auth-title">Chinese Vocab</h1>
            <p className="auth-lead" style={{ marginTop: 8 }}>
              Progressive HSK 3.0 Hanzi &amp; vocabulary with day-based FSRS-5.
            </p>
          </div>

          <ul className="auth-pillars">
            <li>
              <strong>Hanzi first</strong>
              <span>Learn each character before the words that use it.</span>
            </li>
            <li>
              <strong>Day-based FSRS-5</strong>
              <span>Auto-graded dual reviews with configurable retention.</span>
            </li>
            <li>
              <strong>Personal lexicon</strong>
              <span>Custom synonyms, notes, and CC-CEDICT glosses.</span>
            </li>
          </ul>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button
              type="button"
              className="btn btn-primary btn-lg"
              style={{ width: '100%' }}
              disabled={loadingUrl}
              onClick={handleSignIn}
            >
              <IconFigmaMark size={16} />
              <span>{loadingUrl ? 'Connecting to Figma…' : 'Sign in with Figma'}</span>
            </button>
            {errorMsg && <p className="form-error">{errorMsg}</p>}
          </div>
        </div>
      </main>
    </div>
  )
}
