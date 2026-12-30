'use client'

import { useEffect, useRef, useState } from 'react'
import { RETENTION_OPTIONS } from '@/lib/fsrs'
import type { AnkiProgressData, CloudUserInfo, UserSettings } from '@/lib/types'

export type SettingsTab = 'study' | 'display' | 'account' | 'feedback'

const TABS: { id: SettingsTab; label: string }[] = [
  { id: 'study', label: 'Study' },
  { id: 'display', label: 'Display' },
  { id: 'account', label: 'Account' },
  { id: 'feedback', label: 'Feedback' },
]

interface SettingsModalProps {
  settings: UserSettings
  learnedCount: number
  user: CloudUserInfo | null
  syncStatus: 'idle' | 'syncing' | 'saved' | 'error'
  ankiProgress: AnkiProgressData | null
  initialTab?: SettingsTab
  onUpdateSettings: (next: UserSettings) => void
  onImportAnki: (includeHanzi: boolean) => void
  onExportProgress: () => void
  onImportProgress: (rawText: string) => string
  onResetProgress: () => void
  onOpenFeedback: () => void
  onSignOut: () => void
  onClose: () => void
}

export function SettingsModal({
  settings,
  learnedCount,
  user,
  syncStatus,
  ankiProgress,
  initialTab = 'study',
  onUpdateSettings,
  onImportAnki,
  onExportProgress,
  onImportProgress,
  onResetProgress,
  onOpenFeedback,
  onSignOut,
  onClose,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const resetInputRef = useRef<HTMLInputElement>(null)
  const [transferMsg, setTransferMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [showResetConfirm, setShowResetConfirm] = useState(false)
  const [resetConfirmText, setResetConfirmText] = useState('')

  useEffect(() => {
    setActiveTab(initialTab)
  }, [initialTab])

  useEffect(() => {
    if (showResetConfirm) {
      resetInputRef.current?.focus()
    }
  }, [showResetConfirm])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        if (showResetConfirm) {
          setShowResetConfirm(false)
          setResetConfirmText('')
        } else {
          onClose()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, showResetConfirm])

  const resetConfirmed = resetConfirmText.trim() === 'RESET'

  const closeResetConfirm = () => {
    setShowResetConfirm(false)
    setResetConfirmText('')
  }

  const handleConfirmReset = (e: React.FormEvent) => {
    e.preventDefault()
    if (!resetConfirmed) return
    closeResetConfirm()
    onResetProgress()
    onClose()
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const text = await file.text()
      const msg = onImportProgress(text)
      setTransferMsg({ kind: 'ok', text: msg })
    } catch (err) {
      setTransferMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to import backup file.',
      })
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <strong style={{ fontSize: '0.95rem' }}>Settings</strong>
          <button type="button" className="btn-link" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="modal-tabs" role="tablist" aria-label="Settings sections">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              className={`tab-btn ${activeTab === t.id ? 'active' : ''}`}
              onClick={() => setActiveTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="modal-body">
          {activeTab === 'study' && (
            <div>
              <div className="setting-row">
                <div className="setting-title">Target retention (FSRS)</div>
                <select
                  className="input-field"
                  value={settings.desiredRetention}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      desiredRetention: Number(e.target.value),
                    })
                  }
                >
                  {RETENTION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="setting-row">
                <div className="setting-title">Lesson batch size</div>
                <select
                  className="input-field"
                  value={settings.lessonBatchSize}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      lessonBatchSize: Number(e.target.value),
                    })
                  }
                >
                  <option value={3}>3</option>
                  <option value={5}>5</option>
                  <option value={10}>10</option>
                  <option value={15}>15</option>
                  <option value={20}>20</option>
                </select>
              </div>

              <div className="setting-row">
                <div className="setting-title">Live Pinyin conversion</div>
                <input
                  type="checkbox"
                  checked={settings.livePinyinConvert}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      livePinyinConvert: e.target.checked,
                    })
                  }
                />
              </div>

              <div className="setting-row">
                <div className="setting-title">Auto-play pronunciation</div>
                <input
                  type="checkbox"
                  checked={settings.autoPlayAudio}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      autoPlayAudio: e.target.checked,
                    })
                  }
                />
              </div>
            </div>
          )}

          {activeTab === 'display' && (
            <div>
              <div className="setting-row">
                <div className="setting-title">Theme</div>
                <select
                  className="input-field"
                  value={settings.theme}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      theme: e.target.value as UserSettings['theme'],
                    })
                  }
                >
                  <option value="system">System</option>
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </div>

              <div className="setting-row">
                <div className="setting-title">Chinese font</div>
                <select
                  className="input-field"
                  value={settings.fontFamily ?? 'sans'}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      fontFamily: e.target.value as UserSettings['fontFamily'],
                    })
                  }
                >
                  <option value="sans">Sans</option>
                  <option value="serif">Serif</option>
                  <option value="kai">Kai</option>
                </select>
              </div>

              <div className="setting-row">
                <div className="setting-title">Font weight</div>
                <select
                  className="input-field"
                  value={settings.fontWeight ?? 'regular'}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      fontWeight: e.target.value as UserSettings['fontWeight'],
                    })
                  }
                >
                  <option value="light">Light</option>
                  <option value="regular">Regular</option>
                  <option value="bold">Bold</option>
                </select>
              </div>

              <div className="setting-row">
                <div className="setting-title">Show Traditional variants</div>
                <input
                  type="checkbox"
                  checked={settings.showTraditional}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      showTraditional: e.target.checked,
                    })
                  }
                />
              </div>

              <div className="setting-row">
                <div className="setting-title">Show Pinyin on examples</div>
                <input
                  type="checkbox"
                  checked={settings.showExamplePinyin}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      showExamplePinyin: e.target.checked,
                    })
                  }
                />
              </div>

              <div className="setting-row">
                <div className="setting-title">Show dictionary definitions (CC-CEDICT)</div>
                <input
                  type="checkbox"
                  checked={settings.showDictionary}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      showDictionary: e.target.checked,
                    })
                  }
                />
              </div>
            </div>
          )}

          {activeTab === 'account' && (
            <div>
              <div className="setting-row">
                <div>
                  <div className="setting-title">
                    {user ? `${user.figmaHandle || user.email}` : 'Signed out'}
                  </div>
                  <div className="setting-desc">
                    {user?.email && user.figmaHandle ? `${user.email} · ` : ''}
                    {syncStatus === 'syncing'
                      ? 'Syncing to Figma Cloud...'
                      : syncStatus === 'error'
                        ? 'Sync warning — cached locally'
                        : 'Progress, notes & settings synced to Figma Cloud'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  <a href="/admin" className="btn btn-sm" style={{ textDecoration: 'none' }}>
                    Admin
                  </a>
                  <button type="button" className="btn btn-sm" onClick={onSignOut}>
                    Sign out
                  </button>
                </div>
              </div>

              {ankiProgress && (
                <div className="setting-row">
                  <div>
                    <div className="setting-title">Load Anki FSRS progress</div>
                    <div className="setting-desc">
                      {ankiProgress.stats.matchedVocabCount} vocab ·{' '}
                      {ankiProgress.stats.derivedHanziCount} hanzi (
                      {ankiProgress.stats.excludedLeechCount} leeches unlearned)
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-dark"
                      onClick={() => {
                        onImportAnki(true)
                        onClose()
                      }}
                    >
                      Vocab + Hanzi
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        onImportAnki(false)
                        onClose()
                      }}
                    >
                      Vocab Only
                    </button>
                  </div>
                </div>
              )}

              <div className="setting-row">
                <div>
                  <div className="setting-title">Backup &amp; restore</div>
                  {transferMsg && (
                    <div
                      className="setting-desc"
                      style={{
                        marginTop: 4,
                        fontWeight: 500,
                        color: transferMsg.kind === 'ok' ? 'var(--correct)' : 'var(--incorrect)',
                      }}
                    >
                      {transferMsg.text}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      onExportProgress()
                      setTransferMsg({ kind: 'ok', text: 'Backup downloaded.' })
                    }}
                  >
                    Export
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Import
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    style={{ display: 'none' }}
                    onChange={handleFileChange}
                  />
                </div>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-title">Reset progress</div>
                  <div className="setting-desc">
                    Clear {learnedCount} learned items ({user ? 'cloud + local' : 'saved browser'})
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ color: 'var(--incorrect)' }}
                  onClick={() => {
                    setResetConfirmText('')
                    setShowResetConfirm(true)
                  }}
                >
                  Reset
                </button>
              </div>
            </div>
          )}

          {activeTab === 'feedback' && (
            <div>
              <div className="setting-row">
                <div className="setting-title">Send feedback</div>
                <button type="button" className="btn btn-sm btn-dark" onClick={onOpenFeedback}>
                  Send Feedback
                </button>
              </div>

              <div className="setting-row">
                <div className="setting-title">Manage submissions</div>
                <a
                  href="/admin/collections/feedback"
                  className="btn btn-sm"
                  style={{ textDecoration: 'none' }}
                >
                  Open Admin
                </a>
              </div>
            </div>
          )}
        </div>
      </div>

      {showResetConfirm && (
        <div
          className="modal-backdrop modal-nested"
          onClick={(e) => {
            e.stopPropagation()
            closeResetConfirm()
          }}
        >
          <div className="modal-box confirm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <strong style={{ fontSize: '0.95rem', color: 'var(--incorrect)' }}>
                Reset progress
              </strong>
              <button type="button" className="btn-link" onClick={closeResetConfirm}>
                Cancel
              </button>
            </div>
            <div className="modal-body">
              <form className="feedback-form" onSubmit={handleConfirmReset}>
                <p className="setting-desc" style={{ margin: 0, fontSize: '0.86rem', lineHeight: 1.55 }}>
                  This will permanently clear all{' '}
                  <strong style={{ color: 'var(--text)' }}>
                    {learnedCount} learned item{learnedCount === 1 ? '' : 's'}
                  </strong>{' '}
                  and your SRS schedule ({user ? 'cloud + local' : 'saved browser'}). Consider
                  exporting a backup first.
                </p>

                <div>
                  <label
                    htmlFor="reset-confirm-input"
                    className="setting-desc"
                    style={{ display: 'block', marginBottom: 6, color: 'var(--text)' }}
                  >
                    Type <code className="confirm-code">RESET</code> to confirm
                  </label>
                  <input
                    ref={resetInputRef}
                    id="reset-confirm-input"
                    type="text"
                    className="input-field feedback-input"
                    value={resetConfirmText}
                    onChange={(e) => setResetConfirmText(e.target.value)}
                    placeholder="RESET"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                  />
                </div>

                <div className="feedback-actions">
                  <button type="button" className="btn btn-sm" onClick={closeResetConfirm}>
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-sm btn-danger"
                    disabled={!resetConfirmed}
                  >
                    Reset progress
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
