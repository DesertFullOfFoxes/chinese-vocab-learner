export interface RadicalEntry {
  id: string;
  order: number;
  radical: string;
  name: string;
  meaning: string;
  pinyin: string;
  pinyinNumbered: string;
  strokes: number;
  category: "kangxi" | "variant" | "component";
  kangxiNumber: number | null;
  canonicalRadical: string;
  variants: string[];
  hskLevel: string;
  hskLevelNum: number;
  usedInCount: number;
  exampleHanzi: string[];
  mnemonicHint: string;
}

export interface PronunciationDetail {
  pinyin: string;
  numbered: string;
  definitions: string[];
}

export interface HanziComponent {
  symbol: string;
  meaning: string;
  pinyin: string;
  role: "semantic" | "phonetic" | "semantic-phonetic" | "component";
  inRadicals: boolean;
  inHanzi: boolean;
}

export interface HanziEtymology {
  type: string;
  semantic: string | null;
  phonetic: string | null;
  hint: string;
}

export interface SimilarHanzi {
  hanzi: string;
  pinyin: string;
  meaning: string;
  sharedComponents: string[];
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
  hskLevel: string;
}

export interface HanziEntry {
  id: string;
  order: number;
  hanzi: string;
  traditional: string;
  traditionalVariants: string[];
  hskLevel: string;
  hskLevelNum: number;
  writingLevel: string | null;
  strokes: number;
  frequency: number;
  pinyin: string[];
  pinyinNumbered: string[];
  meaning: string;
  meanings: string[];
  explanation: string | null;
  pronunciations: PronunciationDetail[];
  radical: {
    symbol: string;
    canonical: string;
    kangxiNumber: number | null;
    name: string;
  };
  decomposition: {
    ids: string;
    structure: string;
    components: HanziComponent[];
    radicals: string[];
  };
  etymology: HanziEtymology | null;
  similar: SimilarHanzi[];
  vocabCount: number;
  exampleVocab: ExampleVocabRef[];
}

export interface VocabExample {
  zh: string;
  traditional: string;
  pinyin: string;
  pinyinNumbered: string;
  en: string;
  source: string;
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
  order: number;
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
  pronunciations: { pinyin: string; numbered: string }[];
  definitions: string[];
  senses?: VocabSense[];
  explanation: string | null;
  classifiers: string[];
  hanzi: string[];
  frequency: number | null;
  examples: VocabExample[];
}

export interface HanziStudyItem {
  kind: "hanzi";
  key: string; // e.g. "hanzi:爱"
  queueIndex: number;
  hskLevel: string;
  hskLevelNum: number;
  data: HanziEntry;
  /** First vocab entry that triggered introducing this hanzi */
  introducedForVocab?: { id: string; term: string; meaning: string };
}

export interface VocabStudyItem {
  kind: "vocab";
  key: string; // e.g. "vocab:L1-0001"
  queueIndex: number;
  hskLevel: string;
  hskLevelNum: number;
  data: VocabEntry;
}

export type StudyItem = HanziStudyItem | VocabStudyItem;

export interface SrsRecord {
  key: string;
  stage: number; // 1..9 (0 / absent = unlearned)
  nextReviewAt: number; // epoch ms (Infinity for Burned)
  correctCount: number;
  incorrectCount: number;
  learnedAt: number;
}

export interface UserSettings {
  lessonBatchSize: number;
  showTraditional: boolean;
  livePinyinConvert: boolean;
  showExamplePinyin: boolean;
  autoPlayAudio: boolean;
  theme: "system" | "light" | "dark";
  fontWeight: "light" | "regular" | "bold";
  fontFamily: "sans" | "serif" | "kai";
}

export type QuestionKind = "meaning" | "reading";

export interface GradeResult {
  status: "correct" | "incorrect" | "shake";
  message?: string;
  note?: string;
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
    vocabStageCounts: Record<string, number>;
    hanziStageCounts: Record<string, number>;
  };
  vocab: Record<string, SrsRecord>;
  hanzi: Record<string, SrsRecord>;
}
