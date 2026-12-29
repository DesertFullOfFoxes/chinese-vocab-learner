'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { getItemDisplayTerm } from '@/lib/curriculum'
import type { StudyItem } from '@/lib/types'

interface AcceptAnswerModalProps {
  item: StudyItem
  initialAnswer: string
  hidePinyin: boolean
  onConfirm: (acceptedAnswer: string, reportSent: boolean) => void
  onClose: () => void
}

function formatExpectedForReport(item: StudyItem): string {
  if (item.kind === 'hanzi') {
    if (item.data.pronunciations.length > 1) {
      return item.data.pronunciations
        .map((pr) => `${pr.pinyin}: ${pr.definitions.join('; ')}`)
        .join(' | ')
    }
    return item.data.meanings?.length ? item.data.meanings.join('; ') : item.data.meaning
  }

  const v = item.data
  if (v.senses && v.senses.length > 1) {
    return v.senses
      .map((s) => {
        const posTag = s.pos.length > 0 ? ` (${s.pos.join(', ')})` : ''
        return `${s.pinyin}${posTag}: ${s.definitions.join('; ')}`
      })
      .join(' | ')
  }
  return v.definitions.join('; ')
}

function formatExpectedForDisplay(item: StudyItem, hidePinyin: boolean): string[] {
  if (item.kind === 'hanzi') {
    if (!hidePinyin && item.data.pronunciations.length > 1) {
      return item.data.pronunciations.map((pr) => `${pr.pinyin} — ${pr.definitions.join('; ')}`)
    }
    return [item.data.meanings?.length ? item.data.meanings.join('; ') : item.data.meaning]
  }

  const v = item.data
  if (v.senses && v.senses.length > 1) {
    const hasDistinctReadings = new Set(v.senses.map((s) => s.pinyin)).size > 1
    return v.senses.map((s) => {
      const prefix = !hidePinyin && hasDistinctReadings ? `${s.pinyin} · ` : ''
      const posSuffix = s.pos.length > 0 ? ` (${s.pos.join(', ')})` : ''
      return `${prefix}${s.definitions.join('; ')}${posSuffix}`
    })
  }
  return [v.definitions.join('; ')]
}

export function AcceptAnswerModal({
  item,
  initialAnswer,
  hidePinyin,
  onConfirm,
  onClose,
}: AcceptAnswerModalProps) {
  const [userAnswer, setUserAnswer] = useState(initialAnswer.replace(/\s+/g, ' ').trim())
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const noteRef = useRef<HTMLTextAreaElement>(null)

  const term = getItemDisplayTerm(item)
  const reportExpected = useMemo(() => formatExpectedForReport(item), [item])
  const displayLines = useMemo(
    () => formatExpectedForDisplay(item, hidePinyin),
    [item, hidePinyin],
  )

  useEffect(() => {
    noteRef.current?.focus()
  }, [])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        if (!submitting) onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [onClose, submitting])

  const submitReport = async () => {
    if (submitting) return
    const cleanedAnswer = userAnswer.replace(/\s+/g, ' ').trim()
    if (!cleanedAnswer) {
      setError('Enter the answer you want to accept.')
      return
    }

    setError(null)
    setSubmitting(true)

    try {
      const res = await fetch('/study-api/definition-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemKey: item.key,
          itemKind: item.kind,
          term,
          pinyin: item.data.pinyin.join(' · '),
          hskLevel: item.hskLevel,
          userAnswer: cleanedAnswer,
          expectedDefinitions: reportExpected,
          note: note.trim(),
        }),
      })
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Could not log report. You can retry or accept locally.')
        setSubmitting(false)
        return
      }
      onConfirm(cleanedAnswer, true)
    } catch {
      setError('Network error — could not send report. You can retry or accept locally.')
      setSubmitting(false)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    void submitReport()
  }

  const cleanedDraft = userAnswer.replace(/\s+/g, ' ').trim()

  return (
    <div
      className="modal-backdrop"
      onClick={() => {
        if (!submitting) onClose()
      }}
    >
      <div
        className="modal-box"
        role="dialog"
        aria-modal="true"
        aria-labelledby="accept-answer-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <span className={`modal-term-tile ${item.kind}`}>{term}</span>
            <div style={{ minWidth: 0 }}>
              <strong id="accept-answer-title" style={{ fontSize: '0.95rem', display: 'block' }}>
                Accept Answer &amp; Log for Review
              </strong>
              <span className="info-sub-text" style={{ fontSize: '0.78rem' }}>
                {item.kind === 'hanzi' ? 'Hanzi' : 'Vocab'} · HSK {item.hskLevel}
                {!hidePinyin && item.data.pinyin.length > 0
                  ? ` · ${item.data.pinyin.join(' · ')}`
                  : ''}
              </span>
            </div>
          </div>
          <button
            type="button"
            className="btn-link"
            disabled={submitting}
            onClick={onClose}
          >
            Close
          </button>
        </div>

        <div className="modal-body">
          <form className="feedback-form" onSubmit={handleSubmit}>
            <div>
              <label
                className="info-heading"
                htmlFor="accept-user-answer"
                style={{ display: 'block', marginBottom: 6 }}
              >
                Your answer (will be added to your definitions)
              </label>
              <input
                id="accept-user-answer"
                type="text"
                className="input-field feedback-input"
                value={userAnswer}
                onChange={(e) => {
                  setUserAnswer(e.target.value)
                  if (error) setError(null)
                }}
                maxLength={200}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                disabled={submitting}
              />
            </div>

            <div>
              <div className="info-heading" style={{ marginBottom: 6 }}>
                Current written definitions
              </div>
              <div className="accept-expected-box">
                {displayLines.map((line, i) => (
                  <div key={i} className="accept-expected-line">
                    {line}
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label
                className="info-heading"
                htmlFor="accept-report-note"
                style={{ display: 'block', marginBottom: 6 }}
              >
                Why is your answer right, or what&apos;s wrong with the original? (optional)
              </label>
              <textarea
                ref={noteRef}
                id="accept-report-note"
                className="input-field feedback-textarea accept-note-textarea"
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault()
                    void submitReport()
                  }
                }}
                maxLength={2000}
                disabled={submitting}
                placeholder="e.g. 'door' is a very natural translation here, or the original gloss is overly literal..."
              />
            </div>

            {error && <div className="feedback-error">{error}</div>}

            <div className="feedback-actions">
              {error && cleanedDraft && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ marginRight: 'auto' }}
                  disabled={submitting}
                  onClick={() => onConfirm(cleanedDraft, false)}
                >
                  Accept locally anyway
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm"
                onClick={onClose}
                disabled={submitting}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-sm btn-dark"
                disabled={submitting || !cleanedDraft}
              >
                {submitting ? 'Sending…' : 'Accept & Send'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
