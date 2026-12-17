import { useEffect, useRef, useState } from "react";
import type { AnkiProgressData, UserSettings } from "../lib/types";

interface SettingsModalProps {
  settings: UserSettings;
  learnedCount: number;
  ankiProgress: AnkiProgressData | null;
  onUpdateSettings: (next: UserSettings) => void;
  onImportAnki: (includeHanzi: boolean) => void;
  onExportProgress: () => void;
  onImportProgress: (rawText: string) => string;
  onMakeAllDue: () => void;
  onFastForwardQueue: (count: number) => void;
  onResetProgress: () => void;
  onClose: () => void;
}

export function SettingsModal({
  settings,
  learnedCount,
  ankiProgress,
  onUpdateSettings,
  onImportAnki,
  onExportProgress,
  onImportProgress,
  onMakeAllDue,
  onFastForwardQueue,
  onResetProgress,
  onClose,
}: SettingsModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const resetInputRef = useRef<HTMLInputElement>(null);
  const [transferMsg, setTransferMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(
    null
  );
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState("");

  useEffect(() => {
    if (showResetConfirm) {
      resetInputRef.current?.focus();
    }
  }, [showResetConfirm]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (showResetConfirm) {
          setShowResetConfirm(false);
          setResetConfirmText("");
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, showResetConfirm]);

  const resetConfirmed = resetConfirmText.trim() === "RESET";
  const closeResetConfirm = () => {
    setShowResetConfirm(false);
    setResetConfirmText("");
  };
  const handleConfirmReset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetConfirmed) return;
    closeResetConfirm();
    onResetProgress();
    onClose();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const msg = onImportProgress(text);
      setTransferMsg({ kind: "ok", text: msg });
    } catch (err) {
      setTransferMsg({
        kind: "err",
        text: err instanceof Error ? err.message : "Failed to import backup file.",
      });
    }
  };
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <strong style={{ fontSize: "0.95rem" }}>Settings</strong>
          <button type="button" className="btn-link" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="modal-body">
          <div>
            <div className="setting-row">
              <div>
                <div className="setting-title">Theme</div>
                <div className="setting-desc">Match OS appearance or choose light/dark</div>
              </div>
              <select
                className="input-field"
                value={settings.theme}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    theme: e.target.value as UserSettings["theme"],
                  })
                }
              >
                <option value="system">System</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </div>

            <div className="setting-row">
              <div>
                <div className="setting-title">Lesson batch size</div>
                <div className="setting-desc">Items per lesson before quiz</div>
              </div>
              <select
                className="input-field"
                value={settings.lessonBatchSize}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    lessonBatchSize: Number(e.target.value),
                  })
                }
              >
                <option value={3}>3</option>
                <option value={5}>5</option>
                <option value={10}>10</option>
                <option value={15}>15</option>
                <option value={20}>20</option>
              </select>
            </div>

            <div className="setting-row">
              <div>
                <div className="setting-title">Live Pinyin conversion</div>
                <div className="setting-desc">Convert ni3 → nǐ as you type</div>
              </div>
              <input
                type="checkbox"
                checked={settings.livePinyinConvert}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    livePinyinConvert: e.target.checked,
                  })
                }
              />
            </div>

            <div className="setting-row">
              <div>
                <div className="setting-title">Show Traditional variants</div>
                <div className="setting-desc">Display Traditional alongside Simplified</div>
              </div>
              <input
                type="checkbox"
                checked={settings.showTraditional}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    showTraditional: e.target.checked,
                  })
                }
              />
            </div>

            <div className="setting-row">
              <div>
                <div className="setting-title">Auto-play pronunciation</div>
                <div className="setting-desc">Play audio after a correct reading review</div>
              </div>
              <input
                type="checkbox"
                checked={settings.autoPlayAudio}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    autoPlayAudio: e.target.checked,
                  })
                }
              />
            </div>

            <div className="setting-row">
              <div>
                <div className="setting-title">Show Pinyin on examples</div>
                <div className="setting-desc">Display Pinyin under example sentences</div>
              </div>
              <input
                type="checkbox"
                checked={settings.showExamplePinyin}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    showExamplePinyin: e.target.checked,
                  })
                }
              />
            </div>
          </div>

          <div style={{ borderTop: "1px solid var(--border)", paddingTop: 12 }}>
            <div className="info-heading" style={{ marginBottom: 6 }}>
              Prototype Controls
            </div>

            {ankiProgress && (
              <div className="setting-row">
                <div>
                  <div className="setting-title">Load Anki progress</div>
                  <div className="setting-desc">
                    {ankiProgress.stats.matchedVocabCount} vocab ·{" "}
                    {ankiProgress.stats.derivedHanziCount} hanzi (
                    {ankiProgress.stats.excludedLeechCount} leeches unlearned)
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-vocab"
                    onClick={() => {
                      onImportAnki(true);
                      onClose();
                    }}
                  >
                    Vocab + Hanzi
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      onImportAnki(false);
                      onClose();
                    }}
                  >
                    Vocab Only
                  </button>
                </div>
              </div>
            )}

            <div className="setting-row">
              <div>
                <div className="setting-title">Backup &amp; restore</div>
                <div className="setting-desc">
                  Export or import progress &amp; custom definitions (JSON)
                </div>
                {transferMsg && (
                  <div
                    className="setting-desc"
                    style={{
                      marginTop: 4,
                      fontWeight: 500,
                      color: transferMsg.kind === "ok" ? "var(--correct)" : "var(--incorrect)",
                    }}
                  >
                    {transferMsg.text}
                  </div>
                )}
              </div>
              <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    onExportProgress();
                    setTransferMsg({ kind: "ok", text: "Backup downloaded." });
                  }}
                >
                  Export
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Import
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  style={{ display: "none" }}
                  onChange={handleFileChange}
                />
              </div>
            </div>

            <div className="setting-row">
              <div>
                <div className="setting-title">Make reviews due now</div>
                <div className="setting-desc">{learnedCount} learned items</div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                disabled={learnedCount === 0}
                onClick={() => {
                  onMakeAllDue();
                  onClose();
                }}
              >
                Make Due
              </button>
            </div>

            <div className="setting-row">
              <div>
                <div className="setting-title">Skip ahead in queue</div>
                <div className="setting-desc">Mark next items learned to test later vocab</div>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    onFastForwardQueue(100);
                    onClose();
                  }}
                >
                  +100
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    onFastForwardQueue(400);
                    onClose();
                  }}
                >
                  +400
                </button>
              </div>
            </div>

            <div className="setting-row">
              <div>
                <div className="setting-title">Reset progress</div>
                <div className="setting-desc">Clear saved progress in this browser</div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                style={{ color: "var(--incorrect)" }}
                onClick={() => {
                  setResetConfirmText("");
                  setShowResetConfirm(true);
                }}
              >
                Reset
              </button>
            </div>
          </div>
        </div>
      </div>

      {showResetConfirm && (
        <div
          className="modal-backdrop modal-nested"
          onClick={(e) => {
            e.stopPropagation();
            closeResetConfirm();
          }}
        >
          <div className="modal-box confirm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <strong style={{ fontSize: "0.95rem", color: "var(--incorrect)" }}>
                Reset progress
              </strong>
              <button type="button" className="btn-link" onClick={closeResetConfirm}>
                Cancel
              </button>
            </div>
            <div className="modal-body">
              <form className="feedback-form" onSubmit={handleConfirmReset}>
                <p className="setting-desc" style={{ margin: 0, fontSize: "0.86rem", lineHeight: 1.55 }}>
                  This will permanently clear all{" "}
                  <strong style={{ color: "var(--text)" }}>
                    {learnedCount} learned item{learnedCount === 1 ? "" : "s"}
                  </strong>{" "}
                  saved in this browser.
                </p>

                <div>
                  <label
                    htmlFor="proto-reset-confirm-input"
                    className="setting-desc"
                    style={{ display: "block", marginBottom: 6, color: "var(--text)" }}
                  >
                    Type <code className="confirm-code">RESET</code> to confirm
                  </label>
                  <input
                    ref={resetInputRef}
                    id="proto-reset-confirm-input"
                    type="text"
                    className="input-field feedback-input"
                    value={resetConfirmText}
                    onChange={(e) => setResetConfirmText(e.target.value)}
                    placeholder="RESET"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                  />
                </div>

                <div className="feedback-actions">
                  <button type="button" className="btn btn-sm" onClick={closeResetConfirm}>
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-sm btn-danger"
                    disabled={!resetConfirmed}
                  >
                    Reset progress
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
