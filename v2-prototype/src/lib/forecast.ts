import type { CurriculumData } from './curriculum'
import { addDaysToDayKey, getStudyDayKey, parseDayKeyToUtcNoon } from './fsrs'
import type { FsrsRecord, StudyItem } from './types'

export interface RichForecastDay {
  dayKey: string
  shortLabel: string
  fullLabel: string
  subDate: string
  isToday: boolean
  count: number
  hanziCount: number
  vocabCount: number
  items: StudyItem[]
}

/**
 * Day-based 7-day Review Forecast enriched with Hanzi vs Vocab split
 * and ordered sample items so learners can inspect upcoming load by day.
 */
export function buildRichDailyForecast(
  srsMap: Record<string, FsrsRecord>,
  curriculum: CurriculumData,
  now = Date.now(),
  days = 7,
): RichForecastDay[] {
  const today = getStudyDayKey(now)
  const weekdayShortFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' })
  const weekdayLongFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', timeZone: 'UTC' })
  const dateFmt = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })

  const buckets: RichForecastDay[] = []
  const byKey = new Map<string, RichForecastDay>()

  for (let i = 0; i < days; i++) {
    const dk = addDaysToDayKey(today, i)
    const dt = parseDayKeyToUtcNoon(dk)
    const subDate = dateFmt.format(dt)
    const entry: RichForecastDay = {
      dayKey: dk,
      shortLabel: i === 0 ? 'Today' : i === 1 ? 'Tmrw' : weekdayShortFmt.format(dt),
      fullLabel: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : `${weekdayLongFmt.format(dt)}, ${subDate}`,
      subDate,
      isToday: i === 0,
      count: 0,
      hanziCount: 0,
      vocabCount: 0,
      items: [],
    }
    buckets.push(entry)
    byKey.set(dk, entry)
  }

  for (const rec of Object.values(srsMap)) {
    if (rec.burned || rec.retired || !rec.dueDay) continue
    const target = rec.dueDay <= today ? buckets[0] : byKey.get(rec.dueDay)
    if (!target) continue
    const item = curriculum.itemsByKey.get(rec.key)
    if (!item) continue
    target.count++
    if (item.kind === 'hanzi') target.hanziCount++
    else target.vocabCount++
    target.items.push(item)
  }

  for (const b of buckets) {
    b.items.sort((a, bItem) => a.queueIndex - bItem.queueIndex)
  }

  return buckets
}
