import type { UserSettings } from "../lib/types";

interface SettingsModalProps {
  settings: UserSettings;
  learnedCount: number;
  onUpdateSettings: (next: UserSettings) => void;
  onMakeAllDue: () => void;
  onFastForwardQueue: (count: number) => void;
  onResetProgress: () => void;
  onClose: () => void;
}

export function SettingsModal({
  settings,
  learnedCount,
  onUpdateSettings,
  onMakeAllDue,
  onFastForwardQueue,
  onResetProgress,
  onClose,
}: SettingsModalProps) {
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
                  onResetProgress();
                  onClose();
                }}
              >
                Reset
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
