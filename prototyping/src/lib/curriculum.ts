import type {
  HanziEntry,
  RadicalEntry,
  StudyItem,
  VocabEntry,
} from "./types";

export interface CurriculumData {
  radicals: RadicalEntry[];
  hanzi: HanziEntry[];
  vocab: VocabEntry[];
  radicalsBySymbol: Map<string, RadicalEntry>;
  hanziByChar: Map<string, HanziEntry>;
  vocabById: Map<string, VocabEntry>;
  /** Progressive interleaved queue: unseen Hanzi are inserted immediately before the first Vocab that uses them */
  queue: StudyItem[];
  itemsByKey: Map<string, StudyItem>;
  hskLevels: string[];
}

export const HSK_LEVELS = ["1", "2", "3", "4", "5", "6", "7-9"] as const;

/**
 * Build the progressive Hanzi-first interleaved curriculum queue:
 * Walk vocab in progressive HSK + dependency order. Whenever a vocab entry contains
 * one or more unseen Hanzi, insert each unseen Hanzi immediately before that vocab.
 */
export function buildProgressiveQueue(
  hanzi: HanziEntry[],
  vocab: VocabEntry[]
): StudyItem[] {
  const hanziByChar = new Map<string, HanziEntry>();
  for (const h of hanzi) {
    hanziByChar.set(h.hanzi, h);
  }

  const seenHanzi = new Set<string>();
  const queue: StudyItem[] = [];

  for (const v of vocab) {
    for (const ch of v.hanzi) {
      if (!seenHanzi.has(ch)) {
        const h = hanziByChar.get(ch);
        if (h) {
          seenHanzi.add(ch);
          queue.push({
            kind: "hanzi",
            key: `hanzi:${h.hanzi}`,
            queueIndex: queue.length,
            hskLevel: h.hskLevel,
            hskLevelNum: h.hskLevelNum,
            data: h,
            introducedForVocab: {
              id: v.id,
              term: v.term,
              meaning: v.definitions[0] ?? "",
            },
          });
        }
      }
    }

    queue.push({
      kind: "vocab",
      key: `vocab:${v.id}`,
      queueIndex: queue.length,
      hskLevel: v.hskLevel,
      hskLevelNum: v.hskLevelNum,
      data: v,
    });
  }

  // Append the 29 standalone HSK 3.0 characters (surnames/province abbreviations) not used in vocab.json
  for (const h of hanzi) {
    if (!seenHanzi.has(h.hanzi)) {
      seenHanzi.add(h.hanzi);
      queue.push({
        kind: "hanzi",
        key: `hanzi:${h.hanzi}`,
        queueIndex: queue.length,
        hskLevel: h.hskLevel,
        hskLevelNum: h.hskLevelNum,
        data: h,
      });
    }
  }

  return queue;
}

let cachedPromise: Promise<CurriculumData> | null = null;

export function loadCurriculum(): Promise<CurriculumData> {
  if (cachedPromise) return cachedPromise;

  cachedPromise = Promise.all([
    fetch("/data/radicals.json").then((r) => {
      if (!r.ok) throw new Error(`Failed to load radicals.json (${r.status})`);
      return r.json() as Promise<RadicalEntry[]>;
    }),
    fetch("/data/hanzi.json").then((r) => {
      if (!r.ok) throw new Error(`Failed to load hanzi.json (${r.status})`);
      return r.json() as Promise<HanziEntry[]>;
    }),
    fetch("/data/vocab.json").then((r) => {
      if (!r.ok) throw new Error(`Failed to load vocab.json (${r.status})`);
      return r.json() as Promise<VocabEntry[]>;
    }),
  ]).then(([radicals, hanzi, vocab]) => {
    const radicalsBySymbol = new Map<string, RadicalEntry>();
    for (const r of radicals) radicalsBySymbol.set(r.radical, r);

    const hanziByChar = new Map<string, HanziEntry>();
    for (const h of hanzi) hanziByChar.set(h.hanzi, h);

    const vocabById = new Map<string, VocabEntry>();
    for (const v of vocab) vocabById.set(v.id, v);

    const queue = buildProgressiveQueue(hanzi, vocab);
    const itemsByKey = new Map<string, StudyItem>();
    for (const item of queue) itemsByKey.set(item.key, item);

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
    };
  });

  return cachedPromise;
}

export function getItemDisplayTerm(item: StudyItem): string {
  return item.kind === "hanzi" ? item.data.hanzi : item.data.term;
}

export function getItemTraditional(item: StudyItem): string {
  if (
    item.kind === "vocab" &&
    item.data.traditionalVariants &&
    item.data.traditionalVariants.length > 1 &&
    item.data.traditionalVariants.some((tv) => tv !== item.data.term)
  ) {
    return item.data.traditionalVariants.join(" / ");
  }
  return item.data.traditional;
}

export function getItemPrimaryPinyin(item: StudyItem): string {
  if (item.kind === "vocab" && item.data.senses && item.data.senses.length > 1) {
    return item.data.pinyin.join(" · ");
  }
  return item.data.pinyin[0] ?? "";
}

export function getItemPrimaryMeaning(item: StudyItem): string {
  if (item.kind === "hanzi") {
    return item.data.meaning;
  }
  if (item.data.senses && item.data.senses.length > 1) {
    return item.data.senses
      .map((s) => s.definitions[0])
      .filter(Boolean)
      .join("; ");
  }
  return item.data.definitions[0] ?? "";
}
