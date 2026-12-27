import { useEffect, useRef, useState } from "react";
import type { CurriculumData } from "../lib/curriculum";
import type { StudyItem, UserSettings } from "../lib/types";
import { AudioButton } from "./AudioButton";

export type InfoSection =
  | "all"
  | "components"
  | "meaning"
  | "reading"
  | "quiz-meaning"
  | "quiz-reading"
  | "additional"
  | "vocab"
  | "similar"
  | "examples"
  | "hanzi";

interface ItemInfoPanelProps {
  item: StudyItem;
  curriculum: CurriculumData;
  settings: UserSettings;
  section?: InfoSection;
  compact?: boolean;
  userDefinitions?: string[];
  onAddUserDefinition?: (itemKey: string, rawInput: string) => void;
  onRemoveUserDefinition?: (itemKey: string, definition: string) => void;
  onToggleExamplePinyin?: () => void;
  onInspectChar?: (hanziChar: string) => void;
}

function UserDefinitionsRow({
  itemKey,
  definitions,
  onAdd,
  onRemove,
}: {
  itemKey: string;
  definitions: string[];
  onAdd: (itemKey: string, rawInput: string) => void;
  onRemove: (itemKey: string, definition: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setAdding(false);
    setDraft("");
  }, [itemKey]);

  useEffect(() => {
    if (adding) {
      inputRef.current?.focus();
    }
  }, [adding]);

  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed) {
      onAdd(itemKey, trimmed);
    }
    setDraft("");
    setAdding(false);
  };

  return (
    <div className="user-defs-section">
      {(definitions.length > 0 || !adding) && (
        <div className="user-defs-chips">
          {definitions.length > 0 && (
            <span className="user-defs-label">Your definitions</span>
          )}
          {definitions.map((def) => (
            <span key={def} className="user-def-chip">
              <span>{def}</span>
              <button
                type="button"
                className="user-def-chip-remove"
                aria-label={`Remove "${def}"`}
                title={`Remove "${def}"`}
                onClick={() => onRemove(itemKey, def)}
              >
                ×
              </button>
            </span>
          ))}
          {!adding && (
            <button
              type="button"
              className="user-def-add-trigger"
              onClick={() => setAdding(true)}
            >
              {definitions.length > 0 ? "+ Add" : "+ Add your own definition"}
            </button>
          )}
        </div>
      )}

      {adding && (
        <form
          className="user-def-form"
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            commit();
          }}
        >
          <input
            ref={inputRef}
            type="text"
            className="user-def-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setDraft("");
                setAdding(false);
              }
            }}
            placeholder="e.g. door (comma-separated)"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
          <button
            type="submit"
            className="btn btn-dark btn-sm user-def-save"
            disabled={!draft.trim()}
          >
            Add
          </button>
          <button
            type="button"
            className="btn-link user-def-cancel"
            onClick={() => {
              setDraft("");
              setAdding(false);
            }}
          >
            Cancel
          </button>
        </form>
      )}
    </div>
  );
}

export function ItemInfoPanel({
  item,
  curriculum,
  settings,
  section = "all",
  compact = false,
  userDefinitions = [],
  onAddUserDefinition,
  onRemoveUserDefinition,
  onToggleExamplePinyin,
  onInspectChar,
}: ItemInfoPanelProps) {
  const [localShowPinyin, setLocalShowPinyin] = useState(settings.showExamplePinyin);
  useEffect(() => {
    setLocalShowPinyin(settings.showExamplePinyin);
  }, [settings.showExamplePinyin]);

  const showExamplePinyin = onToggleExamplePinyin
    ? settings.showExamplePinyin
    : localShowPinyin;
  const handleToggleExamplePinyin = () => {
    if (onToggleExamplePinyin) {
      onToggleExamplePinyin();
    } else {
      setLocalShowPinyin((v) => !v);
    }
  };

  if (item.kind === "hanzi") {
    const h = item.data;

    const showComponents = section === "all" || section === "components";
    const showMeaning = section === "all" || section === "meaning" || section === "quiz-meaning";
    const showReading = section === "all" || section === "reading" || section === "quiz-reading";
    const showVocab = section === "vocab" || section === "additional";
    const showSimilar = section === "similar" || section === "additional";

    return (
      <div className={`info-wrap ${compact ? "compact" : ""}`}>
        {showMeaning && (
          <div className="info-block">
            <div className="info-heading">Meaning</div>
            <div className="info-main-text" style={{ fontWeight: "var(--fw-ui-strong)" }}>
              {h.meaning}
            </div>
            {onAddUserDefinition && onRemoveUserDefinition && (
              <UserDefinitionsRow
                itemKey={item.key}
                definitions={userDefinitions}
                onAdd={onAddUserDefinition}
                onRemove={onRemoveUserDefinition}
              />
            )}
            {section === "meaning" && h.pronunciations.length > 1 && (
              <div className="clean-list" style={{ marginTop: 4 }}>
                {h.pronunciations.map((pr) => (
                  <div className="clean-row" key={pr.numbered}>
                    <span style={{ minWidth: 52, color: "var(--text-muted)", fontWeight: "var(--fw-ui-strong)" }}>
                      {pr.pinyin}
                    </span>
                    <span>{pr.definitions.join("; ")}</span>
                  </div>
                ))}
              </div>
            )}
            {h.explanation && (
              <div className="info-sub-text" style={{ marginTop: 4, lineHeight: 1.55 }}>
                {h.explanation}
              </div>
            )}
            {h.etymology?.hint && (
              <div className="info-sub-text" style={{ marginTop: 4 }}>
                Etymology: {h.etymology.hint}
              </div>
            )}
          </div>
        )}

        {showReading && (
          <div className="info-block">
            <div className="info-heading">Reading</div>
            <div className="reading-audio-row">
              <div
                className="info-main-text"
                style={{
                  fontSize: section === "all" ? "1.12rem" : "1.35rem",
                  fontWeight: "var(--fw-ui-strong)",
                }}
              >
                {h.pinyin.join(" · ")}
              </div>
              <AudioButton text={h.hanzi} />
            </div>
            {(section === "all" || section === "reading") && h.pronunciations.length > 1 && (
              <div className="clean-list" style={{ marginTop: 4 }}>
                {h.pronunciations.map((pr) => (
                  <div className="clean-row" key={pr.numbered}>
                    <span style={{ minWidth: 52, color: "var(--text-muted)", fontWeight: "var(--fw-ui-strong)" }}>
                      {pr.pinyin}
                    </span>
                    <span>{pr.definitions.join("; ")}</span>
                  </div>
                ))}
              </div>
            )}
            {h.etymology?.phonetic && (
              <div className="info-sub-text">
                Phonetic component: <strong className="cjk">{h.etymology.phonetic}</strong>
              </div>
            )}
          </div>
        )}

        {showComponents && (
          <div className="info-block">
            <div className="info-heading">Components</div>
            <div className="clean-list">
              {h.decomposition.components.map((comp, idx) => (
                <div
                  className="clean-row"
                  style={{ alignItems: "center" }}
                  key={`${comp.symbol}-${idx}`}
                >
                  <span className="clean-glyph neutral">{comp.symbol}</span>
                  <div>
                    <strong>{comp.meaning}</strong>
                    {comp.pinyin && (
                      <span className="info-sub-text" style={{ marginLeft: 8 }}>
                        {comp.pinyin}
                      </span>
                    )}
                    {comp.role !== "component" && (
                      <span className="role-label">{comp.role}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {showVocab && h.exampleVocab.length > 0 && (
          <div className="info-block">
            {section === "additional" && <div className="info-heading">Used in Vocab</div>}
            <div className="clean-list">
              {(section === "additional" ? h.exampleVocab.slice(0, 4) : h.exampleVocab).map((ev) => (
                <div className="clean-row" key={ev.id}>
                  <span className="browse-term vocab">{ev.term}</span>
                  <div>
                    <strong>{ev.pinyin}</strong>{" "}
                    <span className="info-sub-text">{ev.meaning}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {showSimilar && h.similar.length > 0 && (
          <div className="info-block">
            {section === "additional" && <div className="info-heading">Similar Characters</div>}
            <div className="clean-list">
              {h.similar.map((sim) => {
                const a = sim.differentiator.thisHas.join(" ");
                const b = sim.differentiator.otherHas.join(" ");
                return (
                  <button
                    type="button"
                    key={sim.hanzi}
                    className="clean-row-btn"
                    onClick={() => onInspectChar?.(sim.hanzi)}
                  >
                    <span className="clean-glyph neutral">{sim.hanzi}</span>
                    <div>
                      <div>
                        <strong>{sim.pinyin}</strong>{" "}
                        <span className="info-sub-text">{sim.meaning}</span>
                      </div>
                      {(a || b) && (
                        <div className="info-sub-text cjk" style={{ fontSize: "0.8rem" }}>
                          {h.hanzi} has {a || "—"} · {sim.hanzi} has {b || "—"}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Vocab
  const v = item.data;
  const showMeaning = section === "all" || section === "meaning" || section === "quiz-meaning";
  const showReading = section === "all" || section === "reading" || section === "quiz-reading";
  const showExamples = section === "all" || section === "examples";
  const showHanzi = section === "hanzi";
  const senses = v.senses && v.senses.length > 1 ? v.senses : null;
  const hasDistinctReadings = Boolean(senses && new Set(senses.map((s) => s.pinyin)).size > 1);
  const showSensePinyin = Boolean(hasDistinctReadings && section !== "quiz-meaning");
  const traditionalDisplay =
    v.traditionalVariants &&
    v.traditionalVariants.length > 1 &&
    v.traditionalVariants.some((tv) => tv !== v.term)
      ? v.traditionalVariants.join(" / ")
      : v.traditional;
  const maxExamples = senses
    ? Math.min(4, Math.max(section === "all" ? 2 : 3, senses.length))
    : section === "all"
      ? 2
      : 3;

  return (
    <div className={`info-wrap ${compact ? "compact" : ""}`}>
      {showMeaning && (
        <div className="info-block">
          <div className="info-heading">Meaning</div>
          {senses ? (
            <div className="sense-list">
              {senses.map((sense, sIdx) => (
                <div
                  className="sense-item"
                  key={`${sense.pinyinNumbered}-${sense.pos.join(",")}-${sIdx}`}
                >
                  <div className="sense-head">
                    {showSensePinyin && <span className="sense-pinyin">{sense.pinyin}</span>}
                    {settings.showTraditional &&
                      v.traditionalVariants &&
                      v.traditionalVariants.length > 1 && (
                        <span className="sense-trad cjk">
                          {sense.traditional ?? v.traditional}
                        </span>
                      )}
                    <span className="info-main-text" style={{ fontWeight: "var(--fw-ui-strong)" }}>
                      {sense.definitions.join("; ")}
                    </span>
                  </div>
                  {sense.pos.length > 0 && (
                    <div className="pos-row">
                      {sense.pos.map((p) => (
                        <span className="pos-pill" key={p}>
                          {p}
                        </span>
                      ))}
                    </div>
                  )}
                  {sense.explanation && (
                    <div className="info-sub-text" style={{ lineHeight: 1.55 }}>
                      {sense.explanation}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="info-main-text" style={{ fontWeight: "var(--fw-ui-strong)" }}>
                {v.definitions.join("; ")}
              </div>
              {v.pos.length > 0 && (
                <div className="pos-row">
                  {v.pos.map((p) => (
                    <span className="pos-pill" key={p}>
                      {p}
                    </span>
                  ))}
                </div>
              )}
            </>
          )}
          {onAddUserDefinition && onRemoveUserDefinition && (
            <UserDefinitionsRow
              itemKey={item.key}
              definitions={userDefinitions}
              onAdd={onAddUserDefinition}
              onRemove={onRemoveUserDefinition}
            />
          )}
          {!senses && v.explanation && (
            <div className="info-sub-text" style={{ marginTop: 4, lineHeight: 1.55 }}>
              {v.explanation}
            </div>
          )}
          {(v.classifiers.length > 0 ||
            (settings.showTraditional && traditionalDisplay !== v.term) ||
            (v.variants && v.variants.length > 0)) && (
            <div className="info-sub-text">
              {[
                v.classifiers.length > 0 ? `CL: ${v.classifiers.join(", ")}` : "",
                settings.showTraditional && traditionalDisplay !== v.term
                  ? `Trad: ${traditionalDisplay}`
                  : "",
                v.variants && v.variants.length > 0
                  ? `Variants: ${v.variants.join(", ")}`
                  : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
          )}
        </div>
      )}

      {showReading && (
        <div className="info-block">
          <div className="info-heading">Reading</div>
          <div className="reading-audio-row">
            <div
              className="info-main-text"
              style={{
                fontSize: section === "all" ? "1.12rem" : "1.35rem",
                fontWeight: "var(--fw-ui-strong)",
              }}
            >
              {v.pinyin.join(" · ")}
            </div>
            <AudioButton text={v.term} />
          </div>
          {section === "reading" && senses && hasDistinctReadings && (
            <div className="clean-list" style={{ marginTop: 4 }}>
              {senses.map((sense, sIdx) => (
                <div
                  className="clean-row"
                  key={`${sense.pinyinNumbered}-${sense.pos.join(",")}-${sIdx}`}
                >
                  <span
                    style={{
                      minWidth: 52,
                      color: "var(--text-muted)",
                      fontWeight: "var(--fw-ui-strong)",
                    }}
                  >
                    {sense.pinyin}
                  </span>
                  <span>{sense.definitions.join("; ")}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {showExamples && v.examples.length > 0 && (
        <div className="info-block">
          <div className="examples-header">
            <div className="info-heading">Examples</div>
            <button
              type="button"
              className={`pinyin-toggle-btn ${showExamplePinyin ? "active" : ""}`}
              aria-pressed={showExamplePinyin}
              onClick={handleToggleExamplePinyin}
            >
              <span className="pinyin-toggle-dot" aria-hidden="true" />
              <span>Pinyin</span>
            </button>
          </div>
          <div>
            {v.examples.slice(0, maxExamples).map((ex, i) => (
              <div className="example-block" key={i}>
                <div className="example-zh-row">
                  <div className="example-zh-stack">
                    {showExamplePinyin && <div className="example-py">{ex.pinyin}</div>}
                    <div className="example-zh">{ex.zh}</div>
                  </div>
                  <AudioButton text={ex.zh} title="Listen to example sentence" rate={0.95} />
                </div>
                <div className="example-en">{ex.en}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {showHanzi && v.hanzi.length > 0 && (
        <div className="info-block">
          <div className="clean-list">
            {v.hanzi.map((ch, idx) => {
              const hz = curriculum.hanziByChar.get(ch);
              return (
                <button
                  type="button"
                  key={`${ch}-${idx}`}
                  className="clean-row-btn"
                  onClick={() => onInspectChar?.(ch)}
                >
                  <span className="clean-glyph">{ch}</span>
                  <div>
                    <strong>{hz?.pinyin[0] ?? ""}</strong>{" "}
                    <span className="info-sub-text">{hz?.meaning ?? ""}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
