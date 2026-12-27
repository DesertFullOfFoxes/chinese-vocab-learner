import type { GradeResult, StudyItem } from "./types";

const TONE_MARKS: Record<string, string> = {
  a: "āáǎàa",
  e: "ēéěèe",
  i: "īíǐìi",
  o: "ōóǒòo",
  u: "ūúǔùu",
  ü: "ǖǘǚǜü",
};

const MARK_TO_BASE: Record<string, [string, number]> = {};
for (const [base, forms] of Object.entries(TONE_MARKS)) {
  for (let i = 0; i < 4; i++) {
    MARK_TO_BASE[forms[i]] = [base, i + 1];
  }
}

// Complete inventory of valid Mandarin Pinyin bare syllables (plus erhua 'r' and 'er')
const VALID_SYLLABLES = new Set([
  "a", "o", "e", "ai", "ei", "ao", "ou", "an", "en", "ang", "eng", "er", "r",
  "ba", "bo", "bai", "bei", "bao", "ban", "ben", "bang", "beng", "bi", "bie", "biao", "bian", "bin", "bing", "bu",
  "pa", "po", "pai", "pei", "pao", "pou", "pan", "pen", "pang", "peng", "pi", "pie", "piao", "pian", "pin", "ping", "pu",
  "ma", "mo", "me", "mai", "mei", "mao", "mou", "man", "men", "mang", "meng", "mi", "mie", "miao", "miu", "mian", "min", "ming", "mu",
  "fa", "fo", "fei", "fou", "fan", "fen", "fang", "feng", "fu",
  "da", "de", "dai", "dei", "dao", "dou", "dan", "den", "dang", "deng", "dong", "di", "dia", "die", "diao", "diu", "dian", "ding", "du", "duo", "dui", "duan", "dun",
  "ta", "te", "tai", "tei", "tao", "tou", "tan", "tang", "teng", "tong", "ti", "tie", "tiao", "tian", "ting", "tu", "tuo", "tui", "tuan", "tun",
  "na", "ne", "nai", "nei", "nao", "nou", "nan", "nen", "nang", "neng", "nong", "ni", "nie", "niao", "niu", "nian", "nin", "niang", "ning", "nu", "nuo", "nuan", "nun", "nü", "nüe",
  "la", "lo", "le", "lai", "lei", "lao", "lou", "lan", "lang", "leng", "long", "li", "lia", "lie", "liao", "liu", "lian", "lin", "liang", "ling", "lu", "luo", "luan", "lun", "lü", "lüe",
  "ga", "ge", "gai", "gei", "gao", "gou", "gan", "gen", "gang", "geng", "gong", "gu", "gua", "guo", "guai", "gui", "guan", "gun", "guang",
  "ka", "ke", "kai", "kei", "kao", "kou", "kan", "ken", "kang", "keng", "kong", "ku", "kua", "kuo", "kuai", "kui", "kuan", "kun", "kuang",
  "ha", "he", "hai", "hei", "hao", "hou", "han", "hen", "hang", "heng", "hong", "hu", "hua", "huo", "huai", "hui", "huan", "hun", "huang",
  "ji", "jia", "jie", "jiao", "jiu", "jian", "jin", "jiang", "jing", "jiong", "ju", "jue", "juan", "jun",
  "qi", "qia", "qie", "qiao", "qiu", "qian", "qin", "qiang", "qing", "qiong", "qu", "que", "quan", "qun",
  "xi", "xia", "xie", "xiao", "xiu", "xian", "xin", "xiang", "xing", "xiong", "xu", "xue", "xuan", "xun",
  "zha", "zhe", "zhi", "zhai", "zhei", "zhao", "zhou", "zhan", "zhen", "zhang", "zheng", "zhong", "zhu", "zhua", "zhuo", "zhuai", "zhui", "zhuan", "zhun", "zhuang",
  "cha", "che", "chi", "chai", "chao", "chou", "chan", "chen", "chang", "cheng", "chong", "chu", "chua", "chuo", "chuai", "chui", "chuan", "chun", "chuang",
  "sha", "she", "shi", "shai", "shei", "shao", "shou", "shan", "shen", "shang", "sheng", "shu", "shua", "shuo", "shuai", "shui", "shuan", "shun", "shuang",
  "re", "ri", "rao", "rou", "ran", "ren", "rang", "reng", "rong", "ru", "rua", "ruo", "rui", "ruan", "run",
  "za", "ze", "zi", "zai", "zei", "zao", "zou", "zan", "zen", "zang", "zeng", "zong", "zu", "zuo", "zui", "zuan", "zun",
  "ca", "ce", "ci", "cai", "cao", "cou", "can", "cen", "cang", "ceng", "cong", "cu", "cuo", "cui", "cuan", "cun",
  "sa", "se", "si", "sai", "sao", "sou", "san", "sen", "sang", "seng", "song", "su", "suo", "sui", "suan", "sun",
  "ya", "yo", "ye", "yai", "yao", "you", "yan", "yin", "yang", "ying", "yong", "yi", "yu", "yue", "yuan", "yun",
  "wa", "wo", "wai", "wei", "wan", "wen", "wang", "weng", "wu",
  "hm", "hng", "m", "n", "ng",
]);

export function isValidPinyinSyllable(syllable: string): boolean {
  return VALID_SYLLABLES.has(syllable.toLowerCase());
}

export interface ParsedSyllable {
  base: string; // lowercase with ü (never v/u:)
  tone: number | null; // 1..5, or null if user omitted a tone mark/number
}

/** Apply official Hanyu Pinyin tone mark placement to a single syllable + tone 1..5 */
export function applyToneMark(rawBase: string, tone: number): string {
  const base = rawBase.toLowerCase().replace(/u:/g, "ü").replace(/v/g, "ü");
  if (tone < 1 || tone > 4) return base;

  let targetIdx = -1;
  if (base.includes("a")) {
    targetIdx = base.indexOf("a");
  } else if (base.includes("e")) {
    targetIdx = base.indexOf("e");
  } else if (base.includes("ou")) {
    targetIdx = base.indexOf("o");
  } else {
    for (let i = base.length - 1; i >= 0; i--) {
      if ("iouü".includes(base[i])) {
        targetIdx = i;
        break;
      }
    }
  }
  if (targetIdx === -1) return base;
  const ch = base[targetIdx];
  const marked = TONE_MARKS[ch]?.[tone - 1] ?? ch;
  return base.slice(0, targetIdx) + marked + base.slice(targetIdx + 1);
}

/**
 * Live WaniKani-style inline Pinyin converter:
 * Converts typed numbered syllables like "ni3 hao3" or "lv4" or "dian3r5"
 * into tone-marked Pinyin ("nǐ hǎo", "lǜ", "diǎnr") as you type.
 */
export function convertInlinePinyin(raw: string): string {
  // Replace u: -> ü and standalone v after n/l -> ü
  let text = raw.replace(/u:/gi, "ü").replace(/([nl])v/gi, "$1ü");

  // Convert completed `<validSyllable><1-5>` chunks greedily from left to right
  text = text.replace(/([a-zA-ZüÜ]+)([1-5])/g, (match, letters: string, digit: string) => {
    const tone = Number(digit);
    const low = letters.toLowerCase();

    // Exact single syllable match (e.g. "ni" + "3" -> "nǐ")
    if (VALID_SYLLABLES.has(low)) {
      return applyToneMark(low, tone);
    }

    // Erhua suffix like "dianr3" -> "diǎnr"
    if (low.endsWith("r") && low.length > 2 && VALID_SYLLABLES.has(low.slice(0, -1))) {
      return applyToneMark(low.slice(0, -1), tone) + "r";
    }

    // Unspaced prefix + final syllable (e.g., "nihao3" -> "ni" + "hǎo" if user didn't put space)
    for (let cut = 1; cut < low.length; cut++) {
      const tail = low.slice(cut);
      if (VALID_SYLLABLES.has(tail)) {
        return low.slice(0, cut) + applyToneMark(tail, tone);
      }
    }

    return match;
  });

  return text;
}

interface TokenSpan {
  start: number;
  end: number;
  base: string;
  hasTone: boolean;
}

function scoreSpans(spans: TokenSpan[]): number {
  let score = spans.length * 10;
  for (let i = 0; i < spans.length; i++) {
    const b = spans[i].base;
    if (b === "r") {
      score += i === spans.length - 1 ? 4 : 25;
    } else if (spans.length > 1 && STANDALONE_NASALS.has(b)) {
      score += 25;
    } else if (i > 0 && /^[aeo]/.test(b)) {
      score += 2;
    }
  }
  return score;
}

function segmentBodyWithSpans(
  body: string,
  baseOffset: number,
  trailingDigit: number | null
): TokenSpan[][] {
  const n = body.length;
  const memo = new Map<number, TokenSpan[][]>();

  function dfs(pos: number): TokenSpan[][] {
    if (pos === n) return [[]];
    const cached = memo.get(pos);
    if (cached) return cached;

    const results: TokenSpan[][] = [];
    const maxLen = Math.min(7, n - pos);

    for (let len = maxLen; len >= 1; len--) {
      if (results.length >= MAX_SEGMENTATIONS) break;
      const sub = body.slice(pos, pos + len);
      const { plain, tone: markTone, markCount } = stripToneMarks(
        sub.toLowerCase().replace(/([nl])v/g, "$1ü")
      );
      if (markCount > 1) continue;
      const isAtEnd = pos + len === n;
      const spanEnd = baseOffset + pos + len + (isAtEnd && trailingDigit !== null ? 1 : 0);
      const hasTone = markTone !== null || (isAtEnd && trailingDigit !== null);

      if (VALID_SYLLABLES.has(plain)) {
        const restList = dfs(pos + len);
        for (const rest of restList) {
          results.push([
            { start: baseOffset + pos, end: spanEnd, base: plain, hasTone },
            ...rest,
          ]);
          if (results.length >= MAX_SEGMENTATIONS) break;
        }
      }

      if (results.length >= MAX_SEGMENTATIONS) break;

      // Erhua combined inside a single syllable chunk (e.g. "diǎnr", "dianr3")
      if (plain.endsWith("r") && plain.length > 2 && VALID_SYLLABLES.has(plain.slice(0, -1))) {
        const restList = dfs(pos + len);
        for (const rest of restList) {
          results.push([
            { start: baseOffset + pos, end: spanEnd, base: plain.slice(0, -1), hasTone },
            ...rest,
          ]);
          if (results.length >= MAX_SEGMENTATIONS) break;
        }
      }
    }

    memo.set(pos, results);
    return results;
  }

  return dfs(0);
}

function findLastCompletedSyllableStart(token: string): number | null {
  const pieceRe = /[a-zA-ZüÜāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]+[1-5]?/g;
  let combinations: TokenSpan[][] = [[]];
  let consumed = 0;
  let m: RegExpExecArray | null;

  while ((m = pieceRe.exec(token)) !== null) {
    if (m.index !== consumed) return null;
    const piece = m[0];
    consumed += piece.length;

    const digitMatch = piece.match(/^(.+?)([1-5])$/);
    const body = digitMatch ? digitMatch[1] : piece;
    const explicitDigit = digitMatch ? Number(digitMatch[2]) : null;
    const segOptions = segmentBodyWithSpans(body, m.index, explicitDigit);
    if (segOptions.length === 0) return null;

    const next: TokenSpan[][] = [];
    for (const prefix of combinations) {
      for (const opt of segOptions) {
        next.push([...prefix, ...opt]);
        if (next.length >= MAX_SEGMENTATIONS) break;
      }
      if (next.length >= MAX_SEGMENTATIONS) break;
    }
    combinations = next;
  }

  if (consumed !== token.length || combinations.length === 0) return null;
  combinations.sort((a, b) => scoreSpans(a) - scoreSpans(b));
  const best = combinations[0];
  const last = best[best.length - 1];
  if (!last || !last.hasTone) return null;
  return last.start;
}

/**
 * Smart Backspace for Pinyin inputs:
 * If the cursor sits right after a completed (tone-marked or tone-numbered) Pinyin
 * syllable — including after trailing spaces — delete that entire syllable chunk in
 * one keypress (e.g. "gōng|" -> "", "gōng rén|" -> "gōng ", "ménkǒu|" -> "mén").
 * Returns null if the user is still typing an untoned syllable so normal 1-char
 * Backspace still lets them fix typos mid-syllable.
 */
export function deleteLastPinyinChunk(
  text: string,
  cursorPos: number
): { value: string; cursor: number } | null {
  if (cursorPos <= 0 || cursorPos > text.length) return null;
  const before = text.slice(0, cursorPos);
  const after = text.slice(cursorPos);

  // If cursor sits after space(s), delete the space(s) + preceding completed syllable together
  const trimmed = before.replace(/\s+$/, "");
  const tokenMatch = trimmed.match(/[a-zA-ZüÜāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ1-5]+$/);
  if (!tokenMatch) return null;

  const token = tokenMatch[0];
  const tokenStart = trimmed.length - token.length;
  const relStart = findLastCompletedSyllableStart(token);
  if (relStart === null) return null;

  const cutIdx = tokenStart + relStart;
  return {
    value: text.slice(0, cutIdx) + after,
    cursor: cutIdx,
  };
}

const MAX_SEGMENTATIONS = 48;
const STANDALONE_NASALS = new Set(["m", "n", "ng", "hm", "hng"]);

/**
 * Parse a Pinyin string (tone-marked, numbered, spaced, or concatenated) into
 * all valid syllable segmentations, ranked by natural Mandarin onset preference.
 */
export function parsePinyinAll(input: string): ParsedSyllable[][] {
  const cleaned = input
    .trim()
    .toLowerCase()
    .replace(/u:/g, "ü")
    .replace(/([nl])v/g, "$1ü")
    .replace(/[’']/g, " ")
    .replace(/[-·.,!?;:()（）…]/g, " ");

  if (!cleaned) return [];

  const chunks = cleaned.split(/\s+/).filter(Boolean);
  let combinations: ParsedSyllable[][] = [[]];

  for (const chunk of chunks) {
    const chunkOptions = parseChunkAll(chunk);
    if (chunkOptions.length === 0) return [];
    const next: ParsedSyllable[][] = [];
    for (const prefix of combinations) {
      for (const opt of chunkOptions) {
        next.push([...prefix, ...opt]);
        if (next.length >= MAX_SEGMENTATIONS) break;
      }
      if (next.length >= MAX_SEGMENTATIONS) break;
    }
    combinations = next;
  }

  combinations.sort((a, b) => scoreSegmentation(a) - scoreSegmentation(b));
  return combinations;
}

/**
 * Parse a Pinyin string into its most natural syllable segmentation.
 */
export function parsePinyin(input: string): ParsedSyllable[] | null {
  const all = parsePinyinAll(input);
  return all.length > 0 ? all[0] : null;
}

function scoreSegmentation(syls: ParsedSyllable[]): number {
  let score = syls.length * 10;
  for (let i = 0; i < syls.length; i++) {
    const b = syls[i].base;
    if (b === "r") {
      score += i === syls.length - 1 ? 4 : 25;
    } else if (syls.length > 1 && STANDALONE_NASALS.has(b)) {
      score += 25;
    } else if (i > 0 && /^[aeo]/.test(b)) {
      // Maximal Onset Principle: prefer kě+néng over kěn+éng, xī+nán over xīn+án
      score += 2;
    }
  }
  return score;
}

function stripToneMarks(s: string): { plain: string; tone: number | null; markCount: number } {
  let tone: number | null = null;
  let markCount = 0;
  let plain = "";
  for (const ch of s) {
    if (MARK_TO_BASE[ch]) {
      plain += MARK_TO_BASE[ch][0];
      tone = MARK_TO_BASE[ch][1];
      markCount++;
    } else {
      plain += ch;
    }
  }
  return { plain, tone, markCount };
}

function parseChunkAll(chunk: string): ParsedSyllable[][] {
  // First split by explicit digits (e.g. "ni3hao3" -> ["ni3", "hao3"], "dian3r5" -> ["dian3", "r5"])
  const pieces = chunk.match(/[a-züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]+[1-5]?/g);
  if (!pieces || pieces.join("") !== chunk) return [];

  let combinations: ParsedSyllable[][] = [[]];
  for (const piece of pieces) {
    const digitMatch = piece.match(/^(.+?)([1-5])$/);
    const body = digitMatch ? digitMatch[1] : piece;
    const explicitDigit = digitMatch ? Number(digitMatch[2]) : null;

    // Find all valid syllable segmentations of `body` (handles unspaced "gōngrén", "kěnéng", "ménkǒu", etc.)
    const segOptions = segmentSyllablesAll(body, explicitDigit);
    if (segOptions.length === 0) return [];

    const next: ParsedSyllable[][] = [];
    for (const prefix of combinations) {
      for (const opt of segOptions) {
        next.push([...prefix, ...opt]);
        if (next.length >= MAX_SEGMENTATIONS) break;
      }
      if (next.length >= MAX_SEGMENTATIONS) break;
    }
    combinations = next;
  }

  return combinations;
}

function segmentSyllablesAll(
  body: string,
  trailingDigit: number | null
): ParsedSyllable[][] {
  const n = body.length;
  const memo = new Map<number, ParsedSyllable[][]>();

  function dfs(pos: number): ParsedSyllable[][] {
    if (pos === n) return [[]];
    const cached = memo.get(pos);
    if (cached) return cached;

    const results: ParsedSyllable[][] = [];
    // Max Mandarin syllable length = 6 (e.g. zhuang), or 7 with erhua r
    const maxLen = Math.min(7, n - pos);

    for (let len = maxLen; len >= 1; len--) {
      if (results.length >= MAX_SEGMENTATIONS) break;
      const sub = body.slice(pos, pos + len);
      const { plain, tone: markTone, markCount } = stripToneMarks(sub);
      if (markCount > 1) continue;
      const isAtEnd = pos + len === n;

      // Exact syllable match
      if (VALID_SYLLABLES.has(plain)) {
        const restList = dfs(pos + len);
        for (const rest of restList) {
          const finalTone = markTone ?? (isAtEnd ? trailingDigit : null);
          results.push([{ base: plain, tone: finalTone }, ...rest]);
          if (results.length >= MAX_SEGMENTATIONS) break;
        }
      }

      if (results.length >= MAX_SEGMENTATIONS) break;

      // Erhua combined inside syllable (e.g. "diǎnr" -> "diǎn" + "r")
      if (
        plain.endsWith("r") &&
        plain.length > 2 &&
        VALID_SYLLABLES.has(plain.slice(0, -1))
      ) {
        const restList = dfs(pos + len);
        for (const rest of restList) {
          const finalTone = markTone ?? (isAtEnd ? trailingDigit : null);
          results.push([
            { base: plain.slice(0, -1), tone: finalTone },
            { base: "r", tone: 5 },
            ...rest,
          ]);
          if (results.length >= MAX_SEGMENTATIONS) break;
        }
      }
    }

    memo.set(pos, results);
    return results;
  }

  return dfs(0);
}

/** Collapse trailing erhua syllable `r` differences so `dian3 r5` == `dian3r` */
function normalizeErhua(syls: ParsedSyllable[]): ParsedSyllable[] {
  return syls.map((s) => (s.base === "r" ? { base: "r", tone: 5 } : s));
}

function formatParsed(syls: ParsedSyllable[]): string {
  const parts: string[] = [];
  for (const s of syls) {
    if (s.base === "r" && parts.length > 0) {
      parts[parts.length - 1] += "r";
    } else {
      parts.push(applyToneMark(s.base, s.tone ?? 5));
    }
  }
  return parts.join(" ");
}

function syllablesEqualBase(a: ParsedSyllable[], b: ParsedSyllable[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].base !== b[i].base) return false;
  }
  return true;
}

/**
 * Check if user tones match expected tones (treating neutral tone 5 and omitted tone as equivalent on neutral syllables).
 */
function tonesMatch(
  user: ParsedSyllable[],
  expected: ParsedSyllable[],
  allowSandhi: boolean,
  termChars: string[]
): { exact: boolean; usedSandhi: boolean; missingTones: boolean; neutralHintSyllable: string | null } {
  let missingTones = false;
  let usedSandhi = false;
  let neutralHintSyllable: string | null = null;

  for (let i = 0; i < expected.length; i++) {
    const uTone = user[i].tone;
    const eTone = expected[i].tone ?? 5;

    if (eTone === 5) {
      // Neutral tone: accept omitted tone or explicit 5.
      // On multi-syllable words, if the user typed a full tone 1..4 on a neutral syllable,
      // gently nudge them (shake) instead of penalizing as long as all other tones are right.
      if (uTone !== null && uTone !== 5) {
        if (expected.length >= 2) {
          neutralHintSyllable = expected[i].base;
          continue;
        }
        return { exact: false, usedSandhi: false, missingTones: false, neutralHintSyllable: null };
      }
      continue;
    }

    if (uTone === null) {
      missingTones = true;
      continue;
    }

    if (uTone === eTone) continue;

    // Allow standard 一 (yī -> yí/yì) and 不 (bù -> bú) tone sandhi when multi-char
    if (allowSandhi && termChars.length > 1 && i < termChars.length) {
      const ch = termChars[i];
      if (ch === "一" && eTone === 1 && (uTone === 2 || uTone === 4)) {
        usedSandhi = true;
        continue;
      }
      if (ch === "不" && eTone === 4 && uTone === 2) {
        usedSandhi = true;
        continue;
      }
    }

    return { exact: false, usedSandhi: false, missingTones: false, neutralHintSyllable: null };
  }

  return {
    exact: !missingTones && !neutralHintSyllable,
    usedSandhi,
    missingTones,
    neutralHintSyllable,
  };
}

/**
 * Grade a Pinyin reading answer against a Hanzi or Vocab StudyItem.
 */
export function gradePinyin(userInput: string, item: StudyItem): GradeResult {
  const raw = userInput.trim();
  if (!raw) {
    return { status: "shake", message: "Type the Pinyin reading with tone numbers (1–5)." };
  }

  const parsedCandidates = parsePinyinAll(raw);
  if (parsedCandidates.length === 0) {
    return {
      status: "shake",
      message: "Enter valid Pinyin with tone numbers (e.g. ni3 hao3, lv4) — not English.",
    };
  }

  const userNormList = parsedCandidates.map(normalizeErhua);

  // Build all accepted numbered/marked readings for this item
  const rawExpectedList =
    item.data.pinyinNumbered.length > 0
      ? item.data.pinyinNumbered
      : item.data.pinyin;

  const expectedCandidates: { parsed: ParsedSyllable[]; display: string; index: number }[] = [];
  rawExpectedList.forEach((pyNum, idx) => {
    const p = parsePinyin(pyNum);
    if (p) {
      expectedCandidates.push({
        parsed: normalizeErhua(p),
        display: item.data.pinyin[idx] ?? formatParsed(p),
        index: idx,
      });
    }
  });

  const termChars =
    item.kind === "hanzi" ? [item.data.hanzi] : item.data.hanzi;

  // 1. Check for exact match (or tone sandhi match) across all valid segmentations & readings
  let missingToneCandidate: { parsed: ParsedSyllable[]; display: string } | null = null;
  let neutralHint: { syl: string; display: string } | null = null;
  let wrongToneCandidate: { user: ParsedSyllable[]; display: string } | null = null;

  for (const userNorm of userNormList) {
    for (const cand of expectedCandidates) {
      if (!syllablesEqualBase(userNorm, cand.parsed)) continue;

      const res = tonesMatch(userNorm, cand.parsed, true, termChars);
      if (res.exact) {
        const otherReadings = item.data.pinyin.filter((p) => p !== cand.display);
        let note: string | undefined;
        if (res.usedSandhi) {
          note = `Accepted with tone sandhi (citation tone: ${cand.display})`;
        } else if (cand.index > 0 && otherReadings.length > 0) {
          note = `Also read: ${otherReadings.join(", ")}`;
        }
        return { status: "correct", note };
      }
      if (res.neutralHintSyllable && !res.missingTones && !neutralHint) {
        neutralHint = { syl: res.neutralHintSyllable, display: cand.display };
      } else if (res.missingTones && !missingToneCandidate) {
        missingToneCandidate = cand;
      } else if (!wrongToneCandidate) {
        wrongToneCandidate = { user: userNorm, display: cand.display };
      }
    }
  }

  // 2. Neutral tone nudge on multi-syllable compounds -> gentle SHAKE (no penalty!)
  if (neutralHint) {
    return {
      status: "shake",
      message: `Neutral tone on "${neutralHint.syl}" — omit its tone number or use 5.`,
    };
  }

  // 3. Right syllables, forgot tone numbers -> gentle SHAKE (WaniKani style, no penalty!)
  if (missingToneCandidate) {
    return {
      status: "shake",
      message: "Include tone numbers (1–4, or 5 for neutral tone), e.g. ni3 hao3.",
    };
  }

  // 4. Right syllables, wrong tone -> INCORRECT
  if (wrongToneCandidate) {
    const expectedDisplay =
      item.data.pinyin.length > 1 ? item.data.pinyin.join(" / ") : wrongToneCandidate.display;
    return {
      status: "incorrect",
      message: `Correct answer: ${expectedDisplay}`,
    };
  }

  // 5. Completely different syllables
  const expectedDisplay = item.data.pinyin.join(" / ");
  return {
    status: "incorrect",
    message: `Correct answer: ${expectedDisplay}`,
  };
}
