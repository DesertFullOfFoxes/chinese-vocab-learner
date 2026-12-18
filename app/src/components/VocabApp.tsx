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
  isItemDueToday,
  loadAnkiProgress,
  normalizeFontFamily,
  normalizeFontWeight,
  recordReviewOutcome,
  saveLocalNotes,
  saveLocalSettings,
  saveLocalSrs,
  saveLocalStats,
  toggleRetireItem,
  unburnItem,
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
import { FeedbackModal } from './FeedbackModal'
import { ItemDetailModal } from './ItemDetailModal'
import { LessonSession } from './LessonSession'
import { LoggedOutView } from './LoggedOutView'
import { QuizEngine } from './QuizEngine'
import { SettingsModal, type SettingsTab } from './SettingsModal'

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

  const [authStatus, setAuthStatus] = useState<'checking' | 'unauthenticated' | 'authenticated'>(
    'checking',
  )
  const [authError, setAuthError] = useState<string | null>(null)
  const [user, setUser] = useState<CloudUserInfo | null>(null)
  const [avatarFailed, setAvatarFailed] = useState(false)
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
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('study')
  const [showFeedback, setShowFeedback] = useState(false)
  const [inspectedItem, setInspectedItem] = useState<StudyItem | null>(null)

  const [activeLessonBatch, setActiveLessonBatch] = useState<StudyItem[]>([])
  const [activeReviewBatch, setActiveReviewBatch] = useState<StudyItem[]>([])
  const [dayTick, setDayTick] = useState(() => getStudyDayKey())
  const [isRefreshing, setIsRefreshing] = useState(false)

  const srsMapRef = useRef(srsMap)
  srsMapRef.current = srsMap
  const notesMapRef = useRef(notesMap)
  notesMapRef.current = notesMap
  const statsRef = useRef(stats)
  statsRef.current = stats
  const userRef = useRef(user)
  userRef.current = user
  const pendingSyncRef = useRef<Promise<void>>(Promise.resolve())
  const refreshingRef = useRef(false)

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

    // Lazily load CJK webfont fallback stylesheets only when Serif or Kai is selected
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

  // Refresh local study day rollover periodically
  useEffect(() => {
    const id = window.setInterval(() => setDayTick(getStudyDayKey()), 60_000)
    return () => window.clearInterval(id)
  }, [])

  // Helper to push touched buckets + settings/stats to Payload (Figma Cloud) when signed in
  const syncToCloud = useCallback(
    (payload: {
      settings?: UserSettings
      stats?: LearnerStats
      learnedCount?: number
      buckets?: Partial<Record<HskBucket, Record<string, FsrsRecord>>>
    }) => {
      if (!user) return Promise.resolve()
      setSyncStatus('syncing')
      const req = fetch('/study-api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
        .then((res) => {
          setSyncStatus(res.ok ? 'saved' : 'error')
        })
        .catch(() => {
          setSyncStatus('error')
        })
      pendingSyncRef.current = pendingSyncRef.current.then(() => req, () => req)
      return req
    },
    [user],
  )

  const refreshCloudState = useCallback(async () => {
    setDayTick(getStudyDayKey())
    if (!userRef.current || refreshingRef.current) return
    refreshingRef.current = true
    setIsRefreshing(true)
    setSyncStatus('syncing')

    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => controller.abort(), 15_000)

    try {
      // Wait for any in-flight write so we never read stale pre-write state
      await pendingSyncRef.current.catch(() => undefined)

      const res = await fetch('/study-api/state', {
        signal: controller.signal,
        cache: 'no-store',
      })
      if (!res.ok) {
        setSyncStatus('error')
        return
      }
      const cloud = await res.json()
      if (!cloud?.authenticated || !cloud.user) {
        setUser(null)
        setSrsMap({})
        setNotesMap({})
        setStats({ ...DEFAULT_STATS })
        setSettings({ ...DEFAULT_SETTINGS })
        setAuthStatus('unauthenticated')
        return
      }

      const authedUser = cloud.user as CloudUserInfo
      const userId = authedUser.id
      const cloudSrs = (cloud.srsMap ?? {}) as Record<string, FsrsRecord>
      const cloudSettings = (cloud.settings ?? { ...DEFAULT_SETTINGS }) as UserSettings
      const cloudStats = (cloud.stats ?? { ...DEFAULT_STATS }) as LearnerStats
      const cloudNotes = (cloud.notes ?? {}) as Record<string, StudyNoteRecord>

      setUser(authedUser)
      setSrsMap(cloudSrs)
      setSettings(cloudSettings)
      setStats(cloudStats)
      setNotesMap(cloudNotes)
      saveLocalSrs(userId, cloudSrs)
      saveLocalSettings(userId, cloudSettings)
      saveLocalStats(userId, cloudStats)
      saveLocalNotes(userId, cloudNotes)
      setDayTick(getStudyDayKey())
      setSyncStatus('saved')
    } catch {
      setSyncStatus('error')
    } finally {
      window.clearTimeout(timeoutId)
      refreshingRef.current = false
      setIsRefreshing(false)
    }
  }, [])

  const handleBrandClick = useCallback(() => {
    setView('dashboard')
    void refreshCloudState()
  }, [refreshCloudState])

  // Initial auth check: require Figma login before loading curriculum or accessing any study views
  useEffect(() => {
    let cancelled = false
    const params = new URLSearchParams(window.location.search)
    if (params.get('authError') === '1') {
      setAuthError(
        'Sign-in did not complete. Make sure your Figma account has access to this project and try again.',
      )
    }

    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => controller.abort(), 15_000)

    fetch('/study-api/state', { signal: controller.signal, cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .finally(() => window.clearTimeout(timeoutId))
      .then((cloud) => {
        if (cancelled) return

        if (!cloud?.authenticated || !cloud.user) {
          setUser(null)
          setSrsMap({})
          setNotesMap({})
          setStats({ ...DEFAULT_STATS })
          setSettings({ ...DEFAULT_SETTINGS })
          setAuthStatus('unauthenticated')
          return
        }

        const authedUser = cloud.user as CloudUserInfo
        const userId = authedUser.id
        const cloudSrs = (cloud.srsMap ?? {}) as Record<string, FsrsRecord>
        const cloudSettings = (cloud.settings ?? { ...DEFAULT_SETTINGS }) as UserSettings
        const cloudStats = (cloud.stats ?? { ...DEFAULT_STATS }) as LearnerStats
        const cloudNotes = (cloud.notes ?? {}) as Record<string, StudyNoteRecord>

        setUser(authedUser)
        setSrsMap(cloudSrs)
        setSettings(cloudSettings)
        setStats(cloudStats)
        setNotesMap(cloudNotes)
        saveLocalSrs(userId, cloudSrs)
        saveLocalSettings(userId, cloudSettings)
        saveLocalStats(userId, cloudStats)
        saveLocalNotes(userId, cloudNotes)
        setSyncStatus('saved')
        setAuthStatus('authenticated')

        // Clean any leftover ?authError=1 from the URL after a successful login
        if (params.has('authError')) {
          params.delete('authError')
          const nextSearch = params.toString()
          window.history.replaceState({}, '', `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`)
        }

        // Load static curriculum only after authentication succeeds
        loadCurriculum()
          .then((curr) => {
            if (!cancelled) setCurriculum(curr)
          })
          .catch((err) => {
            if (!cancelled) setLoadError(err instanceof Error ? err.message : String(err))
          })

        loadAnkiProgress()
          .then((anki) => {
            if (!cancelled && anki) setAnkiProgress(anki)
          })
          .catch(() => undefined)
      })

    return () => {
      cancelled = true
      controller.abort()
      window.clearTimeout(timeoutId)
    }
  }, [])

  const handleSignOut = useCallback(() => {
    setShowSettings(false)
    setShowFeedback(false)
    setInspectedItem(null)
    setUser(null)
    setSrsMap({})
    setNotesMap({})
    setStats({ ...DEFAULT_STATS })
    setView('dashboard')
    setAuthStatus('unauthenticated')
    const redirect = encodeURIComponent(`${window.location.origin}/`)
    window.location.href = `/api/users/sso/logout?redirect=${redirect}`
  }, [])

  const handleUpdateSettings = useCallback(
    (next: UserSettings) => {
      setSettings(next)
      if (userRef.current) saveLocalSettings(userRef.current.id, next)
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

  const handleGraduateItem = useCallback(
    (item: StudyItem) => {
      const outcome = graduateLessonItem(srsMapRef.current, item.key)
      setSrsMap(outcome.nextMap)
      if (userRef.current) saveLocalSrs(userRef.current.id, outcome.nextMap)

      const nextStats = bumpDailyStreak(statsRef.current)
      setStats(nextStats)
      if (userRef.current) saveLocalStats(userRef.current.id, nextStats)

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
      setSrsMap(outcome.nextMap)
      if (userRef.current) saveLocalSrs(userRef.current.id, outcome.nextMap)

      const nextStats = bumpDailyStreak(statsRef.current)
      setStats(nextStats)
      if (userRef.current) saveLocalStats(userRef.current.id, nextStats)

      if (curriculum) {
        const bucket = getBucketForItem(item)
        void syncToCloud({
          stats: nextStats,
          learnedCount: Object.keys(outcome.nextMap).length,
          buckets: groupRecordsByBucket(outcome.nextMap, curriculum, new Set([bucket])),
        })
      }
      return {
        intervalDays: outcome.intervalDays,
        passed: outcome.passed,
        burned: outcome.burned,
      }
    },
    [curriculum, settings.desiredRetention, syncToCloud],
  )

  const handleToggleRetire = useCallback(
    (item: StudyItem, retired: boolean) => {
      const next = toggleRetireItem(srsMapRef.current, item.key, retired)
      setSrsMap(next)
      if (userRef.current) saveLocalSrs(userRef.current.id, next)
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

  const handleUnburn = useCallback(
    (item: StudyItem) => {
      const next = unburnItem(srsMapRef.current, item.key)
      setSrsMap(next)
      if (userRef.current) saveLocalSrs(userRef.current.id, next)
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
        if (userRef.current) saveLocalNotes(userRef.current.id, next)
        return next
      })

      if (user) {
        setSyncStatus('syncing')
        const req = fetch('/study-api/note', {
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
        pendingSyncRef.current = pendingSyncRef.current.then(() => req, () => req)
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
      if (userRef.current) saveLocalSrs(userRef.current.id, imported)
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
      if (userRef.current) saveLocalSrs(userRef.current.id, imported.srsMap)

      const nextSettings = imported.settings ?? settings
      if (imported.settings) {
        setSettings(imported.settings)
        if (userRef.current) saveLocalSettings(userRef.current.id, imported.settings)
      }

      const nextStats = imported.stats ?? statsRef.current
      if (imported.stats) {
        setStats(imported.stats)
        if (userRef.current) saveLocalStats(userRef.current.id, imported.stats)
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
        if (userRef.current) saveLocalNotes(userRef.current.id, hydratedNotes)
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

  const handleResetProgress = useCallback(() => {
    setSrsMap({})
    if (userRef.current) saveLocalSrs(userRef.current.id, {})
    setStats({ ...DEFAULT_STATS })
    if (userRef.current) saveLocalStats(userRef.current.id, { ...DEFAULT_STATS })
    setView('dashboard')
    if (user) {
      setSyncStatus('syncing')
      const req = fetch('/study-api/reset', { method: 'POST' })
        .then((r) => setSyncStatus(r.ok ? 'saved' : 'error'))
        .catch(() => setSyncStatus('error'))
      pendingSyncRef.current = pendingSyncRef.current.then(() => req, () => req)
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

  if (authStatus === 'checking') {
    return <div className="loading-screen">Checking session...</div>
  }

  if (authStatus === 'unauthenticated' || !user) {
    return <LoggedOutView authError={authError} />
  }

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
            <button
              type="button"
              className={`brand ${isRefreshing ? 'refreshing' : ''}`}
              aria-busy={isRefreshing}
              title="Dashboard — click to refresh reviews"
              onClick={handleBrandClick}
            >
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
                onClick={() => {
                  setSettingsTab('study')
                  setShowSettings(true)
                }}
              >
                Settings
              </button>
              <button
                type="button"
                className="user-avatar-btn"
                aria-label="Account & settings"
                title={`${user.figmaHandle || user.email} · ${
                  syncStatus === 'syncing'
                    ? 'Syncing…'
                    : syncStatus === 'error'
                      ? 'Sync error'
                      : 'Synced'
                }`}
                onClick={() => {
                  setSettingsTab('account')
                  setShowSettings(true)
                }}
              >
                {user.figmaImageUrl && !avatarFailed ? (
                  <img
                    src={user.figmaImageUrl}
                    alt={user.figmaHandle || user.email}
                    className="user-avatar-img"
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                  />
                ) : (
                  <span className="user-avatar-fallback" aria-hidden="true">
                    {((user.figmaHandle || user.email || '?').trim()[0] || '?').toUpperCase()}
                  </span>
                )}
                {syncStatus === 'error' && (
                  <span className="user-avatar-alert" aria-label="Sync error" />
                )}
              </button>
            </nav>
          </div>
        </header>
      )}

      {view === 'dashboard' && (
        <main className="main-container">
          <Dashboard
            curriculum={curriculum}
            srsMap={srsMap}
            dayTick={dayTick}
            isRefreshing={isRefreshing}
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
          onUnburn={() => handleUnburn(inspectedItem)}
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
          initialTab={settingsTab}
          onUpdateSettings={handleUpdateSettings}
          onImportAnki={handleImportAnki}
          onExportProgress={handleExportProgress}
          onImportProgress={handleImportProgress}
          onResetProgress={handleResetProgress}
          onOpenFeedback={() => {
            setShowSettings(false)
            setShowFeedback(true)
          }}
          onSignOut={handleSignOut}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showFeedback && <FeedbackModal onClose={() => setShowFeedback(false)} />}
    </div>
  )
}
