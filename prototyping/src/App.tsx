import { useCallback, useEffect, useMemo, useState } from "react";
import { BrowseView } from "./components/BrowseView";
import { Dashboard } from "./components/Dashboard";
import { ItemDetailModal } from "./components/ItemDetailModal";
import { LessonSession } from "./components/LessonSession";
import { QuizEngine } from "./components/QuizEngine";
import { SettingsModal } from "./components/SettingsModal";
import {
  buildPrototypeBackup,
  downloadJsonFile,
  parsePrototypeBackupJson,
} from "./lib/backup";
import { loadCurriculum, type CurriculumData } from "./lib/curriculum";
import {
  buildSrsMapFromAnki,
  graduateLessonItem,
  hasSavedSrsMap,
  loadAnkiProgress,
  loadSettings,
  loadSrsMap,
  makeAllLearnedDueNow,
  normalizeFontFamily,
  normalizeFontWeight,
  recordReviewOutcome,
  saveSettings,
  saveSrsMap,
  SRS_STAGES,
} from "./lib/srs";
import type { AnkiProgressData, SrsRecord, StudyItem, UserSettings } from "./lib/types";
import {
  addUserDefinitions,
  loadUserDefinitions,
  removeUserDefinition,
  saveUserDefinitions,
  type UserDefinitionsMap,
} from "./lib/userDefinitions";

type ViewMode = "dashboard" | "lessons" | "reviews" | "browse" | "picker";

export function App() {
  const [curriculum, setCurriculum] = useState<CurriculumData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [srsMap, setSrsMap] = useState<Record<string, SrsRecord>>(() => loadSrsMap());
  const [ankiProgress, setAnkiProgress] = useState<AnkiProgressData | null>(null);
  const [settings, setSettings] = useState<UserSettings>(() => loadSettings());
  const [userDefinitions, setUserDefinitions] = useState<UserDefinitionsMap>(() =>
    loadUserDefinitions()
  );

  const [view, setView] = useState<ViewMode>("dashboard");
  const [browseHsk, setBrowseHsk] = useState<string>("all");
  const [browseKey, setBrowseKey] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  const [inspectedItem, setInspectedItem] = useState<StudyItem | null>(null);

  const [activeLessonBatch, setActiveLessonBatch] = useState<StudyItem[]>([]);
  const [activeReviewBatch, setActiveReviewBatch] = useState<StudyItem[]>([]);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const resolved =
        settings.theme === "system" ? (mq.matches ? "dark" : "light") : settings.theme;
      document.documentElement.dataset.theme = resolved;
    };
    apply();
    if (settings.theme === "system") {
      mq.addEventListener("change", apply);
      return () => mq.removeEventListener("change", apply);
    }
  }, [settings.theme]);

  useEffect(() => {
    document.documentElement.dataset.fontWeight = normalizeFontWeight(settings.fontWeight);
  }, [settings.fontWeight]);

  useEffect(() => {
    const family = normalizeFontFamily(settings.fontFamily);
    document.documentElement.dataset.fontFamily = family;

    const loadStylesheet = (id: string, href: string) => {
      if (document.getElementById(id)) return;
      const link = document.createElement("link");
      link.id = id;
      link.rel = "stylesheet";
      link.href = href;
      document.head.appendChild(link);
    };

    if (family === "serif") {
      loadStylesheet(
        "cjk-font-serif",
        "https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@300;400;600;700&display=swap"
      );
    } else if (family === "kai") {
      loadStylesheet(
        "cjk-font-kai",
        "https://cdn.jsdelivr.net/npm/lxgw-wenkai-screen-web/style.css"
      );
    }
  }, [settings.fontFamily]);

  useEffect(() => {
    loadCurriculum()
      .then(setCurriculum)
      .catch((err) => setLoadError(err instanceof Error ? err.message : String(err)));

    loadAnkiProgress().then((anki) => {
      if (!anki) return;
      setAnkiProgress(anki);
      // Automatically seed progress on a fresh browser session with no saved localStorage yet
      if (!hasSavedSrsMap()) {
        const seeded = buildSrsMapFromAnki(anki, true);
        saveSrsMap(seeded);
        setSrsMap(seeded);
      }
    });
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const updateSrsMap = useCallback(
    (updater: (prev: Record<string, SrsRecord>) => Record<string, SrsRecord>) => {
      setSrsMap((prev) => {
        const next = updater(prev);
        saveSrsMap(next);
        return next;
      });
    },
    []
  );

  const handleUpdateSettings = useCallback((next: UserSettings) => {
    setSettings(next);
    saveSettings(next);
  }, []);

  const handleToggleExamplePinyin = useCallback(() => {
    setSettings((prev) => {
      const next: UserSettings = { ...prev, showExamplePinyin: !prev.showExamplePinyin };
      saveSettings(next);
      return next;
    });
  }, []);

  const handleAddUserDefinition = useCallback((itemKey: string, rawInput: string) => {
    setUserDefinitions((prev) => {
      const { nextMap, added } = addUserDefinitions(prev, itemKey, rawInput);
      if (added.length > 0) saveUserDefinitions(nextMap);
      return nextMap;
    });
  }, []);

  const handleRemoveUserDefinition = useCallback((itemKey: string, definition: string) => {
    setUserDefinitions((prev) => {
      const next = removeUserDefinition(prev, itemKey, definition);
      if (next !== prev) saveUserDefinitions(next);
      return next;
    });
  }, []);

  const nextLessonBatch = useMemo(() => {
    if (!curriculum) return [];
    const batch: StudyItem[] = [];
    for (const item of curriculum.queue) {
      if ((srsMap[item.key]?.stage ?? 0) === 0) {
        batch.push(item);
        if (batch.length >= settings.lessonBatchSize) break;
      }
    }
    return batch;
  }, [curriculum, srsMap, settings.lessonBatchSize]);

  const dueReviews = useMemo(() => {
    if (!curriculum) return [];
    const due: StudyItem[] = [];
    for (const rec of Object.values(srsMap)) {
      if (rec.stage >= 1 && rec.stage < 9 && rec.nextReviewAt <= nowTick) {
        const item = curriculum.itemsByKey.get(rec.key);
        if (item) due.push(item);
      }
    }
    due.sort((a, b) => a.queueIndex - b.queueIndex);
    return due;
  }, [curriculum, srsMap, nowTick]);

  const startLessons = useCallback(() => {
    if (!curriculum) return;
    const batch: StudyItem[] = [];
    for (const item of curriculum.queue) {
      if ((srsMap[item.key]?.stage ?? 0) === 0) {
        batch.push(item);
        if (batch.length >= settings.lessonBatchSize) break;
      }
    }
    setActiveLessonBatch(batch);
    setView("lessons");
  }, [curriculum, srsMap, settings.lessonBatchSize]);

  const startCustomLessons = useCallback((batch: StudyItem[]) => {
    if (batch.length === 0) return;
    setActiveLessonBatch(batch);
    setView("lessons");
  }, []);

  const startReviews = useCallback(() => {
    setNowTick(Date.now());
    setActiveReviewBatch(dueReviews);
    setView("reviews");
  }, [dueReviews]);

  const handleGraduateItem = useCallback(
    (item: StudyItem) => {
      updateSrsMap((prev) => graduateLessonItem(prev, item.key));
      return { prevStage: 0, nextStage: 1 };
    },
    [updateSrsMap]
  );

  const previewReviewOutcome = useCallback(
    (item: StudyItem, wrongCount: number) => {
      const preview = recordReviewOutcome(srsMap, item.key, wrongCount);
      return { prevStage: preview.prevStage, nextStage: preview.nextStage };
    },
    [srsMap]
  );

  const handleReviewOutcome = useCallback(
    (item: StudyItem, wrongCount: number) => {
      const preview = recordReviewOutcome(srsMap, item.key, wrongCount);
      updateSrsMap((prev) => recordReviewOutcome(prev, item.key, wrongCount).nextMap);
      return { prevStage: preview.prevStage, nextStage: preview.nextStage };
    },
    [srsMap, updateSrsMap]
  );

  const handleMakeAllDue = useCallback(() => {
    const now = Date.now();
    updateSrsMap((prev) => makeAllLearnedDueNow(prev, now));
    setNowTick(now);
  }, [updateSrsMap]);

  const handleFastForwardQueue = useCallback(
    (count: number) => {
      if (!curriculum) return;
      const now = Date.now();
      updateSrsMap((prev) => {
        const next = { ...prev };
        let added = 0;
        for (const item of curriculum.queue) {
          if ((next[item.key]?.stage ?? 0) === 0) {
            next[item.key] = {
              key: item.key,
              stage: 1,
              nextReviewAt: now + SRS_STAGES[1].intervalMs,
              correctCount: 1,
              incorrectCount: 0,
              learnedAt: now,
            };
            added++;
            if (added >= count) break;
          }
        }
        return next;
      });
    },
    [curriculum, updateSrsMap]
  );

  const handleImportAnki = useCallback(
    (includeHanzi: boolean) => {
      if (!ankiProgress) return;
      const imported = buildSrsMapFromAnki(ankiProgress, includeHanzi);
      saveSrsMap(imported);
      setSrsMap(imported);
      setNowTick(Date.now());
      setView("dashboard");
    },
    [ankiProgress]
  );

  const handleExportProgress = useCallback(() => {
    const today = new Date().toISOString().slice(0, 10);
    const backup = buildPrototypeBackup(srsMap, userDefinitions, settings);
    downloadJsonFile(backup, `chinese-vocab-progress-${today}.json`);
  }, [srsMap, userDefinitions, settings]);

  const handleImportProgress = useCallback((rawText: string): string => {
    const imported = parsePrototypeBackupJson(rawText);
    saveSrsMap(imported.srsMap);
    setSrsMap(imported.srsMap);

    if (imported.userDefinitions) {
      saveUserDefinitions(imported.userDefinitions);
      setUserDefinitions(imported.userDefinitions);
    }

    if (imported.settings) {
      saveSettings(imported.settings);
      setSettings(imported.settings);
    }

    setNowTick(Date.now());
    setView("dashboard");

    const defSuffix =
      imported.defItemCount > 0
        ? ` and ${imported.defItemCount} custom definition ${
            imported.defItemCount === 1 ? "entry" : "entries"
          }`
        : "";
    return `Imported ${imported.itemCount.toLocaleString()} items${defSuffix}.`;
  }, []);

  const handleResetProgress = useCallback(() => {
    saveSrsMap({});
    setSrsMap({});
    setView("dashboard");
  }, []);

  const handleInspectChar = useCallback(
    (hanziChar: string) => {
      if (!curriculum) return;
      const item = curriculum.itemsByKey.get(`hanzi:${hanziChar}`);
      if (item) setInspectedItem(item);
    },
    [curriculum]
  );

  if (loadError) {
    return <div className="loading-screen">{loadError}</div>;
  }

  if (!curriculum) {
    return <div className="loading-screen">Loading curriculum...</div>;
  }

  const learnedCount = Object.values(srsMap).filter((r) => r.stage >= 1).length;
  const inSession = view === "lessons" || view === "reviews";

  return (
    <div className="app-shell">
      {/* Hide top chrome during full-bleed Lessons & Reviews for zero distraction */}
      {!inSession && (
        <header className="topbar">
          <div className="topbar-inner">
            <button
              type="button"
              className="brand"
              title="Dashboard — click to refresh reviews"
              onClick={() => {
                setSrsMap(loadSrsMap());
                setNowTick(Date.now());
                setView("dashboard");
              }}
            >
              Chinese Vocab
            </button>
            <nav className="nav-links">
              <button
                type="button"
                className={`nav-link ${view === "dashboard" ? "active" : ""}`}
                onClick={() => setView("dashboard")}
              >
                Dashboard
              </button>
              <button
                type="button"
                className={`nav-link ${view === "browse" ? "active" : ""}`}
                onClick={() => {
                  setBrowseHsk("all");
                  setBrowseKey((k) => k + 1);
                  setView("browse");
                }}
              >
                Browse
              </button>
              <button
                type="button"
                className="nav-link"
                onClick={() => setShowSettings(true)}
              >
                Settings
              </button>
            </nav>
          </div>
        </header>
      )}

      {view === "dashboard" && (
        <main className="main-container">
          <Dashboard
            curriculum={curriculum}
            srsMap={srsMap}
            batchSize={settings.lessonBatchSize}
            nextLessonBatch={nextLessonBatch}
            dueReviews={dueReviews}
            onChangeBatchSize={(lessonBatchSize) =>
              handleUpdateSettings({ ...settings, lessonBatchSize })
            }
            onStartLessons={startLessons}
            onPickLessons={() => {
              setBrowseHsk("all");
              setBrowseKey((k) => k + 1);
              setView("picker");
            }}
            onStartReviews={startReviews}
            onBrowseLevel={(lvl) => {
              setBrowseHsk(lvl);
              setBrowseKey((k) => k + 1);
              setView("browse");
            }}
          />
        </main>
      )}

      {(view === "browse" || view === "picker") && (
        <main className="main-container">
          <BrowseView
            key={`${view}-${browseKey}`}
            mode={view}
            curriculum={curriculum}
            srsMap={srsMap}
            userDefinitions={userDefinitions}
            initialHsk={browseHsk}
            onSelectItem={setInspectedItem}
            onStartCustomLesson={startCustomLessons}
            onBack={() => setView("dashboard")}
          />
        </main>
      )}

      {view === "lessons" && (
        <LessonSession
          batch={activeLessonBatch}
          curriculum={curriculum}
          settings={settings}
          userDefinitions={userDefinitions}
          onAddUserDefinition={handleAddUserDefinition}
          onRemoveUserDefinition={handleRemoveUserDefinition}
          onGraduateItem={handleGraduateItem}
          onExit={() => {
            setNowTick(Date.now());
            setView("dashboard");
          }}
          onStartNextBatch={startLessons}
          onToggleExamplePinyin={handleToggleExamplePinyin}
          onInspectChar={handleInspectChar}
        />
      )}

      {view === "reviews" && (
        <QuizEngine
          mode="review"
          items={activeReviewBatch}
          curriculum={curriculum}
          settings={settings}
          userDefinitions={userDefinitions}
          onAddUserDefinition={handleAddUserDefinition}
          onRemoveUserDefinition={handleRemoveUserDefinition}
          previewItemOutcome={previewReviewOutcome}
          onItemComplete={handleReviewOutcome}
          onExit={() => {
            setNowTick(Date.now());
            setView("dashboard");
          }}
          onToggleExamplePinyin={handleToggleExamplePinyin}
          onInspectChar={handleInspectChar}
        />
      )}

      {inspectedItem && (
        <ItemDetailModal
          item={inspectedItem}
          curriculum={curriculum}
          settings={settings}
          isLearned={(srsMap[inspectedItem.key]?.stage ?? 0) >= 1}
          userDefinitions={userDefinitions[inspectedItem.key] ?? []}
          onAddUserDefinition={handleAddUserDefinition}
          onRemoveUserDefinition={handleRemoveUserDefinition}
          onToggleExamplePinyin={handleToggleExamplePinyin}
          onLearn={() => {
            const batch: StudyItem[] = [];
            const added = new Set<string>();
            if (inspectedItem.kind === "vocab") {
              for (const ch of inspectedItem.data.hanzi) {
                const hz = curriculum.itemsByKey.get(`hanzi:${ch}`);
                if (hz && (srsMap[hz.key]?.stage ?? 0) === 0 && !added.has(hz.key)) {
                  added.add(hz.key);
                  batch.push(hz);
                }
              }
            }
            batch.push(inspectedItem);
            setInspectedItem(null);
            startCustomLessons(batch);
          }}
          onInspectChar={handleInspectChar}
          onClose={() => setInspectedItem(null)}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={settings}
          learnedCount={learnedCount}
          ankiProgress={ankiProgress}
          onUpdateSettings={handleUpdateSettings}
          onImportAnki={handleImportAnki}
          onExportProgress={handleExportProgress}
          onImportProgress={handleImportProgress}
          onMakeAllDue={handleMakeAllDue}
          onFastForwardQueue={handleFastForwardQueue}
          onResetProgress={handleResetProgress}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
