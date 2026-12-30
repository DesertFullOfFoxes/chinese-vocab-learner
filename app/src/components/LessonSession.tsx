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
import { ItemInfoPanel, type InfoSection } from './ItemInfoPanel'
import { QuizEngine } from './QuizEngine'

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
}: LessonSessionProps) {
  const [phase, setPhase] = useState<'study' | 'quiz'>('study')
  const [idx, setIdx] = useState(0)
  const [tabIdx, setTabIdx] = useState(0)
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    setPhase('study')
    setIdx(0)
    setTabIdx(0)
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
        handleExit()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [phase, batch.length, stepForward, stepBack, handleExit])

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
          <button type="button" className="stage-exit" onClick={handleExit}>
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
              onClick={() => navigateTo(idx, i)}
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
          dictionary={dictionary}
          settings={settings}
          note={notesMap[item.key]}
          section={activeTab?.id ?? 'meaning'}
          compact
          editableNote
          onSaveNote={onSaveNote}
          onAddUserDefinition={onAddUserDefinition}
          onRemoveUserDefinition={onRemoveUserDefinition}
          onToggleExamplePinyin={onToggleExamplePinyin}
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
                onClick={() => navigateTo(i, 0)}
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
                onClick={() => {
                  stopSpeaking()
                  setPhase('quiz')
                }}
              >
                Start Quiz →
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-dark btn-sm lesson-next-btn"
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
