import type {
  AnkiExportRecord,
  AnkiProgressData,
  CloudUserInfo,
  FsrsRecord,
  LearnerStats,
  StudyNoteRecord,
  UserSettings,
} from './types'

/**
 * Day-based FSRS-5 spaced repetition engine.
 * - Calendar-day scheduling with a 4:00 AM local day rollover (no hourly trickle).
 * - Pure auto-graded: 0 misses = FSRS Good (3), 1+ misses = FSRS Again (1).
 * - Newly learned items ALWAYS schedule their first review for tomorrow (1d).
 * - Default target retention: 85% (0.85), configurable in Settings.
 */

// Official FSRS-5 default weights (open-spaced-repetition)
const W = [
  0.40255, 1.18385, 3.173, 15.69105, // w0..w3: initial stability S0(Again, Hard, Good, Easy)
  7.1949, 0.5345, 1.4604, 0.0046, // w4..w7: difficulty params
  1.54575, 0.1192, 1.01925, // w8..w10: recall stability growth
  1.9395, 0.11, 0.29605, 2.2698, // w11..w14: forget (lapse) stability
  0.2315, 2.9898, // w15..w16: Hard penalty / Easy bonus
  0.51655, 0.6621, // w17..w18: same-day stability
] as const

const DECAY = -0.5
const FACTOR = Math.pow(0.9, 1 / DECAY) - 1 // 19 / 81
const ROLLOVER_HOUR = 4 // Local study day rolls over at 4:00 AM (Anki standard)
const MAX_INTERVAL_DAYS = 3650
export const BURN_MIN_STABILITY_DAYS = 180
export const BURN_MIN_ELAPSED_DAYS = 90

const LOCAL_SRS_PREFIX = 'cvl_payload_fsrs_v3_'
const LOCAL_SETTINGS_PREFIX = 'cvl_payload_settings_v3_'
const LOCAL_NOTES_PREFIX = 'cvl_payload_notes_v3_'
const LOCAL_STATS_PREFIX = 'cvl_payload_stats_v3_'
const LOCAL_PENDING_SYNC_PREFIX = 'cvl_payload_pending_sync_v1_'
const LOCAL_LAST_USER_KEY = 'cvl_payload_last_user_v1'

export const RETENTION_OPTIONS = [
  { value: 0.8, label: '80% (Lighter workload)' },
  { value: 0.85, label: '85% (Recommended)' },
  { value: 0.9, label: '90% (Higher recall)' },
  { value: 0.95, label: '95% (Intensive)' },
] as const

export const DEFAULT_SETTINGS: UserSettings = {
  lessonBatchSize: 5,
  desiredRetention: 0.85,
  showTraditional: true,
  livePinyinConvert: true,
  showExamplePinyin: true,
  showDictionary: true,
  autoPlayAudio: true,
  theme: 'system',
  fontWeight: 'regular',
  fontFamily: 'sans',
}

export function normalizeTheme(val: unknown): UserSettings['theme'] {
  if (val === 'light' || val === 'dark') return val
  return 'system'
}

export function normalizeFontWeight(val: unknown): UserSettings['fontWeight'] {
  if (val === 'light') return 'light'
  if (val === 'bold' || val === 'medium') return 'bold'
  return 'regular'
}

export function normalizeFontFamily(val: unknown): UserSettings['fontFamily'] {
  if (val === 'serif' || val === 'kai') return val
  return 'sans'
}

/**
 * Merge incoming changed FSRS records into an existing bucket map without
 * overwriting unrelated items reviewed on another device or regressing newer reviews.
 */
export function mergeBucketRecords(
  existing: Record<string, FsrsRecord>,
  incoming: Record<string, FsrsRecord>,
): Record<string, FsrsRecord> {
  const merged: Record<string, FsrsRecord> = { ...existing }
  for (const [k, inc] of Object.entries(incoming)) {
    if (!inc || typeof inc !== 'object' || typeof inc.key !== 'string') continue
    const prev = merged[k]
    if (!prev) {
      merged[k] = inc
      continue
    }
    const statusChanged =
      Boolean(prev.burned) !== Boolean(inc.burned) ||
      Boolean(prev.retired) !== Boolean(inc.retired)
    if (!statusChanged && prev.reps > inc.reps) {
      continue
    }
    merged[k] = inc
  }
  return merged
}

export const DEFAULT_STATS: LearnerStats = {
  totalReviews: 0,
  streakDays: 0,
  lastStudyDay: null,
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val))
}

function round2(val: number): number {
  return Math.round(val * 100) / 100
}

/** Return the current local study day as YYYY-MM-DD (rolling over at 4:00 AM local time). */
export function getStudyDayKey(now = Date.now()): string {
  const dt = new Date(now)
  if (dt.getHours() < ROLLOVER_HOUR) {
    dt.setDate(dt.getDate() - 1)
  }
  const y = dt.getFullYear()
  const m = String(dt.getMonth() + 1).padStart(2, '0')
  const d = String(dt.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function parseDayKeyToUtcNoon(dayKey: string): Date {
  const [y, m, d] = dayKey.split('-').map(Number)
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0))
}

export function addDaysToDayKey(dayKey: string, deltaDays: number): string {
  const dt = parseDayKeyToUtcNoon(dayKey)
  dt.setUTCDate(dt.getUTCDate() + deltaDays)
  const y = dt.getUTCFullYear()
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const d = String(dt.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function diffDayKeys(fromDay: string, toDay: string): number {
  const a = parseDayKeyToUtcNoon(fromDay).getTime()
  const b = parseDayKeyToUtcNoon(toDay).getTime()
  return Math.round((b - a) / 86_400_000)
}

function initDifficulty(rating: 1 | 2 | 3 | 4): number {
  return clamp(W[4] - Math.exp(W[5] * (rating - 1)) + 1, 1, 10)
}

function nextDifficulty(d: number, rating: 1 | 3): number {
  const deltaD = -W[6] * (rating - 3)
  const damped = d + (deltaD * (10 - d)) / 9
  const meanReverted = W[7] * initDifficulty(4) + (1 - W[7]) * damped
  return round2(clamp(meanReverted, 1, 10))
}

export function fsrsRetrievability(elapsedDays: number, stability: number): number {
  const s = Math.max(0.1, stability)
  const dt = Math.max(0, elapsedDays)
  return Math.pow(1 + (FACTOR * dt) / s, DECAY)
}

export function fsrsNextInterval(stability: number, desiredRetention: number): number {
  const r = clamp(desiredRetention, 0.7, 0.97)
  const raw = (stability / FACTOR) * (Math.pow(r, 1 / DECAY) - 1)
  return clamp(Math.round(raw), 1, MAX_INTERVAL_DAYS)
}

function nextRecallStability(s: number, d: number, r: number): number {
  const growth =
    1 +
    Math.exp(W[8]) *
      (11 - d) *
      Math.pow(Math.max(0.1, s), -W[9]) *
      (Math.exp(W[10] * (1 - r)) - 1)
  return round2(Math.max(0.2, s * growth))
}

function nextForgetStability(s: number, d: number, r: number): number {
  const sf =
    W[11] *
    Math.pow(d, -W[12]) *
    (Math.pow(s + 1, W[13]) - 1) *
    Math.exp(W[14] * (1 - r))
  return round2(clamp(sf, 0.2, s))
}

function nextSameDayStability(s: number, rating: 1 | 3): number {
  return round2(Math.max(0.2, s * Math.exp(W[17] * (rating - 3 + W[18]))))
}

export function isItemLearned(rec: FsrsRecord | undefined): boolean {
  return Boolean(rec)
}

export function isItemBurned(rec: FsrsRecord | undefined): boolean {
  return Boolean(rec?.burned)
}

export function isItemDueToday(rec: FsrsRecord | undefined, today = getStudyDayKey()): boolean {
  if (!rec || rec.burned || rec.retired || !rec.dueDay) return false
  return rec.dueDay <= today
}

/**
 * Graduate a newly learned item from a Lesson Quiz.
 * Always schedules the first review for tomorrow (1 day out), with smooth FSRS ramp.
 */
export function graduateLessonItem(
  srsMap: Record<string, FsrsRecord>,
  key: string,
  now = Date.now(),
): { nextMap: Record<string, FsrsRecord>; record: FsrsRecord; intervalDays: number } {
  const today = getStudyDayKey(now)
  if (srsMap[key]) {
    return { nextMap: srsMap, record: srsMap[key], intervalDays: 1 }
  }
  const tomorrow = addDaysToDayKey(today, 1)
  const record: FsrsRecord = {
    key,
    stability: 1.0,
    difficulty: round2(initDifficulty(3)),
    dueDay: tomorrow,
    lastReviewDay: today,
    reps: 1,
    lapses: 0,
    learnedAt: now,
    burned: false,
    burnedAt: null,
    retired: false,
  }
  return {
    nextMap: { ...srsMap, [key]: record },
    record,
    intervalDays: 1,
  }
}

export interface ReviewOutcome {
  nextMap: Record<string, FsrsRecord>
  record: FsrsRecord
  intervalDays: number
  passed: boolean
  burned: boolean
}

/**
 * Pure auto-graded FSRS review update:
 * - wrongAttempts === 0 -> Good (3)
 * - wrongAttempts > 0   -> Again (1) (lapse, scheduled via FSRS post-lapse stability like Anki FSRS-5)
 * - Auto-burns on a clean pass when post-review stability >= 180d AND elapsedDays >= 90d.
 */
export function recordReviewOutcome(
  srsMap: Record<string, FsrsRecord>,
  key: string,
  wrongAttempts: number,
  desiredRetention = DEFAULT_SETTINGS.desiredRetention,
  now = Date.now(),
): ReviewOutcome {
  const today = getStudyDayKey(now)
  const existing: FsrsRecord = srsMap[key] ?? {
    key,
    stability: 1.0,
    difficulty: round2(initDifficulty(3)),
    dueDay: today,
    lastReviewDay: addDaysToDayKey(today, -1),
    reps: 1,
    lapses: 0,
    learnedAt: now,
    burned: false,
    burnedAt: null,
    retired: false,
  }

  const passed = wrongAttempts === 0
  const rating: 1 | 3 = passed ? 3 : 1
  const elapsedDays = Math.max(0, diffDayKeys(existing.lastReviewDay, today))

  let nextS: number
  if (elapsedDays === 0) {
    nextS = nextSameDayStability(existing.stability, rating)
  } else {
    const r = fsrsRetrievability(elapsedDays, existing.stability)
    nextS = passed
      ? nextRecallStability(existing.stability, existing.difficulty, r)
      : nextForgetStability(existing.stability, existing.difficulty, r)
  }

  const nextD = nextDifficulty(existing.difficulty, rating)
  const burned =
    passed && nextS >= BURN_MIN_STABILITY_DAYS && elapsedDays >= BURN_MIN_ELAPSED_DAYS
  const intervalDays = burned ? 0 : fsrsNextInterval(nextS, desiredRetention)
  const nextDueDay = burned ? null : addDaysToDayKey(today, intervalDays)

  const record: FsrsRecord = {
    ...existing,
    stability: nextS,
    difficulty: nextD,
    dueDay: nextDueDay,
    lastReviewDay: today,
    reps: existing.reps + 1,
    lapses: existing.lapses + (passed ? 0 : 1),
    burned,
    burnedAt: burned ? now : null,
    retired: false,
  }

  return {
    nextMap: { ...srsMap, [key]: record },
    record,
    intervalDays,
    passed,
    burned,
  }
}

/**
 * Resurrect a burned item back into active reviews (due tomorrow with a fresh ramp).
 */
export function unburnItem(
  srsMap: Record<string, FsrsRecord>,
  key: string,
  now = Date.now(),
): Record<string, FsrsRecord> {
  const existing = srsMap[key]
  if (!existing || !existing.burned) return srsMap
  const today = getStudyDayKey(now)
  return {
    ...srsMap,
    [key]: {
      ...existing,
      stability: Math.min(existing.stability, 4.0),
      dueDay: addDaysToDayKey(today, 1),
      lastReviewDay: today,
      burned: false,
      burnedAt: null,
      retired: false,
    },
  }
}

export function toggleRetireItem(
  srsMap: Record<string, FsrsRecord>,
  key: string,
  retired: boolean,
  now = Date.now(),
): Record<string, FsrsRecord> {
  const today = getStudyDayKey(now)
  const existing = srsMap[key]
  if (!existing) {
    if (!retired) return srsMap
    return {
      ...srsMap,
      [key]: {
        key,
        stability: 180,
        difficulty: 3.0,
        dueDay: null,
        lastReviewDay: today,
        reps: 1,
        lapses: 0,
        learnedAt: now,
        burned: false,
        burnedAt: null,
        retired: true,
      },
    }
  }
  return {
    ...srsMap,
    [key]: {
      ...existing,
      burned: false,
      burnedAt: null,
      retired,
      dueDay: retired ? null : addDaysToDayKey(today, 1),
    },
  }
}

export function makeAllLearnedDueToday(
  srsMap: Record<string, FsrsRecord>,
  now = Date.now(),
): Record<string, FsrsRecord> {
  const today = getStudyDayKey(now)
  const next: Record<string, FsrsRecord> = {}
  for (const [k, rec] of Object.entries(srsMap)) {
    next[k] = rec.burned || rec.retired ? rec : { ...rec, dueDay: today }
  }
  return next
}

export function bumpDailyStreak(stats: LearnerStats, now = Date.now()): LearnerStats {
  const today = getStudyDayKey(now)
  if (stats.lastStudyDay === today) {
    return { ...stats, totalReviews: stats.totalReviews + 1 }
  }
  const yesterday = addDaysToDayKey(today, -1)
  const nextStreak = stats.lastStudyDay === yesterday ? stats.streakDays + 1 : 1
  return {
    totalReviews: stats.totalReviews + 1,
    streakDays: nextStreak,
    lastStudyDay: today,
  }
}

export function formatIntervalDays(days: number): string {
  if (days <= 1) return '1d'
  if (days < 45) return `${days}d`
  if (days < 365) return `${Math.round(days / 30)}mo`
  const yrs = Math.round((days / 365) * 10) / 10
  return `${yrs}y`
}

export function formatNextDueDay(dueDay: string | null, now = Date.now()): string {
  if (!dueDay) return 'None scheduled'
  const today = getStudyDayKey(now)
  const delta = diffDayKeys(today, dueDay)
  if (delta <= 0) return 'Today'
  if (delta === 1) return 'Tomorrow'
  return `in ${delta} days`
}

export interface ForecastDay {
  dayKey: string
  shortLabel: string
  subDate: string
  count: number
}

/**
 * Pure daily 7-day Review Forecast (no hourly buckets).
 * Today includes any overdue reviews plus items due today.
 */
export function buildDailyForecast(
  srsMap: Record<string, FsrsRecord>,
  now = Date.now(),
  days = 7,
): ForecastDay[] {
  const today = getStudyDayKey(now)
  const weekdayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' })
  const dateFmt = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })

  const buckets: ForecastDay[] = []
  const byKey = new Map<string, ForecastDay>()

  for (let i = 0; i < days; i++) {
    const dk = addDaysToDayKey(today, i)
    const dt = parseDayKeyToUtcNoon(dk)
    const entry: ForecastDay = {
      dayKey: dk,
      shortLabel: i === 0 ? 'Today' : i === 1 ? 'Tmrw' : weekdayFmt.format(dt),
      subDate: i < 2 ? '' : dateFmt.format(dt),
      count: 0,
    }
    buckets.push(entry)
    byKey.set(dk, entry)
  }

  for (const rec of Object.values(srsMap)) {
    if (rec.burned || rec.retired || !rec.dueDay) continue
    if (rec.dueDay <= today) {
      buckets[0].count++
    } else {
      const target = byKey.get(rec.dueDay)
      if (target) target.count++
    }
  }

  return buckets
}

function hydrateAnkiRecord(raw: AnkiExportRecord, today: string): FsrsRecord {
  const retired = Boolean(raw.retired)
  const stability =
    typeof raw.stability === 'number' && raw.stability > 0 ? round2(raw.stability) : 7.0
  const difficulty =
    typeof raw.difficulty === 'number' ? round2(clamp(raw.difficulty, 1, 10)) : 5.28
  let dueDay: string | null = retired ? null : raw.dueDay ?? null
  if (!retired && !dueDay) {
    if (typeof raw.nextReviewAt === 'number' && Number.isFinite(raw.nextReviewAt)) {
      dueDay = getStudyDayKey(raw.nextReviewAt)
    } else {
      dueDay = addDaysToDayKey(today, 30)
    }
  }
  return {
    key: raw.key,
    stability,
    difficulty,
    dueDay,
    lastReviewDay: raw.lastReviewDay || today,
    reps: raw.reps ?? Math.max(1, (raw.correctCount ?? 1) + (raw.incorrectCount ?? 0)),
    lapses: raw.lapses ?? raw.incorrectCount ?? 0,
    learnedAt: raw.learnedAt || Date.now(),
    burned: false,
    burnedAt: null,
    retired,
  }
}

export async function loadAnkiProgress(): Promise<AnkiProgressData | null> {
  try {
    const res = await fetch('/data/anki_progress.json', { cache: 'no-cache' })
    if (!res.ok) return null
    return (await res.json()) as AnkiProgressData
  } catch {
    return null
  }
}

export function buildFsrsMapFromAnki(
  data: AnkiProgressData,
  includeHanzi: boolean,
  now = Date.now(),
): Record<string, FsrsRecord> {
  const today = getStudyDayKey(now)
  const out: Record<string, FsrsRecord> = {}
  if (includeHanzi) {
    for (const [k, raw] of Object.entries(data.hanzi ?? {})) {
      out[k] = hydrateAnkiRecord(raw, today)
    }
  }
  for (const [k, raw] of Object.entries(data.vocab ?? {})) {
    out[k] = hydrateAnkiRecord(raw, today)
  }
  return out
}

// ---------- Per-user local storage cache (strictly scoped by userId) ----------

export function loadLocalSrs(userId: string): Record<string, FsrsRecord> {
  if (typeof window === 'undefined' || !userId) return {}
  try {
    const raw = localStorage.getItem(`${LOCAL_SRS_PREFIX}${userId}`)
    return raw ? (JSON.parse(raw) as Record<string, FsrsRecord>) : {}
  } catch {
    return {}
  }
}

export function saveLocalSrs(userId: string, map: Record<string, FsrsRecord>): void {
  if (typeof window === 'undefined' || !userId) return
  try {
    localStorage.setItem(`${LOCAL_SRS_PREFIX}${userId}`, JSON.stringify(map))
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalSettings(userId: string): UserSettings {
  if (typeof window === 'undefined' || !userId) return { ...DEFAULT_SETTINGS }
  try {
    const raw = localStorage.getItem(`${LOCAL_SETTINGS_PREFIX}${userId}`)
    if (!raw) return { ...DEFAULT_SETTINGS }
    const parsed = JSON.parse(raw) as Partial<UserSettings>
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      fontWeight: normalizeFontWeight(parsed.fontWeight),
      fontFamily: normalizeFontFamily(parsed.fontFamily),
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveLocalSettings(userId: string, settings: UserSettings): void {
  if (typeof window === 'undefined' || !userId) return
  try {
    localStorage.setItem(`${LOCAL_SETTINGS_PREFIX}${userId}`, JSON.stringify(settings))
  } catch {
    // Ignore
  }
}

export function loadLocalNotes(userId: string): Record<string, StudyNoteRecord> {
  if (typeof window === 'undefined' || !userId) return {}
  try {
    const raw = localStorage.getItem(`${LOCAL_NOTES_PREFIX}${userId}`)
    return raw ? (JSON.parse(raw) as Record<string, StudyNoteRecord>) : {}
  } catch {
    return {}
  }
}

export function saveLocalNotes(userId: string, notes: Record<string, StudyNoteRecord>): void {
  if (typeof window === 'undefined' || !userId) return
  try {
    localStorage.setItem(`${LOCAL_NOTES_PREFIX}${userId}`, JSON.stringify(notes))
  } catch {
    // Ignore
  }
}

export function loadLocalStats(userId: string): LearnerStats {
  if (typeof window === 'undefined' || !userId) return { ...DEFAULT_STATS }
  try {
    const raw = localStorage.getItem(`${LOCAL_STATS_PREFIX}${userId}`)
    return raw ? { ...DEFAULT_STATS, ...JSON.parse(raw) } : { ...DEFAULT_STATS }
  } catch {
    return { ...DEFAULT_STATS }
  }
}

export function saveLocalStats(userId: string, stats: LearnerStats): void {
  if (typeof window === 'undefined' || !userId) return
  try {
    localStorage.setItem(`${LOCAL_STATS_PREFIX}${userId}`, JSON.stringify(stats))
  } catch {
    // Ignore
  }
}

export interface PendingSyncQueue {
  records: Record<string, FsrsRecord>
  settings?: UserSettings
  stats?: LearnerStats
}

export function loadPendingSync(userId: string): PendingSyncQueue {
  if (typeof window === 'undefined' || !userId) return { records: {} }
  try {
    const raw = localStorage.getItem(`${LOCAL_PENDING_SYNC_PREFIX}${userId}`)
    if (!raw) return { records: {} }
    const parsed = JSON.parse(raw) as Partial<PendingSyncQueue>
    const records =
      parsed.records && typeof parsed.records === 'object' && !Array.isArray(parsed.records)
        ? parsed.records
        : {}
    return {
      records,
      ...(parsed.settings ? { settings: parsed.settings } : {}),
      ...(parsed.stats ? { stats: parsed.stats } : {}),
    }
  } catch {
    return { records: {} }
  }
}

export function savePendingSync(userId: string, queue: PendingSyncQueue): void {
  if (typeof window === 'undefined' || !userId) return
  try {
    const hasData =
      Object.keys(queue.records).length > 0 || Boolean(queue.settings) || Boolean(queue.stats)
    if (!hasData) {
      localStorage.removeItem(`${LOCAL_PENDING_SYNC_PREFIX}${userId}`)
    } else {
      localStorage.setItem(`${LOCAL_PENDING_SYNC_PREFIX}${userId}`, JSON.stringify(queue))
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function clearPendingSync(userId: string): void {
  if (typeof window === 'undefined' || !userId) return
  try {
    localStorage.removeItem(`${LOCAL_PENDING_SYNC_PREFIX}${userId}`)
  } catch {
    // Ignore
  }
}

export function loadLastUser(): CloudUserInfo | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(LOCAL_LAST_USER_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<CloudUserInfo>
    if (typeof parsed.id !== 'string' || !parsed.id) return null
    return {
      id: parsed.id,
      email: typeof parsed.email === 'string' ? parsed.email : '',
      figmaHandle: typeof parsed.figmaHandle === 'string' ? parsed.figmaHandle : null,
      figmaImageUrl: typeof parsed.figmaImageUrl === 'string' ? parsed.figmaImageUrl : null,
    }
  } catch {
    return null
  }
}

export function saveLastUser(user: CloudUserInfo): void {
  if (typeof window === 'undefined' || !user?.id) return
  try {
    localStorage.setItem(LOCAL_LAST_USER_KEY, JSON.stringify(user))
  } catch {
    // Ignore
  }
}

export function clearLastUser(): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(LOCAL_LAST_USER_KEY)
  } catch {
    // Ignore
  }
}
