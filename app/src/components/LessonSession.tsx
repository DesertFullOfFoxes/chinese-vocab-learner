'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  getItemDisplayTerm,
  getItemPrimaryMeaning,
  getItemTraditional,
  type CurriculumData,
} from '@/lib/curriculum'
import type { StudyItem, StudyNoteRecord, UserSettings } from '@/lib/types'
import { AudioButton } from './AudioButton'
import { ItemInfoPanel, type InfoSection } from './ItemInfoPanel'
import { QuizEngine } from './QuizEngine'

interface LessonSessionProps {
  batch: StudyItem[]
  curriculum: CurriculumData
  settings: UserSettings
  notesMap: Record<string, StudyNoteRecord>
  onGraduateItem: (item: StudyItem) => { intervalDays: number; passed: boolean }
  onSaveNote: (item: StudyItem, customSynonyms: string, mnemonic: string) => void
  onAddUserDefinition: (item: StudyItem, rawInput: string) => void
  onRemoveUserDefinition: (item: StudyItem, definition: string) => void
  onExit: () => void
  onStartNextBatch: () => void
  onInspectChar?: (hanziChar: string) => void
}

interface TabDef {
  id: InfoSection
  label: string
}

function getTabsForItem(item: StudyItem): TabDef[] {
  if (item.kind === 'hanzi') {
    const tabs: TabDef[] = [
      { id: 'components', label: 'Components' },
      { id: 'meaning', label: 'Meaning' },
      { id: 'reading', label: 'Reading' },
    ]
    if (item.data.similar.length > 0) {
      tabs.push({ id: 'similar', label: `Similar (${item.data.similar.length})` })
    }
    return tabs
  }

  const tabs: TabDef[] = [
    { id: 'meaning', label: 'Meaning' },
    { id: 'reading', label: 'Reading' },
  ]
  if (item.data.examples.length > 0) {
    tabs.push({ id: 'examples', label: `Examples (${item.data.examples.length})` })
  }
  if (item.data.hanzi.length > 0) {
    tabs.push({ id: 'hanzi', label: 'Hanzi' })
  }
  return tabs
}

export function LessonSession({
  batch,
  curriculum,
  settings,
  notesMap,
  onGraduateItem,
  onSaveNote,
  onAddUserDefinition,
  onRemoveUserDefinition,
  onExit,
  onStartNextBatch,
  onInspectChar,
}: LessonSessionProps) {
  const [phase, setPhase] = useState<'study' | 'quiz'>('study')
  const [idx, setIdx] = useState(0)
  const [tabIdx, setTabIdx] = useState(0)
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    setPhase('study')
    setIdx(0)
    setTabIdx(0)
  }, [batch])

  const item = batch[idx]
  const tabs = useMemo(() => (item ? getTabsForItem(item) : []), [item])
  const activeTab = tabs[Math.min(tabIdx, Math.max(0, tabs.length - 1))]

  const stepForward = useCallback(() => {
    if (tabIdx < tabs.length - 1) {
      setTabIdx((t) => t + 1)
    } else if (idx < batch.length - 1) {
      setIdx((i) => i + 1)
      setTabIdx(0)
    } else {
      setPhase('quiz')
    }
  }, [tabIdx, tabs.length, idx, batch.length])

  const stepBack = useCallback(() => {
    if (tabIdx > 0) {
      setTabIdx((t) => t - 1)
    } else if (idx > 0) {
      const prevItem = batch[idx - 1]
      const prevTabs = getTabsForItem(prevItem)
      setIdx((i) => i - 1)
      setTabIdx(prevTabs.length - 1)
    }
  }, [tabIdx, idx, batch])

  useEffect(() => {
    if (phase !== 'study' || batch.length === 0) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault()
        stepForward()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        stepBack()
      } else if (e.key === 'Escape') {
        onExit()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [phase, batch.length, stepForward, stepBack, onExit])

  if (batch.length === 0 || !item) {
    return (
      <div className="stage-page">
        <div className="summary-wrap">
          <h2 style={{ margin: 0 }}>No lessons remaining</h2>
          <div>
            <button type="button" className="btn" onClick={onExit}>
              Dashboard
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (phase === 'quiz') {
    return (
      <QuizEngine
        mode="lesson"
        items={batch}
        curriculum={curriculum}
        settings={settings}
        notesMap={notesMap}
        onAddUserDefinition={onAddUserDefinition}
        onRemoveUserDefinition={onRemoveUserDefinition}
        onItemComplete={(doneItem) => onGraduateItem(doneItem)}
        onExit={onExit}
        onStartNextLessons={onStartNextBatch}
        onInspectChar={onInspectChar}
      />
    )
  }

  const term = getItemDisplayTerm(item)
  const trad = getItemTraditional(item)
  const isAtVeryEnd = idx === batch.length - 1 && tabIdx === tabs.length - 1
  const isAtVeryStart = idx === 0 && tabIdx === 0

  return (
    <div className="stage-page">
      <div className={`stage-banner ${item.kind}`}>
        <div className="stage-top">
          <button type="button" className="stage-exit" onClick={onExit}>
            ← Home
          </button>
          <span style={{ fontSize: '0.8rem' }}>
            {item.kind === 'hanzi' ? 'Hanzi' : 'Vocab'} · HSK {item.hskLevel} ·{' '}
            <span className="mono">
              {idx + 1}/{batch.length}
            </span>
          </span>
        </div>

        <div className="stage-center">
          <div
            className={`stage-term ${item.kind} ${
              item.kind === 'vocab' && term.length >= 4 ? 'long' : ''
            }`}
          >
            {term}
          </div>

          <div className="stage-subline-row">
            <div className="stage-subline">
              {getItemPrimaryMeaning(item).split(/[;,]/)[0].trim()}
              {settings.showTraditional && trad !== term ? ` · ${trad}` : ''}
            </div>
            <AudioButton text={term} variant="banner" />
          </div>
        </div>
      </div>

      <div className="lesson-tabbar">
        <div className="lesson-tabbar-inner">
          {tabs.map((t, i) => (
            <button
              type="button"
              key={t.id}
              className={`tab-btn ${i === tabIdx ? 'active' : ''}`}
              onClick={() => setTabIdx(i)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div
        className="lesson-content"
        onTouchStart={(e) => {
          const t = e.touches[0]
          if (t) swipeStartRef.current = { x: t.clientX, y: t.clientY }
        }}
        onTouchEnd={(e) => {
          const start = swipeStartRef.current
          swipeStartRef.current = null
          const t = e.changedTouches[0]
          if (!start || !t) return
          const dx = t.clientX - start.x
          const dy = t.clientY - start.y
          if (Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * 1.6) {
            if (dx < 0) stepForward()
            else stepBack()
          }
        }}
      >
        <ItemInfoPanel
          item={item}
          curriculum={curriculum}
          settings={settings}
          note={notesMap[item.key]}
          section={activeTab?.id ?? 'meaning'}
          compact
          editableNote
          onSaveNote={onSaveNote}
          onAddUserDefinition={onAddUserDefinition}
          onRemoveUserDefinition={onRemoveUserDefinition}
          onInspectChar={onInspectChar}
        />
      </div>

      <div className="lesson-footer">
        <div className="lesson-footer-inner">
          <div className="batch-dots">
            {batch.map((b, i) => (
              <button
                type="button"
                key={b.key}
                className={`batch-dot ${b.kind} ${i === idx ? 'active' : ''}`}
                onClick={() => {
                  setIdx(i)
                  setTabIdx(0)
                }}
              >
                {getItemDisplayTerm(b)}
              </button>
            ))}
          </div>

          <div className="lesson-footer-actions">
            {!isAtVeryStart && (
              <button type="button" className="btn btn-sm" onClick={stepBack}>
                ← Back
              </button>
            )}
            {isAtVeryEnd ? (
              <button
                type="button"
                className="btn btn-dark btn-sm lesson-next-btn"
                onClick={() => setPhase('quiz')}
              >
                Start Quiz →
              </button>
            ) : (
              <button
                type="button"
                className={`btn btn-sm lesson-next-btn ${item.kind === 'hanzi' ? 'btn-hanzi' : 'btn-vocab'}`}
                onClick={stepForward}
              >
                Next →
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
