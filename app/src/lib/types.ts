export interface RadicalEntry {
  id: string;
  order: number;
  radical: string;
  name: string;
  meaning: string;
  pinyin: string;
  pinyinNumbered: string;
  strokes: number;
  category: string;
  kangxiNumber: number | null;
  canonicalRadical: string | null;
  variants: string[];
  hskLevel: string;
  hskLevelNum: number;
  usedInCount: number;
  exampleHanzi: string[];
  mnemonicHint: string;
}

export interface HanziPronunciation {
  pinyin: string;
  numbered: string;
  definitions: string[];
}

export interface HanziComponent {
  symbol: string;
  meaning: string;
  pinyin: string;
  role: string;
  inRadicals?: boolean;
  inHanzi?: boolean;
}

export interface HanziEtymology {
  type?: string;
  semantic?: string | null;
  phonetic?: string | null;
  hint?: string;
}

export interface SimilarHanzi {
  hanzi: string;
  pinyin: string;
  meaning: string;
  sharedComponents?: string[];
  differentiator: {
    thisHas: string[];
    otherHas: string[];
  };
}

export interface ExampleVocabRef {
  id: string;
  term: string;
  pinyin: string;
  meaning: string;
  hskLevel?: string;
}

export interface HanziEntry {
  id: string;
  order?: number;
  hanzi: string;
  traditional: string;
  traditionalVariants?: string[];
  hskLevel: string;
  hskLevelNum: number;
  writingLevel?: string | null;
  strokes?: number;
  frequency?: number;
  pinyin: string[];
  pinyinNumbered: string[];
  meaning: string;
  meanings: string[];
  explanation: string | null;
  pronunciations: HanziPronunciation[];
  radical?: {
    symbol: string;
    canonical: string;
    kangxiNumber: number | null;
    name: string;
  };
  decomposition: {
    ids?: string;
    structure?: string;
    components: HanziComponent[];
    radicals?: string[];
  };
  etymology: HanziEtymology | null;
  similar: SimilarHanzi[];
  vocabCount?: number;
  exampleVocab: ExampleVocabRef[];
}

export interface VocabExample {
  zh: string;
  traditional?: string;
  pinyin: string;
  pinyinNumbered?: string;
  en: string;
  source?: string;
}

export interface VocabSense {
  pinyin: string;
  pinyinNumbered: string;
  pos: string[];
  definitions: string[];
  explanation?: string | null;
  traditional?: string;
  hskLevel?: string;
}

export interface VocabEntry {
  id: string;
  order?: number;
  term: string;
  traditional: string;
  traditionalVariants?: string[];
  mergedIds?: string[];
  display?: string;
  variants?: string[];
  affixExample?: string;
  hskLevel: string;
  hskLevelNum: number;
  pos: string[];
  pinyin: string[];
  pinyinNumbered: string[];
  pronunciations?: { pinyin: string; numbered: string }[];
  definitions: string[];
  senses?: VocabSense[];
  explanation: string | null;
  classifiers: string[];
  hanzi: string[];
  frequency?: number | null;
  examples: VocabExample[];
}

export interface HanziStudyItem {
  kind: 'hanzi';
  key: string;
  queueIndex: number;
  hskLevel: string;
  hskLevelNum: number;
  data: HanziEntry;
  introducedForVocab?: { id: string; term: string; meaning: string };
}

export interface VocabStudyItem {
  kind: 'vocab';
  key: string;
  queueIndex: number;
  hskLevel: string;
  hskLevelNum: number;
  data: VocabEntry;
}

export type StudyItem = HanziStudyItem | VocabStudyItem;

export type HskBucket = '1' | '2' | '3' | '4' | '5' | '6' | '7-9';

/**
 * Day-based FSRS-5 scheduling state per Hanzi or Vocab item.
 */
export interface FsrsRecord {
  key: string;
  /** FSRS stability in days (interval at which recall probability drops to 90%) */
  stability: number;
  /** FSRS difficulty in [1, 10] */
  difficulty: number;
  /** Local study day key YYYY-MM-DD when next review is due (null if burned or retired) */
  dueDay: string | null;
  /** Local study day key YYYY-MM-DD of the most recent lesson/review */
  lastReviewDay: string;
  /** Total completed reviews (including initial lesson graduation) */
  reps: number;
  /** Total review lapses (missed meaning or reading) */
  lapses: number;
  /** First-learned timestamp (epoch ms) */
  learnedAt: number;
  /** True when auto-burned via FSRS mastery (clean pass with S >= 180d after >= 90d gap) */
  burned?: boolean;
  /** Timestamp (epoch ms) when the item was burned (null if not burned) */
  burnedAt?: number | null;
  /** Optional manually retired flag (user marked already known — distinct from burned) */
  retired?: boolean;
}

export interface StudyNoteRecord {
  id?: string;
  itemKey: string;
  term: string;
  customSynonyms: string;
  mnemonic: string;
}

export interface DictionaryEntry {
  p: string;
  t?: string;
  d: string[];
}

export type DictionaryMap = Record<string, DictionaryEntry[]>;

export interface UserSettings {
  lessonBatchSize: number;
  desiredRetention: number;
  showTraditional: boolean;
  livePinyinConvert: boolean;
  showExamplePinyin: boolean;
  showDictionary: boolean;
  autoPlayAudio: boolean;
  theme: 'system' | 'light' | 'dark';
  fontWeight: 'light' | 'regular' | 'bold';
  fontFamily: 'sans' | 'serif' | 'kai';
}

export interface LearnerStats {
  totalReviews: number;
  streakDays: number;
  lastStudyDay: string | null;
}

export interface CloudUserInfo {
  id: string;
  email: string;
  figmaHandle?: string | null;
  figmaImageUrl?: string | null;
}

export type QuestionKind = 'meaning' | 'reading';

export interface GradeResult {
  status: 'correct' | 'incorrect' | 'shake';
  message?: string;
  note?: string;
}

export interface AnkiExportRecord {
  key: string;
  stage?: number;
  nextReviewAt?: number | null;
  correctCount?: number;
  incorrectCount?: number;
  learnedAt: number;
  stability?: number;
  difficulty?: number;
  dueDay?: string | null;
  lastReviewDay?: string;
  reps?: number;
  lapses?: number;
  retired?: boolean;
}

export interface AnkiProgressData {
  version: number;
  sourceDeck: string;
  exportedAt: string;
  stats: {
    ankiTotalCards: number;
    ankiNewCards: number;
    ankiActiveLearnedCards: number;
    ankiManualMasteredCards: number;
    excludedLeechCount: number;
    matchedVocabCount: number;
    derivedHanziCount: number;
    unmatchedCardCount: number;
  };
  vocab: Record<string, AnkiExportRecord>;
  hanzi: Record<string, AnkiExportRecord>;
}
