'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  buildPayloadBackup,
  downloadJsonFile,
  parseBackupJson,
} from '@/lib/backup'
import {
  getBucketForItem,
  getItemDisplayTerm,
  HSK_LEVELS,
  loadCurriculum,
  type CurriculumData,
} from '@/lib/curriculum'
import {
  buildFsrsMapFromAnki,
  bumpDailyStreak,
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  getStudyDayKey,
  graduateLessonItem,
  hasLocalSrs,
  isItemDueToday,
  loadAnkiProgress,
  loadLocalNotes,
  loadLocalSettings,
  loadLocalSrs,
  loadLocalStats,
  makeAllLearnedDueToday,
  recordReviewOutcome,
  saveLocalNotes,
  saveLocalSettings,
  saveLocalSrs,
  saveLocalStats,
  toggleRetireItem,
} from '@/lib/fsrs'
import type {
  AnkiProgressData,
  CloudUserInfo,
  FsrsRecord,
  HskBucket,
  LearnerStats,
  StudyItem,
  StudyNoteRecord,
  UserSettings,
} from '@/lib/types'
import { appendUserDefinitions, removeUserDefinitionFromRaw } from '@/lib/userDefinitions'
import { BrowseView } from './BrowseView'
import { Dashboard } from './Dashboard'
import { ItemDetailModal } from './ItemDetailModal'
import { LessonSession } from './LessonSession'
import { QuizEngine } from './QuizEngine'
import { SettingsModal } from './SettingsModal'

type ViewMode = 'dashboard' | 'lessons' | 'reviews' | 'browse' | 'picker'

function groupRecordsByBucket(
  srsMap: Record<string, FsrsRecord>,
  curriculum: CurriculumData,
  onlyBuckets?: Set<HskBucket>,
): Partial<Record<HskBucket, Record<string, FsrsRecord>>> {
  const result: Partial<Record<HskBucket, Record<string, FsrsRecord>>> = {}
  const targetBuckets = onlyBuckets ? Array.from(onlyBuckets) : [...HSK_LEVELS]
  for (const b of targetBuckets) {
    result[b] = {}
  }
  for (const [key, rec] of Object.entries(srsMap)) {
    const item = curriculum.itemsByKey.get(key)
    if (!item) continue
    const b = getBucketForItem(item)
    if (onlyBuckets && !onlyBuckets.has(b)) continue
    if (!result[b]) result[b] = {}
    result[b]![key] = rec
  }
  return result
}

export function VocabApp() {
  const [curriculum, setCurriculum] = useState<CurriculumData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [user, setUser] = useState<CloudUserInfo | null>(null)
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'saved' | 'error'>('idle')

  const [srsMap, setSrsMap] = useState<Record<string, FsrsRecord>>({})
  const [notesMap, setNotesMap] = useState<Record<string, StudyNoteRecord>>({})
  const [settings, setSettings] = useState<UserSettings>(() => ({ ...DEFAULT_SETTINGS }))
  const [stats, setStats] = useState<LearnerStats>(() => ({ ...DEFAULT_STATS }))
  const [ankiProgress, setAnkiProgress] = useState<AnkiProgressData | null>(null)

  const [view, setView] = useState<ViewMode>('dashboard')
  const [browseHsk, setBrowseHsk] = useState<string>('all')
  const [browseKey, setBrowseKey] = useState(0)
  const [showSettings, setShowSettings] = useState(false)
  const [inspectedItem, setInspectedItem] = useState<StudyItem | null>(null)

  const [activeLessonBatch, setActiveLessonBatch] = useState<StudyItem[]>([])
  const [activeReviewBatch, setActiveReviewBatch] = useState<StudyItem[]>([])
  const [dayTick, setDayTick] = useState(() => getStudyDayKey())

  const srsMapRef = useRef(srsMap)
  srsMapRef.current = srsMap
  const notesMapRef = useRef(notesMap)
  notesMapRef.current = notesMap
  const statsRef = useRef(stats)
  statsRef.current = stats

  // Apply system / light / dark theme
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const resolved =
        settings.theme === 'system' ? (mq.matches ? 'dark' : 'light') : settings.theme
      document.documentElement.dataset.theme = resolved
    }
    apply()
    if (settings.theme === 'system') {
      mq.addEventListener('change', apply)
      return () => mq.removeEventListener('change', apply)
    }
  }, [settings.theme])

  // Refresh local study day rollover periodically
  useEffect(() => {
    const id = window.setInterval(() => setDayTick(getStudyDayKey()), 60_000)
    return () => window.clearInterval(id)
  }, [])

  // Helper to push touched buckets + settings/stats to Payload (Figma Cloud) when signed in
  const syncToCloud = useCallback(
    async (payload: {
      settings?: UserSettings
      stats?: LearnerStats
      learnedCount?: number
      buckets?: Partial<Record<HskBucket, Record<string, FsrsRecord>>>
    }) => {
      if (!user) return
      setSyncStatus('syncing')
      try {
        const res = await fetch('/study-api/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
        setSyncStatus(res.ok ? 'saved' : 'error')
      } catch {
        setSyncStatus('error')
      }
    },
    [user],
  )

  // Initial load: curriculum & local cache immediately; Payload Cloud state in background (never blocks UI)
  useEffect(() => {
    let cancelled = false
    let cloudHydrated = false

    // Hydrate local browser cache immediately for instant render
    const localSrs = loadLocalSrs()
    const localSettings = loadLocalSettings()
    const localNotes = loadLocalNotes()
    const localStats = loadLocalStats()
    setSrsMap(localSrs)
    setSettings(localSettings)
    setNotesMap(localNotes)
    setStats(localStats)

    const curriculumReady = Promise.all([loadCurriculum(), loadAnkiProgress()])
      .then(([curr, anki]) => {
        if (cancelled) return null
        setCurriculum(curr)
        if (anki) {
          setAnkiProgress(anki)
          // Fresh local guest browser session: seed from anki_progress.json immediately unless cloud already hydrated
          if (!cloudHydrated && !hasLocalSrs()) {
            const seeded = buildFsrsMapFromAnki(anki, true)
            setSrsMap(seeded)
            saveLocalSrs(seeded)
          }
        }
        return { curr, anki }
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : String(err))
        return null
      })

    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => controller.abort(), 12_000)

    fetch('/study-api/state', { signal: controller.signal, cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .finally(() => window.clearTimeout(timeoutId))
      .then(async (cloud) => {
        if (cancelled || !cloud?.authenticated || !cloud.user) return
        cloudHydrated = true
        setUser(cloud.user)
        const cloudSrs = (cloud.srsMap ?? {}) as Record<string, FsrsRecord>
        const hasCloudData = Object.keys(cloudSrs).length > 0 || cloud.hasCloudProfile

        if (hasCloudData) {
          setSrsMap(cloudSrs)
          saveLocalSrs(cloudSrs)
          if (cloud.settings) {
            setSettings(cloud.settings)
            saveLocalSettings(cloud.settings)
          }
          if (cloud.stats) {
            setStats(cloud.stats)
            saveLocalStats(cloud.stats)
          }
          if (cloud.notes) {
            setNotesMap(cloud.notes)
            saveLocalNotes(cloud.notes)
          }
          setSyncStatus('saved')
          return
        }

        const ready = await curriculumReady
        if (cancelled || !ready) return
        const { curr, anki } = ready

        if (Object.keys(localSrs).length > 0) {
          // Migrate existing local guest progress & custom definitions into freshly authenticated cloud profile
          const buckets = groupRecordsByBucket(localSrs, curr)
          fetch('/study-api/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              settings: localSettings,
              stats: localStats,
              learnedCount: Object.keys(localSrs).length,
              buckets,
            }),
          })
            .then((r) => setSyncStatus(r.ok ? 'saved' : 'error'))
            .catch(() => setSyncStatus('error'))
          for (const localNote of Object.values(localNotes)) {
            if (localNote.customSynonyms?.trim() || localNote.mnemonic?.trim()) {
              void fetch('/study-api/note', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  itemKey: localNote.itemKey,
                  term: localNote.term,
                  customSynonyms: localNote.customSynonyms ?? '',
                  mnemonic: localNote.mnemonic ?? '',
                }),
              }).catch(() => undefined)
            }
          }
        } else if (anki) {
          // Fresh account with no saved progress yet: seed lossless Anki FSRS progress
          const seeded = buildFsrsMapFromAnki(anki, true)
          setSrsMap(seeded)
          saveLocalSrs(seeded)
          const buckets = groupRecordsByBucket(seeded, curr)
          fetch('/study-api/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              settings: localSettings,
              stats: localStats,
              learnedCount: Object.keys(seeded).length,
              buckets,
            }),
          })
            .then((r) => setSyncStatus(r.ok ? 'saved' : 'error'))
            .catch(() => setSyncStatus('error'))
        }
      })

    return () => {
      cancelled = true
      controller.abort()
      window.clearTimeout(timeoutId)
    }
  }, [])

  const handleUpdateSettings = useCallback(
    (next: UserSettings) => {
      setSettings(next)
      saveLocalSettings(next)
      void syncToCloud({ settings: next })
    },
    [syncToCloud],
  )

  const nextLessonBatch = useMemo(() => {
    if (!curriculum) return []
    const batch: StudyItem[] = []
    for (const item of curriculum.queue) {
      if (!srsMap[item.key]) {
        batch.push(item)
        if (batch.length >= settings.lessonBatchSize) break
      }
    }
    return batch
  }, [curriculum, srsMap, settings.lessonBatchSize])

  const dueReviews = useMemo(() => {
    if (!curriculum) return []
    const due: StudyItem[] = []
    for (const rec of Object.values(srsMap)) {
      if (isItemDueToday(rec, dayTick)) {
        const item = curriculum.itemsByKey.get(rec.key)
        if (item) due.push(item)
      }
    }
    due.sort((a, b) => a.queueIndex - b.queueIndex)
    return due
  }, [curriculum, srsMap, dayTick])

  const startLessons = useCallback(() => {
    if (nextLessonBatch.length === 0) return
    setActiveLessonBatch(nextLessonBatch)
    setView('lessons')
  }, [nextLessonBatch])

  const startCustomLessons = useCallback((chosen: StudyItem[]) => {
    if (chosen.length === 0) return
    setActiveLessonBatch(chosen)
    setView('lessons')
  }, [])

  const startReviews = useCallback(() => {
    if (dueReviews.length === 0) return
    setActiveReviewBatch(dueReviews)
    setView('reviews')
  }, [dueReviews])

  const handleReviewEarly = useCallback(() => {
    if (!curriculum) return
    const next = makeAllLearnedDueToday(srsMapRef.current)
    setSrsMap(next)
    saveLocalSrs(next)
    const due: StudyItem[] = []
    for (const rec of Object.values(next)) {
      if (isItemDueToday(rec)) {
        const item = curriculum.itemsByKey.get(rec.key)
        if (item) due.push(item)
      }
    }
    due.sort((a, b) => a.queueIndex - b.queueIndex)
    setActiveReviewBatch(due)
    setView('reviews')
    void syncToCloud({
      learnedCount: Object.keys(next).length,
      buckets: groupRecordsByBucket(next, curriculum),
    })
  }, [curriculum, syncToCloud])

  const handleGraduateItem = useCallback(
    (item: StudyItem) => {
      const outcome = graduateLessonItem(srsMapRef.current, item.key)
      setSrsMap(outcome.nextMap)
      saveLocalSrs(outcome.nextMap)

      const nextStats = bumpDailyStreak(statsRef.current)
      setStats(nextStats)
      saveLocalStats(nextStats)

      if (curriculum) {
        const bucket = getBucketForItem(item)
        void syncToCloud({
          stats: nextStats,
          learnedCount: Object.keys(outcome.nextMap).length,
          buckets: groupRecordsByBucket(outcome.nextMap, curriculum, new Set([bucket])),
        })
      }
      return { intervalDays: outcome.intervalDays, passed: true }
    },
    [curriculum, syncToCloud],
  )

  const previewReviewOutcome = useCallback(
    (item: StudyItem, wrongCount: number) => {
      const preview = recordReviewOutcome(
        srsMapRef.current,
        item.key,
        wrongCount,
        settings.desiredRetention,
      )
      return { intervalDays: preview.intervalDays, passed: preview.passed }
    },
    [settings.desiredRetention],
  )

  const handleReviewOutcome = useCallback(
    (item: StudyItem, wrongCount: number) => {
      const outcome = recordReviewOutcome(
        srsMapRef.current,
        item.key,
        wrongCount,
        settings.desiredRetention,
      )
      setSrsMap(outcome.nextMap)
      saveLocalSrs(outcome.nextMap)

      const nextStats = bumpDailyStreak(statsRef.current)
      setStats(nextStats)
      saveLocalStats(nextStats)

      if (curriculum) {
        const bucket = getBucketForItem(item)
        void syncToCloud({
          stats: nextStats,
          learnedCount: Object.keys(outcome.nextMap).length,
          buckets: groupRecordsByBucket(outcome.nextMap, curriculum, new Set([bucket])),
        })
      }
      return { intervalDays: outcome.intervalDays, passed: outcome.passed }
    },
    [curriculum, settings.desiredRetention, syncToCloud],
  )

  const handleToggleRetire = useCallback(
    (item: StudyItem, retired: boolean) => {
      const next = toggleRetireItem(srsMapRef.current, item.key, retired)
      setSrsMap(next)
      saveLocalSrs(next)
      if (curriculum) {
        const bucket = getBucketForItem(item)
        void syncToCloud({
          learnedCount: Object.keys(next).length,
          buckets: groupRecordsByBucket(next, curriculum, new Set([bucket])),
        })
      }
    },
    [curriculum, syncToCloud],
  )

  const handleSaveNote = useCallback(
    (item: StudyItem, customSynonyms: string, mnemonic: string) => {
      const term = getItemDisplayTerm(item)
      const cleanedSyn = customSynonyms.trim()
      const cleanedMnem = mnemonic.trim()

      setNotesMap((prev) => {
        const next = { ...prev }
        if (!cleanedSyn && !cleanedMnem) {
          delete next[item.key]
        } else {
          next[item.key] = {
            ...prev[item.key],
            itemKey: item.key,
            term,
            customSynonyms: cleanedSyn,
            mnemonic: cleanedMnem,
          }
        }
        saveLocalNotes(next)
        return next
      })

      if (user) {
        setSyncStatus('syncing')
        fetch('/study-api/note', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            itemKey: item.key,
            term,
            customSynonyms: cleanedSyn,
            mnemonic: cleanedMnem,
          }),
        })
          .then((r) => setSyncStatus(r.ok ? 'saved' : 'error'))
          .catch(() => setSyncStatus('error'))
      }
    },
    [user],
  )

  const handleAddUserDefinition = useCallback(
    (item: StudyItem, rawInput: string) => {
      const existing = notesMapRef.current[item.key]
      const { nextRaw, added } = appendUserDefinitions(existing?.customSynonyms, rawInput)
      if (added.length === 0) return
      handleSaveNote(item, nextRaw, existing?.mnemonic ?? '')
    },
    [handleSaveNote],
  )

  const handleRemoveUserDefinition = useCallback(
    (item: StudyItem, definition: string) => {
      const existing = notesMapRef.current[item.key]
      const nextRaw = removeUserDefinitionFromRaw(existing?.customSynonyms, definition)
      if (nextRaw === (existing?.customSynonyms ?? '')) return
      handleSaveNote(item, nextRaw, existing?.mnemonic ?? '')
    },
    [handleSaveNote],
  )

  const handleImportAnki = useCallback(
    (includeHanzi: boolean) => {
      if (!ankiProgress || !curriculum) return
      const imported = buildFsrsMapFromAnki(ankiProgress, includeHanzi)
      setSrsMap(imported)
      saveLocalSrs(imported)
      setDayTick(getStudyDayKey())
      setView('dashboard')
      void syncToCloud({
        learnedCount: Object.keys(imported).length,
        buckets: groupRecordsByBucket(imported, curriculum),
      })
    },
    [ankiProgress, curriculum, syncToCloud],
  )

  const handleExportProgress = useCallback(() => {
    const today = getStudyDayKey()
    const backup = buildPayloadBackup(srsMapRef.current, notesMapRef.current, settings, statsRef.current)
    downloadJsonFile(backup, `chinese-vocab-progress-${today}.json`)
  }, [settings])

  const handleImportProgress = useCallback(
    (rawText: string): string => {
      if (!curriculum) throw new Error('Curriculum still loading.')
      const imported = parseBackupJson(rawText)

      setSrsMap(imported.srsMap)
      saveLocalSrs(imported.srsMap)

      const nextSettings = imported.settings ?? settings
      if (imported.settings) {
        setSettings(imported.settings)
        saveLocalSettings(imported.settings)
      }

      const nextStats = imported.stats ?? statsRef.current
      if (imported.stats) {
        setStats(imported.stats)
        saveLocalStats(imported.stats)
      }

      let hydratedNotes: Record<string, StudyNoteRecord> | undefined
      if (imported.notes) {
        hydratedNotes = {}
        for (const [key, note] of Object.entries(imported.notes)) {
          const item = curriculum.itemsByKey.get(key)
          const term = note.term || (item ? getItemDisplayTerm(item) : key)
          hydratedNotes[key] = { ...note, itemKey: key, term }
        }
        setNotesMap(hydratedNotes)
        saveLocalNotes(hydratedNotes)
      }

      setDayTick(getStudyDayKey())
      setView('dashboard')

      void syncToCloud({
        settings: imported.settings ? nextSettings : undefined,
        stats: imported.stats ? nextStats : undefined,
        learnedCount: imported.itemCount,
        buckets: groupRecordsByBucket(imported.srsMap, curriculum),
      })

      if (user && hydratedNotes) {
        for (const note of Object.values(hydratedNotes)) {
          void fetch('/study-api/note', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              itemKey: note.itemKey,
              term: note.term,
              customSynonyms: note.customSynonyms ?? '',
              mnemonic: note.mnemonic ?? '',
            }),
          }).catch(() => undefined)
        }
      }

      const noteSuffix =
        imported.noteCount > 0
          ? ` and ${imported.noteCount} note/definition ${imported.noteCount === 1 ? 'entry' : 'entries'}`
          : ''
      return `Imported ${imported.itemCount.toLocaleString()} items${noteSuffix}.`
    },
    [curriculum, settings, syncToCloud, user],
  )

  const handleMakeAllDue = useCallback(() => {
    if (!curriculum) return
    const next = makeAllLearnedDueToday(srsMapRef.current)
    setSrsMap(next)
    saveLocalSrs(next)
    setDayTick(getStudyDayKey())
    void syncToCloud({
      learnedCount: Object.keys(next).length,
      buckets: groupRecordsByBucket(next, curriculum),
    })
  }, [curriculum, syncToCloud])

  const handleResetProgress = useCallback(() => {
    setSrsMap({})
    saveLocalSrs({})
    setStats({ ...DEFAULT_STATS })
    saveLocalStats({ ...DEFAULT_STATS })
    setView('dashboard')
    if (user) {
      setSyncStatus('syncing')
      fetch('/study-api/reset', { method: 'POST' })
        .then((r) => setSyncStatus(r.ok ? 'saved' : 'error'))
        .catch(() => setSyncStatus('error'))
    }
  }, [user])

  const handleInspectChar = useCallback(
    (hanziChar: string) => {
      if (!curriculum) return
      const item = curriculum.itemsByKey.get(`hanzi:${hanziChar}`)
      if (item) setInspectedItem(item)
    },
    [curriculum],
  )

  if (loadError) {
    return <div className="loading-screen">{loadError}</div>
  }

  if (!curriculum) {
    return <div className="loading-screen">Loading curriculum...</div>
  }

  const learnedCount = Object.keys(srsMap).length
  const inSession = view === 'lessons' || view === 'reviews'

  return (
    <div className="app-shell">
      {!inSession && (
        <header className="topbar">
          <div className="topbar-inner">
            <button type="button" className="brand" onClick={() => setView('dashboard')}>
              Chinese Vocab
            </button>
            <nav className="nav-links">
              <button
                type="button"
                className={`nav-link ${view === 'dashboard' ? 'active' : ''}`}
                onClick={() => setView('dashboard')}
              >
                Dashboard
              </button>
              <button
                type="button"
                className={`nav-link ${view === 'browse' ? 'active' : ''}`}
                onClick={() => {
                  setBrowseHsk('all')
                  setBrowseKey((k) => k + 1)
                  setView('browse')
                }}
              >
                Browse
              </button>
              <button
                type="button"
                className="nav-link"
                onClick={() => setShowSettings(true)}
              >
                Settings
              </button>
              <a
                href="/admin"
                className={`nav-link cloud-pill ${user ? 'synced' : ''}`}
                title={user ? `Synced (${user.figmaHandle || user.email})` : 'Sign in for cloud sync'}
              >
                {user ? (syncStatus === 'syncing' ? 'Syncing…' : 'Cloud ✓') : 'Sign in'}
              </a>
            </nav>
          </div>
        </header>
      )}

      {view === 'dashboard' && (
        <main className="main-container">
          <Dashboard
            curriculum={curriculum}
            srsMap={srsMap}
            batchSize={settings.lessonBatchSize}
            nextLessonBatch={nextLessonBatch}
            dueReviews={dueReviews}
            onChangeBatchSize={(lessonBatchSize) =>
              handleUpdateSettings({ ...settings, lessonBatchSize })
            }
            onStartLessons={startLessons}
            onPickLessons={() => {
              setBrowseHsk('all')
              setBrowseKey((k) => k + 1)
              setView('picker')
            }}
            onStartReviews={startReviews}
            onReviewEarly={handleReviewEarly}
            onBrowseLevel={(lvl) => {
              setBrowseHsk(lvl)
              setBrowseKey((k) => k + 1)
              setView('browse')
            }}
          />
        </main>
      )}

      {(view === 'browse' || view === 'picker') && (
        <main className="main-container">
          <BrowseView
            key={`${view}-${browseKey}`}
            mode={view}
            curriculum={curriculum}
            srsMap={srsMap}
            notesMap={notesMap}
            initialHsk={browseHsk}
            onSelectItem={setInspectedItem}
            onStartCustomLesson={startCustomLessons}
            onBack={() => setView('dashboard')}
          />
        </main>
      )}

      {view === 'lessons' && (
        <LessonSession
          batch={activeLessonBatch}
          curriculum={curriculum}
          settings={settings}
          notesMap={notesMap}
          onGraduateItem={handleGraduateItem}
          onSaveNote={handleSaveNote}
          onAddUserDefinition={handleAddUserDefinition}
          onRemoveUserDefinition={handleRemoveUserDefinition}
          onExit={() => {
            setDayTick(getStudyDayKey())
            setView('dashboard')
          }}
          onStartNextBatch={startLessons}
          onInspectChar={handleInspectChar}
        />
      )}

      {view === 'reviews' && (
        <QuizEngine
          mode="review"
          items={activeReviewBatch}
          curriculum={curriculum}
          settings={settings}
          notesMap={notesMap}
          onAddUserDefinition={handleAddUserDefinition}
          onRemoveUserDefinition={handleRemoveUserDefinition}
          previewItemOutcome={previewReviewOutcome}
          onItemComplete={handleReviewOutcome}
          onExit={() => {
            setDayTick(getStudyDayKey())
            setView('dashboard')
          }}
          onInspectChar={handleInspectChar}
        />
      )}

      {inspectedItem && (
        <ItemDetailModal
          item={inspectedItem}
          curriculum={curriculum}
          settings={settings}
          record={srsMap[inspectedItem.key]}
          note={notesMap[inspectedItem.key]}
          onLearn={() => {
            const batch: StudyItem[] = []
            const added = new Set<string>()
            if (inspectedItem.kind === 'vocab') {
              for (const ch of inspectedItem.data.hanzi) {
                const hz = curriculum.itemsByKey.get(`hanzi:${ch}`)
                if (hz && !srsMap[hz.key] && !added.has(hz.key)) {
                  added.add(hz.key)
                  batch.push(hz)
                }
              }
            }
            batch.push(inspectedItem)
            setInspectedItem(null)
            startCustomLessons(batch)
          }}
          onToggleRetire={(retired) => handleToggleRetire(inspectedItem, retired)}
          onSaveNote={handleSaveNote}
          onAddUserDefinition={handleAddUserDefinition}
          onRemoveUserDefinition={handleRemoveUserDefinition}
          onInspectChar={handleInspectChar}
          onClose={() => setInspectedItem(null)}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={settings}
          learnedCount={learnedCount}
          user={user}
          syncStatus={syncStatus}
          ankiProgress={ankiProgress}
          onUpdateSettings={handleUpdateSettings}
          onImportAnki={handleImportAnki}
          onExportProgress={handleExportProgress}
          onImportProgress={handleImportProgress}
          onMakeAllDue={handleMakeAllDue}
          onResetProgress={handleResetProgress}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  )
}
