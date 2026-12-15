import { useMemo, useState } from "react";
import {
  getItemDisplayTerm,
  getItemPrimaryMeaning,
  getItemPrimaryPinyin,
  HSK_LEVELS,
  type CurriculumData,
} from "../lib/curriculum";
import type { SrsRecord, StudyItem } from "../lib/types";
import type { UserDefinitionsMap } from "../lib/userDefinitions";

interface BrowseViewProps {
  mode: "browse" | "picker";
  curriculum: CurriculumData;
  srsMap: Record<string, SrsRecord>;
  userDefinitions: UserDefinitionsMap;
  initialHsk?: string;
  onSelectItem: (item: StudyItem) => void;
  onStartCustomLesson: (items: StudyItem[]) => void;
  onBack?: () => void;
}

const PAGE_SIZE = 80;

export function BrowseView({
  mode,
  curriculum,
  srsMap,
  userDefinitions,
  initialHsk = "all",
  onSelectItem,
  onStartCustomLesson,
  onBack,
}: BrowseViewProps) {
  const isPicker = mode === "picker";
  const [hsk, setHsk] = useState(initialHsk);
  const [kind, setKind] = useState<"all" | "hanzi" | "vocab">("all");
  const [status, setStatus] = useState<"all" | "unlearned" | "learned">("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);

  const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return curriculum.queue.filter((item) => {
      if (hsk !== "all" && item.hskLevel !== hsk) return false;
      if (kind !== "all" && item.kind !== kind) return false;
      const isLearned = (srsMap[item.key]?.stage ?? 0) >= 1;
      if (isPicker && isLearned) return false;
      if (!isPicker) {
        if (status === "unlearned" && isLearned) return false;
        if (status === "learned" && !isLearned) return false;
      }
      if (!q) return true;

      if (getItemDisplayTerm(item).includes(q)) return true;
      if (item.data.traditional.includes(q)) return true;
      if (item.data.pinyin.some((p) => p.toLowerCase().includes(q))) return true;
      if (item.data.pinyinNumbered.some((p) => p.toLowerCase().includes(q))) return true;
      if (getItemPrimaryMeaning(item).toLowerCase().includes(q)) return true;
      if (
        item.kind === "vocab" &&
        item.data.definitions.some((d) => d.toLowerCase().includes(q))
      ) {
        return true;
      }
      const customDefs = userDefinitions[item.key];
      if (customDefs?.some((d) => d.toLowerCase().includes(q))) {
        return true;
      }
      return false;
    });
  }, [curriculum.queue, hsk, kind, status, query, srsMap, userDefinitions, isPicker]);

  const customBatch = useMemo(() => {
    if (!isPicker) return { items: [] as StudyItem[], prereqCount: 0 };
    const result: StudyItem[] = [];
    const added = new Set<string>();

    const addItem = (item: StudyItem) => {
      if (added.has(item.key)) return;
      if ((srsMap[item.key]?.stage ?? 0) >= 1) return;
      added.add(item.key);
      result.push(item);
    };

    for (const key of selectedKeys) {
      const item = curriculum.itemsByKey.get(key);
      if (!item) continue;
      if (item.kind === "vocab") {
        for (const ch of item.data.hanzi) {
          const hzItem = curriculum.itemsByKey.get(`hanzi:${ch}`);
          if (hzItem) addItem(hzItem);
        }
      }
      addItem(item);
    }

    const prereqCount = result.filter((i) => !selectedSet.has(i.key)).length;
    return { items: result, prereqCount };
  }, [isPicker, selectedKeys, selectedSet, curriculum.itemsByKey, srsMap]);

  const toggleSelect = (key: string) => {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const slice = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  return (
    <div style={{ paddingBottom: customBatch.items.length > 0 ? 72 : 0 }}>
      {isPicker && (
        <div className="picker-header">
          <div style={{ display: "flex", alignItems: "baseline", gap: 12 }}>
            <button type="button" className="btn-link" onClick={onBack}>
              ← Dashboard
            </button>
            <strong style={{ fontSize: "1rem" }}>Pick Words to Learn</strong>
          </div>
          <span className="info-sub-text" style={{ fontSize: "0.82rem" }}>
            Tap rows to select · missing hanzi added automatically
          </span>
        </div>
      )}

      <div className="browse-bar">
        <input
          type="search"
          className="input-field grow"
          placeholder="Search hanzi, vocab, pinyin, or English..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(0);
          }}
        />
        <select
          className="input-field"
          value={hsk}
          onChange={(e) => {
            setHsk(e.target.value);
            setPage(0);
          }}
        >
          <option value="all">All HSK</option>
          {HSK_LEVELS.map((l) => (
            <option key={l} value={l}>
              HSK {l}
            </option>
          ))}
        </select>
        <select
          className="input-field"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as "all" | "hanzi" | "vocab");
            setPage(0);
          }}
        >
          <option value="all">All types</option>
          <option value="hanzi">Hanzi</option>
          <option value="vocab">Vocab</option>
        </select>
        {!isPicker && (
          <select
            className="input-field"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as "all" | "unlearned" | "learned");
              setPage(0);
            }}
          >
            <option value="all">All</option>
            <option value="unlearned">Unlearned</option>
            <option value="learned">Learned</option>
          </select>
        )}
      </div>

      <div className="browse-list">
        {slice.map((item) => {
          const learned = (srsMap[item.key]?.stage ?? 0) >= 1;
          const checked = isPicker && selectedSet.has(item.key);
          return (
            <button
              type="button"
              key={item.key}
              className={`${isPicker ? "browse-row-btn" : "browse-row-plain"} ${
                checked ? "selected" : ""
              }`}
              onClick={() => (isPicker ? toggleSelect(item.key) : onSelectItem(item))}
            >
              {isPicker && (
                <span className="browse-check-cell" aria-hidden="true">
                  <input type="checkbox" tabIndex={-1} checked={checked} readOnly />
                </span>
              )}
              <span className="browse-idx">{item.queueIndex + 1}</span>
              <span className={`browse-term ${item.kind}`}>
                {getItemDisplayTerm(item)}
              </span>
              <span className="info-sub-text browse-pinyin">
                {getItemPrimaryPinyin(item)}
              </span>
              <span className="browse-meaning">
                {getItemPrimaryMeaning(item)}
                {userDefinitions[item.key]?.length ? (
                  <span className="browse-user-defs">
                    {" "}
                    · {userDefinitions[item.key].join("; ")}
                  </span>
                ) : null}
              </span>
              <span className="info-sub-text browse-level">
                {!isPicker && learned ? "✓ " : ""}HSK {item.hskLevel}
              </span>
            </button>
          );
        })}

        {slice.length === 0 && (
          <div style={{ padding: 28, textAlign: "center" }} className="info-sub-text">
            No matching items.
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginTop: 16,
            fontSize: "0.84rem",
          }}
        >
          <button
            type="button"
            className="btn btn-sm"
            disabled={safePage === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
          >
            Previous
          </button>
          <span className="info-sub-text">
            {safePage + 1} / {totalPages}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            disabled={safePage >= totalPages - 1}
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
          >
            Next
          </button>
        </div>
      )}

      {isPicker && customBatch.items.length > 0 && (
        <div className="picker-bar">
          <div className="picker-bar-inner">
            <div style={{ fontSize: "0.86rem" }}>
              <strong>{selectedKeys.length} selected</strong>
              {customBatch.prereqCount > 0 && (
                <span className="info-sub-text">
                  {" "}
                  + {customBatch.prereqCount} hanzi first
                </span>
              )}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <button
                type="button"
                className="btn-link"
                onClick={() => setSelectedKeys([])}
              >
                Clear
              </button>
              <button
                type="button"
                className="btn btn-hanzi btn-sm"
                onClick={() => {
                  const batch = customBatch.items;
                  setSelectedKeys([]);
                  onStartCustomLesson(batch);
                }}
              >
                Learn {customBatch.items.length}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
