'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { speakChinese, stopSpeaking } from '@/lib/audio'
import {
  getItemDisplayTerm,
  getItemPrimaryMeaning,
  getItemTraditional,
  type CurriculumData,
} from '@/lib/curriculum'
import type { DictionaryMap, StudyItem, StudyNoteRecord, UserSettings } from '@/lib/types'
import { AudioButton } from './AudioButton'
import { IconArrowLeft, IconCheck } from './Icons'
import { ItemInfoPanel, type InfoSection } from './ItemInfoPanel'
import { QuizEngine } from './QuizEngine'
import { TianzigeSpecimen } from './TianzigeSpecimen'

interface LessonSessionProps {
  batch: StudyItem[]
  curriculum: CurriculumData
  dictionary?: DictionaryMap | null
  settings: UserSettings
  notesMap: Record<string, StudyNoteRecord>
  onGraduateItem: (item: StudyItem) => { intervalDays: number; passed: boolean }
  onSaveNote: (item: StudyItem, customSynonyms: string, mnemonic: string) => void
  onAddUserDefinition: (item: StudyItem, rawInput: string) => void
  onRemoveUserDefinition: (item: StudyItem, definition: string) => void
  onExit: () => void
  onStartNextBatch: () => void
  onToggleExamplePinyin?: () => void
  onInspectChar?: (hanziChar: string) => void
  onInspectVocabId?: (vocabId: string) => void
  onInspectItem?: (item: StudyItem) => void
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
    if (item.data.exampleVocab.length > 0 || item.data.similar.length > 0) {
      tabs.push({ id: 'additional', label: 'Additional Info' })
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
  dictionary,
  settings,
  notesMap,
  onGraduateItem,
  onSaveNote,
  onAddUserDefinition,
  onRemoveUserDefinition,
  onExit,
  onStartNextBatch,
  onToggleExamplePinyin,
  onInspectChar,
  onInspectVocabId,
  onInspectItem,
}: LessonSessionProps) {
  const [phase, setPhase] = useState<'study' | 'quiz'>('study')
  const [idx, setIdx] = useState(0)
  const [tabIdx, setTabIdx] = useState(0)
  const [visitedIndices, setVisitedIndices] = useState<Set<number>>(() => new Set([0]))
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    setPhase('study')
    setIdx(0)
    setTabIdx(0)
    setVisitedIndices(new Set([0]))
    stopSpeaking()
  }, [batch])

  useEffect(() => () => stopSpeaking(), [])

  const item = batch[idx]
  const tabs = useMemo(() => (item ? getTabsForItem(item) : []), [item])
  const activeTab = tabs[Math.min(tabIdx, Math.max(0, tabs.length - 1))]

  const navigateTo = useCallback(
    (nextIdx: number, nextTabIdx: number) => {
      const targetItem = batch[nextIdx]
      setIdx(nextIdx)
      setTabIdx(nextTabIdx)
      setVisitedIndices((prev) => {
        if (prev.has(nextIdx)) return prev
        const next = new Set(prev)
        next.add(nextIdx)
        return next
      })
      if (!targetItem) {
        stopSpeaking()
        return
      }
      const targetTabs = getTabsForItem(targetItem)
      const targetTab = targetTabs[Math.min(nextTabIdx, Math.max(0, targetTabs.length - 1))]
      if (targetTab?.id === 'reading' && settings.autoPlayAudio) {
        speakChinese(getItemDisplayTerm(targetItem))
      } else {
        stopSpeaking()
      }
    },
    [batch, settings.autoPlayAudio],
  )

  const handleExit = useCallback(() => {
    stopSpeaking()
    onExit()
  }, [onExit])

  const stepForward = useCallback(() => {
    if (tabIdx < tabs.length - 1) {
      navigateTo(idx, tabIdx + 1)
    } else if (idx < batch.length - 1) {
      navigateTo(idx + 1, 0)
    } else {
      stopSpeaking()
      setPhase('quiz')
    }
  }, [tabIdx, tabs.length, idx, batch.length, navigateTo])

  const stepBack = useCallback(() => {
    if (tabIdx > 0) {
      navigateTo(idx, tabIdx - 1)
    } else if (idx > 0) {
      const prevItem = batch[idx - 1]
      const prevTabs = getTabsForItem(prevItem)
      navigateTo(idx - 1, prevTabs.length - 1)
    }
  }, [tabIdx, idx, batch, navigateTo])

  useEffect(() => {
    if (phase !== 'study' || batch.length === 0 || !item) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault()
        stepForward()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        stepBack()
      } else if (e.key.toLowerCase() === 'j' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault()
        speakChinese(getItemDisplayTerm(item))
      } else if (e.key === 'Escape') {
        handleExit()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [phase, batch.length, item, stepForward, stepBack, handleExit])

  if (batch.length === 0 || !item) {
    return (
      <div className="stage-page">
        <div className="summary-shell">
          <div className="summary-card">
            <h1 className="page-title" style={{ fontSize: '1.35rem' }}>
              No lessons remaining
            </h1>
            <p className="page-subtitle">You have studied every entry in the curriculum.</p>
            <div className="summary-footer">
              <button type="button" className="btn btn-primary" onClick={onExit}>
                Back to Today
              </button>
            </div>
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
        dictionary={dictionary}
        settings={settings}
        notesMap={notesMap}
        onAddUserDefinition={onAddUserDefinition}
        onRemoveUserDefinition={onRemoveUserDefinition}
        onItemComplete={(doneItem) => onGraduateItem(doneItem)}
        onExit={onExit}
        onStartNextLessons={onStartNextBatch}
        onToggleExamplePinyin={onToggleExamplePinyin}
        onInspectChar={onInspectChar}
        onInspectVocabId={onInspectVocabId}
        onInspectItem={onInspectItem}
      />
    )
  }

  const term = getItemDisplayTerm(item)
  const trad = getItemTraditional(item)
  const isAtVeryEnd = idx === batch.length - 1 && tabIdx === tabs.length - 1
  const isAtVeryStart = idx === 0 && tabIdx === 0
  const totalSteps = batch.reduce((sum, b) => sum + getTabsForItem(b).length, 0)
  const completedSteps =
    batch.slice(0, idx).reduce((sum, b) => sum + getTabsForItem(b).length, 0) + tabIdx + 1
  const progressPct = totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0

  return (
    <div className="stage-page">
      <div className="stage-progress-track" aria-hidden="true">
        <div className="stage-progress-fill" style={{ width: `${progressPct}%` }} />
      </div>

      <div className={`stage-banner stage-banner--${item.kind}`}>
        <div className="stage-topbar">
          <button type="button" className="stage-back-btn" onClick={handleExit}>
            <IconArrowLeft size={15} />
            <span>Today</span>
          </button>

          <div className="stage-topbar-right">
            <span className="stage-pill">
              <span>{item.kind === 'hanzi' ? 'Hanzi' : 'Vocab'}</span>
              <span aria-hidden="true">·</span>
              <span>HSK {item.hskLevel}</span>
              <span aria-hidden="true">·</span>
              <span className="mono">
                {idx + 1}/{batch.length}
              </span>
            </span>
          </div>
        </div>

        <div className="stage-center">
          <TianzigeSpecimen term={term} kind={item.kind} size="stage" />
          <div className="stage-subline-row">
            <span className="stage-subline">
              {getItemPrimaryMeaning(item).split(/[;,]/)[0].trim()}
            </span>
            {settings.showTraditional && trad !== term && (
              <span className="stage-trad-pill cjk">{trad}</span>
            )}
            <AudioButton text={term} variant="banner" title="Listen to pronunciation (J)" />
          </div>
        </div>
      </div>

      <div className="lesson-tabbar">
        <div className="lesson-tabbar-inner" role="tablist" aria-label="Lesson sections">
          {tabs.map((t, i) => (
            <button
              type="button"
              role="tab"
              aria-selected={i === tabIdx}
              key={t.id}
              className={`tab-btn ${i === tabIdx ? 'active' : ''}`}
              onClick={() => navigateTo(idx, i)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div
        className="lesson-body"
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
        <div className="lesson-card">
          <ItemInfoPanel
            item={item}
            curriculum={curriculum}
            dictionary={dictionary}
            settings={settings}
            note={notesMap[item.key]}
            section={activeTab?.id ?? 'meaning'}
            editableNote
            onSaveNote={onSaveNote}
            onAddUserDefinition={onAddUserDefinition}
            onRemoveUserDefinition={onRemoveUserDefinition}
            onToggleExamplePinyin={onToggleExamplePinyin}
            onInspectChar={onInspectChar}
            onInspectVocabId={onInspectVocabId}
          />
        </div>
      </div>

      <div className="lesson-dock">
        <div className="lesson-dock-inner">
          <div className="batch-strip" aria-label="Items in this lesson batch">
            {batch.map((b, i) => {
              const isCurrent = i === idx
              const isVisited = visitedIndices.has(i) && i < idx
              return (
                <button
                  type="button"
                  key={b.key}
                  className={`batch-chip batch-chip--${b.kind} ${isCurrent ? 'is-active' : ''} ${
                    isVisited ? 'is-visited' : ''
                  }`}
                  onClick={() => navigateTo(i, 0)}
                >
                  <span>{getItemDisplayTerm(b)}</span>
                  {isVisited && <IconCheck size={12} strokeWidth={2.5} />}
                </button>
              )
            })}
          </div>

          <div className="lesson-dock-actions">
            {!isAtVeryStart && (
              <button type="button" className="btn btn-sm" onClick={stepBack}>
                <IconArrowLeft size={14} />
                <span>Back</span>
              </button>
            )}
            {isAtVeryEnd ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  stopSpeaking()
                  setPhase('quiz')
                }}
              >
                <span>Start Quiz</span>
                <kbd className="kbd-cap">↵</kbd>
              </button>
            ) : (
              <button type="button" className="btn btn-primary btn-sm" onClick={stepForward}>
                <span>Next</span>
                <kbd className="kbd-cap">→</kbd>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
