import { useEffect, useState } from "react";
import {
  getItemDisplayTerm,
  getItemTraditional,
  type CurriculumData,
} from "../lib/curriculum";
import type { StudyItem, UserSettings } from "../lib/types";
import { AudioButton } from "./AudioButton";
import { ItemInfoPanel, type InfoSection } from "./ItemInfoPanel";

interface ItemDetailModalProps {
  item: StudyItem;
  curriculum: CurriculumData;
  settings: UserSettings;
  isLearned: boolean;
  userDefinitions: string[];
  onAddUserDefinition: (itemKey: string, rawInput: string) => void;
  onRemoveUserDefinition: (itemKey: string, definition: string) => void;
  onLearn: () => void;
  onToggleExamplePinyin?: () => void;
  onInspectChar: (hanziChar: string) => void;
  onClose: () => void;
}

export function ItemDetailModal({
  item,
  curriculum,
  settings,
  isLearned,
  userDefinitions,
  onAddUserDefinition,
  onRemoveUserDefinition,
  onLearn,
  onToggleExamplePinyin,
  onInspectChar,
  onClose,
}: ItemDetailModalProps) {
  const tabs: { id: InfoSection; label: string }[] =
    item.kind === "hanzi"
      ? [
          { id: "meaning", label: "Meaning" },
          { id: "components", label: "Components" },
          ...(item.data.exampleVocab.length > 0
            ? [{ id: "vocab" as InfoSection, label: `Vocab (${item.data.exampleVocab.length})` }]
            : []),
          ...(item.data.similar.length > 0
            ? [{ id: "similar" as InfoSection, label: `Similar (${item.data.similar.length})` }]
            : []),
        ]
      : [
          { id: "meaning", label: "Meaning" },
          { id: "examples", label: `Examples (${item.data.examples.length})` },
          ...(item.data.hanzi.length > 0
            ? [{ id: "hanzi" as InfoSection, label: "Hanzi" }]
            : []),
        ];

  const [activeTab, setActiveTab] = useState<InfoSection>("meaning");

  useEffect(() => {
    setActiveTab("meaning");
  }, [item.key]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const headerPinyin = item.data.pinyin.join(" · ");
  const tradDisplay = getItemTraditional(item);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
            <span className={`modal-term-tile ${item.kind}`}>
              {getItemDisplayTerm(item)}
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontWeight: "var(--fw-ui-strong)", fontSize: "1rem" }}>
                  {headerPinyin}
                </span>
                <AudioButton text={getItemDisplayTerm(item)} />
              </div>
              <div className="info-sub-text" style={{ fontSize: "0.78rem" }}>
                {item.kind === "hanzi" ? "Hanzi" : "Vocab"} · HSK {item.hskLevel}
                {settings.showTraditional &&
                  tradDisplay !== getItemDisplayTerm(item) &&
                  ` · ${tradDisplay}`}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
            {!isLearned && (
              <button type="button" className="btn btn-hanzi btn-sm" onClick={onLearn}>
                Learn
              </button>
            )}
            <button type="button" className="btn-link" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        <div className="modal-tabs">
          {tabs.map((t) => (
            <button
              type="button"
              key={t.id}
              className={`tab-btn ${activeTab === t.id ? "active" : ""}`}
              onClick={() => setActiveTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="modal-body">
          <ItemInfoPanel
            item={item}
            curriculum={curriculum}
            settings={settings}
            section={activeTab}
            compact
            userDefinitions={userDefinitions}
            onAddUserDefinition={onAddUserDefinition}
            onRemoveUserDefinition={onRemoveUserDefinition}
            onToggleExamplePinyin={onToggleExamplePinyin}
            onInspectChar={onInspectChar}
          />
        </div>
      </div>
    </div>
  );
}
