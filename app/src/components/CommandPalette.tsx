'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  getItemDisplayTerm,
  getItemPrimaryMeaning,
  getItemPrimaryPinyin,
  type CurriculumData,
} from '@/lib/curriculum'
import type { StudyItem, StudyNoteRecord } from '@/lib/types'
import { IconSearch, IconX } from './Icons'

interface CommandPaletteProps {
  curriculum: CurriculumData
  notesMap: Record<string, StudyNoteRecord>
  onSelectItem: (item: StudyItem) => void
  onClose: () => void
}

export function CommandPalette({
  curriculum,
  notesMap,
  onSelectItem,
  onClose,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return curriculum.queue.slice(0, 12)
    const exact: StudyItem[] = []
    const partial: StudyItem[] = []

    for (const item of curriculum.queue) {
      const term = getItemDisplayTerm(item)
      if (term === q || item.data.traditional === q) {
        exact.push(item)
        continue
      }
      if (
        term.includes(q) ||
        item.data.traditional.includes(q) ||
        item.data.pinyin.some((p) => p.toLowerCase().includes(q)) ||
        item.data.pinyinNumbered.some((p) => p.toLowerCase().includes(q)) ||
        getItemPrimaryMeaning(item).toLowerCase().includes(q) ||
        (item.kind === 'vocab' &&
          item.data.definitions.some((d) => d.toLowerCase().includes(q))) ||
        notesMap[item.key]?.customSynonyms?.toLowerCase().includes(q)
      ) {
        partial.push(item)
      }
      if (exact.length + partial.length >= 24) break
    }
    return [...exact, ...partial].slice(0, 16)
  }, [curriculum.queue, notesMap, query])

  useEffect(() => {
    setActiveIdx(0)
  }, [query])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActiveIdx((i) => Math.min(Math.max(0, results.length - 1), i + 1))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActiveIdx((i) => Math.max(0, i - 1))
      } else if (e.key === 'Enter' && results[activeIdx]) {
        e.preventDefault()
        onSelectItem(results[activeIdx])
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [results, activeIdx, onSelectItem, onClose])

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div
        className="palette-box"
        role="dialog"
        aria-modal="true"
        aria-label="Quick lexicon lookup"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="palette-search-row">
          <IconSearch size={17} />
          <input
            ref={inputRef}
            type="text"
            className="palette-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to any Hanzi, Vocab, Pinyin, or English meaning..."
            autoComplete="off"
            spellCheck={false}
          />
          <button type="button" className="icon-btn" aria-label="Close lookup" onClick={onClose}>
            <IconX size={16} />
          </button>
        </div>

        <div className="palette-results">
          {results.map((item, idx) => (
            <button
              type="button"
              key={item.key}
              className={`palette-item ${idx === activeIdx ? 'is-active' : ''}`}
              onMouseEnter={() => setActiveIdx(idx)}
              onClick={() => {
                onSelectItem(item)
                onClose()
              }}
            >
              <span>
                <span className={`term-seal term-seal--${item.kind}`}>
                  {getItemDisplayTerm(item)}
                </span>
              </span>
              <span className="lexicon-pinyin">{getItemPrimaryPinyin(item)}</span>
              <span className="lexicon-meaning palette-item-meaning">
                {getItemPrimaryMeaning(item)}
              </span>
              <span className="lexicon-level">HSK {item.hskLevel}</span>
            </button>
          ))}
          {results.length === 0 && (
            <div className="empty-state" style={{ padding: '28px 20px' }}>
              <p className="empty-state-desc">No Hanzi or vocabulary matched &ldquo;{query}&rdquo;.</p>
            </div>
          )}
        </div>

        <div className="palette-footer">
          <span>↑↓ navigate · Enter open dossier</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  )
}
