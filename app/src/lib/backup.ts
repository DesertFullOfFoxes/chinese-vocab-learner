import {
  addDaysToDayKey,
  buildFsrsMapFromAnki,
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  getStudyDayKey,
  normalizeFontFamily,
  normalizeFontWeight,
} from './fsrs'
import type {
  AnkiProgressData,
  FsrsRecord,
  LearnerStats,
  StudyNoteRecord,
  UserSettings,
} from './types'
import { formatUserDefinitions, parseUserDefinitions } from './userDefinitions'

export interface PayloadBackupFile {
  version: 2
  format: 'chinese-vocab-fsrs-backup'
  exportedAt: string
  srsMap: Record<string, FsrsRecord>
  notes: Record<string, StudyNoteRecord>
  settings: UserSettings
  stats: LearnerStats
}

export interface ParsedBackupImport {
  srsMap: Record<string, FsrsRecord>
  notes?: Record<string, StudyNoteRecord>
  settings?: UserSettings
  stats?: LearnerStats
  itemCount: number
  noteCount: number
}

export function buildPayloadBackup(
  srsMap: Record<string, FsrsRecord>,
  notes: Record<string, StudyNoteRecord>,
  settings: UserSettings,
  stats: LearnerStats,
): PayloadBackupFile {
  return {
    version: 2,
    format: 'chinese-vocab-fsrs-backup',
    exportedAt: new Date().toISOString(),
    srsMap,
    notes,
    settings,
    stats,
  }
}

export function downloadJsonFile(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val))
}

function coerceFsrsRecord(key: string, raw: unknown, today: string): FsrsRecord | null {
  if (!isPlainObject(raw)) return null
  // Native FSRS record
  if (typeof raw.stability === 'number' && typeof raw.difficulty === 'number') {
    const burned = Boolean(raw.burned)
    const retired = !burned && Boolean(raw.retired)
    const inactive = burned || retired
    return {
      key: typeof raw.key === 'string' && raw.key ? raw.key : key,
      stability: Math.max(0.2, raw.stability),
      difficulty: Math.max(1, Math.min(10, raw.difficulty)),
      dueDay: inactive
        ? null
        : typeof raw.dueDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.dueDay)
          ? raw.dueDay
          : addDaysToDayKey(today, 1),
      lastReviewDay:
        typeof raw.lastReviewDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.lastReviewDay)
          ? raw.lastReviewDay
          : today,
      reps: typeof raw.reps === 'number' && raw.reps >= 1 ? Math.round(raw.reps) : 1,
      lapses: typeof raw.lapses === 'number' && raw.lapses >= 0 ? Math.round(raw.lapses) : 0,
      learnedAt: typeof raw.learnedAt === 'number' ? raw.learnedAt : Date.now(),
      burned,
      burnedAt: burned && typeof raw.burnedAt === 'number' ? raw.burnedAt : null,
      retired,
    }
  }
  // Vite prototype 9-stage SrsRecord fallback conversion
  if (typeof raw.stage === 'number' && raw.stage >= 1) {
    const stageToStability = [0, 1, 1.5, 2, 4, 7, 14, 30, 120, 365]
    const clampedStage = Math.max(1, Math.min(9, Math.round(raw.stage)))
    const burned = clampedStage >= 9
    const retired = !burned && raw.nextReviewAt === null
    const nextMs = typeof raw.nextReviewAt === 'number' ? raw.nextReviewAt : null
    const dueDay =
      burned || retired
        ? null
        : nextMs && Number.isFinite(nextMs)
          ? getStudyDayKey(nextMs)
          : addDaysToDayKey(today, 1)
    return {
      key: typeof raw.key === 'string' && raw.key ? raw.key : key,
      stability: stageToStability[clampedStage] ?? 4,
      difficulty: 5.28,
      dueDay,
      lastReviewDay: today,
      reps: Math.max(1, Number(raw.correctCount || 1) + Number(raw.incorrectCount || 0)),
      lapses: Math.max(0, Number(raw.incorrectCount || 0)),
      learnedAt: typeof raw.learnedAt === 'number' ? raw.learnedAt : Date.now(),
      burned,
      burnedAt: burned ? Date.now() : null,
      retired,
    }
  }
  return null
}

/**
 * Parse an uploaded JSON backup (Payload FSRS backup, Vite prototype backup, or anki_progress.json).
 */
export function parseBackupJson(rawText: string): ParsedBackupImport {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    throw new Error('File is not valid JSON.')
  }
  if (!isPlainObject(parsed)) {
    throw new Error('Unrecognized backup format.')
  }

  const today = getStudyDayKey()

  // Case 1: anki_progress.json file (has `vocab` and/or `hanzi` record maps)
  if (isPlainObject(parsed.vocab) && !parsed.srsMap) {
    const srsMap = buildFsrsMapFromAnki(parsed as unknown as AnkiProgressData, true)
    const itemCount = Object.keys(srsMap).length
    if (itemCount === 0) {
      throw new Error('No learned items found in Anki progress file.')
    }
    return { srsMap, itemCount, noteCount: 0 }
  }

  // Case 2: Payload backup OR Vite prototype backup (has `srsMap`)
  if (!isPlainObject(parsed.srsMap)) {
    throw new Error('Missing progress map (`srsMap`) in backup file.')
  }

  const srsMap: Record<string, FsrsRecord> = {}
  for (const [key, val] of Object.entries(parsed.srsMap)) {
    const rec = coerceFsrsRecord(key, val, today)
    if (rec) srsMap[rec.key] = rec
  }

  let notes: Record<string, StudyNoteRecord> | undefined
  if (isPlainObject(parsed.notes)) {
    notes = {}
    for (const [key, val] of Object.entries(parsed.notes)) {
      if (!isPlainObject(val)) continue
      const syn = typeof val.customSynonyms === 'string' ? val.customSynonyms.trim() : ''
      const mnem = typeof val.mnemonic === 'string' ? val.mnemonic.trim() : ''
      if (!syn && !mnem) continue
      notes[key] = {
        itemKey: typeof val.itemKey === 'string' && val.itemKey ? val.itemKey : key,
        term: typeof val.term === 'string' ? val.term : '',
        customSynonyms: syn,
        mnemonic: mnem,
      }
    }
  } else if (isPlainObject(parsed.userDefinitions)) {
    // Carry over custom definitions exported from Vite prototype!
    notes = {}
    for (const [key, val] of Object.entries(parsed.userDefinitions)) {
      if (!Array.isArray(val)) continue
      const defs = parseUserDefinitions(val.filter((x): x is string => typeof x === 'string').join(', '))
      if (defs.length === 0) continue
      notes[key] = {
        itemKey: key,
        term: '',
        customSynonyms: formatUserDefinitions(defs),
        mnemonic: '',
      }
    }
  }

  let settings: UserSettings | undefined
  if (isPlainObject(parsed.settings)) {
    const s = parsed.settings
    settings = {
      ...DEFAULT_SETTINGS,
      ...(typeof s.lessonBatchSize === 'number' ? { lessonBatchSize: s.lessonBatchSize } : {}),
      ...(typeof s.desiredRetention === 'number' ? { desiredRetention: s.desiredRetention } : {}),
      ...(typeof s.showTraditional === 'boolean' ? { showTraditional: s.showTraditional } : {}),
      ...(typeof s.livePinyinConvert === 'boolean'
        ? { livePinyinConvert: s.livePinyinConvert }
        : {}),
      ...(typeof s.showExamplePinyin === 'boolean'
        ? { showExamplePinyin: s.showExamplePinyin }
        : {}),
      ...(typeof s.showDictionary === 'boolean' ? { showDictionary: s.showDictionary } : {}),
      ...(typeof s.autoPlayAudio === 'boolean' ? { autoPlayAudio: s.autoPlayAudio } : {}),
      ...(s.theme === 'system' || s.theme === 'light' || s.theme === 'dark'
        ? { theme: s.theme }
        : {}),
      ...(s.fontWeight === 'light' ||
      s.fontWeight === 'regular' ||
      s.fontWeight === 'bold' ||
      s.fontWeight === 'medium'
        ? { fontWeight: normalizeFontWeight(s.fontWeight) }
        : {}),
      ...(s.fontFamily === 'sans' || s.fontFamily === 'serif' || s.fontFamily === 'kai'
        ? { fontFamily: normalizeFontFamily(s.fontFamily) }
        : {}),
    }
  }

  let stats: LearnerStats | undefined
  if (isPlainObject(parsed.stats)) {
    const st = parsed.stats
    stats = {
      ...DEFAULT_STATS,
      ...(typeof st.totalReviews === 'number' ? { totalReviews: st.totalReviews } : {}),
      ...(typeof st.streakDays === 'number' ? { streakDays: st.streakDays } : {}),
      ...(typeof st.lastStudyDay === 'string' || st.lastStudyDay === null
        ? { lastStudyDay: st.lastStudyDay }
        : {}),
    }
  }

  return {
    srsMap,
    notes,
    settings,
    stats,
    itemCount: Object.keys(srsMap).length,
    noteCount: notes ? Object.keys(notes).length : 0,
  }
}
