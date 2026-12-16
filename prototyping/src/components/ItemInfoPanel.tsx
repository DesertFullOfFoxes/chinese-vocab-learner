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
  onInspectChar,
}: ItemInfoPanelProps) {
  if (item.kind === "hanzi") {
    const h = item.data;
    const radLookup = curriculum.radicalsBySymbol;

    const showComponents = section === "all" || section === "components";
    const showMeaning = section === "all" || section === "meaning" || section === "quiz-meaning";
    const showReading = section === "reading" || section === "quiz-reading";
    const showVocab = section === "vocab";
    const showSimilar = section === "similar";

    return (
      <div className={`info-wrap ${compact ? "compact" : ""}`}>
        {showMeaning && (
          <div className="info-block">
            <div className="info-heading">
              {section === "all" ? "Meaning & Reading" : "Meaning"}
            </div>
            <div className="info-main-text" style={{ fontWeight: 600 }}>
              {section === "all" ? `${h.pinyin.join(" · ")} — ${h.meaning}` : h.meaning}
            </div>
            {onAddUserDefinition && onRemoveUserDefinition && (
              <UserDefinitionsRow
                itemKey={item.key}
                definitions={userDefinitions}
                onAdd={onAddUserDefinition}
                onRemove={onRemoveUserDefinition}
              />
            )}
            {section !== "quiz-meaning" && h.pronunciations.length > 1 && (
              <div className="clean-list" style={{ marginTop: 4 }}>
                {h.pronunciations.map((pr) => (
                  <div className="clean-row" key={pr.numbered}>
                    <span style={{ minWidth: 52, color: "var(--text-muted)", fontWeight: 600 }}>
                      {pr.pinyin}
                    </span>
                    <span>{pr.definitions.join("; ")}</span>
                  </div>
                ))}
              </div>
            )}
            {h.explanation && (
              <div className="info-sub-text" style={{ marginTop: 6, lineHeight: 1.55 }}>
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
            <div className="info-heading">Reading (Pinyin)</div>
            <div className="reading-audio-row">
              <div className="info-main-text" style={{ fontSize: "1.35rem", fontWeight: 600 }}>
                {h.pinyin.join(" · ")}
              </div>
              <AudioButton text={h.hanzi} />
            </div>
            {h.etymology?.phonetic && (
              <div className="info-sub-text">
                Phonetic component: <strong className="cjk">{h.etymology.phonetic}</strong>
              </div>
            )}
            {section !== "quiz-reading" && h.exampleVocab.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <div className="info-heading" style={{ marginBottom: 6 }}>
                  Used in Vocab
                </div>
                <div className="clean-list">
                  {h.exampleVocab.slice(0, 4).map((ev) => (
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
          </div>
        )}

        {showComponents && (
          <div className="info-block">
            <div className="info-heading">Components</div>
            <div className="clean-list">
              {h.decomposition.components.map((comp, idx) => {
                const radInfo = radLookup.get(comp.symbol);
                return (
                  <div className="clean-row" key={`${comp.symbol}-${idx}`}>
                    <span className="clean-glyph neutral">{comp.symbol}</span>
                    <div>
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
                      {radInfo?.mnemonicHint && (
                        <div className="info-sub-text" style={{ marginTop: 2 }}>
                          {radInfo.mnemonicHint}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {showVocab && h.exampleVocab.length > 0 && (
          <div className="info-block">
            <div className="clean-list">
              {h.exampleVocab.map((ev) => (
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
  const showReading = section === "reading" || section === "quiz-reading";
  const showExamples = section === "all" || section === "examples";
  const showHanzi = section === "hanzi";

  return (
    <div className={`info-wrap ${compact ? "compact" : ""}`}>
      {showMeaning && (
        <div className="info-block">
          <div className="info-heading">
            {section === "all" ? "Meaning & Reading" : "Meaning"}
            {v.pos.length > 0 ? ` · ${v.pos.join(", ")}` : ""}
          </div>
          <div className="info-main-text" style={{ fontWeight: 600 }}>
            {section === "all"
              ? `${v.pinyin.join(" · ")} — ${v.definitions.join("; ")}`
              : v.definitions.join("; ")}
          </div>
          {onAddUserDefinition && onRemoveUserDefinition && (
            <UserDefinitionsRow
              itemKey={item.key}
              definitions={userDefinitions}
              onAdd={onAddUserDefinition}
              onRemove={onRemoveUserDefinition}
            />
          )}
          {v.explanation && (
            <div className="info-sub-text" style={{ marginTop: 6, lineHeight: 1.55 }}>
              {v.explanation}
            </div>
          )}
          {(v.classifiers.length > 0 ||
            (settings.showTraditional && v.traditional !== v.term) ||
            (v.variants && v.variants.length > 0)) && (
            <div className="info-sub-text">
              {[
                v.classifiers.length > 0 ? `CL: ${v.classifiers.join(", ")}` : "",
                settings.showTraditional && v.traditional !== v.term
                  ? `Trad: ${v.traditional}`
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
          <div className="info-heading">Reading (Pinyin)</div>
          <div className="reading-audio-row">
            <div className="info-main-text" style={{ fontSize: "1.35rem", fontWeight: 600 }}>
              {v.pinyin.join(" · ")}
            </div>
            <AudioButton text={v.term} />
          </div>
        </div>
      )}

      {showExamples && v.examples.length > 0 && (
        <div className="info-block">
          {section === "all" && <div className="info-heading">Examples</div>}
          <div>
            {v.examples.slice(0, section === "all" ? 2 : 3).map((ex, i) => (
              <div className="example-block" key={i}>
                <div className="example-zh-row">
                  <div className="example-zh">{ex.zh}</div>
                  <AudioButton text={ex.zh} title="Listen to example sentence" rate={0.95} />
                </div>
                {settings.showExamplePinyin && (
                  <div className="example-py">{ex.pinyin}</div>
                )}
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
