'use client'

import { useEffect, useRef, useState } from 'react'
import { parseBackupJson } from '@/lib/backup'
import { RETENTION_OPTIONS } from '@/lib/fsrs'
import type { CloudUserInfo, UserSettings } from '@/lib/types'
import {
  IconAlert,
  IconCheck,
  IconDownload,
  IconLayers,
  IconMessage,
  IconMonitor,
  IconMoon,
  IconSliders,
  IconSun,
  IconUpload,
  IconX,
} from './Icons'
import { TianzigeSpecimen } from './TianzigeSpecimen'

export type SettingsSection = 'study' | 'display' | 'account' | 'feedback'

interface SessionFeedbackEntry {
  id: string
  category: 'general' | 'definition' | 'bug' | 'feature'
  title: string
  message: string
}

interface SettingsViewProps {
  settings: UserSettings
  learnedCount: number
  user: CloudUserInfo
  syncStatus: 'idle' | 'syncing' | 'saved' | 'error'
  initialSection?: SettingsSection
  onUpdateSettings: (next: UserSettings) => void
  onExportProgress: () => void
  onImportProgress: (rawText: string) => string
  onResetProgress: () => void
  onSignOut: () => void
}

type DangerAction =
  | { kind: 'reset' }
  | {
      kind: 'import'
      fileName: string
      rawText: string
      itemCount: number
      noteCount: number
    }

const SECTIONS: { id: SettingsSection; label: string }[] = [
  { id: 'study', label: 'Study' },
  { id: 'display', label: 'Display' },
  { id: 'account', label: 'Account' },
  { id: 'feedback', label: 'Feedback' },
]

const FEEDBACK_CATS = [
  { value: 'general', label: 'General' },
  { value: 'definition', label: 'Definition' },
  { value: 'bug', label: 'Bug' },
  { value: 'feature', label: 'Feature' },
] as const

export function SettingsView({
  settings,
  learnedCount,
  user,
  syncStatus,
  initialSection = 'study',
  onUpdateSettings,
  onExportProgress,
  onImportProgress,
  onResetProgress,
  onSignOut,
}: SettingsViewProps) {
  const [activeSection, setActiveSection] = useState<SettingsSection>(initialSection)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const dangerInputRef = useRef<HTMLInputElement>(null)
  const [transferMsg, setTransferMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [dangerModal, setDangerModal] = useState<DangerAction | null>(null)
  const [dangerConfirmText, setDangerConfirmText] = useState('')

  // Real cloud Feedback form state
  const [fbCategory, setFbCategory] = useState<'general' | 'definition' | 'bug' | 'feature'>(
    'general',
  )
  const [fbTitle, setFbTitle] = useState('')
  const [fbMessage, setFbMessage] = useState('')
  const [fbSubmitting, setFbSubmitting] = useState(false)
  const [fbError, setFbError] = useState<string | null>(null)
  const [fbSubmitted, setFbSubmitted] = useState(false)
  const [sessionFeedback, setSessionFeedback] = useState<SessionFeedbackEntry[]>([])

  useEffect(() => {
    setActiveSection(initialSection)
  }, [initialSection])

  useEffect(() => {
    if (!dangerModal) return
    dangerInputRef.current?.focus()
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setDangerModal(null)
        setDangerConfirmText('')
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [dangerModal])

  const requiredKeyword = dangerModal?.kind === 'import' ? 'IMPORT' : 'RESET'
  const dangerConfirmed = dangerConfirmText.trim() === requiredKeyword

  const closeDangerModal = () => {
    setDangerModal(null)
    setDangerConfirmText('')
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const text = await file.text()
      const preview = parseBackupJson(text)
      setTransferMsg(null)
      setDangerConfirmText('')
      setDangerModal({
        kind: 'import',
        fileName: file.name,
        rawText: text,
        itemCount: preview.itemCount,
        noteCount: preview.noteCount,
      })
    } catch (err) {
      setTransferMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to parse backup file.',
      })
    }
  }

  const handleDangerConfirmSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!dangerModal || !dangerConfirmed) return
    if (dangerModal.kind === 'reset') {
      onResetProgress()
      closeDangerModal()
      return
    }
    try {
      const msg = onImportProgress(dangerModal.rawText)
      setTransferMsg({ kind: 'ok', text: msg })
      closeDangerModal()
    } catch (err) {
      setTransferMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to import backup file.',
      })
      closeDangerModal()
    }
  }

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (fbSubmitting) return
    const trimmed = fbMessage.trim()
    if (!trimmed) {
      setFbError('Please enter your feedback.')
      return
    }
    setFbError(null)
    setFbSubmitted(false)
    setFbSubmitting(true)
    try {
      const res = await fetch('/study-api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: fbCategory,
          title: fbTitle.trim(),
          message: trimmed,
        }),
      })
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        id?: string
        error?: string
      } | null
      if (!res.ok || !data?.ok) {
        setFbError(data?.error || 'Could not submit feedback. Please try again.')
        setFbSubmitting(false)
        return
      }
      setSessionFeedback((prev) => [
        {
          id: data.id || String(Date.now()),
          category: fbCategory,
          title: fbTitle.trim(),
          message: trimmed,
        },
        ...prev,
      ])
      setFbTitle('')
      setFbMessage('')
      setFbSubmitting(false)
      setFbSubmitted(true)
    } catch {
      setFbError('Network error — could not submit feedback.')
      setFbSubmitting(false)
    }
  }

  const syncLabel =
    syncStatus === 'syncing'
      ? 'Syncing to Figma Cloud…'
      : syncStatus === 'error'
        ? 'Sync warning — cached locally'
        : 'Synced to Figma Cloud'

  return (
    <div>
      <header className="page-header">
        <h1 className="page-title">Settings</h1>
      </header>

      <div className="settings-grid">
        <nav className="settings-nav" aria-label="Settings categories">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`settings-nav-btn ${activeSection === s.id ? 'active' : ''}`}
              onClick={() => setActiveSection(s.id)}
            >
              {s.id === 'study' && <IconSliders size={15} />}
              {s.id === 'display' && <IconSun size={15} />}
              {s.id === 'account' && <IconLayers size={15} />}
              {s.id === 'feedback' && <IconMessage size={15} />}
              <span>{s.label}</span>
            </button>
          ))}
        </nav>

        <div className="settings-stack">
          {activeSection === 'study' && (
            <div className="settings-card">
              <div className="setting-row">
                <div className="setting-info">
                  <span className="setting-title">Target retention</span>
                  <span className="setting-desc">FSRS-5 · 4 AM day rollover</span>
                </div>
                <div className="segmented" role="group" aria-label="Target retention">
                  {RETENTION_OPTIONS.map((opt) => (
                    <button
                      type="button"
                      key={opt.value}
                      className={`segmented-btn ${
                        settings.desiredRetention === opt.value ? 'active' : ''
                      }`}
                      onClick={() =>
                        onUpdateSettings({ ...settings, desiredRetention: opt.value })
                      }
                    >
                      {Math.round(opt.value * 100)}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <span className="setting-title">Lesson batch size</span>
                </div>
                <div className="segmented" role="group" aria-label="Lesson batch size">
                  {[3, 5, 10, 15, 20].map((n) => (
                    <button
                      type="button"
                      key={n}
                      className={`segmented-btn ${settings.lessonBatchSize === n ? 'active' : ''}`}
                      onClick={() => onUpdateSettings({ ...settings, lessonBatchSize: n })}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <span className="setting-title">Live Pinyin conversion</span>
                  <span className="setting-desc">
                    <span className="mono">ni3 hao3</span> → nǐ hǎo
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.livePinyinConvert}
                  aria-label="Live Pinyin conversion"
                  className="toggle-switch"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      livePinyinConvert: !settings.livePinyinConvert,
                    })
                  }
                >
                  <span className="toggle-thumb" />
                </button>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <span className="setting-title">Auto-play audio</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.autoPlayAudio}
                  aria-label="Auto-play audio"
                  className="toggle-switch"
                  onClick={() =>
                    onUpdateSettings({ ...settings, autoPlayAudio: !settings.autoPlayAudio })
                  }
                >
                  <span className="toggle-thumb" />
                </button>
              </div>
            </div>
          )}

          {activeSection === 'display' && (
            <div className="settings-card">
              <div className="specimen-preview-box">
                <TianzigeSpecimen term="汉字" kind="hanzi" size="preview" />
                <div className="specimen-preview-meta">
                  <div className="specimen-preview-pinyin">
                    Hànzì
                    {settings.showTraditional ? ' · 漢字' : ''}
                  </div>
                  {settings.showExamplePinyin && (
                    <div className="example-py" style={{ margin: 0 }}>
                      Wǒ měitiān xuéxí xīn de hànzì.
                    </div>
                  )}
                  <div className="specimen-preview-sentence">我每天学习新的汉字。</div>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <span className="setting-title">Theme</span>
                </div>
                <div className="segmented" role="group" aria-label="Theme">
                  {(
                    [
                      ['system', 'System', IconMonitor],
                      ['light', 'Light', IconSun],
                      ['dark', 'Dark', IconMoon],
                    ] as const
                  ).map(([val, label, Icon]) => (
                    <button
                      type="button"
                      key={val}
                      className={`segmented-btn ${settings.theme === val ? 'active' : ''}`}
                      onClick={() => onUpdateSettings({ ...settings, theme: val })}
                    >
                      <Icon size={13} />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <span className="setting-title">Chinese typeface</span>
                </div>
                <div className="segmented" role="group" aria-label="Chinese typeface">
                  {(
                    [
                      ['sans', 'Sans'],
                      ['serif', 'Serif'],
                      ['kai', 'Kai'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      type="button"
                      key={val}
                      className={`segmented-btn ${
                        (settings.fontFamily ?? 'sans') === val ? 'active' : ''
                      }`}
                      onClick={() => onUpdateSettings({ ...settings, fontFamily: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <span className="setting-title">Stroke weight</span>
                </div>
                <div className="segmented" role="group" aria-label="Stroke weight">
                  {(
                    [
                      ['light', 'Light'],
                      ['regular', 'Regular'],
                      ['bold', 'Bold'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      type="button"
                      key={val}
                      className={`segmented-btn ${
                        (settings.fontWeight ?? 'regular') === val ? 'active' : ''
                      }`}
                      onClick={() => onUpdateSettings({ ...settings, fontWeight: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <span className="setting-title">Traditional variants</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.showTraditional}
                  aria-label="Traditional variants"
                  className="toggle-switch"
                  onClick={() =>
                    onUpdateSettings({ ...settings, showTraditional: !settings.showTraditional })
                  }
                >
                  <span className="toggle-thumb" />
                </button>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <span className="setting-title">Pinyin on examples</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.showExamplePinyin}
                  aria-label="Pinyin on examples"
                  className="toggle-switch"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      showExamplePinyin: !settings.showExamplePinyin,
                    })
                  }
                >
                  <span className="toggle-thumb" />
                </button>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <span className="setting-title">CC-CEDICT dictionary</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.showDictionary}
                  aria-label="CC-CEDICT dictionary"
                  className="toggle-switch"
                  onClick={() =>
                    onUpdateSettings({ ...settings, showDictionary: !settings.showDictionary })
                  }
                >
                  <span className="toggle-thumb" />
                </button>
              </div>
            </div>
          )}

          {activeSection === 'account' && (
            <>
              <div className="settings-card">
                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-title">{user.figmaHandle || user.email}</span>
                    <span className="setting-desc">
                      {user.email && user.figmaHandle ? `${user.email} · ` : ''}
                      {syncLabel}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                    <a href="/admin" className="btn btn-sm" style={{ textDecoration: 'none' }}>
                      Admin
                    </a>
                    <button type="button" className="btn btn-sm" onClick={onSignOut}>
                      Sign out
                    </button>
                  </div>
                </div>

                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-title">Export backup</span>
                    <span className="setting-desc">
                      Download progress, custom definitions &amp; settings as JSON
                    </span>
                    {transferMsg && (
                      <div
                        className={transferMsg.kind === 'ok' ? 'form-success' : 'form-error'}
                        style={{ marginTop: 2 }}
                      >
                        {transferMsg.text}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        onExportProgress()
                        setTransferMsg({ kind: 'ok', text: 'Backup downloaded.' })
                      }}
                    >
                      <IconDownload size={14} />
                      <span>Export</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="settings-card danger-card">
                <div className="settings-card-head">
                  <h2 className="settings-card-title">Danger zone</h2>
                </div>

                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-title" style={{ color: 'var(--incorrect-ink)' }}>
                      Import backup
                    </span>
                    <span className="setting-desc">
                      Overwrites all cloud + local progress from a JSON backup file
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{
                      color: 'var(--incorrect-ink)',
                      borderColor: 'var(--incorrect-border)',
                    }}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <IconUpload size={14} />
                    <span>Import…</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    style={{ display: 'none' }}
                    onChange={handleFileChange}
                  />
                </div>

                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-title" style={{ color: 'var(--incorrect-ink)' }}>
                      Reset progress
                    </span>
                    <span className="setting-desc">
                      Clears {learnedCount.toLocaleString()} learned items (cloud + local)
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{
                      color: 'var(--incorrect-ink)',
                      borderColor: 'var(--incorrect-border)',
                    }}
                    onClick={() => {
                      setDangerConfirmText('')
                      setDangerModal({ kind: 'reset' })
                    }}
                  >
                    <IconAlert size={14} />
                    <span>Reset…</span>
                  </button>
                </div>
              </div>
            </>
          )}

          {activeSection === 'feedback' && (
            <>
              <div className="settings-card">
                <form className="feedback-form" onSubmit={handleFeedbackSubmit}>
                  <div className="field-group">
                    <span className="field-label">Category</span>
                    <div className="filter-pill-row" role="radiogroup" aria-label="Feedback category">
                      {FEEDBACK_CATS.map((c) => (
                        <button
                          key={c.value}
                          type="button"
                          role="radio"
                          aria-checked={fbCategory === c.value}
                          className={`filter-pill ${fbCategory === c.value ? 'active' : ''}`}
                          onClick={() => {
                            setFbCategory(c.value)
                            setFbSubmitted(false)
                            if (fbError) setFbError(null)
                          }}
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor="fb-title">
                      Summary
                    </label>
                    <input
                      id="fb-title"
                      type="text"
                      className="input-field"
                      value={fbTitle}
                      onChange={(e) => {
                        setFbTitle(e.target.value)
                        setFbSubmitted(false)
                      }}
                      maxLength={140}
                      disabled={fbSubmitting}
                      placeholder={
                        fbCategory === 'definition'
                          ? 'e.g. 比如'
                          : fbCategory === 'bug'
                            ? 'Short issue title'
                            : 'Optional title'
                      }
                    />
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor="fb-message">
                      Details
                    </label>
                    <textarea
                      id="fb-message"
                      className="input-field field-textarea"
                      rows={4}
                      value={fbMessage}
                      onChange={(e) => {
                        setFbMessage(e.target.value)
                        setFbSubmitted(false)
                        if (fbError) setFbError(null)
                      }}
                      maxLength={4000}
                      disabled={fbSubmitting}
                      placeholder="What happened or what should change?"
                    />
                  </div>

                  {fbError && <div className="form-error">{fbError}</div>}

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}
                  >
                    <div>
                      {fbSubmitted && (
                        <span
                          className="form-success"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                        >
                          <IconCheck size={14} />
                          <span>Saved to Feedback inbox</span>
                        </span>
                      )}
                    </div>
                    <button
                      type="submit"
                      className="btn btn-primary btn-sm"
                      disabled={fbSubmitting || !fbMessage.trim()}
                    >
                      {fbSubmitting ? 'Sending…' : 'Send Feedback'}
                    </button>
                  </div>
                </form>
              </div>

              {sessionFeedback.length > 0 && (
                <div className="settings-card">
                  <div className="settings-card-head">
                    <h2 className="settings-card-title">Sent this session ({sessionFeedback.length})</h2>
                  </div>

                  <div className="log-list">
                    {sessionFeedback.map((fb) => (
                      <div className="log-item" key={fb.id}>
                        <div className="log-item-head">
                          <strong>{fb.title || fb.category}</strong>
                          <span className="pos-pill">{fb.category}</span>
                        </div>
                        <div className="setting-desc">{fb.message}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {dangerModal && (
        <div className="dialog-backdrop" onClick={closeDangerModal}>
          <div
            className="dialog-box"
            role="dialog"
            aria-modal="true"
            aria-labelledby="danger-dialog-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dialog-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <span style={{ color: 'var(--incorrect-ink)', display: 'inline-flex' }}>
                  <IconAlert size={18} />
                </span>
                <strong
                  id="danger-dialog-title"
                  style={{ fontSize: '0.98rem', color: 'var(--incorrect-ink)' }}
                >
                  {dangerModal.kind === 'reset'
                    ? 'Reset all study progress?'
                    : 'Overwrite progress from backup?'}
                </strong>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={closeDangerModal}
              >
                <IconX size={16} />
              </button>
            </div>

            <form className="dialog-body" onSubmit={handleDangerConfirmSubmit}>
              <div className="expected-box">
                {dangerModal.kind === 'reset' ? (
                  <div>
                    This will permanently clear{' '}
                    <strong>{learnedCount.toLocaleString()} learned items</strong> and reset your
                    streak across Figma Cloud and this device. This cannot be undone.
                  </div>
                ) : (
                  <>
                    <div>
                      File: <code className="mono">{dangerModal.fileName}</code> (
                      <strong>{dangerModal.itemCount.toLocaleString()} items</strong>
                      {dangerModal.noteCount > 0
                        ? `, ${dangerModal.noteCount.toLocaleString()} notes/definitions`
                        : ''}
                      )
                    </div>
                    <div style={{ color: 'var(--text-muted)' }}>
                      This will completely replace your current{' '}
                      <strong>{learnedCount.toLocaleString()} learned items</strong> across Figma
                      Cloud and this device. Consider exporting a backup first.
                    </div>
                  </>
                )}
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="danger-confirm-input">
                  Type <code className="confirm-code">{requiredKeyword}</code> to confirm
                </label>
                <input
                  ref={dangerInputRef}
                  id="danger-confirm-input"
                  type="text"
                  className="input-field"
                  value={dangerConfirmText}
                  onChange={(e) => setDangerConfirmText(e.target.value)}
                  placeholder={requiredKeyword}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                />
              </div>

              <div className="dialog-actions">
                <button type="button" className="btn btn-sm" onClick={closeDangerModal}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-danger btn-sm"
                  disabled={!dangerConfirmed}
                >
                  {dangerModal.kind === 'reset' ? 'Reset progress' : 'Overwrite & import'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
