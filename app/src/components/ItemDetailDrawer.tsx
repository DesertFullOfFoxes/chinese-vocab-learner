'use client'

import { useEffect, useState } from 'react'
import {
  getItemDisplayTerm,
  getItemTraditional,
  type CurriculumData,
} from '@/lib/curriculum'
import { formatIntervalDays, formatNextDueDay } from '@/lib/fsrs'
import type {
  DictionaryMap,
  FsrsRecord,
  StudyItem,
  StudyNoteRecord,
  UserSettings,
} from '@/lib/types'
import { AudioButton } from './AudioButton'
import { IconArchive, IconArrowLeft, IconRotateCcw, IconSpark, IconX } from './Icons'
import { ItemInfoPanel, type InfoSection } from './ItemInfoPanel'
import { TianzigeSpecimen } from './TianzigeSpecimen'

interface ItemDetailDrawerProps {
  item: StudyItem
  previousItem?: StudyItem | null
  curriculum: CurriculumData
  dictionary?: DictionaryMap | null
  settings: UserSettings
  record?: FsrsRecord
  note?: StudyNoteRecord
  onBackHistory?: () => void
  onLearn: () => void
  onToggleRetire: (retired: boolean) => void
  onUnburn: () => void
  onSaveNote: (item: StudyItem, customSynonyms: string, mnemonic: string) => void
  onAddUserDefinition: (item: StudyItem, rawInput: string) => void
  onRemoveUserDefinition: (item: StudyItem, definition: string) => void
  onToggleExamplePinyin?: () => void
  onInspectChar: (hanziChar: string) => void
  onInspectVocabId: (vocabId: string) => void
  onClose: () => void
}

export function ItemDetailDrawer({
  item,
  previousItem,
  curriculum,
  dictionary,
  settings,
  record,
  note,
  onBackHistory,
  onLearn,
  onToggleRetire,
  onUnburn,
  onSaveNote,
  onAddUserDefinition,
  onRemoveUserDefinition,
  onToggleExamplePinyin,
  onInspectChar,
  onInspectVocabId,
  onClose,
}: ItemDetailDrawerProps) {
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
          ...(item.data.examples.length > 0
            ? [{ id: 'examples' as InfoSection, label: `Examples (${item.data.examples.length})` }]
            : []),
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
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const term = getItemDisplayTerm(item)
  const headerPinyin = item.data.pinyin.join(' · ')
  const tradDisplay = getItemTraditional(item)
  const isLearned = Boolean(record)

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        className="drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-label={`${term} character dossier`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-top-nav">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {previousItem && onBackHistory ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={onBackHistory}>
                <IconArrowLeft size={14} />
                <span className="cjk">{getItemDisplayTerm(previousItem)}</span>
              </button>
            ) : (
              <span className="section-meta mono">#{item.queueIndex + 1}</span>
            )}
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close dossier"
            onClick={onClose}
          >
            <IconX size={17} />
          </button>
        </div>

        <div className="drawer-header">
          <div className="drawer-identity">
            <TianzigeSpecimen term={term} kind={item.kind} size="drawer" />
            <div style={{ minWidth: 0 }}>
              <div className="drawer-pinyin-row">
                <span className="drawer-pinyin">{headerPinyin}</span>
                <AudioButton text={term} />
              </div>
              <div className="drawer-meta">
                {item.kind === 'hanzi' ? 'Hanzi' : 'Vocab'} · HSK {item.hskLevel}
                {settings.showTraditional && tradDisplay !== term ? ` · ${tradDisplay}` : ''}
              </div>
            </div>
          </div>

          <div className="drawer-actions">
            {!isLearned ? (
              <>
                <button
                  type="button"
                  className={`btn btn-sm ${item.kind === 'hanzi' ? 'btn-hanzi' : 'btn-vocab'}`}
                  onClick={onLearn}
                >
                  Learn
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  title="Mark as already known (skip learning & reviews)"
                  onClick={() => onToggleRetire(true)}
                >
                  <IconArchive size={14} />
                  <span>Retire</span>
                </button>
              </>
            ) : record?.burned ? (
              <button
                type="button"
                className="btn btn-sm"
                title="Resurrect this burned item back into active reviews"
                onClick={onUnburn}
              >
                <IconRotateCcw size={14} />
                <span>Unburn</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm"
                title={
                  record?.retired
                    ? 'Resume reviewing this item'
                    : 'Mark as already known (stop reviewing)'
                }
                onClick={() => onToggleRetire(!record?.retired)}
              >
                <IconArchive size={14} />
                <span>{record?.retired ? 'Resume' : 'Retire'}</span>
              </button>
            )}
          </div>
        </div>

        {record && (
          <div className="fsrs-strip">
            {record.burned ? (
              <>
                <span className="fsrs-pill-burned">
                  <IconSpark size={14} />
                  <span>
                    Burned
                    {record.burnedAt
                      ? ` · ${new Date(record.burnedAt).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}`
                      : ''}
                  </span>
                </span>
                <span>
                  Stability <strong>{formatIntervalDays(Math.round(record.stability))}</strong>
                </span>
                <span>
                  Reps <strong>{record.reps}</strong>
                </span>
              </>
            ) : record.retired ? (
              <span>Retired</span>
            ) : (
              <>
                <span>
                  Due <strong>{formatNextDueDay(record.dueDay)}</strong>
                </span>
                <span>
                  Stability <strong>{formatIntervalDays(Math.round(record.stability))}</strong>
                </span>
                <span>
                  <strong>{record.reps}</strong> reps
                </span>
                {record.lapses > 0 && (
                  <span>
                    <strong>{record.lapses}</strong> lapses
                  </span>
                )}
              </>
            )}
          </div>
        )}

        <div className="tab-strip" role="tablist" aria-label="Dossier sections">
          {tabs.map((t) => (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              key={t.id}
              className={`tab-btn ${activeTab === t.id ? 'active' : ''}`}
              onClick={() => setActiveTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="drawer-body">
          <ItemInfoPanel
            item={item}
            curriculum={curriculum}
            dictionary={dictionary}
            settings={settings}
            note={note}
            section={activeTab}
            editableNote
            onSaveNote={onSaveNote}
            onAddUserDefinition={onAddUserDefinition}
            onRemoveUserDefinition={onRemoveUserDefinition}
            onToggleExamplePinyin={onToggleExamplePinyin}
            onInspectChar={onInspectChar}
            onInspectVocabId={onInspectVocabId}
          />
        </div>
      </aside>
    </div>
  )
}
