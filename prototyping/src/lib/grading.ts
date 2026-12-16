import { parsePinyin } from "./pinyin";
import type { GradeResult, StudyItem } from "./types";

function normalizeEnglish(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[-_/]/g, " ")
    .replace(/[^a-z0-9\s']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripLeadingArticlesAndTo(s: string): string {
  return s.replace(/^(to|a|an|the|be)\s+/i, "").trim();
}

/** Damerau-Levenshtein distance for WaniKani-style typo forgiveness */
function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + cost);
      }
    }
  }
  return dp[m][n];
}

function maxAllowedTypos(len: number): number {
  if (len <= 3) return 0;
  if (len <= 6) return 1;
  return 2;
}

/**
 * Extract all reasonable accepted English glosses from a Hanzi or Vocab entry,
 * stripping parenthetical notes like "(sth)", "(coll.)", "(bound form)", etc.
 */
export function getAcceptedMeanings(
  item: StudyItem,
  userDefinitions: string[] = []
): string[] {
  const rawDefs: string[] = [];

  if (item.kind === "hanzi") {
    if (item.data.meanings?.length) rawDefs.push(...item.data.meanings);
    if (item.data.meaning) rawDefs.push(item.data.meaning);
    for (const pr of item.data.pronunciations) {
      rawDefs.push(...pr.definitions);
    }
  } else {
    rawDefs.push(...item.data.definitions);
  }

  if (userDefinitions.length > 0) {
    rawDefs.push(...userDefinitions);
  }

  const candidates = new Set<string>();

  const addPhrase = (phrase: string) => {
    const cleaned = normalizeEnglish(phrase);
    if (!cleaned || cleaned.length < 1) return;
    candidates.add(cleaned);
    const stripped = stripLeadingArticlesAndTo(cleaned);
    if (stripped && stripped.length >= 2) {
      candidates.add(stripped);
    }
    // Strip trailing " sth" / " sb" placeholders common in CC-CEDICT
    const noPlaceholders = stripped
      .replace(/\b(sth|sb|etc)\b/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (noPlaceholders && noPlaceholders.length >= 2) {
      candidates.add(noPlaceholders);
    }
  };

  for (const def of rawDefs) {
    // Skip pure grammatical meta-notes when splitting
    const withoutParens = def.replace(/\([^)]*\)/g, " ");
    for (const version of [def, withoutParens]) {
      for (const seg of version.split(/[;,/]/)) {
        addPhrase(seg);
        // Handle "classifier for X" / "measure word for X" / "counter for X"
        const clMatch = seg.match(/(?:classifier|measure word|counter)\s+for\s+(.+)/i);
        if (clMatch) {
          const scope = clMatch[1].trim();
          addPhrase(scope);
          addPhrase(`counter for ${scope}`);
          addPhrase(`measure word for ${scope}`);
          addPhrase(`classifier for ${scope}`);
          addPhrase(`${scope} counter`);
          addPhrase("measure word");
          addPhrase("counter");
          addPhrase("classifier");
        }
      }
    }
  }

  return Array.from(candidates);
}

/** Detect if user accidentally typed Pinyin into the English Meaning input */
function looksLikeAccidentalPinyin(raw: string, item: StudyItem): boolean {
  // Has tone marks or tone digits attached to letters (e.g. "ni3 hao3", "nǐ hǎo")
  if (/[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/.test(raw)) return true;
  if (/[a-zA-ZüÜ][1-5]\b/.test(raw)) return true;

  // Matches the item's own bare pinyin (unless that exact string is also an English meaning!)
  const userParsed = parsePinyin(raw);
  if (!userParsed) return false;
  const userBare = userParsed.map((s) => s.base).join("");
  for (const py of item.data.pinyinNumbered) {
    const expParsed = parsePinyin(py);
    if (!expParsed) continue;
    const expBare = expParsed.map((s) => s.base).join("");
    if (userBare === expBare && userBare.length >= 2) {
      return true;
    }
  }
  return false;
}

export function gradeMeaning(
  userInput: string,
  item: StudyItem,
  userDefinitions: string[] = []
): GradeResult {
  const raw = userInput.trim();
  if (!raw) {
    return { status: "shake", message: "Type an English meaning." };
  }

  const accepted = getAcceptedMeanings(item, userDefinitions);
  const normUser = normalizeEnglish(raw);
  const strippedUser = stripLeadingArticlesAndTo(normUser);

  // 1. Exact match check first (before accidental-pinyin check, e.g. English words like "man", "he", "can", "fan")
  for (const cand of accepted) {
    if (normUser === cand || (strippedUser && strippedUser === cand)) {
      return { status: "correct" };
    }
  }

  // 2. Accidental Pinyin in the Meaning box -> SHAKE with no penalty!
  if (looksLikeAccidentalPinyin(raw, item)) {
    return {
      status: "shake",
      message: "Looking for the English meaning, not Pinyin.",
    };
  }

  // 3. WaniKani-style typo forgiveness via Damerau-Levenshtein
  let bestDist = Infinity;
  let bestMatch = "";
  for (const cand of accepted) {
    if (cand.length < 3) continue;
    const allowed = maxAllowedTypos(cand.length);
    if (allowed === 0) continue;

    for (const u of [normUser, strippedUser]) {
      if (!u || Math.abs(u.length - cand.length) > allowed) continue;
      const d = editDistance(u, cand);
      if (d <= allowed && d < bestDist) {
        bestDist = d;
        bestMatch = cand;
      }
    }
  }

  if (bestDist < Infinity) {
    return {
      status: "correct",
      note: `Close enough — matched "${bestMatch}".`,
    };
  }

  const baseSummary =
    item.kind === "hanzi"
      ? item.data.meaning
      : item.data.definitions.slice(0, 3).join("; ");
  const expectedSummary =
    userDefinitions.length > 0
      ? `${baseSummary}; ${userDefinitions.join("; ")}`
      : baseSummary;

  return {
    status: "incorrect",
    message: `Correct answer: ${expectedSummary}`,
  };
}
