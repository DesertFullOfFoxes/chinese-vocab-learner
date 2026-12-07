import { useMemo, useState } from "react";
import {
  getItemDisplayTerm,
  HSK_LEVELS,
  type CurriculumData,
} from "../lib/curriculum";
import {
  buildReviewForecast,
  formatRelativeTime,
  getSrsStageInfo,
} from "../lib/srs";
import type { SrsRecord, StudyItem } from "../lib/types";

interface DashboardProps {
  curriculum: CurriculumData;
  srsMap: Record<string, SrsRecord>;
  batchSize: number;
  nextLessonBatch: StudyItem[];
  dueReviews: StudyItem[];
  onChangeBatchSize: (size: number) => void;
  onStartLessons: () => void;
  onPickLessons: () => void;
  onStartReviews: () => void;
  onReviewEarly: () => void;
  onBrowseLevel: (hskLevel: string) => void;
}

const BATCH_OPTIONS = [3, 5, 10, 15, 20] as const;

export function Dashboard({
  curriculum,
  srsMap,
  batchSize,
  nextLessonBatch,
  dueReviews,
  onChangeBatchSize,
  onStartLessons,
  onPickLessons,
  onStartReviews,
  onReviewEarly,
  onBrowseLevel,
}: DashboardProps) {
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);

  const stats = useMemo(() => {
    const groups = {
      apprentice: 0,
      guru: 0,
      master: 0,
      enlightened: 0,
      burned: 0,
    };

    let learnedTotal = 0;
    let nextDueAt = Number.POSITIVE_INFINITY;

    for (const rec of Object.values(srsMap)) {
      if (rec.stage < 1) continue;
      learnedTotal++;
      const g = getSrsStageInfo(rec.stage).group;
      if (g in groups) groups[g as keyof typeof groups]++;
      if (rec.stage < 9 && rec.nextReviewAt < nextDueAt) {
        nextDueAt = rec.nextReviewAt;
      }
    }

    const hskRows = HSK_LEVELS.map((lvl) => {
      let total = 0;
      let learned = 0;
      for (const item of curriculum.queue) {
        if (item.hskLevel !== lvl) continue;
        total++;
        if ((srsMap[item.key]?.stage ?? 0) >= 1) learned++;
      }
      return { lvl, total, learned };
    });

    const forecast = buildReviewForecast(srsMap);
    const maxForecastAdded = Math.max(1, ...forecast.map((d) => d.added));
    const totalUpcoming7d = forecast.reduce((sum, d) => sum + d.added, 0);

    return {
      groups,
      learnedTotal,
      nextDueAt,
      hskRows,
      forecast,
      maxForecastAdded,
      totalUpcoming7d,
    };
  }, [curriculum.queue, srsMap]);

  const activeLearnedCount = stats.learnedTotal - stats.groups.burned;
  const previewSlice = nextLessonBatch.slice(0, 8);
  const extraPreview = nextLessonBatch.length - previewSlice.length;
  const selectedDay = stats.forecast.find(
    (d) => d.dateKey === selectedDayKey && d.hours.length > 0
  );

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
                  className={`batch-opt ${batchSize === n ? "active" : ""}`}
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
                  <span className="info-sub-text" style={{ fontSize: "0.84rem" }}>
                    +{extraPreview}
                  </span>
                )}
              </>
            ) : (
              <span className="info-sub-text">All caught up</span>
            )}
          </div>

          <div className="hero-actions">
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <button
                type="button"
                className="btn btn-hanzi"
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
            <span className="hero-label">Reviews</span>
            <span className="hero-count vocab">{dueReviews.length}</span>
          </div>

          <div className="hero-meta">
            {dueReviews.length > 0
              ? `${dueReviews.filter((i) => i.kind === "hanzi").length} Hanzi · ${dueReviews.filter((i) => i.kind === "vocab").length} Vocab`
              : activeLearnedCount > 0
              ? `Next review ${formatRelativeTime(stats.nextDueAt)}`
              : "Complete a lesson to begin reviewing"}
          </div>

          <div className="hero-actions">
            <button
              type="button"
              className="btn btn-vocab"
              disabled={dueReviews.length === 0}
              onClick={onStartReviews}
            >
              Start Reviews
            </button>
            {dueReviews.length === 0 && activeLearnedCount > 0 && (
              <button type="button" className="btn-link" onClick={onReviewEarly}>
                Review early
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Single flat SRS bar */}
      <div className="srs-bar">
        {(
          [
            ["apprentice", "Apprentice"],
            ["guru", "Guru"],
            ["master", "Master"],
            ["enlightened", "Enlightened"],
            ["burned", "Burned"],
          ] as const
        ).map(([key, label]) => (
          <div className="srs-bar-item" key={key}>
            <div className="srs-bar-num">{stats.groups[key]}</div>
            <div className="srs-bar-lbl">{label}</div>
          </div>
        ))}
      </div>

      {/* Clean full-width 7-Day Review Forecast */}
      <div>
        <div className="panel-heading-row">
          <span className="panel-heading">7-Day Review Forecast</span>
          <span className="info-sub-text" style={{ fontSize: "0.8rem" }}>
            {stats.totalUpcoming7d} upcoming
            {dueReviews.length > 0 ? ` · ${dueReviews.length} due now` : ""}
          </span>
        </div>

        <div className="flat-panel">
          <div className="forecast-grid">
            {stats.forecast.map((day) => {
              const barPct =
                day.added > 0
                  ? Math.max(10, Math.round((day.added / stats.maxForecastAdded) * 100))
                  : 0;
              const isSelected = selectedDay?.dateKey === day.dateKey;
              const shortLabel =
                day.label === "Today"
                  ? "Today"
                  : day.label === "Tomorrow"
                  ? "Tmrw"
                  : day.label.split(",")[0];
              const subDate = day.label.includes(",")
                ? day.label.split(",")[1].trim()
                : "";

              return (
                <button
                  type="button"
                  key={day.dateKey}
                  className={`forecast-col ${day.hours.length > 0 ? "clickable" : ""} ${
                    isSelected ? "selected" : ""
                  }`}
                  onClick={() =>
                    day.hours.length > 0 &&
                    setSelectedDayKey(isSelected ? null : day.dateKey)
                  }
                >
                  <div className={`forecast-col-num ${day.added === 0 ? "zero" : ""}`}>
                    {day.added > 0 ? `+${day.added}` : "0"}
                  </div>
                  <div className="forecast-col-bar-wrap">
                    {barPct > 0 && (
                      <div
                        className="forecast-col-bar"
                        style={{ height: `${barPct}%` }}
                      />
                    )}
                  </div>
                  <div className="forecast-col-day">{shortLabel}</div>
                  <div className="forecast-col-date">{subDate || "\u00a0"}</div>
                </button>
              );
            })}
          </div>

          {selectedDay && (
            <div className="forecast-detail">
              <span className="forecast-detail-title">{selectedDay.label}:</span>
              <div className="forecast-detail-hours">
                {selectedDay.hours.map((h) => (
                  <span className="forecast-hour-item" key={h.hour}>
                    {h.label} <strong>+{h.count}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Full-width HSK Progress */}
      <div>
        <div className="panel-heading-row">
          <span className="panel-heading">HSK Categories</span>
        </div>
        <div className="flat-panel">
          {stats.hskRows.map((row) => {
            const pct = row.total ? (row.learned / row.total) * 100 : 0;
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
            );
          })}
        </div>
      </div>
    </div>
  );
}
