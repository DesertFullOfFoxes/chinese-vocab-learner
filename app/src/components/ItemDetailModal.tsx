'use client'

import { useEffect, useState } from 'react'
import {
  getItemDisplayTerm,
  getItemTraditional,
  type CurriculumData,
} from '@/lib/curriculum'
import { formatIntervalDays, formatNextDueDay } from '@/lib/fsrs'
import type { DictionaryMap, FsrsRecord, StudyItem, StudyNoteRecord, UserSettings } from '@/lib/types'
import { AudioButton } from './AudioButton'
import { ItemInfoPanel, type InfoSection } from './ItemInfoPanel'

interface ItemDetailModalProps {
  item: StudyItem
  curriculum: CurriculumData
  dictionary?: DictionaryMap | null
  settings: UserSettings
  record?: FsrsRecord
  note?: StudyNoteRecord
  onLearn: () => void
  onToggleRetire: (retired: boolean) => void
  onUnburn: () => void
  onSaveNote: (item: StudyItem, customSynonyms: string, mnemonic: string) => void
  onAddUserDefinition: (item: StudyItem, rawInput: string) => void
  onRemoveUserDefinition: (item: StudyItem, definition: string) => void
  onToggleExamplePinyin?: () => void
  onInspectChar: (hanziChar: string) => void
  onClose: () => void
}

export function ItemDetailModal({
  item,
  curriculum,
  dictionary,
  settings,
  record,
  note,
  onLearn,
  onToggleRetire,
  onUnburn,
  onSaveNote,
  onAddUserDefinition,
  onRemoveUserDefinition,
  onToggleExamplePinyin,
  onInspectChar,
  onClose,
}: ItemDetailModalProps) {
  const tabs: { id: InfoSection; label: string }[] =
    item.kind === 'hanzi'
      ? [
          { id: 'meaning', label: 'Meaning' },
          { id: 'components', label: 'Components' },
          ...(item.data.exampleVocab.length > 0
            ? [{ id: 'vocab' as InfoSection, label: `Vocab (${item.data.exampleVocab.length})` }]
            : []),
          ...(item.data.similar.length > 0
            ? [{ id: 'similar' as InfoSection, label: `Similar (${item.data.similar.length})` }]
            : []),
        ]
      : [
          { id: 'meaning', label: 'Meaning' },
          { id: 'examples', label: `Examples (${item.data.examples.length})` },
          ...(item.data.hanzi.length > 0 ? [{ id: 'hanzi' as InfoSection, label: 'Hanzi' }] : []),
        ]

  const [activeTab, setActiveTab] = useState<InfoSection>('meaning')

  useEffect(() => {
    setActiveTab('meaning')
  }, [item.key])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return
      }
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const headerPinyin = item.data.pinyin.join(' · ')
  const tradDisplay = getItemTraditional(item)
  const isLearned = Boolean(record)

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <span className={`modal-term-tile ${item.kind}`}>{getItemDisplayTerm(item)}</span>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontWeight: 'var(--fw-ui-strong)', fontSize: '1rem' }}>
                  {headerPinyin}
                </span>
                <AudioButton text={getItemDisplayTerm(item)} />
              </div>
              <div className="info-sub-text" style={{ fontSize: '0.78rem' }}>
                {item.kind === 'hanzi' ? 'Hanzi' : 'Vocab'} · HSK {item.hskLevel}
                {settings.showTraditional &&
                  tradDisplay !== getItemDisplayTerm(item) &&
                  ` · ${tradDisplay}`}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
            {!isLearned ? (
              <>
                <button type="button" className="btn btn-dark btn-sm" onClick={onLearn}>
                  Learn
                </button>
                <button
                  type="button"
                  className="btn-link"
                  title="Mark as already known (skip learning & reviews)"
                  onClick={() => onToggleRetire(true)}
                >
                  Retire
                </button>
              </>
            ) : record?.burned ? (
              <button
                type="button"
                className="btn-link"
                title="Resurrect this burned item back into active reviews"
                onClick={onUnburn}
              >
                Unburn
              </button>
            ) : (
              <button
                type="button"
                className="btn-link"
                title={
                  record?.retired
                    ? 'Resume reviewing this item'
                    : 'Mark as already known (stop reviewing)'
                }
                onClick={() => onToggleRetire(!record?.retired)}
              >
                {record?.retired ? 'Resume' : 'Retire'}
              </button>
            )}
            <button type="button" className="btn-link" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        {record && (
          <div className="fsrs-meta-strip">
            {record.burned ? (
              <>
                <span className="status-burned">
                  ★ Burned
                  {record.burnedAt
                    ? ` · ${new Date(record.burnedAt).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}`
                    : ''}
                </span>
                <span>Stability: {formatIntervalDays(Math.round(record.stability))}</span>
                <span>Reps: {record.reps}</span>
              </>
            ) : record.retired ? (
              <span>Retired (marked known)</span>
            ) : (
              <>
                <span>Next review: {formatNextDueDay(record.dueDay)}</span>
                <span>Stability: {formatIntervalDays(Math.round(record.stability))}</span>
                <span>Reps: {record.reps}</span>
              </>
            )}
          </div>
        )}

        <div className="modal-tabs">
          {tabs.map((t) => (
            <button
              type="button"
              key={t.id}
              className={`tab-btn ${activeTab === t.id ? 'active' : ''}`}
              onClick={() => setActiveTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="modal-body">
          <ItemInfoPanel
            item={item}
            curriculum={curriculum}
            dictionary={dictionary}
            settings={settings}
            note={note}
            section={activeTab}
            compact
            editableNote
            onSaveNote={onSaveNote}
            onAddUserDefinition={onAddUserDefinition}
            onRemoveUserDefinition={onRemoveUserDefinition}
            onToggleExamplePinyin={onToggleExamplePinyin}
            onInspectChar={onInspectChar}
          />
        </div>
      </div>
    </div>
  )
}
