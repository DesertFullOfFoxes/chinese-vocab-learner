'use client'

import { useMemo, useState } from 'react'
import {
  getItemDisplayTerm,
  getItemPrimaryMeaning,
  getItemPrimaryPinyin,
  HSK_LEVELS,
  type CurriculumData,
} from '@/lib/curriculum'
import type { FsrsRecord, StudyItem, StudyNoteRecord } from '@/lib/types'
import { parseUserDefinitions } from '@/lib/userDefinitions'
import type { BrowseStatusFilter } from './Dashboard'
import {
  IconArchive,
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconSearch,
  IconSpark,
  IconX,
} from './Icons'

interface BrowseViewProps {
  mode: 'browse' | 'picker'
  curriculum: CurriculumData
  srsMap: Record<string, FsrsRecord>
  notesMap: Record<string, StudyNoteRecord>
  initialHsk?: string
  initialStatus?: BrowseStatusFilter
  onSelectItem: (item: StudyItem) => void
  onStartCustomLesson: (items: StudyItem[]) => void
  onBack?: () => void
}

const PAGE_SIZE = 80

const STATUS_OPTIONS: { id: BrowseStatusFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unlearned', label: 'Unlearned' },
  { id: 'active', label: 'In review' },
  { id: 'burned', label: 'Burned' },
  { id: 'retired', label: 'Retired' },
  { id: 'learned', label: 'Learned' },
]

export function BrowseView({
  mode,
  curriculum,
  srsMap,
  notesMap,
  initialHsk = 'all',
  initialStatus = 'all',
  onSelectItem,
  onStartCustomLesson,
  onBack,
}: BrowseViewProps) {
  const isPicker = mode === 'picker'
  const [hsk, setHsk] = useState(initialHsk)
  const [kind, setKind] = useState<'all' | 'hanzi' | 'vocab'>('all')
  const [status, setStatus] = useState<BrowseStatusFilter>(initialStatus)
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [selectedKeys, setSelectedKeys] = useState<string[]>([])

  const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return curriculum.queue.filter((item) => {
      if (hsk !== 'all' && item.hskLevel !== hsk) return false
      if (kind !== 'all' && item.kind !== kind) return false
      const rec = srsMap[item.key]
      const isLearned = Boolean(rec)
      if (isPicker && isLearned) return false
      if (!isPicker) {
        if (status === 'unlearned' && isLearned) return false
        if (status === 'learned' && !isLearned) return false
        if (status === 'active' && (!rec || rec.burned || rec.retired)) return false
        if (status === 'burned' && !rec?.burned) return false
        if (status === 'retired' && (!rec?.retired || rec.burned)) return false
      }
      if (!q) return true

      if (getItemDisplayTerm(item).includes(q)) return true
      if (item.data.traditional.includes(q)) return true
      if (item.data.traditionalVariants?.some((tv) => tv.includes(q))) return true
      if (item.data.pinyin.some((p) => p.toLowerCase().includes(q))) return true
      if (item.data.pinyinNumbered.some((p) => p.toLowerCase().includes(q))) return true
      if (getItemPrimaryMeaning(item).toLowerCase().includes(q)) return true
      if (
        item.kind === 'vocab' &&
        item.data.definitions.some((d) => d.toLowerCase().includes(q))
      ) {
        return true
      }
      const note = notesMap[item.key]
      if (note?.customSynonyms?.toLowerCase().includes(q)) return true
      return false
    })
  }, [curriculum.queue, hsk, kind, status, query, srsMap, notesMap, isPicker])

  const customBatch = useMemo(() => {
    if (!isPicker) return { items: [] as StudyItem[], prereqCount: 0 }
    const result: StudyItem[] = []
    const added = new Set<string>()

    const addItem = (item: StudyItem) => {
      if (added.has(item.key)) return
      if (srsMap[item.key]) return
      added.add(item.key)
      result.push(item)
    }

    for (const key of selectedKeys) {
      const item = curriculum.itemsByKey.get(key)
      if (!item) continue
      if (item.kind === 'vocab') {
        for (const ch of item.data.hanzi) {
          const hzItem = curriculum.itemsByKey.get(`hanzi:${ch}`)
          if (hzItem) addItem(hzItem)
        }
      }
      addItem(item)
    }

    const prereqCount = result.filter((i) => !selectedSet.has(i.key)).length
    return { items: result, prereqCount }
  }, [isPicker, selectedKeys, selectedSet, curriculum.itemsByKey, srsMap])

  const toggleSelect = (key: string) => {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    )
  }

  const hasFilters =
    hsk !== 'all' || kind !== 'all' || (!isPicker && status !== 'all') || query.trim() !== ''

  const clearFilters = () => {
    setHsk('all')
    setKind('all')
    setStatus('all')
    setQuery('')
    setPage(0)
  }

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages - 1)
  const slice = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE)

  return (
    <div style={{ paddingBottom: customBatch.items.length > 0 ? 84 : 0 }}>
      <header className="page-header">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
          <h1 className="page-title">{isPicker ? 'Pick Words' : 'Lexicon'}</h1>
          <span className="page-date">
            {isPicker
              ? 'Missing Hanzi added automatically'
              : `${filtered.length.toLocaleString()}`}
          </span>
        </div>
        {isPicker && onBack && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
            <IconArrowLeft size={14} />
            <span>Today</span>
          </button>
        )}
      </header>

      <div className="lexicon-controls">
        <div className="search-input-wrap">
          <span className="search-input-icon">
            <IconSearch size={16} />
          </span>
          <input
            type="search"
            className="search-input"
            placeholder="Search hanzi, pinyin, or meaning..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setPage(0)
            }}
          />
          {query && (
            <button
              type="button"
              className="icon-btn search-clear-btn"
              aria-label="Clear search"
              onClick={() => {
                setQuery('')
                setPage(0)
              }}
            >
              <IconX size={15} />
            </button>
          )}
        </div>

        <div className="filter-strip">
          <div className="filter-groups">
            <div className="segmented" role="group" aria-label="Entry type">
              {(
                [
                  ['all', 'All types'],
                  ['hanzi', 'Hanzi'],
                  ['vocab', 'Vocab'],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  type="button"
                  key={val}
                  className={`segmented-btn ${kind === val ? 'active' : ''}`}
                  onClick={() => {
                    setKind(val)
                    setPage(0)
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="filter-pill-row" role="group" aria-label="HSK level">
              <button
                type="button"
                className={`filter-pill ${hsk === 'all' ? 'active' : ''}`}
                onClick={() => {
                  setHsk('all')
                  setPage(0)
                }}
              >
                All HSK
              </button>
              {HSK_LEVELS.map((l) => (
                <button
                  type="button"
                  key={l}
                  className={`filter-pill ${hsk === l ? 'active' : ''}`}
                  onClick={() => {
                    setHsk(l)
                    setPage(0)
                  }}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          {hasFilters && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
              Reset filters
            </button>
          )}
        </div>

        {!isPicker && (
          <div className="filter-pill-row" role="group" aria-label="Learning status">
            {STATUS_OPTIONS.map((opt) => (
              <button
                type="button"
                key={opt.id}
                className={`filter-pill ${status === opt.id ? 'active' : ''}`}
                onClick={() => {
                  setStatus(opt.id)
                  setPage(0)
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="lexicon-table">
        {slice.map((item) => {
          const rec = srsMap[item.key]
          const checked = isPicker && selectedSet.has(item.key)
          const customDefs = parseUserDefinitions(notesMap[item.key]?.customSynonyms)

          return (
            <button
              type="button"
              key={item.key}
              className={`lexicon-row ${isPicker ? 'lexicon-row--picker' : 'lexicon-row--browse'} ${
                checked ? 'is-selected' : ''
              }`}
              onClick={() => (isPicker ? toggleSelect(item.key) : onSelectItem(item))}
            >
              {isPicker && (
                <span className="lexicon-cell-check" aria-hidden="true">
                  <span className={`custom-check ${checked ? 'is-checked' : ''}`}>
                    {checked && <IconCheck size={12} strokeWidth={2.5} />}
                  </span>
                </span>
              )}

              <span className="lexicon-idx">{item.queueIndex + 1}</span>

              <span className="lexicon-cell-term">
                <span className={`term-seal term-seal--${item.kind}`}>
                  {getItemDisplayTerm(item)}
                </span>
              </span>

              <span className="lexicon-pinyin lexicon-cell-pinyin">
                {getItemPrimaryPinyin(item)}
              </span>

              <span className="lexicon-meaning lexicon-cell-meaning">
                {getItemPrimaryMeaning(item)}
                {customDefs.length > 0 && (
                  <span className="lexicon-user-defs"> · {customDefs.join('; ')}</span>
                )}
              </span>

              {!isPicker && (
                <span className="lexicon-cell-status">
                  {rec?.burned ? (
                    <span
                      className="status-icon-dot status-icon-dot--burned"
                      title="Burned"
                      aria-label="Burned"
                    >
                      <IconSpark size={12} />
                    </span>
                  ) : rec?.retired ? (
                    <span
                      className="status-icon-dot status-icon-dot--retired"
                      title="Retired"
                      aria-label="Retired"
                    >
                      <IconArchive size={12} />
                    </span>
                  ) : rec ? (
                    <span
                      className="status-icon-dot status-icon-dot--active"
                      title="In review"
                      aria-label="In review"
                    >
                      <IconCheck size={12} strokeWidth={2.4} />
                    </span>
                  ) : null}
                </span>
              )}

              <span className="lexicon-level lexicon-cell-level">HSK {item.hskLevel}</span>
            </button>
          )
        })}

        {slice.length === 0 && (
          <div className="empty-state">
            <h3 className="empty-state-title">No matching entries</h3>
            <p className="empty-state-desc">
              Try a broader HSK band, switch between Hanzi and Vocab, or search by numbered Pinyin
              (like <span className="mono">xue2xi2</span>).
            </p>
            {hasFilters && (
              <button type="button" className="btn btn-sm" onClick={clearFilters}>
                Clear all filters
              </button>
            )}
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div className="pagination-bar">
          <button
            type="button"
            className="btn btn-sm"
            disabled={safePage === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
          >
            <IconChevronLeft size={14} />
            <span>Previous</span>
          </button>
          <span className="tabular">
            Page {safePage + 1} of {totalPages} · {filtered.length.toLocaleString()} items
          </span>
          <button
            type="button"
            className="btn btn-sm"
            disabled={safePage >= totalPages - 1}
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
          >
            <span>Next</span>
            <IconChevronRight size={14} />
          </button>
        </div>
      )}

      {isPicker && customBatch.items.length > 0 && (
        <div className="picker-dock">
          <div className="picker-dock-inner">
            <div style={{ fontSize: '0.92rem' }}>
              <strong>{selectedKeys.length}</strong> selected
              {customBatch.prereqCount > 0 && (
                <span style={{ color: 'var(--text-muted)' }}>
                  {' '}
                  + {customBatch.prereqCount} required Hanzi
                </span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setSelectedKeys([])}
              >
                Clear
              </button>
              <button
                type="button"
                className="btn btn-hanzi btn-sm"
                onClick={() => onStartCustomLesson(customBatch.items)}
              >
                <span>Learn {customBatch.items.length}</span>
                <IconArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
