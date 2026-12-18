import {
  buildSrsMapFromAnki,
  DEFAULT_SETTINGS,
  normalizeFontFamily,
  normalizeFontWeight,
} from "./srs";
import type { AnkiProgressData, SrsRecord, UserSettings } from "./types";
import { parseDefinitionInput, type UserDefinitionsMap } from "./userDefinitions";

export interface PrototypeBackupFile {
  version: 1;
  format: "chinese-vocab-prototype-backup";
  exportedAt: string;
  srsMap: Record<string, SrsRecord>;
  userDefinitions: UserDefinitionsMap;
  settings: UserSettings;
}

export interface ParsedPrototypeImport {
  srsMap: Record<string, SrsRecord>;
  userDefinitions?: UserDefinitionsMap;
  settings?: UserSettings;
  itemCount: number;
  defItemCount: number;
}

export function buildPrototypeBackup(
  srsMap: Record<string, SrsRecord>,
  userDefinitions: UserDefinitionsMap,
  settings: UserSettings
): PrototypeBackupFile {
  return {
    version: 1,
    format: "chinese-vocab-prototype-backup",
    exportedAt: new Date().toISOString(),
    srsMap,
    userDefinitions,
    settings,
  };
}

export function downloadJsonFile(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val && typeof val === "object" && !Array.isArray(val));
}

function stabilityToStage(stability: number, retired: boolean): number {
  if (retired || stability >= 365) return 9;
  if (stability >= 90) return 8;
  if (stability >= 25) return 7;
  if (stability >= 12) return 6;
  if (stability >= 6) return 5;
  if (stability >= 2) return 4;
  if (stability >= 1) return 3;
  return 1;
}

function coerceSrsRecord(key: string, raw: unknown): SrsRecord | null {
  if (!isPlainObject(raw)) return null;
  // Native Vite SrsRecord
  if (typeof raw.stage === "number" && raw.stage >= 1) {
    const stage = Math.max(1, Math.min(9, Math.round(raw.stage)));
    const nextReviewAt =
      stage >= 9 || raw.nextReviewAt === null || typeof raw.nextReviewAt !== "number"
        ? Number.POSITIVE_INFINITY
        : raw.nextReviewAt;
    return {
      key: typeof raw.key === "string" && raw.key ? raw.key : key,
      stage,
      nextReviewAt,
      correctCount: Math.max(0, Number(raw.correctCount || 0)),
      incorrectCount: Math.max(0, Number(raw.incorrectCount || 0)),
      learnedAt: typeof raw.learnedAt === "number" ? raw.learnedAt : Date.now(),
    };
  }
  // Payload FSRS record conversion
  if (typeof raw.stability === "number") {
    const retired = Boolean(raw.retired);
    const stage = stabilityToStage(raw.stability, retired);
    let nextReviewAt = Number.POSITIVE_INFINITY;
    if (!retired && stage < 9 && typeof raw.dueDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.dueDay)) {
      nextReviewAt = new Date(`${raw.dueDay}T12:00:00Z`).getTime();
    } else if (!retired && stage < 9) {
      nextReviewAt = Date.now();
    }
    const reps = Math.max(1, Number(raw.reps || 1));
    const lapses = Math.max(0, Number(raw.lapses || 0));
    return {
      key: typeof raw.key === "string" && raw.key ? raw.key : key,
      stage,
      nextReviewAt,
      correctCount: Math.max(1, reps - lapses),
      incorrectCount: lapses,
      learnedAt: typeof raw.learnedAt === "number" ? raw.learnedAt : Date.now(),
    };
  }
  return null;
}

export function parsePrototypeBackupJson(rawText: string): ParsedPrototypeImport {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error("File is not valid JSON.");
  }
  if (!isPlainObject(parsed)) {
    throw new Error("Unrecognized backup format.");
  }

  // Case 1: anki_progress.json directly
  if (isPlainObject(parsed.vocab) && !parsed.srsMap) {
    const anki = parsed as unknown as AnkiProgressData;
    const rawMap = buildSrsMapFromAnki(anki, true);
    const srsMap: Record<string, SrsRecord> = {};
    for (const [k, v] of Object.entries(rawMap)) {
      const rec = coerceSrsRecord(k, v);
      if (rec) srsMap[rec.key] = rec;
    }
    const itemCount = Object.keys(srsMap).length;
    if (itemCount === 0) {
      throw new Error("No learned items found in Anki progress file.");
    }
    return { srsMap, itemCount, defItemCount: 0 };
  }

  // Case 2: Prototype backup or Payload FSRS backup
  if (!isPlainObject(parsed.srsMap)) {
    throw new Error("Missing progress map (`srsMap`) in backup file.");
  }

  const srsMap: Record<string, SrsRecord> = {};
  for (const [k, v] of Object.entries(parsed.srsMap)) {
    const rec = coerceSrsRecord(k, v);
    if (rec) srsMap[rec.key] = rec;
  }

  let userDefinitions: UserDefinitionsMap | undefined;
  if (isPlainObject(parsed.userDefinitions)) {
    userDefinitions = {};
    for (const [k, v] of Object.entries(parsed.userDefinitions)) {
      if (!Array.isArray(v)) continue;
      const cleaned = v
        .filter((x): x is string => typeof x === "string")
        .map((x) => x.replace(/\s+/g, " ").trim())
        .filter(Boolean);
      if (cleaned.length > 0) userDefinitions[k] = cleaned;
    }
  } else if (isPlainObject(parsed.notes)) {
    // Carry over customSynonyms exported from Payload app
    userDefinitions = {};
    for (const [k, v] of Object.entries(parsed.notes)) {
      if (!isPlainObject(v) || typeof v.customSynonyms !== "string") continue;
      const defs = parseDefinitionInput(v.customSynonyms);
      if (defs.length > 0) userDefinitions[k] = defs;
    }
  }

  let settings: UserSettings | undefined;
  if (isPlainObject(parsed.settings)) {
    const s = parsed.settings;
    settings = {
      ...DEFAULT_SETTINGS,
      ...(typeof s.lessonBatchSize === "number" ? { lessonBatchSize: s.lessonBatchSize } : {}),
      ...(typeof s.showTraditional === "boolean" ? { showTraditional: s.showTraditional } : {}),
      ...(typeof s.livePinyinConvert === "boolean" ? { livePinyinConvert: s.livePinyinConvert } : {}),
      ...(typeof s.showExamplePinyin === "boolean" ? { showExamplePinyin: s.showExamplePinyin } : {}),
      ...(typeof s.autoPlayAudio === "boolean" ? { autoPlayAudio: s.autoPlayAudio } : {}),
      ...(s.theme === "system" || s.theme === "light" || s.theme === "dark" ? { theme: s.theme } : {}),
      ...(s.fontWeight === "light" ||
      s.fontWeight === "regular" ||
      s.fontWeight === "bold" ||
      s.fontWeight === "medium"
        ? { fontWeight: normalizeFontWeight(s.fontWeight) }
        : {}),
      ...(s.fontFamily === "sans" || s.fontFamily === "serif" || s.fontFamily === "kai"
        ? { fontFamily: normalizeFontFamily(s.fontFamily) }
        : {}),
    };
  }

  return {
    srsMap,
    userDefinitions,
    settings,
    itemCount: Object.keys(srsMap).length,
    defItemCount: userDefinitions ? Object.keys(userDefinitions).length : 0,
  };
}
