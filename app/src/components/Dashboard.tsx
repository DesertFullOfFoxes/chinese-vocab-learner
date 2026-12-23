'use client'

import { useMemo } from 'react'
import { getItemDisplayTerm, HSK_LEVELS, type CurriculumData } from '@/lib/curriculum'
import { buildDailyForecast, formatNextDueDay, getStudyDayKey } from '@/lib/fsrs'
import type { FsrsRecord, StudyItem } from '@/lib/types'

interface DashboardProps {
  curriculum: CurriculumData
  srsMap: Record<string, FsrsRecord>
  dayTick: string
  isRefreshing?: boolean
  batchSize: number
  nextLessonBatch: StudyItem[]
  dueReviews: StudyItem[]
  onChangeBatchSize: (size: number) => void
  onStartLessons: () => void
  onPickLessons: () => void
  onStartReviews: () => void
  onBrowseLevel: (hskLevel: string) => void
}

const BATCH_OPTIONS = [3, 5, 10, 15, 20] as const

export function Dashboard({
  curriculum,
  srsMap,
  dayTick,
  isRefreshing = false,
  batchSize,
  nextLessonBatch,
  dueReviews,
  onChangeBatchSize,
  onStartLessons,
  onPickLessons,
  onStartReviews,
  onBrowseLevel,
}: DashboardProps) {
  const stats = useMemo(() => {
    const today = dayTick || getStudyDayKey()
    let learnedTotal = 0
    let activeTotal = 0
    let burnedTotal = 0
    let retiredTotal = 0
    let nextDueDay: string | null = null

    for (const rec of Object.values(srsMap)) {
      learnedTotal++
      if (rec.burned) {
        burnedTotal++
      } else if (rec.retired) {
        retiredTotal++
      } else if (rec.dueDay) {
        activeTotal++
        if (rec.dueDay > today && (!nextDueDay || rec.dueDay < nextDueDay)) {
          nextDueDay = rec.dueDay
        }
      }
    }

    const hskRows = HSK_LEVELS.map((lvl) => {
      let total = 0
      let learned = 0
      for (const item of curriculum.queue) {
        if (item.hskLevel !== lvl) continue
        total++
        if (srsMap[item.key]) learned++
      }
      return { lvl, total, learned }
    })

    const forecast = buildDailyForecast(srsMap)
    const maxForecastCount = Math.max(1, ...forecast.map((d) => d.count))
    const totalUpcoming7d = forecast.reduce((sum, d) => sum + d.count, 0)

    return {
      learnedTotal,
      activeTotal,
      burnedTotal,
      retiredTotal,
      nextDueDay,
      hskRows,
      forecast,
      maxForecastCount,
      totalUpcoming7d,
    }
  }, [curriculum.queue, srsMap, dayTick])

  const previewSlice = nextLessonBatch.slice(0, 8)
  const extraPreview = nextLessonBatch.length - previewSlice.length

  return (
    <div className="dash">
      {/* Two clean action cards */}
      <div className="hero-grid">
        <div className="hero-card">
          <div className="hero-top">
            <span className="hero-label">Lessons</span>
            <div className="batch-picker" role="group" aria-label="Lesson count">
              {BATCH_OPTIONS.map((n) => (
                <button
                  type="button"
                  key={n}
                  className={`batch-opt ${batchSize === n ? 'active' : ''}`}
                  onClick={() => onChangeBatchSize(n)}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div className="hero-preview">
            {previewSlice.length > 0 ? (
              <>
                {previewSlice.map((item) => (
                  <span className={item.kind} key={item.key} title={item.kind}>
                    {getItemDisplayTerm(item)}
                  </span>
                ))}
                {extraPreview > 0 && (
                  <span className="info-sub-text" style={{ fontSize: '0.84rem' }}>
                    +{extraPreview}
                  </span>
                )}
              </>
            ) : (
              <span className="info-sub-text">All caught up</span>
            )}
          </div>

          <div className="hero-actions">
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <button
                type="button"
                className="btn btn-dark"
                disabled={nextLessonBatch.length === 0}
                onClick={onStartLessons}
              >
                Learn {nextLessonBatch.length}
              </button>
              <button type="button" className="btn-link" onClick={onPickLessons}>
                Pick words
              </button>
            </div>
            <span className="info-sub-text">
              {stats.learnedTotal.toLocaleString()} learned
            </span>
          </div>
        </div>

        <div className="hero-card">
          <div className="hero-top">
            <span className="hero-label">
              Reviews{isRefreshing ? ' · Syncing…' : ''}
            </span>
            <span
              className={`hero-count ${dueReviews.length === 0 ? 'zero' : ''} ${isRefreshing ? 'refreshing' : ''}`}
            >
              {dueReviews.length}
            </span>
          </div>

          <div className="hero-meta">
            {dueReviews.length > 0
              ? `${dueReviews.filter((i) => i.kind === 'hanzi').length} Hanzi · ${dueReviews.filter((i) => i.kind === 'vocab').length} Vocab due today`
              : stats.activeTotal > 0
                ? `Done for today · Next review ${formatNextDueDay(stats.nextDueDay)}`
                : stats.learnedTotal > 0
                  ? 'All learned items burned or retired'
                  : 'Complete a lesson to begin reviewing'}
          </div>

          <div className="hero-actions">
            <button
              type="button"
              className="btn btn-dark"
              disabled={dueReviews.length === 0}
              onClick={onStartReviews}
            >
              Start Reviews
            </button>
          </div>
        </div>
      </div>

      {/* Pure daily 7-Day Review Forecast (FSRS day-based scheduling) */}
      <div>
        <div className="panel-heading-row">
          <span className="panel-heading">7-Day Review Forecast</span>
          <span className="info-sub-text" style={{ fontSize: '0.8rem' }}>
            {stats.totalUpcoming7d} this week
          </span>
        </div>

        <div className="flat-panel">
          <div className="forecast-grid">
            {stats.forecast.map((day) => {
              const barPct =
                day.count > 0
                  ? Math.max(10, Math.round((day.count / stats.maxForecastCount) * 100))
                  : 0

              return (
                <div key={day.dayKey} className="forecast-col">
                  <div className={`forecast-col-num ${day.count === 0 ? 'zero' : ''}`}>
                    {day.count}
                  </div>
                  <div className="forecast-col-bar-wrap">
                    {barPct > 0 && (
                      <div className="forecast-col-bar" style={{ height: `${barPct}%` }} />
                    )}
                  </div>
                  <div className="forecast-col-day">{day.shortLabel}</div>
                  <div className="forecast-col-date">{day.subDate || '\u00a0'}</div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* HSK Progress */}
      <div>
        <div className="panel-heading-row">
          <span className="panel-heading">HSK Progress</span>
          {(stats.burnedTotal > 0 || stats.retiredTotal > 0) && (
            <span className="info-sub-text" style={{ fontSize: '0.8rem' }}>
              {[
                stats.burnedTotal > 0 ? `${stats.burnedTotal.toLocaleString()} burned` : '',
                stats.retiredTotal > 0 ? `${stats.retiredTotal.toLocaleString()} retired` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          )}
        </div>
        <div className="flat-panel">
          {stats.hskRows.map((row) => {
            const pct = row.total ? (row.learned / row.total) * 100 : 0
            return (
              <button
                type="button"
                key={row.lvl}
                className="hsk-row"
                onClick={() => onBrowseLevel(row.lvl)}
              >
                <span>HSK {row.lvl}</span>
                <div className="hsk-track">
                  <div className="hsk-fill" style={{ width: `${pct}%` }} />
                </div>
                <span className="hsk-nums">
                  {row.learned} / {row.total}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
