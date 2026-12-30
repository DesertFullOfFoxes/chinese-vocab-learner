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
  loadDictionary,
  remapNotesMapKeys,
  remapSrsMapKeys,
  type CurriculumData,
} from '@/lib/curriculum'
import {
  buildFsrsMapFromAnki,
  bumpDailyStreak,
  clearLastUser,
  clearPendingSync,
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  getStudyDayKey,
  graduateLessonItem,
  isItemDueToday,
  loadAnkiProgress,
  loadLastUser,
  loadLocalNotes,
  loadLocalSettings,
  loadLocalSrs,
  loadLocalStats,
  loadPendingSync,
  mergeBucketRecords,
  normalizeFontFamily,
  normalizeFontWeight,
  recordReviewOutcome,
  saveLastUser,
  saveLocalNotes,
  saveLocalSettings,
  saveLocalSrs,
  saveLocalStats,
  savePendingSync,
  toggleRetireItem,
  unburnItem,
  type PendingSyncQueue,
} from '@/lib/fsrs'
import type {
  AnkiProgressData,
  CloudUserInfo,
  DictionaryMap,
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

function hasPendingItems(q: PendingSyncQueue): boolean {
  return Object.keys(q.records).length > 0 || Boolean(q.settings) || Boolean(q.stats)
}

function groupDeltaRecordsByBucket(
  records: Record<string, FsrsRecord>,
  curriculum: CurriculumData,
): Partial<Record<HskBucket, Record<string, FsrsRecord>>> {
  const result: Partial<Record<HskBucket, Record<string, FsrsRecord>>> = {}
  for (const [key, rec] of Object.entries(records)) {
    const item = curriculum.itemsByKey.get(key)
    if (!item) continue
    const b = getBucketForItem(item)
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
  const [syncErrorMessage, setSyncErrorMessage] = useState<string | null>(null)
  const [sessionExpired, setSessionExpired] = useState(false)
  const [pendingCount, setPendingCount] = useState(0)

  const [srsMap, setSrsMap] = useState<Record<string, FsrsRecord>>({})
  const [notesMap, setNotesMap] = useState<Record<string, StudyNoteRecord>>({})
  const [settings, setSettings] = useState<UserSettings>(() => ({ ...DEFAULT_SETTINGS }))
  const [stats, setStats] = useState<LearnerStats>(() => ({ ...DEFAULT_STATS }))
  const [ankiProgress, setAnkiProgress] = useState<AnkiProgressData | null>(null)
  const [dictionary, setDictionary] = useState<DictionaryMap | null>(null)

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
  const curriculumRef = useRef(curriculum)
  curriculumRef.current = curriculum
  const viewRef = useRef(view)
  viewRef.current = view

  const pendingQueueRef = useRef<PendingSyncQueue>({ records: {} })
  const flushingPromiseRef = useRef<Promise<void> | null>(null)
  const pendingMiscRef = useRef<Promise<void>>(Promise.resolve())
  const retryTimerRef = useRef<number | null>(null)
  const lastRefreshAtRef = useRef<number>(0)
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

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current)
      retryTimerRef.current = null
    }
  }, [])

  // Single-flight serialized sync drain loop: pushes only dirty item deltas in 'merge' mode
  // so multi-device reviews never clobber each other and failed saves stay queued locally.
  const flushPendingSync = useCallback((): Promise<void> => {
    if (flushingPromiseRef.current) return flushingPromiseRef.current

    const run = (async () => {
      clearRetryTimer()
      while (true) {
        const activeUser = userRef.current
        if (!activeUser) return
        const q = pendingQueueRef.current
        if (!hasPendingItems(q)) {
          setSyncStatus('saved')
          setSyncErrorMessage(null)
          setSessionExpired(false)
          return
        }

        const recordEntries = Object.entries(q.records)
        const curr = curriculumRef.current
        if (recordEntries.length > 0 && !curr) {
          // Wait until curriculum loads so we know each item's HSK bucket
          return
        }

        const sentRecords: Record<string, FsrsRecord> = { ...q.records }
        const sentSettings = q.settings
        const sentStats = q.stats
        const buckets =
          recordEntries.length > 0 && curr
            ? groupDeltaRecordsByBucket(sentRecords, curr)
            : undefined

        setSyncStatus('syncing')

        try {
          const res = await fetch('/study-api/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mode: 'merge',
              ...(sentSettings ? { settings: sentSettings } : {}),
              ...(sentStats ? { stats: sentStats } : {}),
              ...(buckets && Object.keys(buckets).length > 0 ? { buckets } : {}),
            }),
          })

          if (res.status === 401) {
            setSessionExpired(true)
            setSyncErrorMessage('Session expired — your reviews are saved locally.')
            setSyncStatus('error')
            return
          }

          if (!res.ok) {
            let errText = `Sync failed (HTTP ${res.status}).`
            try {
              const errBody = (await res.json()) as { error?: string }
              if (errBody?.error) errText = `Sync failed: ${errBody.error}`
            } catch {
              // Ignore non-JSON error body
            }
            setSessionExpired(false)
            setSyncErrorMessage(errText)
            setSyncStatus('error')
            retryTimerRef.current = window.setTimeout(() => {
              retryTimerRef.current = null
              if (userRef.current && hasPendingItems(pendingQueueRef.current)) {
                void flushPendingSync()
              }
            }, 6_000)
            return
          }

          // Clear only the exact snapshots that were just acknowledged by the server
          const nextQueue = pendingQueueRef.current
          for (const [k, sentRec] of Object.entries(sentRecords)) {
            if (nextQueue.records[k] === sentRec) {
              delete nextQueue.records[k]
            }
          }
          if (sentSettings && nextQueue.settings === sentSettings) {
            delete nextQueue.settings
          }
          if (sentStats && nextQueue.stats === sentStats) {
            delete nextQueue.stats
          }
          savePendingSync(activeUser.id, nextQueue)
          setPendingCount(Object.keys(nextQueue.records).length)
          setSessionExpired(false)
          setSyncErrorMessage(null)
        } catch {
          setSessionExpired(false)
          setSyncErrorMessage('Network error — progress is saved on this device.')
          setSyncStatus('error')
          retryTimerRef.current = window.setTimeout(() => {
            retryTimerRef.current = null
            if (userRef.current && hasPendingItems(pendingQueueRef.current)) {
              void flushPendingSync()
            }
          }, 6_000)
          return
        }
      }
    })().finally(() => {
      flushingPromiseRef.current = null
    })

    flushingPromiseRef.current = run
    return run
  }, [clearRetryTimer])

  const enqueueDeltaSync = useCallback(
    (delta: { record?: FsrsRecord; settings?: UserSettings; stats?: LearnerStats }) => {
      const activeUser = userRef.current
      if (!activeUser) return
      const q = pendingQueueRef.current
      if (delta.record) {
        q.records[delta.record.key] = delta.record
      }
      if (delta.settings) {
        q.settings = delta.settings
      }
      if (delta.stats) {
        q.stats = delta.stats
      }
      savePendingSync(activeUser.id, q)
      setPendingCount(Object.keys(q.records).length)
      void flushPendingSync()
    },
    [flushPendingSync],
  )

  // Full bucket replacement sync (ONLY for Anki reload & JSON backup import)
  const syncReplaceToCloud = useCallback(
    async (payload: {
      settings?: UserSettings
      stats?: LearnerStats
      learnedCount?: number
      buckets?: Partial<Record<HskBucket, Record<string, FsrsRecord>>>
    }) => {
      const activeUser = userRef.current
      if (!activeUser) return
      clearRetryTimer()
      pendingQueueRef.current = { records: {} }
      clearPendingSync(activeUser.id)
      setPendingCount(0)

      if (flushingPromiseRef.current) {
        await flushingPromiseRef.current.catch(() => undefined)
      }

      setSyncStatus('syncing')
      const req = fetch('/study-api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'replace', ...payload }),
      })
        .then(async (res) => {
          if (res.status === 401) {
            setSessionExpired(true)
            setSyncErrorMessage('Session expired — sign in again to sync.')
            setSyncStatus('error')
            return
          }
          if (!res.ok) {
            setSessionExpired(false)
            setSyncErrorMessage(`Could not sync import (HTTP ${res.status}).`)
            setSyncStatus('error')
            return
          }
          setSessionExpired(false)
          setSyncErrorMessage(null)
          setSyncStatus('saved')
        })
        .catch(() => {
          setSessionExpired(false)
          setSyncErrorMessage('Network error while syncing import.')
          setSyncStatus('error')
        })
      pendingMiscRef.current = pendingMiscRef.current.then(() => req, () => req)
      await req
    },
    [clearRetryTimer],
  )

  const handleReSignIn = useCallback(async () => {
    try {
      const origin = window.location.origin
      const res = await fetch(
        `/api/users/sso/meta?serverURL=${encodeURIComponent(origin)}&redirect=${encodeURIComponent(`${origin}/`)}&failedRedirect=${encodeURIComponent(`${origin}/?authError=1`)}`,
        { cache: 'no-store' },
      )
      if (res.ok) {
        const data = (await res.json()) as { authorizeURL?: string }
        if (typeof data.authorizeURL === 'string' && data.authorizeURL) {
          window.location.href = data.authorizeURL
          return
        }
      }
    } catch {
      // Fall back to reload -> LoggedOutView
    }
    window.location.reload()
  }, [])

  const refreshCloudState = useCallback(async () => {
    setDayTick(getStudyDayKey())
    if (!userRef.current || refreshingRef.current) return
    refreshingRef.current = true
    setIsRefreshing(true)
    setSyncStatus('syncing')

    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => controller.abort(), 15_000)

    try {
      // Flush any unsynced local reviews first so we never drop local work
      if (hasPendingItems(pendingQueueRef.current)) {
        await flushPendingSync().catch(() => undefined)
      }
      await pendingMiscRef.current.catch(() => undefined)

      const res = await fetch('/study-api/state', {
        signal: controller.signal,
        cache: 'no-store',
      })
      if (!res.ok) {
        setSyncStatus('error')
        setSyncErrorMessage(`Could not refresh from cloud (HTTP ${res.status}).`)
        return
      }
      const cloud = await res.json()
      if (!cloud?.authenticated || !cloud.user) {
        clearLastUser()
        if (hasPendingItems(pendingQueueRef.current)) {
          setSessionExpired(true)
          setSyncErrorMessage('Session expired — your reviews are saved locally.')
          setSyncStatus('error')
        } else {
          setUser(null)
          setSrsMap({})
          setNotesMap({})
          setStats({ ...DEFAULT_STATS })
          setSettings({ ...DEFAULT_SETTINGS })
          setAuthStatus('unauthenticated')
        }
        return
      }

      const authedUser = cloud.user as CloudUserInfo
      saveLastUser(authedUser)
      const userId = authedUser.id
      const aliases = curriculumRef.current?.vocabKeyAliases
      const rawCloudSrs = (cloud.srsMap ?? {}) as Record<string, FsrsRecord>
      const cloudSrs = aliases ? remapSrsMapKeys(rawCloudSrs, aliases).map : rawCloudSrs
      const cloudSettings = (cloud.settings ?? { ...DEFAULT_SETTINGS }) as UserSettings
      const cloudStats = (cloud.stats ?? { ...DEFAULT_STATS }) as LearnerStats
      const rawCloudNotes = (cloud.notes ?? {}) as Record<string, StudyNoteRecord>
      const cloudNotes = aliases ? remapNotesMapKeys(rawCloudNotes, aliases).map : rawCloudNotes

      // Preserve any still-unsynced local deltas on top of cloud state
      const pending = pendingQueueRef.current
      const pendingRecords = aliases
        ? remapSrsMapKeys(pending.records, aliases).map
        : pending.records
      const mergedSrs =
        Object.keys(pendingRecords).length > 0
          ? mergeBucketRecords(cloudSrs, pendingRecords)
          : cloudSrs
      const mergedSettings = pending.settings ?? cloudSettings
      const mergedStats = pending.stats ?? cloudStats

      userRef.current = authedUser
      srsMapRef.current = mergedSrs
      statsRef.current = mergedStats
      notesMapRef.current = cloudNotes

      setUser(authedUser)
      setSrsMap(mergedSrs)
      setSettings(mergedSettings)
      setStats(mergedStats)
      setNotesMap(cloudNotes)
      saveLocalSrs(userId, mergedSrs)
      saveLocalSettings(userId, mergedSettings)
      saveLocalStats(userId, mergedStats)
      saveLocalNotes(userId, cloudNotes)
      setDayTick(getStudyDayKey())
      lastRefreshAtRef.current = Date.now()

      if (hasPendingItems(pending)) {
        void flushPendingSync()
      } else {
        setSessionExpired(false)
        setSyncErrorMessage(null)
        setSyncStatus('saved')
      }
    } catch {
      setSyncStatus('error')
      setSyncErrorMessage('Could not refresh from cloud — check your connection.')
    } finally {
      window.clearTimeout(timeoutId)
      refreshingRef.current = false
      setIsRefreshing(false)
    }
  }, [flushPendingSync])

  const handleBrandClick = useCallback(() => {
    setView('dashboard')
    void refreshCloudState()
  }, [refreshCloudState])

  // Remap any legacy merged-homograph keys once curriculum finishes loading,
  // then flush any restored local pending queue.
  useEffect(() => {
    if (!curriculum) return
    const aliases = curriculum.vocabKeyAliases
    if (aliases.size > 0) {
      const srsRemap = remapSrsMapKeys(srsMapRef.current, aliases)
      if (srsRemap.changed) {
        srsMapRef.current = srsRemap.map
        setSrsMap(srsRemap.map)
        if (userRef.current) saveLocalSrs(userRef.current.id, srsRemap.map)
      }
      const notesRemap = remapNotesMapKeys(notesMapRef.current, aliases)
      if (notesRemap.changed) {
        notesMapRef.current = notesRemap.map
        setNotesMap(notesRemap.map)
        if (userRef.current) saveLocalNotes(userRef.current.id, notesRemap.map)
      }
      const pendingRemap = remapSrsMapKeys(pendingQueueRef.current.records, aliases)
      if (pendingRemap.changed) {
        pendingQueueRef.current = { ...pendingQueueRef.current, records: pendingRemap.map }
        setPendingCount(Object.keys(pendingRemap.map).length)
        if (userRef.current) savePendingSync(userRef.current.id, pendingQueueRef.current)
      }
    }
    if (userRef.current && hasPendingItems(pendingQueueRef.current)) {
      void flushPendingSync()
    }
  }, [curriculum, flushPendingSync])

  // Auto-retry pending writes on reconnect and keep idle dashboard fresh across devices
  useEffect(() => {
    const onOnline = () => {
      if (userRef.current && hasPendingItems(pendingQueueRef.current)) {
        void flushPendingSync()
      }
    }
    const onVisibility = () => {
      if (document.visibilityState !== 'visible' || !userRef.current) return
      if (hasPendingItems(pendingQueueRef.current)) {
        void flushPendingSync()
      } else if (
        viewRef.current === 'dashboard' &&
        Date.now() - lastRefreshAtRef.current > 5_000
      ) {
        void refreshCloudState()
      }
    }
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (Object.keys(pendingQueueRef.current.records).length > 0) {
        e.preventDefault()
      }
    }

    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [flushPendingSync, refreshCloudState])

  useEffect(() => () => clearRetryTimer(), [clearRetryTimer])

  // Initial auth & instant cache boot:
  // - Returning signed-in users hydrate immediately from localStorage + Cache API curriculum
  //   while /study-api/state wakes any cold Lambda and revalidates in the background.
  // - First-time or signed-out visitors wait for /study-api/state so logged-out access stays gated.
  useEffect(() => {
    let cancelled = false
    const params = new URLSearchParams(window.location.search)
    if (params.get('authError') === '1') {
      setAuthError(
        'Sign-in did not complete. Make sure your Figma account has access to this project and try again.',
      )
    }

    const startCurriculumLoad = () => {
      loadCurriculum()
        .then((curr) => {
          if (!cancelled) setCurriculum(curr)
        })
        .catch((err) => {
          if (!cancelled) setLoadError(err instanceof Error ? err.message : String(err))
        })
    }

    const cachedUser = loadLastUser()
    if (cachedUser) {
      const userId = cachedUser.id
      const cachedSrs = loadLocalSrs(userId)
      const cachedSettings = loadLocalSettings(userId)
      const cachedStats = loadLocalStats(userId)
      const cachedNotes = loadLocalNotes(userId)
      const restoredPending = loadPendingSync(userId)
      pendingQueueRef.current = restoredPending
      const restoredCount = Object.keys(restoredPending.records).length
      setPendingCount(restoredCount)

      const hydratedSrs =
        restoredCount > 0 ? mergeBucketRecords(cachedSrs, restoredPending.records) : cachedSrs
      const hydratedSettings = restoredPending.settings ?? cachedSettings
      const hydratedStats = restoredPending.stats ?? cachedStats

      userRef.current = cachedUser
      srsMapRef.current = hydratedSrs
      statsRef.current = hydratedStats
      notesMapRef.current = cachedNotes

      setUser(cachedUser)
      setSrsMap(hydratedSrs)
      setSettings(hydratedSettings)
      setStats(hydratedStats)
      setNotesMap(cachedNotes)
      setAuthStatus('authenticated')
      setIsRefreshing(true)
      setSyncStatus('syncing')

      // Load curriculum from local Cache API in parallel with cold Lambda wake-up
      startCurriculumLoad()
    }

    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => controller.abort(), 25_000)

    fetch('/study-api/state', { signal: controller.signal, cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .finally(() => window.clearTimeout(timeoutId))
      .then((cloud) => {
        if (cancelled) return

        // Network error / Lambda timeout: keep cached session usable with a retry banner
        if (!cloud) {
          if (cachedUser) {
            setIsRefreshing(false)
            setSyncStatus('error')
            setSyncErrorMessage('Could not reach cloud — tap Retry to sync.')
          } else {
            setUser(null)
            setAuthStatus('unauthenticated')
          }
          return
        }

        if (!cloud.authenticated || !cloud.user) {
          clearLastUser()
          setIsRefreshing(false)
          if (cachedUser && hasPendingItems(pendingQueueRef.current)) {
            setSessionExpired(true)
            setSyncErrorMessage('Session expired — your reviews are saved locally.')
            setSyncStatus('error')
            return
          }
          userRef.current = null
          srsMapRef.current = {}
          statsRef.current = { ...DEFAULT_STATS }
          notesMapRef.current = {}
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
        saveLastUser(authedUser)

        const aliases = curriculumRef.current?.vocabKeyAliases
        const rawCloudSrs = (cloud.srsMap ?? {}) as Record<string, FsrsRecord>
        const cloudSrs = aliases ? remapSrsMapKeys(rawCloudSrs, aliases).map : rawCloudSrs
        const cloudSettings = (cloud.settings ?? { ...DEFAULT_SETTINGS }) as UserSettings
        const cloudStats = (cloud.stats ?? { ...DEFAULT_STATS }) as LearnerStats
        const rawCloudNotes = (cloud.notes ?? {}) as Record<string, StudyNoteRecord>
        const cloudNotes = aliases ? remapNotesMapKeys(rawCloudNotes, aliases).map : rawCloudNotes

        // Merge any unsynced local reviews (including ones completed while Lambda was waking up)
        const currentPending =
          cachedUser && cachedUser.id === userId
            ? pendingQueueRef.current
            : loadPendingSync(userId)
        if (aliases && Object.keys(currentPending.records).length > 0) {
          const remappedPending = remapSrsMapKeys(currentPending.records, aliases)
          if (remappedPending.changed) {
            currentPending.records = remappedPending.map
            savePendingSync(userId, currentPending)
          }
        }
        pendingQueueRef.current = currentPending
        const pendingRecCount = Object.keys(currentPending.records).length
        setPendingCount(pendingRecCount)

        const mergedSrs =
          pendingRecCount > 0 ? mergeBucketRecords(cloudSrs, currentPending.records) : cloudSrs
        const mergedSettings = currentPending.settings ?? cloudSettings
        const mergedStats = currentPending.stats ?? cloudStats

        userRef.current = authedUser
        srsMapRef.current = mergedSrs
        statsRef.current = mergedStats
        notesMapRef.current = cloudNotes
        lastRefreshAtRef.current = Date.now()

        setUser(authedUser)
        setSrsMap(mergedSrs)
        setSettings(mergedSettings)
        setStats(mergedStats)
        setNotesMap(cloudNotes)
        saveLocalSrs(userId, mergedSrs)
        saveLocalSettings(userId, mergedSettings)
        saveLocalStats(userId, mergedStats)
        saveLocalNotes(userId, cloudNotes)
        setIsRefreshing(false)
        setSessionExpired(false)
        setSyncErrorMessage(null)
        setAuthStatus('authenticated')

        if (hasPendingItems(currentPending)) {
          setSyncStatus('syncing')
          if (curriculumRef.current) {
            void flushPendingSync()
          }
        } else {
          setSyncStatus('saved')
        }

        // Clean any leftover ?authError=1 from the URL after a successful login
        if (params.has('authError')) {
          params.delete('authError')
          const nextSearch = params.toString()
          window.history.replaceState(
            {},
            '',
            `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`,
          )
        }

        // If not already started optimistically, load curriculum now
        if (!cachedUser) {
          startCurriculumLoad()
        }
      })

    return () => {
      cancelled = true
      controller.abort()
      window.clearTimeout(timeoutId)
    }
  }, [flushPendingSync])

  // Lazy-load the CC-CEDICT dictionary only when enabled in Display settings
  useEffect(() => {
    if (!settings.showDictionary || dictionary || authStatus !== 'authenticated') return
    let cancelled = false
    loadDictionary()
      .then((dict) => {
        if (!cancelled) setDictionary(dict)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [settings.showDictionary, dictionary, authStatus])

  // Lazy-load the 588 KB Anki export only when Settings is opened
  useEffect(() => {
    if (!showSettings || ankiProgress) return
    let cancelled = false
    loadAnkiProgress()
      .then((anki) => {
        if (!cancelled && anki) setAnkiProgress(anki)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [showSettings, ankiProgress])

  const handleSignOut = useCallback(() => {
    clearLastUser()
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
      enqueueDeltaSync({ settings: next })
    },
    [enqueueDeltaSync],
  )

  const handleToggleExamplePinyin = useCallback(() => {
    setSettings((prev) => {
      const next: UserSettings = { ...prev, showExamplePinyin: !prev.showExamplePinyin }
      if (userRef.current) saveLocalSettings(userRef.current.id, next)
      enqueueDeltaSync({ settings: next })
      return next
    })
  }, [enqueueDeltaSync])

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
      srsMapRef.current = outcome.nextMap
      setSrsMap(outcome.nextMap)
      if (userRef.current) saveLocalSrs(userRef.current.id, outcome.nextMap)

      const nextStats = bumpDailyStreak(statsRef.current)
      statsRef.current = nextStats
      setStats(nextStats)
      if (userRef.current) saveLocalStats(userRef.current.id, nextStats)

      enqueueDeltaSync({
        record: outcome.record,
        stats: nextStats,
      })
      return { intervalDays: outcome.intervalDays, passed: true }
    },
    [enqueueDeltaSync],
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
      srsMapRef.current = outcome.nextMap
      setSrsMap(outcome.nextMap)
      if (userRef.current) saveLocalSrs(userRef.current.id, outcome.nextMap)

      const nextStats = bumpDailyStreak(statsRef.current)
      statsRef.current = nextStats
      setStats(nextStats)
      if (userRef.current) saveLocalStats(userRef.current.id, nextStats)

      enqueueDeltaSync({
        record: outcome.record,
        stats: nextStats,
      })
      return {
        intervalDays: outcome.intervalDays,
        passed: outcome.passed,
        burned: outcome.burned,
      }
    },
    [settings.desiredRetention, enqueueDeltaSync],
  )

  const handleToggleRetire = useCallback(
    (item: StudyItem, retired: boolean) => {
      const next = toggleRetireItem(srsMapRef.current, item.key, retired)
      srsMapRef.current = next
      setSrsMap(next)
      if (userRef.current) saveLocalSrs(userRef.current.id, next)
      const updatedRec = next[item.key]
      if (updatedRec) {
        enqueueDeltaSync({ record: updatedRec })
      }
    },
    [enqueueDeltaSync],
  )

  const handleUnburn = useCallback(
    (item: StudyItem) => {
      const next = unburnItem(srsMapRef.current, item.key)
      srsMapRef.current = next
      setSrsMap(next)
      if (userRef.current) saveLocalSrs(userRef.current.id, next)
      const updatedRec = next[item.key]
      if (updatedRec) {
        enqueueDeltaSync({ record: updatedRec })
      }
    },
    [enqueueDeltaSync],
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
        pendingMiscRef.current = pendingMiscRef.current.then(() => req, () => req)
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
      const imported = remapSrsMapKeys(
        buildFsrsMapFromAnki(ankiProgress, includeHanzi),
        curriculum.vocabKeyAliases,
      ).map
      srsMapRef.current = imported
      setSrsMap(imported)
      if (userRef.current) saveLocalSrs(userRef.current.id, imported)
      setDayTick(getStudyDayKey())
      setView('dashboard')
      void syncReplaceToCloud({
        learnedCount: Object.keys(imported).length,
        buckets: groupRecordsByBucket(imported, curriculum),
      })
    },
    [ankiProgress, curriculum, syncReplaceToCloud],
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
      const remappedSrs = remapSrsMapKeys(imported.srsMap, curriculum.vocabKeyAliases).map
      const importedItemCount = Object.keys(remappedSrs).length

      srsMapRef.current = remappedSrs
      setSrsMap(remappedSrs)
      if (userRef.current) saveLocalSrs(userRef.current.id, remappedSrs)

      const nextSettings = imported.settings ?? settings
      if (imported.settings) {
        setSettings(imported.settings)
        if (userRef.current) saveLocalSettings(userRef.current.id, imported.settings)
      }

      const nextStats = imported.stats ?? statsRef.current
      if (imported.stats) {
        statsRef.current = imported.stats
        setStats(imported.stats)
        if (userRef.current) saveLocalStats(userRef.current.id, imported.stats)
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
        if (userRef.current) saveLocalNotes(userRef.current.id, hydratedNotes)
      }

      setDayTick(getStudyDayKey())
      setView('dashboard')

      void syncReplaceToCloud({
        settings: imported.settings ? nextSettings : undefined,
        stats: imported.stats ? nextStats : undefined,
        learnedCount: importedItemCount,
        buckets: groupRecordsByBucket(remappedSrs, curriculum),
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

      const noteCount = hydratedNotes ? Object.keys(hydratedNotes).length : 0
      const noteSuffix =
        noteCount > 0
          ? ` and ${noteCount} note/definition ${noteCount === 1 ? 'entry' : 'entries'}`
          : ''
      return `Imported ${importedItemCount.toLocaleString()} items${noteSuffix}.`
    },
    [curriculum, settings, syncReplaceToCloud, user],
  )

  const handleResetProgress = useCallback(() => {
    clearRetryTimer()
    pendingQueueRef.current = { records: {} }
    setPendingCount(0)
    setSessionExpired(false)
    setSyncErrorMessage(null)
    srsMapRef.current = {}
    statsRef.current = { ...DEFAULT_STATS }
    setSrsMap({})
    if (userRef.current) {
      clearPendingSync(userRef.current.id)
      saveLocalSrs(userRef.current.id, {})
      saveLocalStats(userRef.current.id, { ...DEFAULT_STATS })
    }
    setStats({ ...DEFAULT_STATS })
    setView('dashboard')
    if (user) {
      setSyncStatus('syncing')
      const req = fetch('/study-api/reset', { method: 'POST' })
        .then((r) => setSyncStatus(r.ok ? 'saved' : 'error'))
        .catch(() => setSyncStatus('error'))
      pendingMiscRef.current = pendingMiscRef.current.then(() => req, () => req)
    }
  }, [clearRetryTimer, user])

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
      {syncStatus === 'error' && (
        <div className="sync-error-banner" role="alert">
          <div className="sync-error-banner-inner">
            <span>
              {syncErrorMessage || 'Could not sync progress to cloud.'}
              {pendingCount > 0
                ? ` (${pendingCount} ${pendingCount === 1 ? 'review' : 'reviews'} queued locally)`
                : ''}
            </span>
            {sessionExpired ? (
              <button type="button" className="sync-error-action" onClick={handleReSignIn}>
                Sign in to sync
              </button>
            ) : (
              <button
                type="button"
                className="sync-error-action"
                onClick={() => {
                  if (hasPendingItems(pendingQueueRef.current)) {
                    void flushPendingSync()
                  } else {
                    void refreshCloudState()
                  }
                }}
              >
                Retry now
              </button>
            )}
          </div>
        </div>
      )}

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
          onInspectChar={handleInspectChar}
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
          onInspectChar={handleInspectChar}
        />
      )}

      {inspectedItem && (
        <ItemDetailModal
          item={inspectedItem}
          curriculum={curriculum}
          dictionary={dictionary}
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
          onToggleExamplePinyin={handleToggleExamplePinyin}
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
