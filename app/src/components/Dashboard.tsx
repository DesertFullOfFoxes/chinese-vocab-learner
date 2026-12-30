'use client'

import { useMemo, useState } from 'react'
import { getItemDisplayTerm, HSK_LEVELS, type CurriculumData } from '@/lib/curriculum'
import { buildRichDailyForecast } from '@/lib/forecast'
import { formatNextDueDay, getStudyDayKey } from '@/lib/fsrs'
import type { FsrsRecord, LearnerStats, StudyItem } from '@/lib/types'
import {
  IconArrowRight,
  IconCheck,
  IconChevronRight,
  IconPlusSquare,
  IconRefresh,
} from './Icons'

export type BrowseStatusFilter = 'all' | 'unlearned' | 'active' | 'burned' | 'retired' | 'learned'

interface DashboardProps {
  curriculum: CurriculumData
  srsMap: Record<string, FsrsRecord>
  learnerStats: LearnerStats
  dayTick: string
  isRefreshing?: boolean
  batchSize: number
  nextLessonBatch: StudyItem[]
  dueReviews: StudyItem[]
  onChangeBatchSize: (size: number) => void
  onStartLessons: () => void
  onPickLessons: () => void
  onStartReviews: () => void
  onRefresh: () => void
  onInspectItem: (item: StudyItem) => void
  onBrowseLevel: (hskLevel: string, status?: BrowseStatusFilter) => void
}

const BATCH_OPTIONS = [3, 5, 10, 15, 20] as const

export function Dashboard({
  curriculum,
  srsMap,
  learnerStats,
  dayTick,
  isRefreshing = false,
  batchSize,
  nextLessonBatch,
  dueReviews,
  onChangeBatchSize,
  onStartLessons,
  onPickLessons,
  onStartReviews,
  onRefresh,
  onInspectItem,
  onBrowseLevel,
}: DashboardProps) {
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null)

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

    const totalItems = curriculum.queue.length
    const unlearnedTotal = Math.max(0, totalItems - learnedTotal)

    const hskRows = HSK_LEVELS.map((lvl) => {
      let total = 0
      let learned = 0
      let burned = 0
      let retired = 0
      let active = 0
      let hanziLearned = 0
      let vocabLearned = 0

      for (const item of curriculum.queue) {
        if (item.hskLevel !== lvl) continue
        total++
        const rec = srsMap[item.key]
        if (rec) {
          learned++
          if (item.kind === 'hanzi') hanziLearned++
          else vocabLearned++
          if (rec.burned) burned++
          else if (rec.retired) retired++
          else active++
        }
      }
      return { lvl, total, learned, burned, retired, active, hanziLearned, vocabLearned }
    })

    const forecast = buildRichDailyForecast(srsMap, curriculum)
    const maxForecastCount = Math.max(1, ...forecast.map((d) => d.count))
    const totalUpcoming7d = forecast.reduce((sum, d) => sum + d.count, 0)

    return {
      totalItems,
      learnedTotal,
      activeTotal,
      burnedTotal,
      retiredTotal,
      unlearnedTotal,
      nextDueDay,
      hskRows,
      forecast,
      maxForecastCount,
      totalUpcoming7d,
    }
  }, [curriculum, srsMap, dayTick])

  const dueHanziCount = useMemo(
    () => dueReviews.filter((i) => i.kind === 'hanzi').length,
    [dueReviews],
  )
  const dueVocabCount = dueReviews.length - dueHanziCount

  const previewSlice = nextLessonBatch.slice(0, 8)
  const extraPreview = nextLessonBatch.length - previewSlice.length

  const selectedDay =
    stats.forecast.find((d) => d.dayKey === selectedDayKey) ?? null

  const todayFormatted = useMemo(() => {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    }).format(new Date())
  }, [dayTick])

  return (
    <div>
      <header className="page-header">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
          <h1 className="page-title">Today</h1>
          <span className="page-date">{todayFormatted}</span>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={onRefresh}
          aria-busy={isRefreshing}
          aria-label="Refresh review queue"
          title="Refresh review queue"
        >
          <IconRefresh size={16} />
        </button>
      </header>

      {/* Primary Action Deck: Reviews & Lessons */}
      <section className="action-deck" aria-label="Daily study actions">
        {/* Reviews Card */}
        <div
          className={`deck-card ${dueReviews.length > 0 ? 'deck-card--reviews-due' : ''}`}
        >
          <div>
            <div className="deck-top">
              <div>
                <h2 className="deck-heading">Reviews</h2>
                {dueReviews.length === 0 && (
                  <p className="deck-sub">
                    {stats.activeTotal > 0
                      ? `Next ${formatNextDueDay(stats.nextDueDay)}`
                      : stats.learnedTotal > 0
                        ? 'All items burned or retired'
                        : 'Complete a lesson first'}
                  </p>
                )}
              </div>
              <div className="review-due-figure">
                <span
                  className={`review-due-num ${dueReviews.length === 0 ? 'is-zero' : ''} ${
                    isRefreshing ? 'is-refreshing' : ''
                  }`}
                >
                  {dueReviews.length}
                </span>
              </div>
            </div>

            <div style={{ marginTop: 18 }}>
              {dueReviews.length > 0 ? (
                <div className="review-split-stack">
                  <div className="split-ratio-bar" aria-hidden="true">
                    {dueHanziCount > 0 && (
                      <div
                        className="split-ratio-hanzi"
                        style={{ width: `${(dueHanziCount / dueReviews.length) * 100}%` }}
                      />
                    )}
                    {dueVocabCount > 0 && (
                      <div
                        className="split-ratio-vocab"
                        style={{ width: `${(dueVocabCount / dueReviews.length) * 100}%` }}
                      />
                    )}
                  </div>
                  <div className="review-split-pills">
                    <span className="split-pill split-pill--hanzi">
                      <span className="split-dot split-dot--hanzi" />
                      {dueHanziCount} Hanzi
                    </span>
                    <span className="split-pill split-pill--vocab">
                      <span className="split-dot split-dot--vocab" />
                      {dueVocabCount} Vocab
                    </span>
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    color: 'var(--correct-ink)',
                    fontSize: '0.88rem',
                    fontWeight: 600,
                  }}
                >
                  <IconCheck size={16} />
                  <span>All caught up</span>
                </div>
              )}
            </div>
          </div>

          <div className="deck-footer">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              disabled={dueReviews.length === 0}
              onClick={onStartReviews}
            >
              <span>Start Reviews</span>
              <IconArrowRight size={16} />
            </button>
            {dueReviews.length > 0 && (
              <span className="section-meta">
                ~{Math.max(1, Math.round(dueReviews.length * 0.35))} min
              </span>
            )}
          </div>
        </div>

        {/* Lessons Card */}
        <div className="deck-card">
          <div>
            <div className="deck-top">
              <h2 className="deck-heading">Lessons</h2>
              <div className="segmented" role="group" aria-label="Lesson batch size">
                {BATCH_OPTIONS.map((n) => (
                  <button
                    type="button"
                    key={n}
                    className={`segmented-btn ${batchSize === n ? 'active' : ''}`}
                    onClick={() => onChangeBatchSize(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="lesson-queue-preview" style={{ marginTop: 18 }}>
              {previewSlice.length > 0 ? (
                <>
                  {previewSlice.map((item) => (
                    <button
                      type="button"
                      key={item.key}
                      className={`term-seal term-seal--${item.kind}`}
                      title={`${getItemDisplayTerm(item)} (${item.kind})`}
                      onClick={() => onInspectItem(item)}
                    >
                      {getItemDisplayTerm(item)}
                    </button>
                  ))}
                  {extraPreview > 0 && (
                    <span className="lesson-queue-more">+{extraPreview}</span>
                  )}
                </>
              ) : (
                <span className="section-meta">All caught up</span>
              )}
            </div>
          </div>

          <div className="deck-footer">
            <div className="deck-footer-actions">
              <button
                type="button"
                className={`btn btn-lg ${
                  nextLessonBatch[0]?.kind === 'vocab' ? 'btn-vocab' : 'btn-hanzi'
                }`}
                disabled={nextLessonBatch.length === 0}
                onClick={onStartLessons}
              >
                <span>Learn {nextLessonBatch.length}</span>
                <IconArrowRight size={16} />
              </button>
              <button type="button" className="btn btn-ghost" onClick={onPickLessons}>
                <IconPlusSquare size={15} />
                <span>Pick</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Mastery Spectrum */}
      <section className="section-block" aria-label="Curriculum mastery distribution">
        <div className="section-head">
          <h2 className="section-title">Mastery</h2>
          <span className="section-meta">
            {stats.totalItems ? ((stats.learnedTotal / stats.totalItems) * 100).toFixed(1) : '0.0'}%
          </span>
        </div>

        <div className="surface-panel spectrum-panel">
          <div className="spectrum-bar" role="img" aria-label="Mastery breakdown bar">
            {stats.burnedTotal > 0 && (
              <div
                className="spectrum-seg spectrum-seg--burned"
                style={{ width: `${(stats.burnedTotal / stats.totalItems) * 100}%` }}
                title={`Burned: ${stats.burnedTotal}`}
              />
            )}
            {stats.activeTotal > 0 && (
              <div
                className="spectrum-seg spectrum-seg--active"
                style={{ width: `${(stats.activeTotal / stats.totalItems) * 100}%` }}
                title={`Active: ${stats.activeTotal}`}
              />
            )}
            {stats.retiredTotal > 0 && (
              <div
                className="spectrum-seg spectrum-seg--retired"
                style={{ width: `${(stats.retiredTotal / stats.totalItems) * 100}%` }}
                title={`Retired: ${stats.retiredTotal}`}
              />
            )}
          </div>

          <div className="spectrum-legend">
            <button
              type="button"
              className="spectrum-item"
              onClick={() => onBrowseLevel('all', 'active')}
            >
              <span className="spectrum-swatch spectrum-swatch--active" />
              <div>
                <div className="spectrum-val">{stats.activeTotal.toLocaleString()}</div>
                <div className="spectrum-lbl">Active</div>
              </div>
            </button>

            <button
              type="button"
              className="spectrum-item"
              onClick={() => onBrowseLevel('all', 'burned')}
            >
              <span className="spectrum-swatch spectrum-swatch--burned" />
              <div>
                <div className="spectrum-val">{stats.burnedTotal.toLocaleString()}</div>
                <div className="spectrum-lbl">Burned</div>
              </div>
            </button>

            <button
              type="button"
              className="spectrum-item"
              onClick={() => onBrowseLevel('all', 'retired')}
            >
              <span className="spectrum-swatch spectrum-swatch--retired" />
              <div>
                <div className="spectrum-val">{stats.retiredTotal.toLocaleString()}</div>
                <div className="spectrum-lbl">Retired</div>
              </div>
            </button>

            <button
              type="button"
              className="spectrum-item"
              onClick={() => onBrowseLevel('all', 'unlearned')}
            >
              <span className="spectrum-swatch spectrum-swatch--unlearned" />
              <div>
                <div className="spectrum-val">{stats.unlearnedTotal.toLocaleString()}</div>
                <div className="spectrum-lbl">Left</div>
              </div>
            </button>
          </div>
        </div>
      </section>

      {/* Interactive Stacked 7-Day Review Forecast */}
      <section className="section-block" aria-label="7-day review forecast">
        <div className="section-head">
          <h2 className="section-title">7-Day Forecast</h2>
          <div className="forecast-legend">
            <span className="forecast-legend-item">
              <span className="split-dot split-dot--hanzi" />
              Hanzi
            </span>
            <span className="forecast-legend-item">
              <span className="split-dot split-dot--vocab" />
              Vocab
            </span>
            <span className="section-meta">{stats.totalUpcoming7d.toLocaleString()} / wk</span>
          </div>
        </div>

        <div className="surface-panel">
          <div className="forecast-grid">
            {stats.forecast.map((day) => {
              const totalPct =
                day.count > 0
                  ? Math.max(12, Math.round((day.count / stats.maxForecastCount) * 100))
                  : 0
              const hanziShare = day.count > 0 ? (day.hanziCount / day.count) * 100 : 0
              const vocabShare = day.count > 0 ? (day.vocabCount / day.count) * 100 : 0
              const isSelected = selectedDay?.dayKey === day.dayKey

              return (
                <button
                  type="button"
                  key={day.dayKey}
                  className={`forecast-col ${isSelected ? 'is-selected' : ''}`}
                  aria-expanded={isSelected}
                  onClick={() =>
                    setSelectedDayKey((prev) => (prev === day.dayKey ? null : day.dayKey))
                  }
                >
                  <div className={`forecast-col-num ${day.count === 0 ? 'is-zero' : ''}`}>
                    {day.count}
                  </div>
                  <div className="forecast-col-track">
                    {totalPct > 0 && (
                      <div className="forecast-bar-stack" style={{ height: `${totalPct}%` }}>
                        {day.hanziCount > 0 && (
                          <div className="forecast-bar-hanzi" style={{ height: `${hanziShare}%` }} />
                        )}
                        {day.vocabCount > 0 && (
                          <div className="forecast-bar-vocab" style={{ height: `${vocabShare}%` }} />
                        )}
                      </div>
                    )}
                  </div>
                  <div className={`forecast-col-day ${day.isToday ? 'is-today' : ''}`}>
                    {day.shortLabel}
                  </div>
                  <div className="forecast-col-date">{day.subDate}</div>
                </button>
              )
            })}
          </div>

          {selectedDay && (
            <div className="forecast-drawer">
              <div className="forecast-drawer-head">
                <span className="forecast-drawer-title">{selectedDay.fullLabel}</span>
                <span className="section-meta">
                  {selectedDay.hanziCount} Hanzi · {selectedDay.vocabCount} Vocab
                </span>
              </div>
              {selectedDay.items.length > 0 ? (
                <div className="forecast-drawer-chips">
                  {selectedDay.items.slice(0, 14).map((item) => (
                    <button
                      type="button"
                      key={item.key}
                      className={`term-seal term-seal--soft term-seal--${item.kind}`}
                      onClick={() => onInspectItem(item)}
                    >
                      {getItemDisplayTerm(item)}
                    </button>
                  ))}
                  {selectedDay.items.length > 14 && (
                    <span className="lesson-queue-more">
                      +{selectedDay.items.length - 14}
                    </span>
                  )}
                </div>
              ) : (
                <div className="section-meta">None due</div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* HSK 3.0 Progress Matrix */}
      <section className="section-block" aria-label="HSK 3.0 progress by level">
        <div className="section-head">
          <h2 className="section-title">HSK 3.0</h2>
          {learnerStats.totalReviews > 0 && (
            <span className="section-meta">
              {learnerStats.totalReviews.toLocaleString()} reviews
            </span>
          )}
        </div>

        <div className="surface-panel hsk-list">
          {stats.hskRows.map((row) => {
            const burnedPct = row.total ? (row.burned / row.total) * 100 : 0
            const activePct = row.total ? (row.active / row.total) * 100 : 0
            const retiredPct = row.total ? (row.retired / row.total) * 100 : 0
            const pctLabel = row.total ? Math.round((row.learned / row.total) * 100) : 0

            return (
              <button
                type="button"
                key={row.lvl}
                className="hsk-row"
                title={`HSK ${row.lvl}: ${row.hanziLearned} Hanzi · ${row.vocabLearned} Vocab · ${row.burned} burned`}
                onClick={() => onBrowseLevel(row.lvl)}
              >
                <span className="hsk-name">HSK {row.lvl}</span>
                <div className="hsk-bar-col">
                  <div className="hsk-track">
                    {burnedPct > 0 && (
                      <div className="hsk-seg--burned" style={{ width: `${burnedPct}%` }} />
                    )}
                    {activePct > 0 && (
                      <div className="hsk-seg--active" style={{ width: `${activePct}%` }} />
                    )}
                    {retiredPct > 0 && (
                      <div className="hsk-seg--retired" style={{ width: `${retiredPct}%` }} />
                    )}
                  </div>
                </div>
                <span className="hsk-pct">{pctLabel}%</span>
                <span className="hsk-nums">
                  <strong>{row.learned.toLocaleString()}</strong> / {row.total.toLocaleString()}
                </span>
                <span className="hsk-chevron">
                  <IconChevronRight size={15} />
                </span>
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}
