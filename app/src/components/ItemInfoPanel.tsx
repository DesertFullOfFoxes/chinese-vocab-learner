'use client'

import { useEffect, useRef, useState } from 'react'
import { getItemDisplayTerm, type CurriculumData } from '@/lib/curriculum'
import type { DictionaryEntry, DictionaryMap, StudyItem, StudyNoteRecord, UserSettings } from '@/lib/types'
import { parseUserDefinitions } from '@/lib/userDefinitions'
import { AudioButton } from './AudioButton'

export type InfoSection =
  | 'all'
  | 'components'
  | 'meaning'
  | 'reading'
  | 'quiz-meaning'
  | 'quiz-reading'
  | 'additional'
  | 'vocab'
  | 'similar'
  | 'examples'
  | 'hanzi'

interface ItemInfoPanelProps {
  item: StudyItem
  curriculum: CurriculumData
  dictionary?: DictionaryMap | null
  settings: UserSettings
  note?: StudyNoteRecord
  section?: InfoSection
  compact?: boolean
  editableNote?: boolean
  onSaveNote?: (item: StudyItem, customSynonyms: string, mnemonic: string) => void
  onAddUserDefinition?: (item: StudyItem, rawInput: string) => void
  onRemoveUserDefinition?: (item: StudyItem, definition: string) => void
  onToggleExamplePinyin?: () => void
  onInspectChar?: (hanziChar: string) => void
}

function UserDefinitionsRow({
  item,
  definitions,
  onAdd,
  onRemove,
}: {
  item: StudyItem
  definitions: string[]
  onAdd: (item: StudyItem, rawInput: string) => void
  onRemove: (item: StudyItem, definition: string) => void
}) {
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setAdding(false)
    setDraft('')
  }, [item.key])

  useEffect(() => {
    if (adding) {
      inputRef.current?.focus()
    }
  }, [adding])

  const commit = () => {
    const trimmed = draft.trim()
    if (trimmed) {
      onAdd(item, trimmed)
    }
    setDraft('')
    setAdding(false)
  }

  return (
    <div className="user-defs-section">
      {(definitions.length > 0 || !adding) && (
        <div className="user-defs-chips">
          {definitions.length > 0 && <span className="user-defs-label">Your definitions</span>}
          {definitions.map((def) => (
            <span key={def} className="user-def-chip">
              <span>{def}</span>
              <button
                type="button"
                className="user-def-chip-remove"
                aria-label={`Remove "${def}"`}
                title={`Remove "${def}"`}
                onClick={() => onRemove(item, def)}
              >
                ×
              </button>
            </span>
          ))}
          {!adding && (
            <button
              type="button"
              className="user-def-add-trigger"
              onClick={() => setAdding(true)}
            >
              {definitions.length > 0 ? '+ Add' : '+ Add your own definition'}
            </button>
          )}
        </div>
      )}

      {adding && (
        <form
          className="user-def-form"
          onSubmit={(e) => {
            e.preventDefault()
            e.stopPropagation()
            commit()
          }}
        >
          <input
            ref={inputRef}
            type="text"
            className="user-def-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                setDraft('')
                setAdding(false)
              }
            }}
            placeholder="e.g. door (comma-separated)"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
          <button
            type="submit"
            className="btn btn-dark btn-sm user-def-save"
            disabled={!draft.trim()}
          >
            Add
          </button>
          <button
            type="button"
            className="btn-link user-def-cancel"
            onClick={() => {
              setDraft('')
              setAdding(false)
            }}
          >
            Cancel
          </button>
        </form>
      )}
    </div>
  )
}

function PersonalNoteBlock({
  item,
  note,
  editable,
  onSaveNote,
}: {
  item: StudyItem
  note?: StudyNoteRecord
  editable?: boolean
  onSaveNote?: (item: StudyItem, customSynonyms: string, mnemonic: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [mnemonic, setMnemonic] = useState(note?.mnemonic ?? '')

  useEffect(() => {
    setMnemonic(note?.mnemonic ?? '')
    setEditing(false)
  }, [item.key, note?.mnemonic])

  const hasContent = Boolean(note?.mnemonic?.trim())
  if (!hasContent && !editable) return null

  if (!editing) {
    return (
      <div className="note-section">
        <div className="note-header">
          <span className="info-heading">Your Note</span>
          {editable && onSaveNote && (
            <button type="button" className="btn-link" onClick={() => setEditing(true)}>
              {hasContent ? 'Edit' : '+ Add note'}
            </button>
          )}
        </div>
        {note?.mnemonic?.trim() && (
          <div className="info-sub-text" style={{ marginTop: 4, lineHeight: 1.55 }}>
            {note.mnemonic}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="note-section">
      <div className="info-heading" style={{ marginBottom: 6 }}>
        Your Note ({getItemDisplayTerm(item)})
      </div>
      <div className="note-form">
        <textarea
          className="input-field note-textarea"
          rows={2}
          placeholder="Personal mnemonic or usage note..."
          value={mnemonic}
          onChange={(e) => setMnemonic(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
              setMnemonic(note?.mnemonic ?? '')
              setEditing(false)
            }
          }}
        />
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setMnemonic(note?.mnemonic ?? '')
              setEditing(false)
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-sm btn-dark"
            onClick={() => {
              onSaveNote?.(item, note?.customSynonyms ?? '', mnemonic)
              setEditing(false)
            }}
          >
            Save
          </button>
        </div>
      </div>
    </div>
  )
}

const PRONUNCIATION_NOTE_RE = /^(?:(?:Taiwan|also|old|literary|colloquial)\s+)*pr\.\s*\[/i

function stripPinyinFromGloss(gloss: string): string {
  return gloss
    .replace(/\s*\([A-Za-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜüÜ\s'’-]+\)/g, (match, offset, full) => {
      // Only strip parentheticals that follow a CJK character (inline CC-CEDICT pinyin refs)
      const prevChar = offset > 0 ? full[offset - 1] : ''
      return /[\u3400-\u9FFF\uF900-\uFAFF]/.test(prevChar) ? '' : match
    })
    .replace(/\s*\[[A-Za-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜüÜ\s'’-]+\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function DictionaryBlock({
  term,
  entries,
  hidePinyin,
  showTraditional,
}: {
  term: string
  entries: DictionaryEntry[] | undefined
  hidePinyin: boolean
  showTraditional: boolean
}) {
  if (!entries || entries.length === 0) return null

  const normalized = entries
    .map((entry) => {
      const defs = hidePinyin
        ? entry.d
            .filter((g) => !PRONUNCIATION_NOTE_RE.test(g))
            .map(stripPinyinFromGloss)
            .filter(Boolean)
        : entry.d
      return {
        p: hidePinyin ? '' : entry.p,
        t: showTraditional && entry.t && entry.t !== term ? entry.t : undefined,
        d: defs,
      }
    })
    .filter((entry) => entry.d.length > 0)

  // Deduplicate rows that collapse identically when Pinyin is hidden
  const seen = new Set<string>()
  const visible = normalized.filter((entry) => {
    const k = `${entry.p}|${entry.t ?? ''}|${entry.d.join('|')}`
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })

  if (visible.length === 0) return null

  return (
    <div className="info-block">
      <div className="info-heading">Dictionary · CC-CEDICT</div>
      <div className="dict-list">
        {visible.map((entry, idx) => (
          <div className="dict-entry" key={`${entry.p}-${entry.t ?? ''}-${idx}`}>
            {(entry.p || entry.t) && (
              <div className="dict-head">
                {entry.p && <span className="dict-pinyin">{entry.p}</span>}
                {entry.t && <span className="dict-trad cjk">{entry.t}</span>}
              </div>
            )}
            <ol className="dict-defs">
              {entry.d.map((def, dIdx) => (
                <li key={dIdx}>{def}</li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </div>
  )
}

export function ItemInfoPanel({
  item,
  curriculum,
  dictionary,
  settings,
  note,
  section = 'all',
  compact = false,
  editableNote = false,
  onSaveNote,
  onAddUserDefinition,
  onRemoveUserDefinition,
  onToggleExamplePinyin,
  onInspectChar,
}: ItemInfoPanelProps) {
  const [localShowPinyin, setLocalShowPinyin] = useState(settings.showExamplePinyin)
  useEffect(() => {
    setLocalShowPinyin(settings.showExamplePinyin)
  }, [settings.showExamplePinyin])

  const showExamplePinyin = onToggleExamplePinyin ? settings.showExamplePinyin : localShowPinyin
  const handleToggleExamplePinyin = () => {
    if (onToggleExamplePinyin) {
      onToggleExamplePinyin()
    } else {
      setLocalShowPinyin((v) => !v)
    }
  }

  const userDefinitions = parseUserDefinitions(note?.customSynonyms)
  const showDictionary = Boolean(
    settings.showDictionary &&
      (section === 'all' || section === 'meaning' || section === 'quiz-meaning'),
  )
  const hideDictPinyin = section === 'quiz-meaning'

  if (item.kind === 'hanzi') {
    const h = item.data

    const showComponents = section === 'all' || section === 'components'
    const showMeaning = section === 'all' || section === 'meaning' || section === 'quiz-meaning'
    const showReading = section === 'all' || section === 'reading' || section === 'quiz-reading'
    const showVocab = section === 'vocab' || section === 'additional'
    const showSimilar = section === 'similar' || section === 'additional'

    return (
      <div className={`info-wrap ${compact ? 'compact' : ''}`}>
        {showMeaning && (
          <div className="info-block">
            <div className="info-heading">Meaning</div>
            <div className="info-main-text" style={{ fontWeight: 'var(--fw-ui-strong)' }}>
              {h.meaning}
            </div>
            {onAddUserDefinition && onRemoveUserDefinition && (
              <UserDefinitionsRow
                item={item}
                definitions={userDefinitions}
                onAdd={onAddUserDefinition}
                onRemove={onRemoveUserDefinition}
              />
            )}
            {section === 'meaning' && h.pronunciations.length > 1 && (
              <div className="clean-list" style={{ marginTop: 4 }}>
                {h.pronunciations.map((pr) => (
                  <div className="clean-row" key={pr.numbered}>
                    <span
                      style={{
                        minWidth: 52,
                        color: 'var(--text-muted)',
                        fontWeight: 'var(--fw-ui-strong)',
                      }}
                    >
                      {pr.pinyin}
                    </span>
                    <span>{pr.definitions.join('; ')}</span>
                  </div>
                ))}
              </div>
            )}
            {h.explanation && (
              <div className="info-sub-text" style={{ marginTop: 4, lineHeight: 1.55 }}>
                {h.explanation}
              </div>
            )}
            {h.etymology?.hint && (
              <div className="info-sub-text" style={{ marginTop: 4 }}>
                Etymology: {h.etymology.hint}
              </div>
            )}
            <PersonalNoteBlock
              item={item}
              note={note}
              editable={editableNote}
              onSaveNote={onSaveNote}
            />
          </div>
        )}

        {showReading && (
          <div className="info-block">
            <div className="info-heading">Reading</div>
            <div className="reading-audio-row">
              <div
                className="info-main-text"
                style={{
                  fontSize: section === 'all' ? '1.12rem' : '1.35rem',
                  fontWeight: 'var(--fw-ui-strong)',
                }}
              >
                {h.pinyin.join(' · ')}
              </div>
              <AudioButton text={h.hanzi} />
            </div>
            {(section === 'all' || section === 'reading') && h.pronunciations.length > 1 && (
              <div className="clean-list" style={{ marginTop: 4 }}>
                {h.pronunciations.map((pr) => (
                  <div className="clean-row" key={pr.numbered}>
                    <span
                      style={{
                        minWidth: 52,
                        color: 'var(--text-muted)',
                        fontWeight: 'var(--fw-ui-strong)',
                      }}
                    >
                      {pr.pinyin}
                    </span>
                    <span>{pr.definitions.join('; ')}</span>
                  </div>
                ))}
              </div>
            )}
            {h.etymology?.phonetic && (
              <div className="info-sub-text">
                Phonetic component: <strong className="cjk">{h.etymology.phonetic}</strong>
              </div>
            )}
          </div>
        )}

        {showComponents && (
          <div className="info-block">
            <div className="info-heading">Components</div>
            <div className="clean-list">
              {h.decomposition.components.map((comp, idx) => (
                <div
                  className="clean-row"
                  style={{ alignItems: 'center' }}
                  key={`${comp.symbol}-${idx}`}
                >
                  <span className="clean-glyph neutral">{comp.symbol}</span>
                  <div>
                    <strong>{comp.meaning}</strong>
                    {comp.pinyin && (
                      <span className="info-sub-text" style={{ marginLeft: 8 }}>
                        {comp.pinyin}
                      </span>
                    )}
                    {comp.role !== 'component' && (
                      <span className="role-label">{comp.role}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {showVocab && h.exampleVocab.length > 0 && (
          <div className="info-block">
            {section === 'additional' && <div className="info-heading">Used in Vocab</div>}
            <div className="clean-list">
              {(section === 'additional' ? h.exampleVocab.slice(0, 4) : h.exampleVocab).map((ev) => (
                <div className="clean-row" key={ev.id}>
                  <span className="browse-term vocab">{ev.term}</span>
                  <div>
                    <strong>{ev.pinyin}</strong>{' '}
                    <span className="info-sub-text">{ev.meaning}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {showSimilar && h.similar.length > 0 && (
          <div className="info-block">
            {section === 'additional' && <div className="info-heading">Similar Characters</div>}
            <div className="clean-list">
              {h.similar.map((sim) => {
                const a = sim.differentiator.thisHas.join(' ')
                const b = sim.differentiator.otherHas.join(' ')
                return (
                  <button
                    type="button"
                    key={sim.hanzi}
                    className="clean-row-btn"
                    onClick={() => onInspectChar?.(sim.hanzi)}
                  >
                    <span className="clean-glyph neutral">{sim.hanzi}</span>
                    <div>
                      <div>
                        <strong>{sim.pinyin}</strong>{' '}
                        <span className="info-sub-text">{sim.meaning}</span>
                      </div>
                      {(a || b) && (
                        <div className="info-sub-text cjk" style={{ fontSize: '0.8rem' }}>
                          {h.hanzi} has {a || '—'} · {sim.hanzi} has {b || '—'}
                        </div>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {showDictionary && (
          <DictionaryBlock
            term={h.hanzi}
            entries={dictionary?.[h.hanzi]}
            hidePinyin={hideDictPinyin}
            showTraditional={settings.showTraditional}
          />
        )}
      </div>
    )
  }

  const v = item.data
  const showMeaning = section === 'all' || section === 'meaning' || section === 'quiz-meaning'
  const showReading = section === 'all' || section === 'reading' || section === 'quiz-reading'
  const showExamples = section === 'all' || section === 'examples'
  const showHanzi = section === 'hanzi'
  const senses = v.senses && v.senses.length > 1 ? v.senses : null
  const hasDistinctReadings = Boolean(senses && new Set(senses.map((s) => s.pinyin)).size > 1)
  const showSensePinyin = Boolean(hasDistinctReadings && section !== 'quiz-meaning')
  const traditionalDisplay =
    v.traditionalVariants &&
    v.traditionalVariants.length > 1 &&
    v.traditionalVariants.some((tv) => tv !== v.term)
      ? v.traditionalVariants.join(' / ')
      : v.traditional
  const maxExamples = senses
    ? Math.min(4, Math.max(section === 'all' ? 2 : 3, senses.length))
    : section === 'all'
      ? 2
      : 3

  return (
    <div className={`info-wrap ${compact ? 'compact' : ''}`}>
      {showMeaning && (
        <div className="info-block">
          <div className="info-heading">Meaning</div>
          {senses ? (
            <div className="sense-list">
              {senses.map((sense, sIdx) => (
                <div
                  className="sense-item"
                  key={`${sense.pinyinNumbered}-${sense.pos.join(',')}-${sIdx}`}
                >
                  <div className="sense-head">
                    {showSensePinyin && <span className="sense-pinyin">{sense.pinyin}</span>}
                    {settings.showTraditional &&
                      v.traditionalVariants &&
                      v.traditionalVariants.length > 1 && (
                        <span className="sense-trad cjk">
                          {sense.traditional ?? v.traditional}
                        </span>
                      )}
                    <span className="info-main-text" style={{ fontWeight: 'var(--fw-ui-strong)' }}>
                      {sense.definitions.join('; ')}
                    </span>
                  </div>
                  {sense.pos.length > 0 && (
                    <div className="pos-row">
                      {sense.pos.map((p) => (
                        <span className="pos-pill" key={p}>
                          {p}
                        </span>
                      ))}
                    </div>
                  )}
                  {sense.explanation && (
                    <div className="info-sub-text" style={{ lineHeight: 1.55 }}>
                      {sense.explanation}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="info-main-text" style={{ fontWeight: 'var(--fw-ui-strong)' }}>
                {v.definitions.join('; ')}
              </div>
              {v.pos.length > 0 && (
                <div className="pos-row">
                  {v.pos.map((p) => (
                    <span className="pos-pill" key={p}>
                      {p}
                    </span>
                  ))}
                </div>
              )}
            </>
          )}
          {onAddUserDefinition && onRemoveUserDefinition && (
            <UserDefinitionsRow
              item={item}
              definitions={userDefinitions}
              onAdd={onAddUserDefinition}
              onRemove={onRemoveUserDefinition}
            />
          )}
          {!senses && v.explanation && (
            <div className="info-sub-text" style={{ marginTop: 4, lineHeight: 1.55 }}>
              {v.explanation}
            </div>
          )}
          {(v.classifiers.length > 0 ||
            (settings.showTraditional && traditionalDisplay !== v.term) ||
            (v.variants && v.variants.length > 0)) && (
            <div className="info-sub-text">
              {[
                v.classifiers.length > 0 ? `CL: ${v.classifiers.join(', ')}` : '',
                settings.showTraditional && traditionalDisplay !== v.term
                  ? `Trad: ${traditionalDisplay}`
                  : '',
                v.variants && v.variants.length > 0 ? `Variants: ${v.variants.join(', ')}` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
          <PersonalNoteBlock
            item={item}
            note={note}
            editable={editableNote}
            onSaveNote={onSaveNote}
          />
        </div>
      )}

      {showReading && (
        <div className="info-block">
          <div className="info-heading">Reading</div>
          <div className="reading-audio-row">
            <div
              className="info-main-text"
              style={{
                fontSize: section === 'all' ? '1.12rem' : '1.35rem',
                fontWeight: 'var(--fw-ui-strong)',
              }}
            >
              {v.pinyin.join(' · ')}
            </div>
            <AudioButton text={v.term} />
          </div>
          {section === 'reading' && senses && hasDistinctReadings && (
            <div className="clean-list" style={{ marginTop: 4 }}>
              {senses.map((sense, sIdx) => (
                <div
                  className="clean-row"
                  key={`${sense.pinyinNumbered}-${sense.pos.join(',')}-${sIdx}`}
                >
                  <span
                    style={{
                      minWidth: 52,
                      color: 'var(--text-muted)',
                      fontWeight: 'var(--fw-ui-strong)',
                    }}
                  >
                    {sense.pinyin}
                  </span>
                  <span>{sense.definitions.join('; ')}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {showExamples && v.examples.length > 0 && (
        <div className="info-block">
          <div className="examples-header">
            <div className="info-heading">Examples</div>
            <button
              type="button"
              className={`pinyin-toggle-btn ${showExamplePinyin ? 'active' : ''}`}
              aria-pressed={showExamplePinyin}
              onClick={handleToggleExamplePinyin}
            >
              <span className="pinyin-toggle-dot" aria-hidden="true" />
              <span>Pinyin</span>
            </button>
          </div>
          <div>
            {v.examples.slice(0, maxExamples).map((ex, i) => (
              <div className="example-block" key={i}>
                <div className="example-zh-row">
                  <div className="example-zh-stack">
                    {showExamplePinyin && <div className="example-py">{ex.pinyin}</div>}
                    <div className="example-zh">{ex.zh}</div>
                  </div>
                  <AudioButton text={ex.zh} title="Listen to example sentence" rate={0.95} />
                </div>
                <div className="example-en">{ex.en}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {showHanzi && v.hanzi.length > 0 && (
        <div className="info-block">
          <div className="clean-list">
            {v.hanzi.map((ch, idx) => {
              const hz = curriculum.hanziByChar.get(ch)
              return (
                <button
                  type="button"
                  key={`${ch}-${idx}`}
                  className="clean-row-btn"
                  onClick={() => onInspectChar?.(ch)}
                >
                  <span className="clean-glyph">{ch}</span>
                  <div>
                    <strong>{hz?.pinyin[0] ?? ''}</strong>{' '}
                    <span className="info-sub-text">{hz?.meaning ?? ''}</span>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {showDictionary && (
        <DictionaryBlock
          term={v.term}
          entries={dictionary?.[v.term]}
          hidePinyin={hideDictPinyin}
          showTraditional={settings.showTraditional}
        />
      )}
    </div>
  )
}
