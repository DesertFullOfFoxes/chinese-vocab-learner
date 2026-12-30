'use client'

import { Fragment, useEffect, useRef, useState } from 'react'
import { getItemDisplayTerm, type CurriculumData } from '@/lib/curriculum'
import type {
  DictionaryEntry,
  DictionaryMap,
  StudyItem,
  StudyNoteRecord,
  UserSettings,
} from '@/lib/types'
import { parseUserDefinitions } from '@/lib/userDefinitions'
import { AudioButton } from './AudioButton'
import { IconChevronRight, IconEdit, IconEye, IconEyeOff, IconPlus, IconX } from './Icons'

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
  variant?: 'stack' | 'margin-rail'
  allowTraditional?: boolean
  editableNote?: boolean
  onSaveNote?: (item: StudyItem, customSynonyms: string, mnemonic: string) => void
  onAddUserDefinition?: (item: StudyItem, rawInput: string) => void
  onRemoveUserDefinition?: (item: StudyItem, definition: string) => void
  onToggleExamplePinyin?: () => void
  onInspectChar?: (hanziChar: string) => void
  onInspectVocabId?: (vocabId: string) => void
}

function renderHighlightedSentence(sentence: string, term: string) {
  if (!term || !sentence.includes(term)) return sentence
  const parts = sentence.split(term)
  return parts.map((part, i) => (
    <Fragment key={i}>
      {part}
      {i < parts.length - 1 && <mark className="example-hl">{term}</mark>}
    </Fragment>
  ))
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
    if (adding) inputRef.current?.focus()
  }, [adding])

  const commit = () => {
    const trimmed = draft.trim()
    if (trimmed) onAdd(item, trimmed)
    setDraft('')
    setAdding(false)
  }

  return (
    <div className="user-defs">
      {(definitions.length > 0 || !adding) && (
        <div className="user-defs-row">
          {definitions.length > 0 && <span className="user-defs-tag">Your definitions</span>}
          {definitions.map((def) => (
            <span key={def} className="user-def-chip">
              <span>{def}</span>
              <button
                type="button"
                className="user-def-remove"
                aria-label={`Remove "${def}"`}
                title={`Remove "${def}"`}
                onClick={() => onRemove(item, def)}
              >
                <IconX size={12} />
              </button>
            </span>
          ))}
          {!adding && (
            <button
              type="button"
              className="user-def-add-btn"
              onClick={() => setAdding(true)}
            >
              <IconPlus size={12} />
              <span>{definitions.length > 0 ? 'Add' : 'Synonym'}</span>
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
            className="input-field"
            style={{ flex: '1 1 200px', maxWidth: 320, minHeight: 34 }}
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
          <button type="submit" className="btn btn-primary btn-sm" disabled={!draft.trim()}>
            Add
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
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
    if (!hasContent) {
      return editable && onSaveNote ? (
        <div style={{ marginTop: 2 }}>
          <button type="button" className="user-def-add-btn" onClick={() => setEditing(true)}>
            <IconEdit size={12} />
            <span>Add note</span>
          </button>
        </div>
      ) : null
    }
    return (
      <div className="note-box">
        <div className="note-head">
          <h4 className="info-section-title">Note</h4>
          {editable && onSaveNote && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>
              <IconEdit size={13} />
              <span>Edit</span>
            </button>
          )}
        </div>
        <div className="info-prose">{note?.mnemonic}</div>
      </div>
    )
  }

  return (
    <div className="note-box">
      <h4 className="info-section-title">Personal Note ({getItemDisplayTerm(item)})</h4>
      <textarea
        className="input-field field-textarea"
        rows={3}
        placeholder="Write a mnemonic, contrast hint, or usage note..."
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
          className="btn btn-primary btn-sm"
          onClick={() => {
            onSaveNote?.(item, note?.customSynonyms ?? '', mnemonic)
            setEditing(false)
          }}
        >
          Save note
        </button>
      </div>
    </div>
  )
}

const PRONUNCIATION_NOTE_RE = /^(?:(?:Taiwan|also|old|literary|colloquial)\s+)*pr\.\s*\[/i
const SURNAME_ONLY_RE = /^surname\b/i
const CLASSIFIER_ONLY_RE = /^CL:\s*/i
const POINTER_OR_OBSCURE_RE =
  /^(?:(?:old|archaic|ancient|unofficial|erhua|Japanese|Korean|Taiwan|Cantonese|dialect|literary)\s+)*variant of\b|^(?:see|same as|abbr\. for|short for|used in)\b/i
const ARCHAIC_TAG_RE = /^\((?:onom\.|archaic|classical|old)\)\s+/i

const REGISTER_TAGS = new Set([
  'bound form',
  'literary',
  'fig.',
  'coll.',
  'idiom',
  'dialect',
  'Tw',
  'old',
  'slang',
  'loanword',
  'computing',
  'math.',
  'onom.',
  'archaic',
  'physics',
  'lit.',
  'lit. and fig.',
  'suffix',
  'prefix',
  'sports',
  'Internet slang',
  'chemistry',
  'medicine',
  'formal',
  'TCM',
  'military',
  'Buddhism',
  'attributive',
  'classical',
  'law',
  'euphemism',
  'humble',
  'derog.',
  'vulgar',
  'music',
  'grammar',
  'ling.',
  'econ.',
  'elec.',
  'geog.',
  'hist.',
  'med.',
  'myth.',
  'philos.',
  'pol.',
  'psych.',
  'rel.',
  'zool.',
  'botany',
  'astron.',
  'specifier',
  'pronoun',
])

function stripPinyinFromGloss(gloss: string): string {
  return gloss
    .replace(/\s*\([A-Za-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜüÜ\s'’-]+\)/g, (match, offset, full) => {
      const prevChar = offset > 0 ? full[offset - 1] : ''
      return /[\u3400-\u9FFF\uF900-\uFAFF]/.test(prevChar) ? '' : match
    })
    .replace(/\s*\[[A-Za-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜüÜ\s'’-]+\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function splitGlossTags(gloss: string): { tags: string[]; text: string } {
  const tags: string[] = []
  let rest = gloss.trim()
  while (rest.startsWith('(')) {
    const closeIdx = rest.indexOf(')')
    if (closeIdx <= 1) break
    const candidate = rest.slice(1, closeIdx).trim()
    const after = rest.slice(closeIdx + 1).trimStart()
    if (!after || !REGISTER_TAGS.has(candidate)) break
    tags.push(candidate)
    rest = after
  }
  return { tags, text: rest }
}

interface ParsedDictEntry {
  p: string
  rawP: string
  tradLabel?: string
  senses: string[]
  meta: string[]
  isSecondary: boolean
}

interface NormalizedDictionary {
  primary: ParsedDictEntry[]
  secondary: ParsedDictEntry[]
  surnames: string[]
  hasSurname: boolean
}

function normalizeDictionaryEntries(
  term: string,
  entries: DictionaryEntry[] | undefined,
  hidePinyin: boolean,
  showTraditional: boolean,
  primaryTraditional?: string,
  expectedPinyins?: string[],
): NormalizedDictionary {
  const empty: NormalizedDictionary = {
    primary: [],
    secondary: [],
    surnames: [],
    hasSurname: false,
  }
  if (!entries || entries.length === 0) return empty

  const normPyOrder = (expectedPinyins ?? [])
    .map((py) => py.replace(/\s+/g, '').toLowerCase())
    .filter(Boolean)
  const expectedTrad = primaryTraditional || term

  const surnames: string[] = []
  let hasSurname = false
  const rawMain: {
    rawP: string
    p: string
    rawTrad: string
    senses: string[]
    meta: string[]
    isProper: boolean
    isObscure: boolean
    pyRank: number
    matchesPrimaryTrad: boolean
  }[] = []

  const seenMain = new Set<string>()

  for (const entry of entries) {
    if (entry.d.length === 0) continue

    if (entry.d.every((g) => SURNAME_ONLY_RE.test(g))) {
      hasSurname = true
      if (!hidePinyin && entry.p && !surnames.includes(entry.p)) {
        surnames.push(entry.p)
      }
      continue
    }

    const senses: string[] = []
    const meta: string[] = []

    for (const rawGloss of entry.d) {
      if (PRONUNCIATION_NOTE_RE.test(rawGloss)) {
        if (!hidePinyin) {
          meta.push(rawGloss.replace(/\[([^\]]+)\]/g, '$1'))
        }
        continue
      }
      const cleaned = hidePinyin ? stripPinyinFromGloss(rawGloss) : rawGloss
      if (!cleaned) continue
      if (CLASSIFIER_ONLY_RE.test(cleaned)) {
        const clBody = cleaned.replace(CLASSIFIER_ONLY_RE, '').replace(/,(?=\S)/g, ', ')
        meta.push(`Measure: ${clBody}`)
        continue
      }
      senses.push(cleaned)
    }

    if (senses.length === 0) continue

    const rawTrad = entry.t ?? term
    const normPy = entry.p.replace(/\s+/g, '').toLowerCase()
    const pyRank = normPyOrder.indexOf(normPy)
    const firstChar = entry.p.trim()[0]
    const isProper = Boolean(firstChar && firstChar >= 'A' && firstChar <= 'Z')
    const isObscure =
      entry.d.every((g) => POINTER_OR_OBSCURE_RE.test(g)) ||
      (rawTrad !== expectedTrad && entry.d.some((g) => ARCHAIC_TAG_RE.test(g) || POINTER_OR_OBSCURE_RE.test(g)))
    const matchesPrimaryTrad = rawTrad === expectedTrad
    const displayP = hidePinyin ? '' : entry.p

    const dedupeKey = `${displayP}|${showTraditional ? rawTrad : ''}|${senses.join('|')}`
    if (seenMain.has(dedupeKey)) continue
    seenMain.add(dedupeKey)

    rawMain.push({
      rawP: entry.p,
      p: displayP,
      rawTrad,
      senses,
      meta,
      isProper,
      isObscure,
      pyRank: pyRank === -1 ? 999 : pyRank,
      matchesPrimaryTrad,
    })
  }

  rawMain.sort((a, b) => {
    if (a.isProper !== b.isProper) return a.isProper ? 1 : -1
    if (a.isObscure !== b.isObscure) return a.isObscure ? 1 : -1
    if (a.pyRank !== b.pyRank) return a.pyRank - b.pyRank
    if (a.matchesPrimaryTrad !== b.matchesPrimaryTrad) return a.matchesPrimaryTrad ? -1 : 1
    return b.senses.length - a.senses.length
  })

  const distinctTrads = new Set(rawMain.map((e) => e.rawTrad))
  const hasSplitTrads = distinctTrads.size > 1

  const primary: ParsedDictEntry[] = []
  const secondary: ParsedDictEntry[] = []

  rawMain.forEach((entry, idx) => {
    const tradLabel =
      showTraditional &&
      hasSplitTrads &&
      (entry.rawTrad !== term || entry.rawTrad !== expectedTrad)
        ? entry.rawTrad
        : undefined

    const isPrimary =
      idx === 0 ||
      (!entry.isProper &&
        !entry.isObscure &&
        (normPyOrder.length === 0 || entry.pyRank < 999) &&
        (entry.matchesPrimaryTrad || entry.pyRank > 0 || !rawMain[0].matchesPrimaryTrad))

    const parsed: ParsedDictEntry = {
      p: entry.p,
      rawP: entry.rawP,
      tradLabel,
      senses: entry.senses,
      meta: entry.meta,
      isSecondary: !isPrimary,
    }

    if (isPrimary) primary.push(parsed)
    else secondary.push(parsed)
  })

  return { primary, secondary, surnames, hasSurname }
}

function GlossText({ gloss }: { gloss: string }) {
  const { tags, text } = splitGlossTags(gloss)
  return (
    <>
      <span>{text}</span>
      {tags.map((tag, i) => (
        <span className="dict-tag" key={i}>
          {tag}
        </span>
      ))}
    </>
  )
}

function DictionaryEntryBlock({
  entry,
  index,
  totalEntries,
  hidePinyin,
}: {
  entry: ParsedDictEntry
  index: number
  totalEntries: number
  hidePinyin: boolean
}) {
  const fallbackLabel =
    hidePinyin && !entry.p && !entry.tradLabel && totalEntries > 1
      ? `Reading ${index + 1}`
      : ''
  const hasHeader = Boolean(entry.p || fallbackLabel || entry.tradLabel)

  return (
    <div className={`dict-entry ${entry.isSecondary ? 'dict-entry--secondary' : ''}`}>
      {hasHeader && (
        <div className="dict-head">
          {entry.p && <span className="dict-pinyin">{entry.p}</span>}
          {fallbackLabel && <span className="dict-fallback-key">{fallbackLabel}</span>}
          {entry.tradLabel && (
            <span className="dict-trad-tag" title={`Traditional character ${entry.tradLabel}`}>
              <span className="dict-trad-prefix">trad.</span>
              <span className="dict-trad-char cjk">{entry.tradLabel}</span>
            </span>
          )}
        </div>
      )}

      {entry.senses.length === 1 ? (
        <div className="dict-single">
          <GlossText gloss={entry.senses[0]} />
        </div>
      ) : (
        <ol className="dict-senses">
          {entry.senses.map((sense, sIdx) => (
            <li className="dict-sense-item" key={sIdx}>
              <span className="dict-sense-num">{sIdx + 1}</span>
              <span className="dict-sense-text">
                <GlossText gloss={sense} />
              </span>
            </li>
          ))}
        </ol>
      )}

      {entry.meta.length > 0 && (
        <div className="dict-meta">{entry.meta.join(' · ')}</div>
      )}
    </div>
  )
}

function DictionaryContent({
  data,
  resetKey,
  hidePinyin = false,
}: {
  data: NormalizedDictionary
  resetKey: string
  hidePinyin?: boolean
}) {
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    setExpanded(false)
  }, [resetKey])

  const collapseSecondary = data.secondary.length > 2 && !expanded
  const shownEntries = collapseSecondary
    ? data.primary
    : [...data.primary, ...data.secondary]

  const secondaryPreview = Array.from(
    new Set(
      data.secondary
        .map((e) => (hidePinyin ? e.tradLabel : e.tradLabel ? `${e.p} ${e.tradLabel}` : e.p))
        .filter(Boolean),
    ),
  ).slice(0, 4)

  const hasFooter = data.secondary.length > 2 || data.hasSurname

  return (
    <div className="dict-list">
      {shownEntries.map((entry, idx) => (
        <DictionaryEntryBlock
          key={`${entry.rawP}-${entry.tradLabel ?? ''}-${idx}`}
          entry={entry}
          index={idx}
          totalEntries={shownEntries.length}
          hidePinyin={hidePinyin}
        />
      ))}

      {hasFooter && (
        <div className="dict-footer">
          {data.secondary.length > 2 && (
            <button
              type="button"
              className="dict-expand-btn"
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? (
                'Show fewer'
              ) : (
                <>
                  <span>+{data.secondary.length} more</span>
                  {secondaryPreview.length > 0 && (
                    <span className="dict-expand-preview cjk">
                      ({secondaryPreview.join(', ')}
                      {data.secondary.length > secondaryPreview.length ? '…' : ''})
                    </span>
                  )}
                </>
              )}
            </button>
          )}

          {data.hasSurname && (
            <div className="dict-surname-note">
              {hidePinyin || data.surnames.length === 0 ? (
                'Also used as a surname'
              ) : (
                <>
                  <span className="dict-surname-label">Surname</span>
                  <span className="dict-inline-sep" aria-hidden="true">
                    ·
                  </span>
                  <span>{data.surnames.join(', ')}</span>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function MarginRow({
  label,
  gutterExtra,
  alignCenter = false,
  children,
}: {
  label: string
  gutterExtra?: React.ReactNode
  alignCenter?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="margin-rail-row">
      <div className={`margin-rail-gutter ${alignCenter ? 'is-centered' : ''}`}>
        <span className="margin-rail-label">{label}</span>
        {gutterExtra}
      </div>
      <div className="margin-rail-content">{children}</div>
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
  variant = 'stack',
  allowTraditional = true,
  editableNote = false,
  onSaveNote,
  onAddUserDefinition,
  onRemoveUserDefinition,
  onToggleExamplePinyin,
  onInspectChar,
  onInspectVocabId,
}: ItemInfoPanelProps) {
  const [localShowPinyin, setLocalShowPinyin] = useState(settings.showExamplePinyin)
  useEffect(() => {
    setLocalShowPinyin(settings.showExamplePinyin)
  }, [settings.showExamplePinyin])

  const showExamplePinyin = onToggleExamplePinyin ? settings.showExamplePinyin : localShowPinyin
  const handleToggleExamplePinyin = () => {
    if (onToggleExamplePinyin) onToggleExamplePinyin()
    else setLocalShowPinyin((v) => !v)
  }

  const userDefinitions = parseUserDefinitions(note?.customSynonyms)
  const isMarginRail = variant === 'margin-rail'
  const effectiveShowTraditional = Boolean(settings.showTraditional && allowTraditional)
  const showDictionary = Boolean(
    settings.showDictionary &&
      (section === 'all' || section === 'meaning' || section === 'quiz-meaning'),
  )
  const hideDictPinyin = section === 'quiz-meaning'

  // ==================== HANZI ====================
  if (item.kind === 'hanzi') {
    const h = item.data
    const showComponents = section === 'all' || section === 'components'
    const showMeaning = section === 'all' || section === 'meaning' || section === 'quiz-meaning'
    const showReading = section === 'all' || section === 'reading' || section === 'quiz-reading'
    const showVocab = section === 'vocab' || section === 'additional'
    const showSimilar = section === 'similar' || section === 'additional'
    const hanziTrad = h.traditional && h.traditional !== h.hanzi ? h.traditional : null
    const showTraditionalRow = Boolean(
      effectiveShowTraditional &&
        hanziTrad &&
        (section === 'all' ||
          section === 'meaning' ||
          section === 'quiz-meaning' ||
          section === 'quiz-reading'),
    )
    const dictData = showDictionary
      ? normalizeDictionaryEntries(
          h.hanzi,
          dictionary?.[h.hanzi],
          hideDictPinyin,
          effectiveShowTraditional,
          h.traditional,
          h.pinyin,
        )
      : null
    const hasDict = Boolean(
      dictData && (dictData.primary.length > 0 || dictData.secondary.length > 0 || dictData.hasSurname),
    )

    const meaningBody = (
      <div className="info-section-inner">
        <div className="info-primary-meaning">{h.meaning}</div>
        {section === 'meaning' && h.pronunciations.length > 1 && (
          <div className="detail-list">
            {h.pronunciations.map((pr) => (
              <div className="detail-row" key={pr.numbered} style={{ paddingInline: 0 }}>
                <span className="sense-pinyin" style={{ minWidth: 56 }}>
                  {pr.pinyin}
                </span>
                <span style={{ fontSize: '0.92rem' }}>{pr.definitions.join('; ')}</span>
              </div>
            ))}
          </div>
        )}
        {h.explanation && <div className="info-prose">{h.explanation}</div>}
        {onAddUserDefinition && onRemoveUserDefinition && (
          <UserDefinitionsRow
            item={item}
            definitions={userDefinitions}
            onAdd={onAddUserDefinition}
            onRemove={onRemoveUserDefinition}
          />
        )}
        <PersonalNoteBlock
          item={item}
          note={note}
          editable={editableNote}
          onSaveNote={onSaveNote}
        />
      </div>
    )

    const readingBody = (
      <div className="info-section-inner">
        <div className="reading-row">
          <div className="info-reading-display">{h.pinyin.join(' · ')}</div>
          <AudioButton text={h.hanzi} variant="pill" label="Listen" />
        </div>
        {(section === 'all' || section === 'reading') && h.pronunciations.length > 1 && (
          <div className="detail-list">
            {h.pronunciations.map((pr) => (
              <div className="detail-row" key={pr.numbered} style={{ paddingInline: 0 }}>
                <span className="sense-pinyin" style={{ minWidth: 56 }}>
                  {pr.pinyin}
                </span>
                <span style={{ fontSize: '0.92rem' }}>{pr.definitions.join('; ')}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    )

    const breakdownBody =
      h.decomposition.components.length > 0 ? (
        <div className="breakdown-eq">
          {h.decomposition.components.map((comp, idx) => (
            <Fragment key={`${comp.symbol}-${idx}`}>
              {idx > 0 && (
                <span className="breakdown-plus" aria-hidden="true">
                  +
                </span>
              )}
              <div className="breakdown-chip">
                <span className="breakdown-glyph cjk">{comp.symbol}</span>
                <div className="breakdown-meta">
                  <span className="breakdown-meaning">{comp.meaning}</span>
                  {comp.pinyin && <span className="breakdown-pinyin">{comp.pinyin}</span>}
                </div>
              </div>
            </Fragment>
          ))}
        </div>
      ) : null

    const traditionalBody = hanziTrad ? (
      <div className="trad-display cjk">{hanziTrad}</div>
    ) : null

    if (isMarginRail) {
      return (
        <div className="margin-rail">
          {showMeaning && <MarginRow label="Meaning">{meaningBody}</MarginRow>}
          {showReading && (
            <MarginRow label="Reading" alignCenter={h.pronunciations.length <= 1}>
              {readingBody}
            </MarginRow>
          )}
          {showComponents && breakdownBody && (
            <MarginRow label="Breakdown" alignCenter>
              {breakdownBody}
            </MarginRow>
          )}
          {showTraditionalRow && traditionalBody && (
            <MarginRow label="Traditional" alignCenter>
              {traditionalBody}
            </MarginRow>
          )}
          {hasDict && dictData && (
            <MarginRow label="CC-CEDICT">
              <DictionaryContent
                data={dictData}
                resetKey={item.key}
                hidePinyin={hideDictPinyin}
              />
            </MarginRow>
          )}
        </div>
      )
    }

    return (
      <div className="info-stack">
        {showMeaning && (
          <div className="info-section">
            {section === 'all' && <h4 className="info-section-title">Meaning</h4>}
            {meaningBody}
          </div>
        )}

        {showReading && (
          <div className="info-section">
            {section === 'all' && <h4 className="info-section-title">Reading</h4>}
            {readingBody}
          </div>
        )}

        {showComponents && breakdownBody && (
          <div className="info-section">
            {section === 'all' && <h4 className="info-section-title">Breakdown</h4>}
            {breakdownBody}
          </div>
        )}

        {showTraditionalRow && traditionalBody && (
          <div className="info-section">
            <h4 className="info-section-title">Traditional</h4>
            {traditionalBody}
          </div>
        )}

        {showVocab && h.exampleVocab.length > 0 && (
          <div className="info-section">
            {section === 'additional' && <h4 className="info-section-title">Used in Vocabulary</h4>}
            <div className="detail-list">
              {(section === 'additional' ? h.exampleVocab.slice(0, 5) : h.exampleVocab).map((ev) => {
                const canInspect = Boolean(onInspectVocabId && curriculum.vocabById.has(ev.id))
                if (canInspect) {
                  return (
                    <button
                      type="button"
                      className="detail-row-btn"
                      key={ev.id}
                      onClick={() => onInspectVocabId?.(ev.id)}
                    >
                      <span className="term-seal term-seal--vocab">{ev.term}</span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div>
                          <strong>{ev.pinyin}</strong>{' '}
                          <span style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                            {ev.meaning}
                          </span>
                        </div>
                      </div>
                      <IconChevronRight size={15} className="hsk-chevron" />
                    </button>
                  )
                }
                return (
                  <div className="detail-row" style={{ paddingInline: 0 }} key={ev.id}>
                    <span className="term-seal term-seal--vocab">{ev.term}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <strong>{ev.pinyin}</strong>{' '}
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                        {ev.meaning}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {showSimilar && h.similar.length > 0 && (
          <div className="info-section">
            {section === 'additional' && <h4 className="info-section-title">Similar Characters</h4>}
            <div className="detail-list">
              {h.similar.map((sim) => {
                const a = sim.differentiator.thisHas.join(' ')
                const b = sim.differentiator.otherHas.join(' ')
                return (
                  <button
                    type="button"
                    key={sim.hanzi}
                    className="detail-row-btn"
                    onClick={() => onInspectChar?.(sim.hanzi)}
                  >
                    <span className="glyph-tile">{sim.hanzi}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div>
                        <strong>{sim.pinyin}</strong>{' '}
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                          {sim.meaning}
                        </span>
                      </div>
                      {(a || b) && (
                        <div className="cjk" style={{ fontSize: '0.8rem', color: 'var(--text-faint)' }}>
                          {h.hanzi} has {a || '—'} · {sim.hanzi} has {b || '—'}
                        </div>
                      )}
                    </div>
                    <IconChevronRight size={15} className="hsk-chevron" />
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {hasDict && dictData && (
          <div className="info-section">
            <h4 className="info-section-title">CC-CEDICT</h4>
            <DictionaryContent
              data={dictData}
              resetKey={item.key}
              hidePinyin={hideDictPinyin}
            />
          </div>
        )}
      </div>
    )
  }

  // ==================== VOCABULARY ====================
  const v = item.data
  const showMeaning = section === 'all' || section === 'meaning' || section === 'quiz-meaning'
  const showReading = section === 'all' || section === 'reading' || section === 'quiz-reading'
  const showExamples = section === 'all' || section === 'examples'
  const showHanzi = section === 'hanzi'
  const senses = v.senses && v.senses.length > 1 ? v.senses : null
  const hasDistinctReadings = Boolean(senses && new Set(senses.map((s) => s.pinyin)).size > 1)
  const showSensePinyin = Boolean(hasDistinctReadings && section !== 'quiz-meaning')
  const traditionalForms =
    v.traditionalVariants &&
    v.traditionalVariants.length > 1 &&
    v.traditionalVariants.some((tv) => tv !== v.term)
      ? v.traditionalVariants
      : v.traditional && v.traditional !== v.term
        ? [v.traditional]
        : []
  const showTraditionalRow = Boolean(
    effectiveShowTraditional &&
      traditionalForms.length > 0 &&
      (section === 'all' ||
        section === 'meaning' ||
        section === 'quiz-meaning' ||
        section === 'quiz-reading'),
  )
  const maxExamples = senses
    ? Math.min(4, Math.max(section === 'all' ? 2 : 3, senses.length))
    : section === 'all'
      ? 2
      : 3
  const dictData = showDictionary
    ? normalizeDictionaryEntries(
        v.term,
        dictionary?.[v.term],
        hideDictPinyin,
        effectiveShowTraditional,
        v.traditional,
        v.pinyin,
      )
    : null
  const hasDict = Boolean(
    dictData && (dictData.primary.length > 0 || dictData.secondary.length > 0 || dictData.hasSurname),
  )

  const vocabMeaningBody = (
    <div className="info-section-inner">
      {senses ? (
        <div className="sense-list">
          {senses.map((sense, sIdx) => (
            <div
              className="sense-item"
              key={`${sense.pinyinNumbered}-${sense.pos.join(',')}-${sIdx}`}
            >
              <div className="sense-head">
                <span className="sense-idx mono">{sIdx + 1}.</span>
                {showSensePinyin && <span className="sense-pinyin">{sense.pinyin}</span>}
                {effectiveShowTraditional &&
                  v.traditionalVariants &&
                  v.traditionalVariants.length > 1 && (
                    <span className="sense-trad cjk">
                      {sense.traditional ?? v.traditional}
                    </span>
                  )}
                <span className="info-primary-meaning">{sense.definitions.join('; ')}</span>
                {sense.pos.map((p) => (
                  <span className="pos-pill" key={p}>
                    {p}
                  </span>
                ))}
              </div>
              {sense.explanation && (
                <div className="info-prose sense-note">{sense.explanation}</div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="sense-head">
          <span className="info-primary-meaning">{v.definitions.join('; ')}</span>
          {v.pos.map((p) => (
            <span className="pos-pill" key={p}>
              {p}
            </span>
          ))}
        </div>
      )}

      {!senses && v.explanation && <div className="info-prose">{v.explanation}</div>}

      {(v.classifiers.length > 0 || (v.variants && v.variants.length > 0)) && (
        <div className="info-prose" style={{ fontSize: '0.84rem' }}>
          {[
            v.classifiers.length > 0 ? `Measure words: ${v.classifiers.join(', ')}` : '',
            v.variants && v.variants.length > 0 ? `Variants: ${v.variants.join(', ')}` : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </div>
      )}

      {onAddUserDefinition && onRemoveUserDefinition && (
        <UserDefinitionsRow
          item={item}
          definitions={userDefinitions}
          onAdd={onAddUserDefinition}
          onRemove={onRemoveUserDefinition}
        />
      )}

      <PersonalNoteBlock
        item={item}
        note={note}
        editable={editableNote}
        onSaveNote={onSaveNote}
      />
    </div>
  )

  const vocabReadingBody = (
    <div className="info-section-inner">
      <div className="reading-row">
        <div className="info-reading-display">{v.pinyin.join(' · ')}</div>
        <AudioButton text={v.term} variant="pill" label="Listen" />
      </div>
      {section === 'reading' && senses && hasDistinctReadings && (
        <div className="detail-list">
          {senses.map((sense, sIdx) => (
            <div
              className="detail-row"
              style={{ paddingInline: 0 }}
              key={`${sense.pinyinNumbered}-${sense.pos.join(',')}-${sIdx}`}
            >
              <span className="sense-pinyin" style={{ minWidth: 56 }}>
                {sense.pinyin}
              </span>
              <span style={{ fontSize: '0.92rem' }}>{sense.definitions.join('; ')}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )

  const pinyinToggleBtn = (
    <button
      type="button"
      className={`pinyin-pill-toggle ${showExamplePinyin ? 'is-on' : ''}`}
      aria-pressed={showExamplePinyin}
      onClick={handleToggleExamplePinyin}
    >
      {showExamplePinyin ? <IconEye size={13} /> : <IconEyeOff size={13} />}
      <span>Pinyin</span>
    </button>
  )

  const examplesListBody = (
    <div className="examples-list">
      {v.examples.slice(0, maxExamples).map((ex, i) => (
        <div className="example-row" key={i}>
          <div className="example-zh-line">
            <div style={{ minWidth: 0 }}>
              <div className="example-zh">{renderHighlightedSentence(ex.zh, v.term)}</div>
              {showExamplePinyin && <div className="example-py">{ex.pinyin}</div>}
              <div className="example-en">{ex.en}</div>
            </div>
            <AudioButton text={ex.zh} title="Listen to example sentence" rate={0.95} />
          </div>
        </div>
      ))}
    </div>
  )

  const vocabTraditionalBody =
    traditionalForms.length > 0 ? (
      <div className="trad-display cjk">
        {traditionalForms.map((tf, i) => (
          <Fragment key={tf}>
            {i > 0 && (
              <span className="trad-display-sep" aria-hidden="true">
                /
              </span>
            )}
            <span>{tf}</span>
          </Fragment>
        ))}
      </div>
    ) : null

  if (isMarginRail) {
    return (
      <div className="margin-rail">
        {showMeaning && <MarginRow label="Meaning">{vocabMeaningBody}</MarginRow>}
        {showReading && (
          <MarginRow label="Reading" alignCenter>
            {vocabReadingBody}
          </MarginRow>
        )}
        {showExamples && v.examples.length > 0 && (
          <MarginRow label="Examples" gutterExtra={pinyinToggleBtn}>
            {examplesListBody}
          </MarginRow>
        )}
        {showTraditionalRow && vocabTraditionalBody && (
          <MarginRow label="Traditional" alignCenter>
            {vocabTraditionalBody}
          </MarginRow>
        )}
        {hasDict && dictData && (
          <MarginRow label="CC-CEDICT">
            <DictionaryContent
              data={dictData}
              resetKey={item.key}
              hidePinyin={hideDictPinyin}
            />
          </MarginRow>
        )}
      </div>
    )
  }

  return (
    <div className="info-stack">
      {showMeaning && (
        <div className="info-section">
          {section === 'all' && <h4 className="info-section-title">Meaning</h4>}
          {vocabMeaningBody}
        </div>
      )}

      {showReading && (
        <div className="info-section">
          {section === 'all' && <h4 className="info-section-title">Reading</h4>}
          {vocabReadingBody}
        </div>
      )}

      {showExamples && v.examples.length > 0 && (
        <div className="info-section">
          <div className="examples-head">
            {section === 'all' ? <h4 className="info-section-title">Examples</h4> : <span />}
            {pinyinToggleBtn}
          </div>
          {examplesListBody}
        </div>
      )}

      {showTraditionalRow && vocabTraditionalBody && (
        <div className="info-section">
          <h4 className="info-section-title">Traditional</h4>
          {vocabTraditionalBody}
        </div>
      )}

      {showHanzi && v.hanzi.length > 0 && (
        <div className="info-section">
          <div className="detail-list">
            {v.hanzi.map((ch, idx) => {
              const hz = curriculum.hanziByChar.get(ch)
              return (
                <button
                  type="button"
                  key={`${ch}-${idx}`}
                  className="detail-row-btn"
                  onClick={() => onInspectChar?.(ch)}
                >
                  <span className="glyph-tile glyph-tile--hanzi">{ch}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong>{hz?.pinyin[0] ?? ''}</strong>{' '}
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                      {hz?.meaning ?? ''}
                    </span>
                  </div>
                  <IconChevronRight size={15} className="hsk-chevron" />
                </button>
              )
            })}
          </div>
        </div>
      )}

      {hasDict && dictData && (
        <div className="info-section">
          <h4 className="info-section-title">CC-CEDICT</h4>
          <DictionaryContent
            data={dictData}
            resetKey={item.key}
            hidePinyin={hideDictPinyin}
          />
        </div>
      )}
    </div>
  )
}
