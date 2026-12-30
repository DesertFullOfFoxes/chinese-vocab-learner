import { useRef, useState } from 'react'
import { RETENTION_OPTIONS } from '../lib/fsrs'
import {
  appendFeedbackLog,
  loadDefinitionReports,
  loadFeedbackLog,
  type LocalDefinitionReport,
  type LocalFeedbackEntry,
} from '../lib/prototypeStore'
import type { AnkiProgressData, CloudUserInfo, UserSettings } from '../lib/types'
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
} from './Icons'
import { TianzigeSpecimen } from './TianzigeSpecimen'

export type SettingsSection = 'study' | 'display' | 'account' | 'feedback'

interface SettingsViewProps {
  settings: UserSettings
  learnedCount: number
  user: CloudUserInfo
  syncStatus: 'idle' | 'syncing' | 'saved' | 'error'
  ankiProgress: AnkiProgressData | null
  initialSection?: SettingsSection
  simulateSyncError: boolean
  onUpdateSettings: (next: UserSettings) => void
  onImportAnki: (includeHanzi: boolean) => void
  onExportProgress: () => void
  onImportProgress: (rawText: string) => string
  onResetProgress: () => void
  onMakeSampleDue: () => void
  onToggleSyncErrorPreview: () => void
  onPreviewLoggedOut: () => void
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
  ankiProgress,
  initialSection = 'study',
  simulateSyncError,
  onUpdateSettings,
  onImportAnki,
  onExportProgress,
  onImportProgress,
  onResetProgress,
  onMakeSampleDue,
  onToggleSyncErrorPreview,
  onPreviewLoggedOut,
}: SettingsViewProps) {
  const [activeSection, setActiveSection] = useState<SettingsSection>(initialSection)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [transferMsg, setTransferMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [resetExpanded, setResetExpanded] = useState(false)
  const [resetConfirmText, setResetConfirmText] = useState('')

  // Feedback form + logs state
  const [fbCategory, setFbCategory] = useState<'general' | 'definition' | 'bug' | 'feature'>('general')
  const [fbTitle, setFbTitle] = useState('')
  const [fbMessage, setFbMessage] = useState('')
  const [fbSubmitted, setFbSubmitted] = useState(false)
  const [feedbackLog, setFeedbackLog] = useState<LocalFeedbackEntry[]>(() => loadFeedbackLog())
  const [reportLog] = useState<LocalDefinitionReport[]>(() => loadDefinitionReports())

  const resetConfirmed = resetConfirmText.trim() === 'RESET'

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

  const handleFeedbackSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = fbMessage.trim()
    if (!trimmed) return
    const next = appendFeedbackLog({
      category: fbCategory,
      title: fbTitle.trim(),
      message: trimmed,
    })
    setFeedbackLog(next)
    setFbTitle('')
    setFbMessage('')
    setFbSubmitted(true)
  }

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
              {/* Live CJK Typography Specimen Preview */}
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
                      {syncStatus === 'error' ? 'Sync warning' : 'Saved locally'}
                    </span>
                  </div>
                  <button type="button" className="btn btn-sm" onClick={onPreviewLoggedOut}>
                    Sign out
                  </button>
                </div>

                {ankiProgress && (
                  <div className="setting-row">
                    <div className="setting-info">
                      <span className="setting-title">Anki FSRS progress</span>
                      <span className="setting-desc">
                        {ankiProgress.stats.matchedVocabCount.toLocaleString()} vocab ·{' '}
                        {ankiProgress.stats.derivedHanziCount.toLocaleString()} hanzi
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          onImportAnki(true)
                          setTransferMsg({
                            kind: 'ok',
                            text: 'Loaded Vocab + Hanzi.',
                          })
                        }}
                      >
                        Vocab + Hanzi
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          onImportAnki(false)
                          setTransferMsg({
                            kind: 'ok',
                            text: 'Loaded Vocab only.',
                          })
                        }}
                      >
                        Vocab Only
                      </button>
                    </div>
                  </div>
                )}

                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-title">Backup &amp; restore</span>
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
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <IconUpload size={14} />
                      <span>Import</span>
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
              </div>

              {/* Prototype State Preview Controls */}
              <div className="settings-card">
                <div className="settings-card-head">
                  <h2 className="settings-card-title">Prototype Tools</h2>
                </div>

                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-title">Queue sample reviews</span>
                  </div>
                  <button type="button" className="btn btn-sm" onClick={onMakeSampleDue}>
                    +12 due today
                  </button>
                </div>

                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-title">Sync error banner</span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={simulateSyncError}
                    aria-label="Sync error banner"
                    className="toggle-switch"
                    onClick={onToggleSyncErrorPreview}
                  >
                    <span className="toggle-thumb" />
                  </button>
                </div>
              </div>

              {/* Inline Danger Zone (Zero nested modals!) */}
              <div className="settings-card danger-card">
                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-title" style={{ color: 'var(--incorrect-ink)' }}>
                      Reset progress
                    </span>
                    <span className="setting-desc">
                      Clears {learnedCount.toLocaleString()} learned items
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ color: 'var(--incorrect-ink)', borderColor: 'var(--incorrect-border)' }}
                    onClick={() => {
                      setResetExpanded((v) => !v)
                      setResetConfirmText('')
                    }}
                  >
                    <IconAlert size={14} />
                    <span>{resetExpanded ? 'Cancel' : 'Reset'}</span>
                  </button>
                </div>

                {resetExpanded && (
                  <form
                    className="danger-inline-confirm"
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (!resetConfirmed) return
                      onResetProgress()
                      setResetExpanded(false)
                      setResetConfirmText('')
                    }}
                  >
                    <label htmlFor="reset-confirm-input" className="field-label">
                      Type <code className="confirm-code">RESET</code> to confirm
                    </label>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      <input
                        id="reset-confirm-input"
                        type="text"
                        className="input-field"
                        style={{ maxWidth: 200 }}
                        value={resetConfirmText}
                        onChange={(e) => setResetConfirmText(e.target.value)}
                        placeholder="RESET"
                        autoComplete="off"
                        autoCapitalize="characters"
                        spellCheck={false}
                      />
                      <button
                        type="submit"
                        className="btn btn-danger btn-sm"
                        disabled={!resetConfirmed}
                      >
                        Reset progress
                      </button>
                    </div>
                  </form>
                )}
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
                      }}
                      maxLength={4000}
                      placeholder="What happened or what should change?"
                    />
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <div>
                      {fbSubmitted && (
                        <span className="form-success" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <IconCheck size={14} />
                          <span>Saved</span>
                        </span>
                      )}
                    </div>
                    <button
                      type="submit"
                      className="btn btn-primary btn-sm"
                      disabled={!fbMessage.trim()}
                    >
                      Send Feedback
                    </button>
                  </div>
                </form>
              </div>

              {(feedbackLog.length > 0 || reportLog.length > 0) && (
                <div className="settings-card">
                  <div className="settings-card-head">
                    <h2 className="settings-card-title">Logged ({feedbackLog.length + reportLog.length})</h2>
                  </div>

                  <div className="log-list">
                    {reportLog.map((rep) => (
                      <div className="log-item" key={rep.id}>
                        <div className="log-item-head">
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                            <span className={`term-seal term-seal--${rep.itemKind}`}>{rep.term}</span>
                            <strong>&ldquo;{rep.userAnswer}&rdquo;</strong>
                          </span>
                          <span className="pos-pill">Definition</span>
                        </div>
                        {rep.note && <div className="setting-desc">{rep.note}</div>}
                      </div>
                    ))}
                    {feedbackLog.map((fb) => (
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
    </div>
  )
}
