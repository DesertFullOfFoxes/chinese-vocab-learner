import type {
  HanziEntry,
  HskBucket,
  RadicalEntry,
  StudyItem,
  VocabEntry,
} from './types'

export interface CurriculumData {
  radicals: RadicalEntry[]
  hanzi: HanziEntry[]
  vocab: VocabEntry[]
  radicalsBySymbol: Map<string, RadicalEntry>
  hanziByChar: Map<string, HanziEntry>
  vocabById: Map<string, VocabEntry>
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

const CURRICULUM_CACHE_VERSION = 'v2'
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
      for (const v of vocab) vocabById.set(v.id, v)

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

export function getItemDisplayTerm(item: StudyItem): string {
  return item.kind === 'hanzi' ? item.data.hanzi : item.data.term
}

export function getItemTraditional(item: StudyItem): string {
  return item.data.traditional
}

export function getItemPrimaryPinyin(item: StudyItem): string {
  return item.data.pinyin[0] ?? ''
}

export function getItemPrimaryMeaning(item: StudyItem): string {
  if (item.kind === 'hanzi') return item.data.meaning
  return item.data.definitions[0] ?? ''
}
