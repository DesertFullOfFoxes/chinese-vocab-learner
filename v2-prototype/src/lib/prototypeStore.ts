import type { CloudUserInfo, FsrsRecord } from './types'
import { addDaysToDayKey, getStudyDayKey } from './fsrs'

export const PROTOTYPE_USER_ID = 'v2-local-learner'

export const PROTOTYPE_USER: CloudUserInfo = {
  id: PROTOTYPE_USER_ID,
  email: 'learner@chinese-vocab.local',
  figmaHandle: 'justin',
  figmaImageUrl: null,
}

const FEEDBACK_LOG_KEY = 'cvl_v2_feedback_log'
const REPORT_LOG_KEY = 'cvl_v2_definition_reports'
const SEEDED_FLAG_KEY = 'cvl_v2_seeded_v1'

export interface LocalFeedbackEntry {
  id: string
  category: 'general' | 'definition' | 'bug' | 'feature'
  title: string
  message: string
  createdAt: string
}

export interface LocalDefinitionReport {
  id: string
  itemKey: string
  itemKind: 'hanzi' | 'vocab'
  term: string
  pinyin: string
  hskLevel: string
  userAnswer: string
  expectedDefinitions: string
  note: string
  createdAt: string
}

export function hasSeededPrototype(): boolean {
  try {
    return localStorage.getItem(SEEDED_FLAG_KEY) === '1'
  } catch {
    return false
  }
}

export function markPrototypeSeeded(): void {
  try {
    localStorage.setItem(SEEDED_FLAG_KEY, '1')
  } catch {
    // Ignore
  }
}

export function loadFeedbackLog(): LocalFeedbackEntry[] {
  try {
    const raw = localStorage.getItem(FEEDBACK_LOG_KEY)
    return raw ? (JSON.parse(raw) as LocalFeedbackEntry[]) : []
  } catch {
    return []
  }
}

export function appendFeedbackLog(
  entry: Omit<LocalFeedbackEntry, 'id' | 'createdAt'>,
): LocalFeedbackEntry[] {
  const next: LocalFeedbackEntry[] = [
    {
      ...entry,
      id: `fb_${Date.now().toString(36)}`,
      createdAt: new Date().toISOString(),
    },
    ...loadFeedbackLog(),
  ].slice(0, 50)
  try {
    localStorage.setItem(FEEDBACK_LOG_KEY, JSON.stringify(next))
  } catch {
    // Ignore
  }
  return next
}

export function loadDefinitionReports(): LocalDefinitionReport[] {
  try {
    const raw = localStorage.getItem(REPORT_LOG_KEY)
    return raw ? (JSON.parse(raw) as LocalDefinitionReport[]) : []
  } catch {
    return []
  }
}

export function appendDefinitionReport(
  entry: Omit<LocalDefinitionReport, 'id' | 'createdAt'>,
): LocalDefinitionReport[] {
  const next: LocalDefinitionReport[] = [
    {
      ...entry,
      id: `rep_${Date.now().toString(36)}`,
      createdAt: new Date().toISOString(),
    },
    ...loadDefinitionReports(),
  ].slice(0, 50)
  try {
    localStorage.setItem(REPORT_LOG_KEY, JSON.stringify(next))
  } catch {
    // Ignore
  }
  return next
}

/**
 * Make a realistic sample of active learned items due today (helpful for testing Reviews in prototype).
 */
export function makeSampleReviewsDueToday(
  srsMap: Record<string, FsrsRecord>,
  targetCount = 12,
  now = Date.now(),
): Record<string, FsrsRecord> {
  const today = getStudyDayKey(now)
  const next: Record<string, FsrsRecord> = { ...srsMap }
  const activeEntries = Object.values(srsMap)
    .filter((rec) => !rec.burned && !rec.retired && rec.dueDay && rec.dueDay > today)
    .sort((a, b) => (a.dueDay ?? '').localeCompare(b.dueDay ?? ''))

  let promoted = 0
  for (const rec of activeEntries) {
    if (promoted >= targetCount) break
    next[rec.key] = { ...rec, dueDay: today }
    promoted++
  }

  // If fewer than targetCount active future items exist, promote some across next 6 days too
  if (promoted === 0) {
    const fallback = Object.values(srsMap).filter((rec) => !rec.burned && !rec.retired)
    for (const rec of fallback.slice(0, targetCount)) {
      next[rec.key] = { ...rec, dueDay: today }
    }
  }

  return next
}

/**
 * Ensure an initial Anki seed has realistic upcoming 7-day forecast density + a few burned items
 * if dates from an older export have drifted far into the past.
 */
export function normalizePrototypeAnkiSeed(
  rawMap: Record<string, FsrsRecord>,
  now = Date.now(),
): Record<string, FsrsRecord> {
  const today = getStudyDayKey(now)
  const entries = Object.values(rawMap)
  const overdue = entries.filter((r) => !r.burned && !r.retired && r.dueDay && r.dueDay <= today)
  const futureWeek = entries.filter(
    (r) =>
      !r.burned &&
      !r.retired &&
      r.dueDay &&
      r.dueDay > today &&
      r.dueDay <= addDaysToDayKey(today, 6),
  )

  // If the Anki snapshot already has balanced today/future dates, keep it untouched!
  if (overdue.length > 0 && overdue.length <= 120 && futureWeek.length >= 10) {
    return rawMap
  }

  // Otherwise keep all real Anki records, balancing today's reviews across both Hanzi & Vocab
  // and surfacing long-stability mastery items as Burned so every UI state is immediately authentic.
  const out: Record<string, FsrsRecord> = { ...rawMap }
  let todayHanzi = 0
  let todayVocab = 0
  const maxTodayHanzi = 10
  const maxTodayVocab = 14
  let spreadIdx = 0

  for (const rec of entries) {
    if (rec.burned || rec.retired || !rec.dueDay) continue
    if (rec.stability >= 90 && rec.reps >= 4) {
      out[rec.key] = {
        ...rec,
        burned: true,
        burnedAt: now - 86_400_000 * 7,
        dueDay: null,
      }
      continue
    }
    if (rec.dueDay <= today) {
      const isHanzi = rec.key.startsWith('hanzi:')
      if (isHanzi && todayHanzi < maxTodayHanzi) {
        out[rec.key] = { ...rec, dueDay: today }
        todayHanzi++
      } else if (!isHanzi && todayVocab < maxTodayVocab) {
        out[rec.key] = { ...rec, dueDay: today }
        todayVocab++
      } else {
        const offset = 1 + (spreadIdx % 13)
        spreadIdx++
        out[rec.key] = { ...rec, dueDay: addDaysToDayKey(today, offset) }
      }
    }
  }
  return out
}
