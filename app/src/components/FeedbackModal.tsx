'use client'

import { useEffect, useRef, useState } from 'react'

type FeedbackCategory = 'general' | 'definition' | 'bug' | 'feature'

const CATEGORIES: { value: FeedbackCategory; label: string }[] = [
  { value: 'general', label: 'General' },
  { value: 'definition', label: 'Definition' },
  { value: 'bug', label: 'Bug' },
  { value: 'feature', label: 'Feature' },
]

interface FeedbackModalProps {
  onClose: () => void
}

export function FeedbackModal({ onClose }: FeedbackModalProps) {
  const [category, setCategory] = useState<FeedbackCategory>('general')
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const messageRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!submitted) {
      messageRef.current?.focus()
    }
  }, [submitted])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return
    const trimmed = message.trim()
    if (!trimmed) {
      setError('Please enter your feedback.')
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      const res = await fetch('/study-api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          title: title.trim(),
          message: trimmed,
        }),
      })
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Could not submit feedback. Please try again.')
        setSubmitting(false)
        return
      }
      setSubmitting(false)
      setSubmitted(true)
    } catch {
      setError('Network error — could not submit feedback.')
      setSubmitting(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <strong style={{ fontSize: '0.95rem' }}>Send Feedback</strong>
          <button type="button" className="btn-link" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="modal-body">
          {submitted ? (
            <div className="feedback-done">
              <div className="feedback-done-title">Feedback saved</div>
              <p className="setting-desc" style={{ margin: 0 }}>
                Thanks — your note has been logged and can be tracked or marked completed in the
                Admin panel.
              </p>
              <div className="feedback-actions">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setTitle('')
                    setMessage('')
                    setError(null)
                    setSubmitted(false)
                  }}
                >
                  Send another
                </button>
                <button type="button" className="btn btn-sm btn-dark" onClick={onClose}>
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form className="feedback-form" onSubmit={handleSubmit}>
              <div>
                <div className="info-heading" style={{ marginBottom: 8 }}>
                  Category
                </div>
                <div className="feedback-cats" role="radiogroup" aria-label="Feedback category">
                  {CATEGORIES.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      role="radio"
                      aria-checked={category === c.value}
                      className={`feedback-cat-btn ${category === c.value ? 'active' : ''}`}
                      onClick={() => setCategory(c.value)}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="info-heading" htmlFor="feedback-title" style={{ display: 'block', marginBottom: 6 }}>
                  Summary (optional)
                </label>
                <input
                  id="feedback-title"
                  type="text"
                  className="input-field feedback-input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={140}
                  placeholder={
                    category === 'definition'
                      ? 'e.g. Meaning for 比如'
                      : category === 'bug'
                        ? 'e.g. Audio cut off on review'
                        : 'Short title...'
                  }
                />
              </div>

              <div>
                <label className="info-heading" htmlFor="feedback-message" style={{ display: 'block', marginBottom: 6 }}>
                  Details
                </label>
                <textarea
                  ref={messageRef}
                  id="feedback-message"
                  className="input-field feedback-textarea"
                  rows={5}
                  value={message}
                  onChange={(e) => {
                    setMessage(e.target.value)
                    if (error) setError(null)
                  }}
                  maxLength={4000}
                  placeholder="Describe the issue, wrong definition, or idea..."
                />
              </div>

              {error && <div className="feedback-error">{error}</div>}

              <div className="feedback-actions">
                <button type="button" className="btn btn-sm" onClick={onClose} disabled={submitting}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-sm btn-dark"
                  disabled={submitting || !message.trim()}
                >
                  {submitting ? 'Sending…' : 'Submit Feedback'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
