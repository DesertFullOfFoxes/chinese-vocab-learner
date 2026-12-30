import type {
  DictionaryMap,
  FsrsRecord,
  HanziEntry,
  HskBucket,
  RadicalEntry,
  StudyItem,
  StudyNoteRecord,
  VocabEntry,
} from './types'
import { appendUserDefinitions } from './userDefinitions'

export interface CurriculumData {
  radicals: RadicalEntry[]
  hanzi: HanziEntry[]
  vocab: VocabEntry[]
  radicalsBySymbol: Map<string, RadicalEntry>
  hanziByChar: Map<string, HanziEntry>
  vocabById: Map<string, VocabEntry>
  vocabKeyAliases: Map<string, string>
  queue: StudyItem[]
  itemsByKey: Map<string, StudyItem>
  hskLevels: string[]
}

export const HSK_LEVELS: readonly HskBucket[] = ['1', '2', '3', '4', '5', '6', '7-9']

export function getBucketForItem(item: StudyItem): HskBucket {
  if (
    item.hskLevel === '1' ||
    item.hskLevel === '2' ||
    item.hskLevel === '3' ||
    item.hskLevel === '4' ||
    item.hskLevel === '5' ||
    item.hskLevel === '6'
  ) {
    return item.hskLevel
  }
  return '7-9'
}

export function buildProgressiveQueue(hanzi: HanziEntry[], vocab: VocabEntry[]): StudyItem[] {
  const hanziByChar = new Map<string, HanziEntry>()
  for (const h of hanzi) hanziByChar.set(h.hanzi, h)

  const seenHanzi = new Set<string>()
  const queue: StudyItem[] = []

  for (const v of vocab) {
    for (const ch of v.hanzi) {
      if (!seenHanzi.has(ch)) {
        const h = hanziByChar.get(ch)
        if (h) {
          seenHanzi.add(ch)
          queue.push({
            kind: 'hanzi',
            key: `hanzi:${h.hanzi}`,
            queueIndex: queue.length,
            hskLevel: h.hskLevel,
            hskLevelNum: h.hskLevelNum,
            data: h,
            introducedForVocab: {
              id: v.id,
              term: v.term,
              meaning: v.definitions[0] ?? '',
            },
          })
        }
      }
    }

    queue.push({
      kind: 'vocab',
      key: `vocab:${v.id}`,
      queueIndex: queue.length,
      hskLevel: v.hskLevel,
      hskLevelNum: v.hskLevelNum,
      data: v,
    })
  }

  for (const h of hanzi) {
    if (!seenHanzi.has(h.hanzi)) {
      seenHanzi.add(h.hanzi)
      queue.push({
        kind: 'hanzi',
        key: `hanzi:${h.hanzi}`,
        queueIndex: queue.length,
        hskLevel: h.hskLevel,
        hskLevelNum: h.hskLevelNum,
        data: h,
      })
    }
  }

  return queue
}

const CURRICULUM_CACHE_VERSION = 'v4'
const CURRICULUM_CACHE_NAME = `cvl-curriculum-${CURRICULUM_CACHE_VERSION}`

async function fetchCachedJson<T>(url: string, label: string): Promise<T> {
  const canUseCacheApi = typeof window !== 'undefined' && 'caches' in window

  if (canUseCacheApi) {
    try {
      const cache = await window.caches.open(CURRICULUM_CACHE_NAME)
      const cached = await cache.match(url)
      if (cached) {
        try {
          return (await cached.json()) as T
        } catch {
          await cache.delete(url).catch(() => undefined)
        }
      }

      const res = await fetch(url)
      if (!res.ok) throw new Error(`Failed to load ${label} (${res.status})`)
      const clone = res.clone()
      const data = (await res.json()) as T
      void cache.put(url, clone).catch(() => undefined)
      // Clean up older curriculum cache versions asynchronously
      void window.caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((k) => k.startsWith('cvl-curriculum-') && k !== CURRICULUM_CACHE_NAME)
              .map((k) => window.caches.delete(k)),
          ),
        )
        .catch(() => undefined)
      return data
    } catch {
      // Fall through to plain fetch if Cache API is blocked (e.g. strict private mode)
    }
  }

  const res = await fetch(url)
  if (!res.ok) throw new Error(`Failed to load ${label} (${res.status})`)
  return (await res.json()) as T
}

let cachedPromise: Promise<CurriculumData> | null = null

export function loadCurriculum(): Promise<CurriculumData> {
  if (cachedPromise) return cachedPromise

  cachedPromise = Promise.all([
    fetchCachedJson<HanziEntry[]>(`/data/hanzi.json?v=${CURRICULUM_CACHE_VERSION}`, 'hanzi.json'),
    fetchCachedJson<VocabEntry[]>(`/data/vocab.json?v=${CURRICULUM_CACHE_VERSION}`, 'vocab.json'),
  ])
    .then(([hanzi, vocab]) => {
      const radicals: RadicalEntry[] = []
      const radicalsBySymbol = new Map<string, RadicalEntry>()

      const hanziByChar = new Map<string, HanziEntry>()
      for (const h of hanzi) hanziByChar.set(h.hanzi, h)

      const vocabById = new Map<string, VocabEntry>()
      const vocabKeyAliases = new Map<string, string>()
      for (const v of vocab) {
        vocabById.set(v.id, v)
        if (v.mergedIds && v.mergedIds.length > 0) {
          for (const legacyId of v.mergedIds) {
            vocabKeyAliases.set(`vocab:${legacyId}`, `vocab:${v.id}`)
          }
        }
      }

      const queue = buildProgressiveQueue(hanzi, vocab)
      const itemsByKey = new Map<string, StudyItem>()
      for (const item of queue) itemsByKey.set(item.key, item)

      return {
        radicals,
        hanzi,
        vocab,
        radicalsBySymbol,
        hanziByChar,
        vocabById,
        vocabKeyAliases,
        queue,
        itemsByKey,
        hskLevels: [...HSK_LEVELS],
      }
    })
    .catch((err) => {
      cachedPromise = null
      throw err
    })

  return cachedPromise
}

let cachedDictionaryPromise: Promise<DictionaryMap> | null = null

export function loadDictionary(): Promise<DictionaryMap> {
  if (cachedDictionaryPromise) return cachedDictionaryPromise

  cachedDictionaryPromise = fetchCachedJson<DictionaryMap>(
    `/data/dictionary.json?v=${CURRICULUM_CACHE_VERSION}`,
    'dictionary.json',
  ).catch((err) => {
    cachedDictionaryPromise = null
    throw err
  })

  return cachedDictionaryPromise
}

/**
 * Conservatively merge two FSRS records when a merged-away homograph vocab key
 * collides with its surviving canonical vocab key.
 */
export function mergeHomographFsrsRecords(
  keepRec: FsrsRecord,
  remRec: FsrsRecord,
  keepKey: string,
): FsrsRecord {
  const keepInactive = Boolean(keepRec.burned || keepRec.retired)
  const remInactive = Boolean(remRec.burned || remRec.retired)
  if (keepInactive && !remInactive) return { ...remRec, key: keepKey }
  if (!keepInactive && remInactive) return { ...keepRec, key: keepKey }
  if (keepRec.burned && remRec.burned) {
    return (remRec.stability ?? 0) > (keepRec.stability ?? 0)
      ? { ...remRec, key: keepKey }
      : { ...keepRec, key: keepKey }
  }

  const base = remRec.stability < keepRec.stability ? remRec : keepRec
  const dueDay =
    keepRec.dueDay && remRec.dueDay
      ? keepRec.dueDay <= remRec.dueDay
        ? keepRec.dueDay
        : remRec.dueDay
      : (base.dueDay ?? keepRec.dueDay ?? remRec.dueDay ?? null)
  const lastReviewDay =
    keepRec.lastReviewDay >= remRec.lastReviewDay
      ? keepRec.lastReviewDay
      : remRec.lastReviewDay

  return {
    ...base,
    key: keepKey,
    stability: Math.min(keepRec.stability, remRec.stability),
    difficulty: Math.max(keepRec.difficulty, remRec.difficulty),
    dueDay: keepInactive && remInactive ? null : dueDay,
    lastReviewDay,
    reps: Math.max(keepRec.reps, remRec.reps),
    lapses: Math.max(keepRec.lapses, remRec.lapses),
    learnedAt: Math.min(keepRec.learnedAt, remRec.learnedAt),
    burned: Boolean(keepRec.burned && remRec.burned),
    burnedAt:
      keepRec.burned && remRec.burned
        ? (keepRec.burnedAt ?? remRec.burnedAt ?? null)
        : null,
    retired: Boolean(keepRec.retired && remRec.retired),
  }
}

export function remapSrsMapKeys(
  srsMap: Record<string, FsrsRecord>,
  aliases: Map<string, string>,
): { map: Record<string, FsrsRecord>; changed: boolean } {
  if (aliases.size === 0) return { map: srsMap, changed: false }
  let changed = false
  const out: Record<string, FsrsRecord> = {}
  for (const [key, rec] of Object.entries(srsMap)) {
    const canonicalKey = aliases.get(key) ?? key
    if (canonicalKey !== key || rec.key !== canonicalKey) {
      changed = true
    }
    const normalized: FsrsRecord =
      rec.key === canonicalKey ? rec : { ...rec, key: canonicalKey }
    const existing = out[canonicalKey]
    if (existing) {
      out[canonicalKey] = mergeHomographFsrsRecords(existing, normalized, canonicalKey)
      changed = true
    } else {
      out[canonicalKey] = normalized
    }
  }
  return { map: changed ? out : srsMap, changed }
}

export function remapNotesMapKeys(
  notesMap: Record<string, StudyNoteRecord>,
  aliases: Map<string, string>,
): { map: Record<string, StudyNoteRecord>; changed: boolean } {
  if (aliases.size === 0) return { map: notesMap, changed: false }
  let changed = false
  const out: Record<string, StudyNoteRecord> = {}
  for (const [key, note] of Object.entries(notesMap)) {
    const canonicalKey = aliases.get(key) ?? key
    if (canonicalKey !== key || note.itemKey !== canonicalKey) {
      changed = true
    }
    const existing = out[canonicalKey]
    if (existing) {
      const mergedSyn = note.customSynonyms
        ? appendUserDefinitions(existing.customSynonyms, note.customSynonyms).nextRaw
        : existing.customSynonyms
      const mergedMnem =
        existing.mnemonic && note.mnemonic && existing.mnemonic !== note.mnemonic
          ? `${existing.mnemonic}\n${note.mnemonic}`
          : existing.mnemonic || note.mnemonic
      out[canonicalKey] = {
        ...existing,
        itemKey: canonicalKey,
        customSynonyms: mergedSyn,
        mnemonic: mergedMnem,
      }
      changed = true
    } else {
      out[canonicalKey] =
        note.itemKey === canonicalKey ? note : { ...note, itemKey: canonicalKey }
    }
  }
  return { map: changed ? out : notesMap, changed }
}

export function getItemDisplayTerm(item: StudyItem): string {
  return item.kind === 'hanzi' ? item.data.hanzi : item.data.term
}

export function getItemTraditional(item: StudyItem): string {
  if (
    item.kind === 'vocab' &&
    item.data.traditionalVariants &&
    item.data.traditionalVariants.length > 1 &&
    item.data.traditionalVariants.some((tv) => tv !== item.data.term)
  ) {
    return item.data.traditionalVariants.join(' / ')
  }
  return item.data.traditional
}

export function getItemPrimaryPinyin(item: StudyItem): string {
  if (item.kind === 'vocab' && item.data.senses && item.data.senses.length > 1) {
    return item.data.pinyin.join(' · ')
  }
  return item.data.pinyin[0] ?? ''
}

export function getItemPrimaryMeaning(item: StudyItem): string {
  if (item.kind === 'hanzi') return item.data.meaning
  if (item.data.senses && item.data.senses.length > 1) {
    return item.data.senses
      .map((s) => s.definitions[0])
      .filter(Boolean)
      .join('; ')
  }
  return item.data.definitions[0] ?? ''
}
