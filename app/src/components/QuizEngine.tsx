'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { speakChinese, stopSpeaking } from '@/lib/audio'
import {
  getItemDisplayTerm,
  getItemTraditional,
  type CurriculumData,
} from '@/lib/curriculum'
import { formatIntervalDays } from '@/lib/fsrs'
import { gradeMeaning, hasExplicitPinyinMarker } from '@/lib/grading'
import { convertInlinePinyin, deleteLastPinyinChunk, gradePinyin } from '@/lib/pinyin'
import type {
  DictionaryMap,
  GradeResult,
  QuestionKind,
  StudyItem,
  StudyNoteRecord,
  UserSettings,
} from '@/lib/types'
import { AcceptAnswerModal } from './AcceptAnswerModal'
import { AudioButton } from './AudioButton'
import { ItemInfoPanel, type InfoSection } from './ItemInfoPanel'

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target.tagName === 'TEXTAREA') return true
  if (target.tagName === 'INPUT') {
    return !(target as HTMLInputElement).readOnly
  }
  return false
}

interface ActiveQuestion {
  item: StudyItem
  qKind: QuestionKind
}

interface ItemSessionProgress {
  item: StudyItem
  meaningDone: boolean
  readingDone: boolean
  wrongCount: number
}

export interface CompletedSessionItem {
  item: StudyItem
  wrongCount: number
  intervalDays: number
  burned?: boolean
}

interface QuizEngineProps {
  mode: 'lesson' | 'review'
  items: StudyItem[]
  curriculum: CurriculumData
  dictionary?: DictionaryMap | null
  settings: UserSettings
  notesMap: Record<string, StudyNoteRecord>
  onAddUserDefinition: (item: StudyItem, rawInput: string) => void
  onRemoveUserDefinition: (item: StudyItem, definition: string) => void
  previewItemOutcome?: (
    item: StudyItem,
    wrongCount: number,
  ) => { intervalDays: number; passed: boolean; burned?: boolean }
  onItemComplete: (
    item: StudyItem,
    wrongCount: number,
  ) => { intervalDays: number; passed: boolean; burned?: boolean }
  onExit: () => void
  onStartNextLessons?: () => void
  onToggleExamplePinyin?: () => void
  onInspectChar?: (hanziChar: string) => void
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

const ACTIVE_WINDOW = 10
const WRONG_ADVANCE_DELAY_MS = 900

function isEntryStarted(entry: ItemSessionProgress | undefined): boolean {
  if (!entry) return false
  return entry.meaningDone || entry.readingDone || entry.wrongCount > 0
}

export function QuizEngine({
  mode,
  items,
  curriculum,
  dictionary,
  settings,
  notesMap,
  onAddUserDefinition,
  onRemoveUserDefinition,
  previewItemOutcome,
  onItemComplete,
  onExit,
  onStartNextLessons,
  onToggleExamplePinyin,
  onInspectChar,
}: QuizEngineProps) {
  const [pool, setPool] = useState<ActiveQuestion[]>([])
  const [waitingItems, setWaitingItems] = useState<StudyItem[]>([])
  const [progressMap, setProgressMap] = useState<Map<string, ItemSessionProgress>>(() => new Map())
  const [current, setCurrent] = useState<ActiveQuestion | null>(null)

  const [answer, setAnswer] = useState('')
  const [grade, setGrade] = useState<GradeResult | null>(null)
  const [shaking, setShaking] = useState(false)
  const [showInfo, setShowInfo] = useState(false)
  const [revealAllInfo, setRevealAllInfo] = useState(false)

  const [completed, setCompleted] = useState<CompletedSessionItem[]>([])
  const [srsBanner, setSrsBanner] = useState<{ label: string; dir: 'up' | 'down' | 'burn' } | null>(
    null,
  )
  const [wrappingUp, setWrappingUp] = useState(false)
  const [stashedUntouched, setStashedUntouched] = useState<StudyItem[]>([])
  const [wrongAdvanceLocked, setWrongAdvanceLocked] = useState(false)
  const [showAcceptModal, setShowAcceptModal] = useState(false)

  const inputRef = useRef<HTMLInputElement>(null)
  const wrongLockUntilRef = useRef<number>(0)
  const wrongLockTimerRef = useRef<number | null>(null)

  const clearWrongAdvanceLock = useCallback(() => {
    wrongLockUntilRef.current = 0
    if (wrongLockTimerRef.current !== null) {
      window.clearTimeout(wrongLockTimerRef.current)
      wrongLockTimerRef.current = null
    }
    setWrongAdvanceLocked(false)
  }, [])

  const startWrongAdvanceLock = useCallback(() => {
    if (wrongLockTimerRef.current !== null) {
      window.clearTimeout(wrongLockTimerRef.current)
    }
    wrongLockUntilRef.current = Date.now() + WRONG_ADVANCE_DELAY_MS
    setWrongAdvanceLocked(true)
    wrongLockTimerRef.current = window.setTimeout(() => {
      wrongLockTimerRef.current = null
      wrongLockUntilRef.current = 0
      setWrongAdvanceLocked(false)
    }, WRONG_ADVANCE_DELAY_MS)
  }, [])

  useEffect(() => () => clearWrongAdvanceLock(), [clearWrongAdvanceLock])

  useEffect(() => {
    const ordered = mode === 'review' ? shuffle(items) : [...items]
    const initialActive = ordered.slice(0, ACTIVE_WINDOW)
    const rest = ordered.slice(ACTIVE_WINDOW)

    const pMap = new Map<string, ItemSessionProgress>()
    const initialQuestions: ActiveQuestion[] = []

    for (const item of initialActive) {
      pMap.set(item.key, {
        item,
        meaningDone: false,
        readingDone: false,
        wrongCount: 0,
      })
      initialQuestions.push({ item, qKind: 'meaning' })
      initialQuestions.push({ item, qKind: 'reading' })
    }

    const shuffledQs = shuffle(initialQuestions)
    setProgressMap(pMap)
    setWaitingItems(rest)
    setCurrent(shuffledQs[0] ?? null)
    setPool(shuffledQs.slice(1))
    setCompleted([])
    setAnswer('')
    setGrade(null)
    setShowInfo(false)
    setRevealAllInfo(false)
    setSrsBanner(null)
    setWrappingUp(false)
    setStashedUntouched([])
    setShowAcceptModal(false)
    clearWrongAdvanceLock()
  }, [items, mode, clearWrongAdvanceLock])

  useEffect(() => {
    if (!grade && current) {
      inputRef.current?.focus()
    }
  }, [current, grade])

  const triggerShake = useCallback(() => {
    setShaking(false)
    requestAnimationFrame(() => {
      setShaking(true)
      setTimeout(() => setShaking(false), 300)
    })
  }, [])

  const isCoarsePointer = useCallback(
    () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches,
    [],
  )

  const focusInputSync = useCallback(() => {
    const el = inputRef.current
    if (!el) return
    el.readOnly = false
    el.focus()
  }, [])

  const handleRetry = useCallback(() => {
    if (!current || !grade || grade.status === 'shake') return
    setShowAcceptModal(false)
    clearWrongAdvanceLock()
    stopSpeaking()
    setGrade(null)
    setAnswer('')
    setShowInfo(false)
    setRevealAllInfo(false)
    setSrsBanner(null)
    focusInputSync()
  }, [current, grade, clearWrongAdvanceLock, focusInputSync])

  const advanceToNext = useCallback(() => {
    if (!current || !grade || grade.status === 'shake') return
    if (grade.status === 'incorrect' && Date.now() < wrongLockUntilRef.current) return
    setShowAcceptModal(false)
    clearWrongAdvanceLock()
    stopSpeaking()

    const nextPool = [...pool]
    const nextWaiting = [...waitingItems]
    const nextProgress = new Map(progressMap)
    const entry = nextProgress.get(current.item.key)

    if (grade.status === 'incorrect') {
      if (entry) {
        nextProgress.set(current.item.key, {
          ...entry,
          wrongCount: entry.wrongCount + 1,
        })
      }
      const insertAt = Math.min(nextPool.length, 2 + Math.floor(Math.random() * 4))
      nextPool.splice(insertAt, 0, current)
    } else {
      if (entry) {
        const updated: ItemSessionProgress = {
          ...entry,
          meaningDone: entry.meaningDone || current.qKind === 'meaning',
          readingDone: entry.readingDone || current.qKind === 'reading',
        }
        nextProgress.set(current.item.key, updated)

        if (updated.meaningDone && updated.readingDone) {
          const outcome = onItemComplete(current.item, updated.wrongCount)
          setCompleted((prev) => [
            ...prev,
            {
              item: current.item,
              wrongCount: updated.wrongCount,
              intervalDays: outcome.intervalDays,
              burned: outcome.burned,
            },
          ])
          nextProgress.delete(current.item.key)
          if (nextWaiting.length > 0) {
            const incoming = nextWaiting.shift()!
            nextProgress.set(incoming.key, {
              item: incoming,
              meaningDone: false,
              readingDone: false,
              wrongCount: 0,
            })
            nextPool.splice(Math.floor(Math.random() * (nextPool.length + 1)), 0, {
              item: incoming,
              qKind: 'meaning',
            })
            nextPool.splice(Math.floor(Math.random() * (nextPool.length + 1)), 0, {
              item: incoming,
              qKind: 'reading',
            })
          }
        }
      }
    }

    if (nextPool.length > 1 && nextPool[0].item.key === current.item.key) {
      const swapIdx = nextPool.findIndex((q) => q.item.key !== current.item.key)
      if (swapIdx > 0) {
        ;[nextPool[0], nextPool[swapIdx]] = [nextPool[swapIdx], nextPool[0]]
      }
    }

    const nextQuestion = nextPool[0] ?? null
    setProgressMap(nextProgress)
    setWaitingItems(nextWaiting)
    setCurrent(nextQuestion)
    setPool(nextPool.slice(1))
    setAnswer('')
    setGrade(null)
    setShowInfo(false)
    setRevealAllInfo(false)
    setSrsBanner(null)

    if (nextQuestion) {
      focusInputSync()
    }
  }, [
    current,
    grade,
    pool,
    waitingItems,
    progressMap,
    onItemComplete,
    clearWrongAdvanceLock,
    focusInputSync,
  ])

  const handleSafeExit = useCallback(() => {
    stopSpeaking()
    if (current && grade?.status === 'correct') {
      const entry = progressMap.get(current.item.key)
      if (entry) {
        const willFinish =
          (current.qKind === 'meaning' && entry.readingDone) ||
          (current.qKind === 'reading' && entry.meaningDone)
        if (willFinish) {
          onItemComplete(current.item, entry.wrongCount)
        }
      }
    }
    onExit()
  }, [current, grade, progressMap, onItemComplete, onExit])

  const handleToggleWrapUp = useCallback(() => {
    if (mode !== 'review' || !current) return

    if (wrappingUp) {
      // Cancel wrap-up and restore stashed untouched items back into the queue
      const nextProgress = new Map(progressMap)
      const nextPool = [...pool]
      const remaining = [...stashedUntouched]

      while (nextProgress.size < ACTIVE_WINDOW && remaining.length > 0) {
        const incoming = remaining.shift()!
        if (nextProgress.has(incoming.key)) continue
        nextProgress.set(incoming.key, {
          item: incoming,
          meaningDone: false,
          readingDone: false,
          wrongCount: 0,
        })
        nextPool.splice(Math.floor(Math.random() * (nextPool.length + 1)), 0, {
          item: incoming,
          qKind: 'meaning',
        })
        nextPool.splice(Math.floor(Math.random() * (nextPool.length + 1)), 0, {
          item: incoming,
          qKind: 'reading',
        })
      }

      setProgressMap(nextProgress)
      setPool(nextPool)
      setWaitingItems(remaining)
      setStashedUntouched([])
      setWrappingUp(false)
      return
    }

    const lockedNow = grade !== null && grade.status !== 'shake'
    const keepKeys = new Set<string>()
    for (const [key, entry] of progressMap.entries()) {
      if (isEntryStarted(entry)) {
        keepKeys.add(key)
      }
    }

    if (lockedNow) {
      keepKeys.add(current.item.key)
    } else if (!keepKeys.has(current.item.key)) {
      if (keepKeys.size === 0) {
        if (completed.length > 0) {
          // Every started card is already finished — wrap up immediately to summary
          const allUntouched = [
            ...Array.from(progressMap.values()).map((e) => e.item),
            ...waitingItems,
          ]
          stopSpeaking()
          setStashedUntouched(allUntouched)
          setProgressMap(new Map())
          setPool([])
          setWaitingItems([])
          setCurrent(null)
          setAnswer('')
          setGrade(null)
          setShowInfo(false)
          setRevealAllInfo(false)
          setSrsBanner(null)
          setWrappingUp(true)
          return
        }
        // Fresh session with 0 started cards: wrap up after finishing this 1 card
        keepKeys.add(current.item.key)
      }
    }

    const keptProgress = new Map<string, ItemSessionProgress>()
    const untouchedActive: StudyItem[] = []
    for (const [key, entry] of progressMap.entries()) {
      if (keepKeys.has(key)) {
        keptProgress.set(key, entry)
      } else {
        untouchedActive.push(entry.item)
      }
    }

    const keptPool = pool.filter((q) => keepKeys.has(q.item.key))
    setStashedUntouched([...untouchedActive, ...waitingItems])
    setProgressMap(keptProgress)
    setWaitingItems([])
    setWrappingUp(true)

    if (keepKeys.has(current.item.key)) {
      setPool(keptPool)
    } else if (keptPool.length > 0) {
      stopSpeaking()
      setCurrent(keptPool[0])
      setPool(keptPool.slice(1))
      setAnswer('')
      setGrade(null)
      setShowInfo(false)
      setRevealAllInfo(false)
      setSrsBanner(null)
      focusInputSync()
    } else {
      stopSpeaking()
      setCurrent(null)
      setPool([])
    }
  }, [
    mode,
    current,
    wrappingUp,
    progressMap,
    pool,
    stashedUntouched,
    grade,
    completed.length,
    waitingItems,
    focusInputSync,
  ])

  const showSrsBannerIfCompleting = useCallback(
    (item: StudyItem, qKind: QuestionKind) => {
      const entry = progressMap.get(item.key)
      if (!entry) return
      const willFinish =
        (qKind === 'meaning' && entry.readingDone) ||
        (qKind === 'reading' && entry.meaningDone)
      if (!willFinish) return
      const preview = previewItemOutcome
        ? previewItemOutcome(item, entry.wrongCount)
        : { intervalDays: 1, passed: true, burned: false }
      if (preview.burned) {
        setSrsBanner({
          label: '★ Burned',
          dir: 'burn',
        })
      } else {
        const dir = preview.passed ? 'up' : 'down'
        setSrsBanner({
          label: `→ ${formatIntervalDays(preview.intervalDays)}`,
          dir,
        })
      }
    },
    [progressMap, previewItemOutcome],
  )

  const handleOpenAcceptModal = useCallback(() => {
    if (!current || current.qKind !== 'meaning' || grade?.status !== 'incorrect') return
    if (!answer.replace(/\s+/g, ' ').trim()) return
    setShowAcceptModal(true)
  }, [current, grade, answer])

  const handleConfirmAcceptAnswer = useCallback(
    (acceptedAnswer: string, reportSent: boolean) => {
      if (!current || current.qKind !== 'meaning' || grade?.status !== 'incorrect') return
      const trimmed = acceptedAnswer.replace(/\s+/g, ' ').trim()
      if (!trimmed) return

      setShowAcceptModal(false)
      clearWrongAdvanceLock()
      onAddUserDefinition(current.item, trimmed)
      setAnswer(trimmed)
      setGrade({
        status: 'correct',
        note: reportSent
          ? `Added "${trimmed}" to your definitions & sent for review.`
          : `Added "${trimmed}" to your definitions.`,
      })
      showSrsBannerIfCompleting(current.item, current.qKind)
    },
    [current, grade, clearWrongAdvanceLock, onAddUserDefinition, showSrsBannerIfCompleting],
  )

  const handleSubmit = useCallback(
    (e?: React.FormEvent) => {
      e?.preventDefault()
      if (!current) return

      if (grade && grade.status !== 'shake') {
        advanceToNext()
        return
      }

      const result =
        current.qKind === 'meaning'
          ? gradeMeaning(answer, current.item, notesMap[current.item.key])
          : gradePinyin(answer, current.item)

      if (result.status === 'shake') {
        setGrade(result)
        triggerShake()
        inputRef.current?.focus()
        return
      }

      setGrade(result)
      setShowInfo(true)

      if (result.status === 'correct') {
        clearWrongAdvanceLock()
        if (current.qKind === 'reading' && settings.autoPlayAudio) {
          speakChinese(getItemDisplayTerm(current.item))
        }
        showSrsBannerIfCompleting(current.item, current.qKind)
      } else {
        startWrongAdvanceLock()
        if (isCoarsePointer()) {
          inputRef.current?.blur()
        }
      }
    },
    [
      current,
      grade,
      answer,
      notesMap,
      advanceToNext,
      triggerShake,
      clearWrongAdvanceLock,
      startWrongAdvanceLock,
      showSrsBannerIfCompleting,
      isCoarsePointer,
      settings.autoPlayAudio,
    ],
  )

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!current || showAcceptModal) return
      if (isEditableElement(e.target)) return
      if (grade && grade.status !== 'shake') {
        if (e.key === 'Enter') {
          e.preventDefault()
          advanceToNext()
        } else if (e.key === 'Backspace' || e.key === 'Escape') {
          e.preventDefault()
          handleRetry()
        } else if (e.key.toLowerCase() === 'f' && !e.metaKey && !e.ctrlKey) {
          e.preventDefault()
          setShowInfo((s) => !s)
        } else if (e.key.toLowerCase() === 'j' && !e.metaKey && !e.ctrlKey) {
          e.preventDefault()
          speakChinese(getItemDisplayTerm(current.item))
        }
      } else if (e.key === 'Escape') {
        onExit()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [current, grade, showAcceptModal, advanceToNext, handleRetry, onExit])

  const isLocked = grade !== null && grade.status !== 'shake'

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (
      isLocked ||
      current?.qKind !== 'reading' ||
      e.key !== 'Backspace' ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    ) {
      return
    }
    const el = e.currentTarget
    const start = el.selectionStart
    const end = el.selectionEnd
    if (start === null || end === null || start !== end) return

    const deleted = deleteLastPinyinChunk(answer, start)
    if (!deleted) return

    e.preventDefault()
    if (grade?.status === 'shake') setGrade(null)
    setAnswer(deleted.value)
    requestAnimationFrame(() => {
      el.setSelectionRange(deleted.cursor, deleted.cursor)
    })
  }

  const handleInputChange = (val: string) => {
    if (grade?.status === 'shake') setGrade(null)
    if (current?.qKind === 'reading') {
      // Mobile virtual keyboard fallback when Backspace doesn't fire key='Backspace'
      if (!isLocked && val.length === answer.length - 1) {
        let delIdx = 0
        while (delIdx < val.length && val[delIdx] === answer[delIdx]) delIdx++
        if (answer.slice(0, delIdx) + answer.slice(delIdx + 1) === val) {
          const deleted = deleteLastPinyinChunk(answer, delIdx + 1)
          if (deleted && deleted.value !== val) {
            setAnswer(deleted.value)
            requestAnimationFrame(() => {
              inputRef.current?.setSelectionRange(deleted.cursor, deleted.cursor)
            })
            return
          }
        }
      }
      if (settings.livePinyinConvert) {
        setAnswer(convertInlinePinyin(val))
        return
      }
    }
    setAnswer(val)
  }

  const insertToneToken = (token: string) => {
    if (isLocked || !current || current.qKind !== 'reading') return
    if (grade?.status === 'shake') setGrade(null)
    const el = inputRef.current
    const start = el?.selectionStart ?? answer.length
    const end = el?.selectionEnd ?? answer.length
    const nextRaw = answer.slice(0, start) + token + answer.slice(end)
    const nextVal = settings.livePinyinConvert ? convertInlinePinyin(nextRaw) : nextRaw
    setAnswer(nextVal)
    if (el) {
      el.focus()
      requestAnimationFrame(() => {
        const pos = nextVal.length
        el.setSelectionRange(pos, pos)
      })
    }
  }

  if (!current) {
    const burnedItems = completed.filter((c) => c.burned)
    const passed = completed.filter((c) => c.wrongCount === 0)
    const passedNotBurned = passed.filter((c) => !c.burned)
    const missed = completed.filter((c) => c.wrongCount > 0)
    const accuracy =
      completed.length > 0 ? Math.round((passed.length / completed.length) * 100) : 100

    return (
      <div className="stage-page">
        <div className="summary-wrap">
          <div>
            <h2 style={{ margin: 0, fontSize: '1.2rem' }}>
              {mode === 'lesson' ? 'Lesson Complete' : 'Reviews Complete'}
            </h2>
            <p className="info-sub-text" style={{ margin: '4px 0 0' }}>
              {completed.length} item{completed.length === 1 ? '' : 's'} finished
              {mode === 'lesson' ? ' · first review tomorrow' : ''}
              {mode === 'review' && stashedUntouched.length > 0
                ? ` · ${stashedUntouched.length} left for later`
                : ''}
            </p>
          </div>

          <div className="summary-nums">
            <div>
              <div style={{ fontSize: '1.5rem', fontWeight: 'var(--fw-ui-strong)' }}>{accuracy}%</div>
              <div className="info-sub-text">Accuracy</div>
            </div>
            <div>
              <div style={{ fontSize: '1.5rem', fontWeight: 'var(--fw-ui-strong)', color: 'var(--correct)' }}>
                {passed.length}
              </div>
              <div className="info-sub-text">Passed</div>
            </div>
            <div>
              <div
                style={{
                  fontSize: '1.5rem',
                  fontWeight: 'var(--fw-ui-strong)',
                  color: missed.length ? 'var(--incorrect)' : 'var(--text-faint)',
                }}
              >
                {missed.length}
              </div>
              <div className="info-sub-text">Missed</div>
            </div>
            {burnedItems.length > 0 && (
              <div>
                <div style={{ fontSize: '1.5rem', fontWeight: 'var(--fw-ui-strong)', color: 'var(--warn-text)' }}>
                  {burnedItems.length}
                </div>
                <div className="info-sub-text">Burned</div>
              </div>
            )}
          </div>

          {burnedItems.length > 0 && (
            <div className="info-block">
              <div className="info-heading">★ Burned</div>
              <div className="summary-term-list">
                {burnedItems.map((b) => (
                  <span className={b.item.kind} key={b.item.key}>
                    {getItemDisplayTerm(b.item)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {missed.length > 0 && (
            <div className="info-block">
              <div className="info-heading">Missed</div>
              <div className="summary-term-list">
                {missed.map((m) => (
                  <span
                    className={m.item.kind}
                    key={m.item.key}
                    title={`Next review in ${formatIntervalDays(m.intervalDays)}`}
                  >
                    {getItemDisplayTerm(m.item)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {passedNotBurned.length > 0 && (
            <div className="info-block">
              <div className="info-heading">Passed</div>
              <div className="summary-term-list">
                {passedNotBurned.map((p) => (
                  <span
                    className={p.item.kind}
                    key={p.item.key}
                    title={`Next review in ${formatIntervalDays(p.intervalDays)}`}
                  >
                    {getItemDisplayTerm(p.item)}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={onExit}>
              Dashboard
            </button>
            {mode === 'lesson' && onStartNextLessons && (
              <button type="button" className="btn btn-dark" onClick={onStartNextLessons}>
                Next Lessons
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  const term = getItemDisplayTerm(current.item)
  const trad = getItemTraditional(current.item)
  const currentEntry = progressMap.get(current.item.key)
  const otherHalfDone = Boolean(
    currentEntry &&
      ((current.qKind === 'meaning' && currentEntry.readingDone) ||
        (current.qKind === 'reading' && currentEntry.meaningDone)),
  )
  const isSpoilerShielded = isLocked && !otherHalfDone && !revealAllInfo
  const infoSection: InfoSection = isSpoilerShielded
    ? current.qKind === 'meaning'
      ? 'quiz-meaning'
      : 'quiz-reading'
    : 'all'

  let inProgressCount = 0
  for (const [key, entry] of progressMap.entries()) {
    if (isEntryStarted(entry) || (isLocked && current.item.key === key)) {
      inProgressCount++
    }
  }
  const sessionTotal = wrappingUp ? completed.length + progressMap.size : items.length
  const wrapUpTitle = wrappingUp
    ? `Wrapping up — ${progressMap.size} item${progressMap.size === 1 ? '' : 's'} left. Click to resume full queue.`
    : inProgressCount > 0
      ? `Finish only the ${inProgressCount} in-progress card${inProgressCount === 1 ? '' : 's'} and end this session`
      : completed.length > 0
        ? 'No cards in progress — end review session now'
        : 'Finish just this card and end this session'

  const liveMeaningPinyinHint =
    current.qKind === 'meaning' && !isLocked && grade === null && hasExplicitPinyinMarker(answer)

  return (
    <div className="stage-page">
      <div className={`stage-banner ${current.item.kind}`}>
        <div className="stage-top">
          <button type="button" className="stage-exit" onClick={handleSafeExit}>
            ← Home
          </button>
          <div className="stage-top-right">
            {mode === 'review' && (
              <button
                type="button"
                className={`stage-wrap-btn ${wrappingUp ? 'active' : ''}`}
                title={wrapUpTitle}
                onClick={handleToggleWrapUp}
              >
                {wrappingUp
                  ? `Wrapping up (${progressMap.size})`
                  : inProgressCount > 0
                    ? `Wrap up (${inProgressCount})`
                    : 'Wrap up'}
              </button>
            )}
            <span className="stage-meta">
              HSK {current.item.hskLevel} ·{' '}
              <span className="mono">
                {completed.length}/{sessionTotal}
              </span>
            </span>
          </div>
        </div>

        <div className="stage-center">
          <div
            className={`stage-term ${current.item.kind} ${
              current.item.kind === 'vocab' && term.length >= 4 ? 'long' : ''
            }`}
          >
            {term}
          </div>

          {settings.showTraditional && trad !== term && (
            <div className="stage-subline cjk">{trad}</div>
          )}
        </div>

        {srsBanner && <div className={`srs-toast ${srsBanner.dir}`}>{srsBanner.label}</div>}
      </div>

      <div className={`prompt-strip ${current.qKind}`}>
        {current.item.kind === 'hanzi' ? 'Hanzi' : 'Vocab'}{' '}
        {current.qKind === 'meaning' ? 'Meaning' : 'Reading (Pinyin)'}
      </div>

      <div className="answer-section">
        <div className="answer-inner">
          <form onSubmit={handleSubmit} className={`answer-form ${shaking ? 'shake' : ''}`}>
            <input
              ref={inputRef}
              type="text"
              enterKeyHint={isLocked ? 'next' : 'go'}
              className={`answer-input ${
                grade?.status === 'correct'
                  ? 'correct'
                  : grade?.status === 'incorrect'
                    ? 'incorrect'
                    : ''
              }`}
              value={answer}
              onKeyDown={handleInputKeyDown}
              onChange={(e) => handleInputChange(e.target.value)}
              readOnly={isLocked}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder={current.qKind === 'meaning' ? 'Your response' : 'ni3 hao3'}
            />
            <button
              type="submit"
              className={`answer-go ${wrongAdvanceLocked ? 'advance-locked' : ''}`}
              disabled={isLocked && wrongAdvanceLocked}
              aria-label="Submit"
            >
              →
            </button>
          </form>

          {current.qKind === 'reading' && !isLocked && (
            <div className="tone-bar" role="group" aria-label="Insert tone mark">
              {(
                [
                  ['1', '1st tone (flat)'],
                  ['2', '2nd tone (rising)'],
                  ['3', '3rd tone (dipping)'],
                  ['4', '4th tone (falling)'],
                  ['5', 'Neutral tone'],
                  ['ü', 'Insert ü'],
                ] as const
              ).map(([token, ariaLabel]) => (
                <button
                  key={token}
                  type="button"
                  className="tone-key"
                  aria-label={ariaLabel}
                  title={ariaLabel}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insertToneToken(token)}
                >
                  {token === 'ü' ? (
                    <span className="tone-umlaut" aria-hidden="true">
                      ü
                    </span>
                  ) : (
                    <svg
                      className="tone-icon"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      {token === '1' && <line x1="4.5" y1="12" x2="19.5" y2="12" />}
                      {token === '2' && <line x1="6" y1="17" x2="18" y2="7" />}
                      {token === '3' && <polyline points="5.5 8.5 12 16.5 18.5 8.5" />}
                      {token === '4' && <line x1="6" y1="7" x2="18" y2="17" />}
                      {token === '5' && (
                        <circle cx="12" cy="12" r="2.7" fill="currentColor" stroke="none" />
                      )}
                    </svg>
                  )}
                </button>
              ))}
            </div>
          )}

          <div
            className={`answer-note ${
              grade?.status === 'shake' || liveMeaningPinyinHint
                ? 'warn'
                : grade?.status === 'correct'
                  ? 'correct'
                  : grade?.status === 'incorrect'
                    ? 'incorrect'
                    : ''
            }`}
          >
            {grade?.status === 'shake' && grade.message}
            {liveMeaningPinyinHint && 'Looks like Pinyin — enter the English meaning instead.'}
            {grade?.status === 'correct' &&
              (grade.note ??
                (current.qKind === 'reading' ? current.item.data.pinyin.join(' / ') : ''))}
            {grade?.status === 'incorrect' && grade.message}
          </div>

          {current.qKind === 'meaning' &&
            grade?.status === 'incorrect' &&
            answer.trim().length > 0 && (
              <div className="quick-add-def-wrap">
                <button
                  type="button"
                  className="quick-add-def-btn"
                  onClick={handleOpenAcceptModal}
                >
                  + Add &ldquo;
                  {answer.trim().length > 28
                    ? `${answer.trim().slice(0, 28)}…`
                    : answer.trim()}
                  &rdquo; &amp; accept
                </button>
              </div>
            )}
        </div>
      </div>

      {isLocked && (
        <div className="stage-controls">
          <div className="stage-controls-left">
            <button
              type="button"
              className="btn-link stage-ctrl-btn"
              onClick={() => setShowInfo((s) => !s)}
            >
              {showInfo ? 'Hide info' : 'Item info'}
              <span className="kbd-hint"> (F)</span>
            </button>
            {showInfo && isSpoilerShielded && (
              <button
                type="button"
                className="btn-link stage-ctrl-btn"
                onClick={() => setRevealAllInfo(true)}
              >
                Reveal all
              </button>
            )}
            <AudioButton text={term} title="Listen to pronunciation (J)" />
          </div>
          <div className="stage-controls-right">
            <button type="button" className="btn-link stage-ctrl-btn" onClick={handleRetry}>
              ↺ Retry<span className="kbd-hint"> (Backspace)</span>
            </button>
            <button
              type="button"
              className={`btn-link stage-ctrl-btn stage-ctrl-next ${
                wrongAdvanceLocked ? 'advance-locked' : ''
              }`}
              disabled={wrongAdvanceLocked}
              onClick={advanceToNext}
            >
              Next<span className="kbd-hint"> (Enter)</span> →
            </button>
          </div>
        </div>
      )}

      {isLocked && showInfo && (
        <ItemInfoPanel
          item={current.item}
          curriculum={curriculum}
          dictionary={dictionary}
          settings={settings}
          note={notesMap[current.item.key]}
          section={infoSection}
          onAddUserDefinition={onAddUserDefinition}
          onRemoveUserDefinition={onRemoveUserDefinition}
          onToggleExamplePinyin={onToggleExamplePinyin}
          onInspectChar={onInspectChar}
        />
      )}

      {showAcceptModal && current.qKind === 'meaning' && grade?.status === 'incorrect' && (
        <AcceptAnswerModal
          item={current.item}
          initialAnswer={answer}
          hidePinyin={isSpoilerShielded}
          onConfirm={handleConfirmAcceptAnswer}
          onClose={() => setShowAcceptModal(false)}
        />
      )}
    </div>
  )
}
