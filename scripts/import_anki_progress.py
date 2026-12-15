"""
Translate an Anki Chinese HSK .apkg export (with scheduling information) into
a portable SRS progress JSON file (`data/anki_progress.json`) compatible with
the Chinese Vocab Learner app's 9-stage WaniKani-style SRS.

Key rules:
  - Cards suspended due to leech (`queue == -1` and (`leech` tag, relearning `type == 3`,
    or `lapses >= 8`)) are explicitly treated as UNLEARNED and recorded in `excludedLeeches`.
  - Manually suspended mastered cards (`queue == -1`, `type == 2`, low lapses, long interval)
    are treated as Burned (stage 9).
  - Active review cards (`queue == 2`) are mapped from Anki interval (`ivl`) to SRS stages 1-9
    while preserving their real Anki due timestamp (`nextReviewAt`), first-seen timestamp
    (`learnedAt`), and review accuracy counts from `revlog`.
  - Constituent Hanzi of learned vocab cards are also translated into a separate `hanzi` map
    so the app can optionally import vocab+hanzi together or vocab only.

Usage:
  python scripts/import_anki_progress.py path/to/deck.apkg
"""
from __future__ import annotations

import datetime
import json
import re
import sqlite3
import subprocess
import sys
import tempfile
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"

DAY_MS = 24 * 60 * 60 * 1000
HTML_TAG_RE = re.compile(r"<[^>]+>")
CJK_CHAR_RE = re.compile(r"[\u4e00-\u9fff]")

# Tone-mark normalization for robust pinyin matching (handles yí/yì->yī, bú->bù, tone diffs)
TONE_STRIP_TABLE = str.maketrans(
    "āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü",
    "aaaaeeeeiiiioooouuuuvvvvv",
)


def strip_html(text: str) -> str:
    return HTML_TAG_RE.sub("", text or "").replace("&nbsp;", " ").strip()


def norm_py_exact(py: str) -> str:
    return re.sub(r"[\s'’·\-.,()]", "", py).lower()


def norm_py_bare(py: str) -> str:
    return norm_py_exact(py).translate(TONE_STRIP_TABLE)


def extract_keywords(text: str) -> set[str]:
    stop = {
        "to", "a", "an", "the", "of", "in", "on", "at", "for", "with", "by", "or",
        "and", "be", "is", "as", "it", "from", "into", "one", "ones", "mw", "measure",
        "word", "counter", "something", "someone", "kangxi", "radical", "used",
    }
    words = re.findall(r"[a-z]{2,}", text.lower())
    return {w for w in words if w not in stop}


def interval_to_stage(ivl_days: int, card_type: int, is_manual_mastered: bool) -> int:
    """Map an Anki card's scheduling interval (days) to our 9-stage WaniKani SRS."""
    if is_manual_mastered:
        return 9  # Burned
    if card_type in (1, 3) or ivl_days <= 0:
        return 1  # Apprentice 1
    if ivl_days == 1:
        return 3  # Apprentice 3 (1d)
    if ivl_days <= 4:
        return 4  # Apprentice 4 (2d)
    if ivl_days <= 10:
        return 5  # Guru 1 (7d)
    if ivl_days <= 21:
        return 6  # Guru 2 (14d)
    if ivl_days <= 60:
        return 7  # Master (30d)
    if ivl_days <= 365:
        return 8  # Enlightened (120d)
    return 9  # Burned (> 1 year interval)


def open_anki_db(apkg_path: Path, tmp_dir: Path) -> sqlite3.Connection:
    with zipfile.ZipFile(apkg_path) as zf:
        names = set(zf.namelist())
        db_path = tmp_dir / "collection.sqlite"
        if "collection.anki21b" in names:
            zst_path = tmp_dir / "collection.anki21b.zst"
            zst_path.write_bytes(zf.read("collection.anki21b"))
            try:
                import zstandard  # type: ignore

                with open(zst_path, "rb") as fin, open(db_path, "wb") as fout:
                    zstandard.ZstdDecompressor().copy_stream(fin, fout)
            except ImportError:
                subprocess.run(
                    ["zstd", "-d", "-f", str(zst_path), "-o", str(db_path)],
                    check=True,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
        elif "collection.anki21" in names:
            db_path.write_bytes(zf.read("collection.anki21"))
        elif "collection.anki2" in names:
            db_path.write_bytes(zf.read("collection.anki2"))
        else:
            raise ValueError(f"No Anki SQLite database found inside {apkg_path}")

    conn = sqlite3.connect(db_path)
    conn.create_collation(
        "unicase", lambda a, b: (a.lower() > b.lower()) - (a.lower() < b.lower())
    )
    return conn


def match_anki_to_vocab(
    simp: str,
    py_raw: str,
    meaning_raw: str,
    vocab_by_term: dict[str, list[dict[str, Any]]],
) -> list[dict[str, Any]]:
    """
    Match an Anki vocab card to one (or rarely two when Anki merged two homograph
    senses on a single card) HSK 3.0 vocab entries.
    """
    cands = vocab_by_term.get(simp)
    if not cands:
        # Try erhua variant (e.g. 一下 -> 一下儿, 玩 -> 玩儿, 面条 -> 面条儿, 聊天 -> 聊天儿)
        cands = vocab_by_term.get(simp + "儿")
    if not cands and simp.endswith("儿") and len(simp) >= 2:
        cands = vocab_by_term.get(simp[:-1])
    if not cands:
        return []
    if len(cands) == 1:
        return cands

    # Step 1: Match by exact pinyin (handles multi-token Anki pinyin like "ā, á, ǎ, à, a")
    py_parts = [p.strip() for p in re.split(r"[,;/]", py_raw) if p.strip()]
    py_exact_set = {norm_py_exact(p) for p in py_parts}
    py_bare_set = {norm_py_bare(p) for p in py_parts}

    exact_matches = [
        v for v in cands if any(norm_py_exact(p) in py_exact_set for p in v["pinyin"])
    ]
    if exact_matches:
        pool = exact_matches
    else:
        bare_matches = [
            v for v in cands if any(norm_py_bare(p) in py_bare_set for p in v["pinyin"])
        ]
        pool = bare_matches if bare_matches else cands

    if len(pool) == 1:
        return pool

    # Step 2: Disambiguate same-pinyin homographs by meaning keyword overlap + HSK level
    anki_kw = extract_keywords(meaning_raw)
    scored: list[tuple[int, int, dict[str, Any]]] = []
    for v in pool:
        v_text = " ".join(v["definitions"]) + " " + (v.get("explanation") or "")
        v_kw = extract_keywords(v_text)
        def_kw = extract_keywords(" ".join(v["definitions"]))
        # Weight direct definition overlap higher than explanation overlap
        overlap = len(anki_kw & def_kw) * 3 + len(anki_kw & v_kw)
        scored.append((overlap, -v["hskLevelNum"], v))

    scored.sort(key=lambda x: (x[0], x[1]), reverse=True)
    best_overlap, _, best_v = scored[0]

    # Special case: if Anki combined two distinct core HSK 1-3 senses on one card
    # (e.g. 花 "flower; spend money", 站 "stand; station", 分 "divide; minute", 米 "rice; meter"),
    # and the secondary HSK 1-3 entry ALSO has direct definition keyword overlap >= 3, include both!
    selected = [best_v]
    for ov, _, v in scored[1:]:
        if v["hskLevelNum"] <= 3 and ov >= 3 and best_overlap >= 3:
            # Skip affixes (prefix/suffix) unless Anki explicitly mentions prefix/suffix
            if any(p in ("prefix", "suffix") for p in v.get("pos", [])):
                continue
            selected.append(v)

    return selected


def ms_to_day_str(ms: int) -> str:
    return datetime.datetime.fromtimestamp(ms / 1000.0, datetime.timezone.utc).strftime("%Y-%m-%d")


def convert_apkg(apkg_path: Path, out_path: Path) -> dict[str, Any]:
    vocab = json.loads((DATA_DIR / "vocab.json").read_text(encoding="utf-8"))
    hanzi = json.loads((DATA_DIR / "hanzi.json").read_text(encoding="utf-8"))

    vocab_by_term: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for v in vocab:
        vocab_by_term[v["term"]].append(v)
        for var in v.get("variants", []):
            if v not in vocab_by_term[var]:
                vocab_by_term[var].append(v)

    hanzi_set = {h["hanzi"] for h in hanzi}

    with tempfile.TemporaryDirectory() as td:
        conn = open_anki_db(apkg_path, Path(td))
        cur = conn.cursor()

        crt, mod, _, _ = cur.execute("SELECT crt, mod, scm, ver FROM col").fetchone()
        export_ts_ms = int(mod)

        # Resolve deck name for metadata
        deck_names = [
            r[0].replace("\x1f", "::")
            for r in cur.execute("SELECT name FROM decks WHERE id != 1 ORDER BY id").fetchall()
        ]
        source_deck = deck_names[-1] if deck_names else apkg_path.stem

        # Build field name index per notetype
        nt_fields: dict[int, list[str]] = defaultdict(list)
        if cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='fields'").fetchone():
            for ntid, name in cur.execute("SELECT ntid, name FROM fields ORDER BY ntid, ord").fetchall():
                nt_fields[ntid].append(name)

        # Aggregate revlog stats per card id: (first_review_ms, last_review_ms, correct_reviews, failed_reviews)
        revlog_stats: dict[int, tuple[int, int, int, int]] = {}
        for cid, min_id, max_id, ok_cnt, fail_cnt in cur.execute("""
            SELECT cid,
                   MIN(id),
                   MAX(id),
                   SUM(CASE WHEN ease >= 2 THEN 1 ELSE 0 END),
                   SUM(CASE WHEN ease = 1 THEN 1 ELSE 0 END)
            FROM revlog
            GROUP BY cid
        """).fetchall():
            revlog_stats[cid] = (int(min_id), int(max_id), int(ok_cnt or 0), int(fail_cnt or 0))

        # Load all cards joined with notes
        rows = cur.execute("""
            SELECT c.id, c.nid, n.mid, n.tags, n.flds,
                   c.type, c.queue, c.due, c.ivl, c.reps, c.lapses, c.data
            FROM cards c
            JOIN notes n ON c.nid = n.id
        """).fetchall()
        conn.close()

    total_cards = len(rows)
    new_cards = 0
    active_learned_cards = 0
    manual_mastered_cards = 0
    excluded_leeches: list[dict[str, Any]] = []
    unmatched_cards: list[dict[str, Any]] = []

    vocab_records: dict[str, dict[str, Any]] = {}
    # Track per-hanzi evidence from learned cards:
    # single_char_exact[ch] = SrsRecord from a direct 1-char learned card
    # multi_char_refs[ch] = list of (stage, nextReviewAt, correctCount, incorrectCount, learnedAt, term)
    single_char_exact: dict[str, dict[str, Any]] = {}
    multi_char_refs: dict[str, list[dict[str, Any]]] = defaultdict(list)

    for cid, nid, mid, tags, flds_raw, ctype, queue, due, ivl, reps, lapses, data_raw in rows:
        # Unseen / New cards -> stay unlearned
        if ctype == 0 and reps == 0 and queue == 0:
            new_cards += 1
            continue

        flds = flds_raw.split("\x1f")
        fnames = nt_fields.get(mid, [])

        def get_field(name: str, fallback_idx: int) -> str:
            if name in fnames:
                idx = fnames.index(name)
                if idx < len(flds):
                    return strip_html(flds[idx])
            return strip_html(flds[fallback_idx]) if fallback_idx < len(flds) else ""

        simp = get_field("Simplified", 1)
        py1 = get_field("Pinyin.1", 3)
        meaning = get_field("Meaning", 5)

        if not simp:
            continue

        tags_low = (tags or "").lower()
        is_suspended = queue == -1
        is_leech_suspended = is_suspended and (
            "leech" in tags_low or ctype == 3 or lapses >= 8
        )

        # User rule: items suspended due to leech MUST be treated as unlearned
        if is_leech_suspended:
            excluded_leeches.append(
                {
                    "term": simp,
                    "pinyin": py1,
                    "lapses": lapses,
                    "reps": reps,
                    "ivl": ivl,
                    "taggedLeech": "leech" in tags_low,
                }
            )
            continue

        # Any other suspended card with reps == 0 -> unlearned
        if is_suspended and reps == 0:
            new_cards += 1
            continue

        is_manual_mastered = is_suspended and ctype == 2 and reps > 0
        if is_manual_mastered:
            manual_mastered_cards += 1
        else:
            active_learned_cards += 1

        stage = interval_to_stage(ivl, ctype, is_manual_mastered)

        # Parse real Anki FSRS stability & difficulty from card.data JSON if present
        card_data = {}
        try:
            card_data = json.loads(data_raw or "{}")
        except Exception:
            card_data = {}
        fsrs_s = float(card_data["s"]) if isinstance(card_data.get("s"), (int, float)) and card_data["s"] > 0 else max(1.0, float(ivl) * 0.6)
        fsrs_d = float(card_data["d"]) if isinstance(card_data.get("d"), (int, float)) else 5.28
        fsrs_s = round(max(0.2, fsrs_s), 2)
        fsrs_d = round(max(1.0, min(10.0, fsrs_d)), 2)

        # Compute nextReviewAt & exact calendar dueDay preserving actual Anki schedule
        if is_manual_mastered:
            next_review_at: int | None = None
            due_day: str | None = None
        elif ctype == 2:
            # Anki review card `due` is days since `col.crt`
            raw_due_ms = int(crt * 1000 + due * DAY_MS)
            due_day = ms_to_day_str(raw_due_ms)
            next_review_at = None if stage >= 9 else raw_due_ms
        else:
            raw_due_ms = int(due * 1000) if due > 1_000_000_000 else export_ts_ms + DAY_MS
            due_day = ms_to_day_str(raw_due_ms)
            next_review_at = raw_due_ms

        r_first, r_last, r_ok, r_fail = revlog_stats.get(
            cid, (export_ts_ms, export_ts_ms, max(1, reps - lapses), lapses)
        )
        correct_count = max(1, r_ok)
        incorrect_count = max(0, r_fail)
        learned_at = r_first
        last_review_day = ms_to_day_str(r_last)

        # Collect constituent Hanzi evidence from ALL learned Anki cards (including HSK 2.0-only compounds!)
        chars_in_term = [ch for ch in CJK_CHAR_RE.findall(simp) if ch in hanzi_set]
        if len(chars_in_term) == 1 and len(simp) == 1:
            ch = chars_in_term[0]
            cand_hz = {
                "key": f"hanzi:{ch}",
                "stage": stage,
                "nextReviewAt": next_review_at,
                "correctCount": correct_count,
                "incorrectCount": incorrect_count,
                "learnedAt": learned_at,
                "stability": fsrs_s,
                "difficulty": fsrs_d,
                "dueDay": due_day,
                "lastReviewDay": last_review_day,
                "reps": max(1, reps),
                "lapses": lapses,
                "retired": is_manual_mastered,
                "sourceTerm": simp,
                "ankiIvl": ivl,
            }
            prev = single_char_exact.get(ch)
            if prev is None or (cand_hz["stage"], cand_hz["ankiIvl"]) > (prev["stage"], prev["ankiIvl"]):
                single_char_exact[ch] = cand_hz
        else:
            for ch in set(chars_in_term):
                multi_char_refs[ch].append(
                    {
                        "stage": stage,
                        "nextReviewAt": next_review_at,
                        "correctCount": correct_count,
                        "incorrectCount": incorrect_count,
                        "learnedAt": learned_at,
                        "stability": fsrs_s,
                        "difficulty": fsrs_d,
                        "dueDay": due_day,
                        "lastReviewDay": last_review_day,
                        "reps": max(1, reps),
                        "lapses": lapses,
                        "retired": is_manual_mastered,
                        "term": simp,
                        "ankiIvl": ivl,
                    }
                )

        # Match against HSK 3.0 vocab.json
        matched_entries = match_anki_to_vocab(simp, py1, meaning, vocab_by_term)
        if not matched_entries:
            unmatched_cards.append(
                {
                    "term": simp,
                    "pinyin": py1,
                    "meaning": meaning[:80],
                    "ivl": ivl,
                    "reps": reps,
                    "stage": stage,
                }
            )
            continue

        for v in matched_entries:
            vkey = f"vocab:{v['id']}"
            rec = {
                "key": vkey,
                "stage": stage,
                "nextReviewAt": next_review_at,
                "correctCount": correct_count,
                "incorrectCount": incorrect_count,
                "learnedAt": learned_at,
                "stability": fsrs_s,
                "difficulty": fsrs_d,
                "dueDay": due_day,
                "lastReviewDay": last_review_day,
                "reps": max(1, reps),
                "lapses": lapses,
                "retired": is_manual_mastered,
                "sourceTerm": simp,
                "ankiIvl": ivl,
            }
            # If duplicate Anki notes map to the same HSK 3.0 entry, keep the stronger progress
            prev = vocab_records.get(vkey)
            if prev is None or (rec["stage"], rec["ankiIvl"]) > (prev["stage"], prev["ankiIvl"]):
                vocab_records[vkey] = rec

    # Build derived Hanzi records cleanly (never include 1-char leech-suspended items!)
    leech_single_chars = {
        x["term"] for x in excluded_leeches if len(x["term"]) == 1
    }
    hanzi_records: dict[str, dict[str, Any]] = {}
    all_seen_hanzi = sorted(
        (set(single_char_exact.keys()) | set(multi_char_refs.keys())) - leech_single_chars
    )
    for idx, ch in enumerate(all_seen_hanzi):
        if ch in single_char_exact:
            rec = dict(single_char_exact[ch])
            hanzi_records[f"hanzi:{ch}"] = rec
            continue

        refs = multi_char_refs[ch]
        refs.sort(key=lambda r: (r["stage"], r["ankiIvl"]), reverse=True)
        best = refs[0]
        # Conservative cap for characters only seen inside compound words:
        # cap at Master (7) if seen in 1 learned word, Enlightened (8) if reinforced across 2+ learned words.
        max_stage = 8 if len(refs) >= 2 else 7
        derived_stage = min(best["stage"], max_stage)

        # Gently stagger due timestamps so derived Hanzi don't bunch up on one day
        base_due = best["nextReviewAt"]
        if base_due is None:
            # Source compound was Burned/retired; schedule Hanzi check-in 30-60d out
            stagger_days = 30 + (idx % 30)
            derived_due = export_ts_ms + stagger_days * DAY_MS
        else:
            stagger_days = 2 + (idx % 14)
            derived_due = base_due + stagger_days * DAY_MS

        derived_s = round(min(best["stability"], 45.0 if len(refs) >= 2 else 25.0), 2)
        hanzi_records[f"hanzi:{ch}"] = {
            "key": f"hanzi:{ch}",
            "stage": derived_stage,
            "nextReviewAt": derived_due,
            "correctCount": max(1, sum(r["correctCount"] for r in refs) // len(refs)),
            "incorrectCount": min(r["incorrectCount"] for r in refs),
            "learnedAt": min(r["learnedAt"] for r in refs),
            "stability": derived_s,
            "difficulty": best["difficulty"],
            "dueDay": ms_to_day_str(derived_due),
            "lastReviewDay": best["lastReviewDay"],
            "reps": max(1, sum(r["reps"] for r in refs) // len(refs)),
            "lapses": min(r["lapses"] for r in refs),
            "retired": False,
            "derivedFrom": [r["term"] for r in refs[:4]],
        }

    # Summarize stage distributions
    vocab_stage_dist = dict(sorted(Counter(r["stage"] for r in vocab_records.values()).items()))
    hanzi_stage_dist = dict(sorted(Counter(r["stage"] for r in hanzi_records.values()).items()))

    def serialize_record(r: dict[str, Any]) -> dict[str, Any]:
        return {
            "key": r["key"],
            "stage": r["stage"],
            "nextReviewAt": r["nextReviewAt"],
            "correctCount": r["correctCount"],
            "incorrectCount": r["incorrectCount"],
            "learnedAt": r["learnedAt"],
            "stability": r["stability"],
            "difficulty": r["difficulty"],
            "dueDay": r["dueDay"],
            "lastReviewDay": r["lastReviewDay"],
            "reps": r["reps"],
            "lapses": r["lapses"],
            "retired": r["retired"],
        }

    clean_vocab = {k: serialize_record(r) for k, r in sorted(vocab_records.items())}
    clean_hanzi = {k: serialize_record(r) for k, r in sorted(hanzi_records.items())}

    payload = {
        "version": 1,
        "sourceDeck": source_deck,
        "exportedAt": datetime.datetime.fromtimestamp(
            export_ts_ms / 1000.0, datetime.timezone.utc
        ).isoformat(),
        "stats": {
            "ankiTotalCards": total_cards,
            "ankiNewCards": new_cards,
            "ankiActiveLearnedCards": active_learned_cards,
            "ankiManualMasteredCards": manual_mastered_cards,
            "excludedLeechCount": len(excluded_leeches),
            "matchedVocabCount": len(clean_vocab),
            "derivedHanziCount": len(clean_hanzi),
            "unmatchedCardCount": len(unmatched_cards),
            "vocabStageCounts": {str(k): v for k, v in vocab_stage_dist.items()},
            "hanziStageCounts": {str(k): v for k, v in hanzi_stage_dist.items()},
        },
        "vocab": clean_vocab,
        "hanzi": clean_hanzi,
        "excludedLeeches": sorted(excluded_leeches, key=lambda x: x["term"]),
        "unmatched": sorted(unmatched_cards, key=lambda x: x["term"]),
    }

    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return payload


def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: python scripts/import_anki_progress.py <path-to-deck.apkg> [output.json]")
        sys.exit(1)
    apkg_path = Path(sys.argv[1])
    out_path = Path(sys.argv[2]) if len(sys.argv) >= 3 else DATA_DIR / "anki_progress.json"
    payload = convert_apkg(apkg_path, out_path)
    print(f"Wrote {out_path} ({out_path.stat().st_size / 1024:.1f} KB)")
    print(json.dumps(payload["stats"], indent=2))
    print(f"\nExcluded leeches ({len(payload['excludedLeeches'])}):")
    print(" ", ", ".join(x["term"] for x in payload["excludedLeeches"]))
    print(f"\nUnmatched HSK 2.0-only terms ({len(payload['unmatched'])}):")
    print(" ", ", ".join(x["term"] for x in payload["unmatched"]))


if __name__ == "__main__":
    main()
