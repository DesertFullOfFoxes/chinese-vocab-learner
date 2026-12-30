import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  buildPayloadBackup,
  downloadJsonFile,
  parseBackupJson,
} from '../lib/backup'
import {
  getItemDisplayTerm,
  loadCurriculum,
  loadDictionary,
  remapNotesMapKeys,
  remapSrsMapKeys,
  type CurriculumData,
} from '../lib/curriculum'
import {
  buildFsrsMapFromAnki,
  bumpDailyStreak,
  DEFAULT_STATS,
  getStudyDayKey,
  graduateLessonItem,
  isItemDueToday,
  loadAnkiProgress,
  loadLocalNotes,
  loadLocalSettings,
  loadLocalSrs,
  loadLocalStats,
  normalizeFontFamily,
  normalizeFontWeight,
  recordReviewOutcome,
  saveLocalNotes,
  saveLocalSettings,
  saveLocalSrs,
  saveLocalStats,
  toggleRetireItem,
  unburnItem,
} from '../lib/fsrs'
import {
  hasSeededPrototype,
  makeSampleReviewsDueToday,
  markPrototypeSeeded,
  normalizePrototypeAnkiSeed,
  PROTOTYPE_USER,
  PROTOTYPE_USER_ID,
} from '../lib/prototypeStore'
import type {
  AnkiProgressData,
  DictionaryMap,
  FsrsRecord,
  LearnerStats,
  StudyItem,
  StudyNoteRecord,
  UserSettings,
} from '../lib/types'
import { appendUserDefinitions, removeUserDefinitionFromRaw } from '../lib/userDefinitions'
import { BrowseView } from './BrowseView'
import { CommandPalette } from './CommandPalette'
import { Dashboard, type BrowseStatusFilter } from './Dashboard'
import {
  BrandSeal,
  IconAlert,
  IconBook,
  IconFlame,
  IconHome,
  IconPlusSquare,
  IconSearch,
  IconSliders,
  IconSpark,
} from './Icons'
import { ItemDetailDrawer } from './ItemDetailDrawer'
import { LessonSession } from './LessonSession'
import { LoggedOutView } from './LoggedOutView'
import { QuizEngine } from './QuizEngine'
import { SettingsView, type SettingsSection } from './SettingsView'

type ViewMode = 'dashboard' | 'lessons' | 'reviews' | 'browse' | 'picker' | 'settings'

export function VocabApp() {
  const [curriculum, setCurriculum] = useState<CurriculumData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [signedIn, setSignedIn] = useState(true)
  const [simulateSyncError, setSimulateSyncError] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)

  const [srsMap, setSrsMap] = useState<Record<string, FsrsRecord>>(() =>
    loadLocalSrs(PROTOTYPE_USER_ID),
  )
  const [notesMap, setNotesMap] = useState<Record<string, StudyNoteRecord>>(() =>
    loadLocalNotes(PROTOTYPE_USER_ID),
  )
  const [settings, setSettings] = useState<UserSettings>(() =>
    loadLocalSettings(PROTOTYPE_USER_ID),
  )
  const [stats, setStats] = useState<LearnerStats>(() => {
    const saved = loadLocalStats(PROTOTYPE_USER_ID)
    if (saved.totalReviews === 0 && !hasSeededPrototype()) {
      return { totalReviews: 412, streakDays: 14, lastStudyDay: getStudyDayKey() }
    }
    return saved
  })
  const [ankiProgress, setAnkiProgress] = useState<AnkiProgressData | null>(null)
  const [dictionary, setDictionary] = useState<DictionaryMap | null>(null)

  const [view, setView] = useState<ViewMode>('dashboard')
  const [browseHsk, setBrowseHsk] = useState<string>('all')
  const [browseStatus, setBrowseStatus] = useState<BrowseStatusFilter>('all')
  const [browseKey, setBrowseKey] = useState(0)
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('study')
  const [showPalette, setShowPalette] = useState(false)

  // Dossier Drawer navigation history stack!
  const [drawerStack, setDrawerStack] = useState<StudyItem[]>([])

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

  useEffect(() => {
    document.documentElement.dataset.fontWeight = normalizeFontWeight(settings.fontWeight)
  }, [settings.fontWeight])

  useEffect(() => {
    const family = normalizeFontFamily(settings.fontFamily)
    document.documentElement.dataset.fontFamily = family

    const loadStylesheet = (id: string, href: string) => {
      if (document.getElementById(id)) return
      const link = document.createElement('link')
      link.id = id
      link.rel = 'stylesheet'
      link.href = href
      document.head.appendChild(link)
    }

    if (family === 'serif') {
      loadStylesheet(
        'cjk-font-serif',
        'https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@300;400;600;700&display=swap',
      )
    } else if (family === 'kai') {
      loadStylesheet(
        'cjk-font-kai',
        'https://cdn.jsdelivr.net/npm/lxgw-wenkai-screen-web/style.css',
      )
    }
  }, [settings.fontFamily])

  useEffect(() => {
    const id = window.setInterval(() => setDayTick(getStudyDayKey()), 60_000)
    return () => window.clearInterval(id)
  }, [])

  // Global Cmd/Ctrl+K shortcut for Quick Lookup outside active sessions
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (view === 'lessons' || view === 'reviews' || !signedIn) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setShowPalette((prev) => !prev)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view, signedIn])

  // Load curriculum + Anki progress (auto-seeds on very first prototype visit so every view has rich real data)
  useEffect(() => {
    let cancelled = false

    loadCurriculum()
      .then((curr) => {
        if (cancelled) return
        setCurriculum(curr)

        // Remap any legacy merged homograph keys
        if (curr.vocabKeyAliases.size > 0) {
          const srsRemap = remapSrsMapKeys(srsMapRef.current, curr.vocabKeyAliases)
          if (srsRemap.changed) {
            srsMapRef.current = srsRemap.map
            setSrsMap(srsRemap.map)
            saveLocalSrs(PROTOTYPE_USER_ID, srsRemap.map)
          }
          const notesRemap = remapNotesMapKeys(notesMapRef.current, curr.vocabKeyAliases)
          if (notesRemap.changed) {
            notesMapRef.current = notesRemap.map
            setNotesMap(notesRemap.map)
            saveLocalNotes(PROTOTYPE_USER_ID, notesRemap.map)
          }
        }

        // Load Anki progress for Settings + auto-seed fresh prototype browser
        void loadAnkiProgress().then((anki) => {
          if (cancelled || !anki) return
          setAnkiProgress(anki)
          if (!hasSeededPrototype() && Object.keys(srsMapRef.current).length === 0) {
            const rawSeeded = remapSrsMapKeys(
              buildFsrsMapFromAnki(anki, true),
              curr.vocabKeyAliases,
            ).map
            const seeded = normalizePrototypeAnkiSeed(rawSeeded)
            srsMapRef.current = seeded
            setSrsMap(seeded)
            saveLocalSrs(PROTOTYPE_USER_ID, seeded)
            saveLocalStats(PROTOTYPE_USER_ID, statsRef.current)
            markPrototypeSeeded()
          }
        })
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : String(err))
      })

    return () => {
      cancelled = true
    }
  }, [])

  // Lazy-load CC-CEDICT dictionary when enabled
  useEffect(() => {
    if (!settings.showDictionary || dictionary || !signedIn) return
    let cancelled = false
    loadDictionary()
      .then((dict) => {
        if (!cancelled) setDictionary(dict)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [settings.showDictionary, dictionary, signedIn])

  const handleUpdateSettings = useCallback((next: UserSettings) => {
    setSettings(next)
    saveLocalSettings(PROTOTYPE_USER_ID, next)
  }, [])

  const handleToggleExamplePinyin = useCallback(() => {
    setSettings((prev) => {
      const next: UserSettings = { ...prev, showExamplePinyin: !prev.showExamplePinyin }
      saveLocalSettings(PROTOTYPE_USER_ID, next)
      return next
    })
  }, [])

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true)
    setDayTick(getStudyDayKey())
    window.setTimeout(() => setIsRefreshing(false), 320)
  }, [])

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

  const burnedCount = useMemo(
    () => Object.values(srsMap).filter((r) => r.burned).length,
    [srsMap],
  )

  const startLessons = useCallback(() => {
    if (nextLessonBatch.length === 0) return
    setDrawerStack([])
    setActiveLessonBatch(nextLessonBatch)
    setView('lessons')
  }, [nextLessonBatch])

  const startCustomLessons = useCallback((chosen: StudyItem[]) => {
    if (chosen.length === 0) return
    setDrawerStack([])
    setActiveLessonBatch(chosen)
    setView('lessons')
  }, [])

  const startReviews = useCallback(() => {
    if (dueReviews.length === 0) return
    setDrawerStack([])
    setActiveReviewBatch(dueReviews)
    setView('reviews')
  }, [dueReviews])

  const handleGraduateItem = useCallback((item: StudyItem) => {
    const outcome = graduateLessonItem(srsMapRef.current, item.key)
    srsMapRef.current = outcome.nextMap
    setSrsMap(outcome.nextMap)
    saveLocalSrs(PROTOTYPE_USER_ID, outcome.nextMap)

    const nextStats = bumpDailyStreak(statsRef.current)
    statsRef.current = nextStats
    setStats(nextStats)
    saveLocalStats(PROTOTYPE_USER_ID, nextStats)

    return { intervalDays: outcome.intervalDays, passed: true }
  }, [])

  const previewReviewOutcome = useCallback(
    (item: StudyItem, wrongCount: number) => {
      const preview = recordReviewOutcome(
        srsMapRef.current,
        item.key,
        wrongCount,
        settings.desiredRetention,
      )
      return {
        intervalDays: preview.intervalDays,
        passed: preview.passed,
        burned: preview.burned,
      }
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
      srsMapRef.current = outcome.nextMap
      setSrsMap(outcome.nextMap)
      saveLocalSrs(PROTOTYPE_USER_ID, outcome.nextMap)

      const nextStats = bumpDailyStreak(statsRef.current)
      statsRef.current = nextStats
      setStats(nextStats)
      saveLocalStats(PROTOTYPE_USER_ID, nextStats)

      return {
        intervalDays: outcome.intervalDays,
        passed: outcome.passed,
        burned: outcome.burned,
      }
    },
    [settings.desiredRetention],
  )

  const handleToggleRetire = useCallback((item: StudyItem, retired: boolean) => {
    const next = toggleRetireItem(srsMapRef.current, item.key, retired)
    srsMapRef.current = next
    setSrsMap(next)
    saveLocalSrs(PROTOTYPE_USER_ID, next)
  }, [])

  const handleUnburn = useCallback((item: StudyItem) => {
    const next = unburnItem(srsMapRef.current, item.key)
    srsMapRef.current = next
    setSrsMap(next)
    saveLocalSrs(PROTOTYPE_USER_ID, next)
  }, [])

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
        saveLocalNotes(PROTOTYPE_USER_ID, next)
        return next
      })
    },
    [],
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
      const imported = normalizePrototypeAnkiSeed(
        remapSrsMapKeys(buildFsrsMapFromAnki(ankiProgress, includeHanzi), curriculum.vocabKeyAliases)
          .map,
      )
      srsMapRef.current = imported
      setSrsMap(imported)
      saveLocalSrs(PROTOTYPE_USER_ID, imported)
      setDayTick(getStudyDayKey())
      setView('dashboard')
    },
    [ankiProgress, curriculum],
  )

  const handleExportProgress = useCallback(() => {
    const today = getStudyDayKey()
    const backup = buildPayloadBackup(
      srsMapRef.current,
      notesMapRef.current,
      settings,
      statsRef.current,
    )
    downloadJsonFile(backup, `chinese-vocab-progress-${today}.json`)
  }, [settings])

  const handleImportProgress = useCallback(
    (rawText: string): string => {
      if (!curriculum) throw new Error('Curriculum still loading.')
      const imported = parseBackupJson(rawText)
      const remappedSrs = remapSrsMapKeys(imported.srsMap, curriculum.vocabKeyAliases).map
      const importedItemCount = Object.keys(remappedSrs).length

      srsMapRef.current = remappedSrs
      setSrsMap(remappedSrs)
      saveLocalSrs(PROTOTYPE_USER_ID, remappedSrs)

      if (imported.settings) {
        setSettings(imported.settings)
        saveLocalSettings(PROTOTYPE_USER_ID, imported.settings)
      }
      if (imported.stats) {
        statsRef.current = imported.stats
        setStats(imported.stats)
        saveLocalStats(PROTOTYPE_USER_ID, imported.stats)
      }

      let hydratedNotes: Record<string, StudyNoteRecord> | undefined
      if (imported.notes) {
        const remappedNotes = remapNotesMapKeys(imported.notes, curriculum.vocabKeyAliases).map
        hydratedNotes = {}
        for (const [key, note] of Object.entries(remappedNotes)) {
          const item = curriculum.itemsByKey.get(key)
          const term = note.term || (item ? getItemDisplayTerm(item) : key)
          hydratedNotes[key] = { ...note, itemKey: key, term }
        }
        notesMapRef.current = hydratedNotes
        setNotesMap(hydratedNotes)
        saveLocalNotes(PROTOTYPE_USER_ID, hydratedNotes)
      }

      setDayTick(getStudyDayKey())
      setView('dashboard')

      const noteCount = hydratedNotes ? Object.keys(hydratedNotes).length : 0
      const noteSuffix =
        noteCount > 0
          ? ` and ${noteCount} note/definition ${noteCount === 1 ? 'entry' : 'entries'}`
          : ''
      return `Imported ${importedItemCount.toLocaleString()} items${noteSuffix}.`
    },
    [curriculum],
  )

  const handleResetProgress = useCallback(() => {
    srsMapRef.current = {}
    statsRef.current = { ...DEFAULT_STATS }
    setSrsMap({})
    setStats({ ...DEFAULT_STATS })
    saveLocalSrs(PROTOTYPE_USER_ID, {})
    saveLocalStats(PROTOTYPE_USER_ID, { ...DEFAULT_STATS })
    markPrototypeSeeded()
    setView('dashboard')
  }, [])

  const handleMakeSampleDue = useCallback(() => {
    const updated = makeSampleReviewsDueToday(srsMapRef.current, 12)
    srsMapRef.current = updated
    setSrsMap(updated)
    saveLocalSrs(PROTOTYPE_USER_ID, updated)
    setDayTick(getStudyDayKey())
    setView('dashboard')
  }, [])

  // Dossier Drawer navigation helpers (history stack!)
  const openDrawerRoot = useCallback((item: StudyItem) => {
    setDrawerStack([item])
  }, [])

  const pushDrawerChar = useCallback(
    (hanziChar: string) => {
      if (!curriculum) return
      const item = curriculum.itemsByKey.get(`hanzi:${hanziChar}`)
      if (!item) return
      setDrawerStack((prev) => {
        if (prev[prev.length - 1]?.key === item.key) return prev
        return [...prev, item]
      })
    },
    [curriculum],
  )

  const pushDrawerVocabId = useCallback(
    (vocabId: string) => {
      if (!curriculum) return
      const item = curriculum.itemsByKey.get(`vocab:${vocabId}`)
      if (!item) return
      setDrawerStack((prev) => {
        if (prev[prev.length - 1]?.key === item.key) return prev
        return [...prev, item]
      })
    },
    [curriculum],
  )

  const popDrawerHistory = useCallback(() => {
    setDrawerStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : []))
  }, [])

  const inspectedItem = drawerStack[drawerStack.length - 1] ?? null
  const previousInspectedItem = drawerStack.length > 1 ? drawerStack[drawerStack.length - 2] : null

  if (!signedIn) {
    return <LoggedOutView onSignIn={() => setSignedIn(true)} />
  }

  if (loadError) {
    return <div className="loading-screen">{loadError}</div>
  }

  if (!curriculum) {
    return (
      <div className="loading-screen">
        <BrandSeal size={36} />
        <span>Loading HSK 3.0 curriculum…</span>
      </div>
    )
  }

  const learnedCount = Object.keys(srsMap).length
  const inSession = view === 'lessons' || view === 'reviews'
  const syncStatus: 'saved' | 'error' = simulateSyncError ? 'error' : 'saved'

  const openBrowse = (hsk = 'all', status: BrowseStatusFilter = 'all') => {
    setBrowseHsk(hsk)
    setBrowseStatus(status)
    setBrowseKey((k) => k + 1)
    setView('browse')
  }

  const openPicker = () => {
    setBrowseHsk('all')
    setBrowseStatus('all')
    setBrowseKey((k) => k + 1)
    setView('picker')
  }

  return (
    <div className="app-frame">
      {simulateSyncError && (
        <div className="sync-banner" role="alert">
          <div className="sync-banner-inner">
            <span className="sync-banner-msg">
              <IconAlert size={15} />
              <span>Network error — your recent reviews are queued locally on this device.</span>
            </span>
            <button
              type="button"
              className="sync-banner-btn"
              onClick={() => setSimulateSyncError(false)}
            >
              Retry now
            </button>
          </div>
        </div>
      )}

      {inSession ? (
        <>
          {view === 'lessons' && (
            <LessonSession
              batch={activeLessonBatch}
              curriculum={curriculum}
              dictionary={dictionary}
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
              onToggleExamplePinyin={handleToggleExamplePinyin}
              onInspectChar={pushDrawerChar}
              onInspectVocabId={pushDrawerVocabId}
              onInspectItem={openDrawerRoot}
            />
          )}

          {view === 'reviews' && (
            <QuizEngine
              mode="review"
              items={activeReviewBatch}
              curriculum={curriculum}
              dictionary={dictionary}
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
              onToggleExamplePinyin={handleToggleExamplePinyin}
              onInspectChar={pushDrawerChar}
              onInspectVocabId={pushDrawerVocabId}
              onInspectItem={openDrawerRoot}
            />
          )}
        </>
      ) : (
        <div className="shell-layout">
          {/* Desktop Pine-Soot Ink Left Rail */}
          <aside className="nav-rail" aria-label="Primary navigation">
            <button
              type="button"
              className="rail-brand"
              title="Today — refresh review queue"
              onClick={() => {
                setView('dashboard')
                handleRefresh()
              }}
            >
              <BrandSeal size={28} />
              <span className="rail-brand-name">Chinese Vocab</span>
            </button>

            <button
              type="button"
              className="rail-search-btn"
              onClick={() => setShowPalette(true)}
            >
              <IconSearch size={15} />
              <span>Search</span>
              <span className="rail-search-kbd">⌘K</span>
            </button>

            <nav className="rail-nav">
              <button
                type="button"
                className={`rail-nav-item ${view === 'dashboard' ? 'active' : ''}`}
                onClick={() => setView('dashboard')}
              >
                <IconHome size={17} />
                <span>Today</span>
                {dueReviews.length > 0 && (
                  <span className="rail-nav-badge">{dueReviews.length}</span>
                )}
              </button>

              <button
                type="button"
                className={`rail-nav-item ${view === 'browse' ? 'active' : ''}`}
                onClick={() => openBrowse('all', 'all')}
              >
                <IconBook size={17} />
                <span>Lexicon</span>
              </button>

              <button
                type="button"
                className={`rail-nav-item ${view === 'picker' ? 'active' : ''}`}
                onClick={openPicker}
              >
                <IconPlusSquare size={17} />
                <span>Pick</span>
              </button>

              <button
                type="button"
                className={`rail-nav-item ${view === 'settings' ? 'active' : ''}`}
                onClick={() => {
                  setSettingsSection('study')
                  setView('settings')
                }}
              >
                <IconSliders size={17} />
                <span>Settings</span>
              </button>
            </nav>

            <div className="rail-footer">
              <div className="rail-telemetry-inline">
                <span className="rail-mini-stat" title={`${stats.streakDays}-day streak`}>
                  <IconFlame size={14} />
                  <span>{stats.streakDays}d</span>
                </span>
                <span className="rail-mini-stat" title={`${burnedCount} burned`}>
                  <IconSpark size={14} />
                  <span>{burnedCount}</span>
                </span>
              </div>

              <button
                type="button"
                className="rail-account-btn"
                onClick={() => {
                  setSettingsSection('account')
                  setView('settings')
                }}
              >
                <span className="avatar-circle">
                  {(PROTOTYPE_USER.figmaHandle || 'J')[0].toUpperCase()}
                  <span
                    className={`avatar-dot ${syncStatus === 'error' ? 'is-error' : ''}`}
                    aria-hidden="true"
                  />
                </span>
                <span className="rail-account-meta">
                  <span className="rail-account-name">{PROTOTYPE_USER.figmaHandle}</span>
                </span>
              </button>
            </div>
          </aside>

          {/* Mobile Compact Topbar */}
          <header className="mobile-topbar">
            <button
              type="button"
              className="rail-brand"
              style={{ padding: 2 }}
              onClick={() => {
                setView('dashboard')
                handleRefresh()
              }}
            >
              <BrandSeal size={26} />
              <span className="rail-brand-name">Chinese Vocab</span>
            </button>

            <div className="mobile-topbar-actions">
              <button
                type="button"
                className="mobile-icon-btn"
                aria-label="Quick lexicon lookup"
                onClick={() => setShowPalette(true)}
              >
                <IconSearch size={17} />
              </button>
            </div>
          </header>

          {/* Primary Workspace Canvas */}
          <main className="workspace-main">
            <div className="workspace-inner">
              {view === 'dashboard' && (
                <Dashboard
                  curriculum={curriculum}
                  srsMap={srsMap}
                  learnerStats={stats}
                  dayTick={dayTick}
                  isRefreshing={isRefreshing}
                  batchSize={settings.lessonBatchSize}
                  nextLessonBatch={nextLessonBatch}
                  dueReviews={dueReviews}
                  onChangeBatchSize={(lessonBatchSize) =>
                    handleUpdateSettings({ ...settings, lessonBatchSize })
                  }
                  onStartLessons={startLessons}
                  onPickLessons={openPicker}
                  onStartReviews={startReviews}
                  onRefresh={handleRefresh}
                  onInspectItem={openDrawerRoot}
                  onBrowseLevel={(lvl, status) => openBrowse(lvl, status ?? 'all')}
                />
              )}

              {(view === 'browse' || view === 'picker') && (
                <BrowseView
                  key={`${view}-${browseKey}`}
                  mode={view}
                  curriculum={curriculum}
                  srsMap={srsMap}
                  notesMap={notesMap}
                  initialHsk={browseHsk}
                  initialStatus={browseStatus}
                  onSelectItem={openDrawerRoot}
                  onStartCustomLesson={startCustomLessons}
                  onBack={() => setView('dashboard')}
                />
              )}

              {view === 'settings' && (
                <SettingsView
                  key={settingsSection}
                  settings={settings}
                  learnedCount={learnedCount}
                  user={PROTOTYPE_USER}
                  syncStatus={syncStatus}
                  ankiProgress={ankiProgress}
                  initialSection={settingsSection}
                  simulateSyncError={simulateSyncError}
                  onUpdateSettings={handleUpdateSettings}
                  onImportAnki={handleImportAnki}
                  onExportProgress={handleExportProgress}
                  onImportProgress={handleImportProgress}
                  onResetProgress={handleResetProgress}
                  onMakeSampleDue={handleMakeSampleDue}
                  onToggleSyncErrorPreview={() => setSimulateSyncError((v) => !v)}
                  onPreviewLoggedOut={() => setSignedIn(false)}
                />
              )}
            </div>
          </main>

          {/* Mobile Thumb-Zone Bottom Tab Bar */}
          <nav className="mobile-tabbar" aria-label="Mobile navigation">
            <button
              type="button"
              className={`mobile-tab ${view === 'dashboard' ? 'active' : ''}`}
              onClick={() => setView('dashboard')}
            >
              <IconHome size={19} />
              <span>Today</span>
              {dueReviews.length > 0 && (
                <span className="mobile-tab-badge">{dueReviews.length}</span>
              )}
            </button>

            <button
              type="button"
              className={`mobile-tab ${view === 'browse' ? 'active' : ''}`}
              onClick={() => openBrowse('all', 'all')}
            >
              <IconBook size={19} />
              <span>Lexicon</span>
            </button>

            <button
              type="button"
              className={`mobile-tab ${view === 'picker' ? 'active' : ''}`}
              onClick={openPicker}
            >
              <IconPlusSquare size={19} />
              <span>Pick</span>
            </button>

            <button
              type="button"
              className={`mobile-tab ${view === 'settings' ? 'active' : ''}`}
              onClick={() => {
                setSettingsSection('study')
                setView('settings')
              }}
            >
              <IconSliders size={19} />
              <span>Settings</span>
            </button>
          </nav>
        </div>
      )}

      {showPalette && (
        <CommandPalette
          curriculum={curriculum}
          notesMap={notesMap}
          onSelectItem={openDrawerRoot}
          onClose={() => setShowPalette(false)}
        />
      )}

      {inspectedItem && (
        <ItemDetailDrawer
          item={inspectedItem}
          previousItem={previousInspectedItem}
          curriculum={curriculum}
          dictionary={dictionary}
          settings={settings}
          record={srsMap[inspectedItem.key]}
          note={notesMap[inspectedItem.key]}
          onBackHistory={popDrawerHistory}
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
            setDrawerStack([])
            startCustomLessons(batch)
          }}
          onToggleRetire={(retired) => handleToggleRetire(inspectedItem, retired)}
          onUnburn={() => handleUnburn(inspectedItem)}
          onSaveNote={handleSaveNote}
          onAddUserDefinition={handleAddUserDefinition}
          onRemoveUserDefinition={handleRemoveUserDefinition}
          onToggleExamplePinyin={handleToggleExamplePinyin}
          onInspectChar={pushDrawerChar}
          onInspectVocabId={pushDrawerVocabId}
          onClose={() => setDrawerStack([])}
        />
      )}
    </div>
  )
}
