import type { AnkiProgressData, SrsRecord, UserSettings } from "./types";

const SRS_STORAGE_KEY = "cvl_prototype_srs_v1";
const SETTINGS_STORAGE_KEY = "cvl_prototype_settings_v1";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** WaniKani 9-stage SRS intervals */
export const SRS_STAGES = [
  { stage: 0, label: "Locked", group: "unlearned", intervalMs: 0 },
  { stage: 1, label: "Apprentice 1", group: "apprentice", intervalMs: 4 * HOUR },
  { stage: 2, label: "Apprentice 2", group: "apprentice", intervalMs: 8 * HOUR },
  { stage: 3, label: "Apprentice 3", group: "apprentice", intervalMs: 1 * DAY },
  { stage: 4, label: "Apprentice 4", group: "apprentice", intervalMs: 2 * DAY },
  { stage: 5, label: "Guru 1", group: "guru", intervalMs: 7 * DAY },
  { stage: 6, label: "Guru 2", group: "guru", intervalMs: 14 * DAY },
  { stage: 7, label: "Master", group: "master", intervalMs: 30 * DAY },
  { stage: 8, label: "Enlightened", group: "enlightened", intervalMs: 120 * DAY },
  { stage: 9, label: "Burned", group: "burned", intervalMs: Number.POSITIVE_INFINITY },
] as const;

export type SrsGroup = (typeof SRS_STAGES)[number]["group"];

export function getSrsStageInfo(stage: number) {
  const clamped = Math.max(0, Math.min(9, stage));
  return SRS_STAGES[clamped];
}

export function hasSavedSrsMap(): boolean {
  try {
    return localStorage.getItem(SRS_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

export function loadSrsMap(): Record<string, SrsRecord> {
  try {
    const raw = localStorage.getItem(SRS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, SrsRecord>;
    // JSON serializes Infinity as null — restore Burned nextReviewAt
    for (const rec of Object.values(parsed)) {
      if (rec.stage >= 9 || rec.nextReviewAt === null) {
        rec.nextReviewAt = Number.POSITIVE_INFINITY;
      }
    }
    return parsed;
  } catch {
    return {};
  }
}

export function saveSrsMap(map: Record<string, SrsRecord>): void {
  try {
    localStorage.setItem(SRS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors in prototype mode
  }
}

function hydrateAnkiRecords(records: Record<string, SrsRecord>): Record<string, SrsRecord> {
  const out: Record<string, SrsRecord> = {};
  for (const [k, rec] of Object.entries(records)) {
    out[k] = {
      ...rec,
      nextReviewAt:
        rec.stage >= 9 || rec.nextReviewAt === null
          ? Number.POSITIVE_INFINITY
          : rec.nextReviewAt,
    };
  }
  return out;
}

export async function loadAnkiProgress(): Promise<AnkiProgressData | null> {
  try {
    const res = await fetch("/data/anki_progress.json", { cache: "no-cache" });
    if (!res.ok) return null;
    const raw = (await res.json()) as AnkiProgressData;
    return {
      ...raw,
      vocab: hydrateAnkiRecords(raw.vocab ?? {}),
      hanzi: hydrateAnkiRecords(raw.hanzi ?? {}),
    };
  } catch {
    return null;
  }
}

export function buildSrsMapFromAnki(
  data: AnkiProgressData,
  includeHanzi: boolean
): Record<string, SrsRecord> {
  return includeHanzi ? { ...data.hanzi, ...data.vocab } : { ...data.vocab };
}

export const DEFAULT_SETTINGS: UserSettings = {
  lessonBatchSize: 5,
  showTraditional: true,
  livePinyinConvert: true,
  showExamplePinyin: true,
  autoPlayAudio: true,
  theme: "system",
  fontWeight: "regular",
  fontFamily: "sans",
};

export function normalizeFontWeight(val: unknown): UserSettings["fontWeight"] {
  if (val === "light") return "light";
  if (val === "bold" || val === "medium") return "bold";
  return "regular";
}

export function normalizeFontFamily(val: unknown): UserSettings["fontFamily"] {
  if (val === "serif" || val === "kai") return val;
  return "sans";
}

export function loadSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      fontWeight: normalizeFontWeight(parsed.fontWeight),
      fontFamily: normalizeFontFamily(parsed.fontFamily),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: UserSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}

/** Graduate a newly learned item from a Lesson Quiz into Apprentice 1 */
export function graduateLessonItem(
  srsMap: Record<string, SrsRecord>,
  key: string,
  now = Date.now()
): Record<string, SrsRecord> {
  if (srsMap[key] && srsMap[key].stage >= 1) return srsMap;
  return {
    ...srsMap,
    [key]: {
      key,
      stage: 1,
      nextReviewAt: now + SRS_STAGES[1].intervalMs,
      correctCount: 1,
      incorrectCount: 0,
      learnedAt: now,
    },
  };
}

/** Apply WaniKani SRS advancement/demotion after both Meaning & Reading finish */
export function recordReviewOutcome(
  srsMap: Record<string, SrsRecord>,
  key: string,
  wrongAttempts: number,
  now = Date.now()
): { nextMap: Record<string, SrsRecord>; prevStage: number; nextStage: number } {
  const existing = srsMap[key] ?? {
    key,
    stage: 1,
    nextReviewAt: now,
    correctCount: 0,
    incorrectCount: 0,
    learnedAt: now,
  };

  const prevStage = existing.stage;
  let nextStage: number;

  if (wrongAttempts === 0) {
    nextStage = Math.min(9, prevStage + 1);
  } else {
    // Treat any number of mistakes on a single card as a single failure
    const penaltyFactor = prevStage >= 5 ? 2 : 1;
    nextStage = Math.max(1, prevStage - penaltyFactor);
  }

  const interval = SRS_STAGES[nextStage].intervalMs;
  const nextReviewAt = Number.isFinite(interval) ? now + interval : Number.POSITIVE_INFINITY;

  const nextMap: Record<string, SrsRecord> = {
    ...srsMap,
    [key]: {
      ...existing,
      stage: nextStage,
      nextReviewAt,
      correctCount: existing.correctCount + (wrongAttempts === 0 ? 1 : 0),
      incorrectCount: existing.incorrectCount + (wrongAttempts > 0 ? 1 : 0),
    },
  };

  return { nextMap, prevStage, nextStage };
}

/** Prototype helper: fast-forward all non-burned learned items so they are due for review now */
export function makeAllLearnedDueNow(
  srsMap: Record<string, SrsRecord>,
  now = Date.now()
): Record<string, SrsRecord> {
  const next: Record<string, SrsRecord> = {};
  for (const [k, rec] of Object.entries(srsMap)) {
    next[k] =
      rec.stage >= 1 && rec.stage < 9
        ? { ...rec, nextReviewAt: now - 1000 }
        : rec;
  }
  return next;
}

export function formatRelativeTime(targetMs: number, now = Date.now()): string {
  if (!Number.isFinite(targetMs)) return "Burned";
  const diff = targetMs - now;
  if (diff <= 0) return "Now";
  const mins = Math.round(diff / 60000);
  if (mins < 60) return `in ${mins}m`;
  const hrs = Math.round(diff / HOUR);
  if (hrs < 48) return `in ${hrs}h`;
  const days = Math.round(diff / DAY);
  return `in ${days}d`;
}

export interface ForecastHourBucket {
  hour: number;
  label: string;
  count: number;
}

export interface ForecastDay {
  dateKey: string;
  label: string;
  added: number;
  cumulative: number;
  hours: ForecastHourBucket[];
}

function formatHourLabel(hour: number): string {
  if (hour === 0) return "12 am";
  if (hour < 12) return `${hour} am`;
  if (hour === 12) return "12 pm";
  return `${hour - 12} pm`;
}

/**
 * Build a 7-day WaniKani-style Review Forecast grouped by local calendar day
 * with per-hour buckets for progressive disclosure.
 */
export function buildReviewForecast(
  srsMap: Record<string, SrsRecord>,
  now = Date.now(),
  days = 7
): ForecastDay[] {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  const dayBuckets: {
    dateKey: string;
    label: string;
    startMs: number;
    endMs: number;
    added: number;
    hourCounts: Map<number, number>;
  }[] = [];

  const weekdayFmt = new Intl.DateTimeFormat(undefined, { weekday: "short" });
  const dateFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

  for (let d = 0; d < days; d++) {
    const dt = new Date(startOfToday);
    dt.setDate(startOfToday.getDate() + d);
    const nextDt = new Date(dt);
    nextDt.setDate(dt.getDate() + 1);

    const label =
      d === 0
        ? "Today"
        : d === 1
        ? "Tomorrow"
        : `${weekdayFmt.format(dt)}, ${dateFmt.format(dt)}`;

    dayBuckets.push({
      dateKey: `${dt.getFullYear()}-${dt.getMonth() + 1}-${dt.getDate()}`,
      label,
      startMs: dt.getTime(),
      endMs: nextDt.getTime(),
      added: 0,
      hourCounts: new Map(),
    });
  }

  let currentlyDue = 0;
  const endWindowMs = dayBuckets[dayBuckets.length - 1].endMs;

  for (const rec of Object.values(srsMap)) {
    if (rec.stage < 1 || rec.stage >= 9 || !Number.isFinite(rec.nextReviewAt)) {
      continue;
    }
    if (rec.nextReviewAt <= now) {
      currentlyDue++;
      continue;
    }
    if (rec.nextReviewAt >= endWindowMs) {
      continue;
    }
    const dt = new Date(rec.nextReviewAt);
    const key = `${dt.getFullYear()}-${dt.getMonth() + 1}-${dt.getDate()}`;
    const bucket = dayBuckets.find((b) => b.dateKey === key);
    if (bucket) {
      bucket.added++;
      const hr = dt.getHours();
      bucket.hourCounts.set(hr, (bucket.hourCounts.get(hr) ?? 0) + 1);
    }
  }

  let running = currentlyDue;
  return dayBuckets.map((b) => {
    running += b.added;
    const hours: ForecastHourBucket[] = Array.from(b.hourCounts.entries())
      .sort((a, bPair) => a[0] - bPair[0])
      .map(([hour, count]) => ({
        hour,
        label: formatHourLabel(hour),
        count,
      }));
    return {
      dateKey: b.dateKey,
      label: b.label,
      added: b.added,
      cumulative: running,
      hours,
    };
  });
}
