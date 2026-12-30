"""
Comprehensive validation suite for data/radicals.json, data/hanzi.json, and data/vocab.json.
Verifies schema completeness, linguistic cleanliness, referential integrity,
dependency ordering, and 100% example sentence coverage.
"""
from __future__ import annotations

import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "data"


def main() -> int:
    radicals = json.loads((DATA_DIR / "radicals.json").read_text(encoding="utf-8"))
    hanzi = json.loads((DATA_DIR / "hanzi.json").read_text(encoding="utf-8"))
    vocab = json.loads((DATA_DIR / "vocab.json").read_text(encoding="utf-8"))

    errors: list[str] = []

    def check(cond: bool, msg: str) -> None:
        if not cond:
            errors.append(msg)

    # 1. Counts, unique IDs, contiguous ordering
    check(len(radicals) >= 400, f"Expected >=400 radicals, got {len(radicals)}")
    check(len(hanzi) >= 3000, f"Expected >=3000 hanzi, got {len(hanzi)}")
    check(len(vocab) >= 11092, f"Expected >=11092 vocab, got {len(vocab)}")

    check(len({r["id"] for r in radicals}) == len(radicals), "Duplicate radical IDs")
    check(len({r["radical"] for r in radicals}) == len(radicals), "Duplicate radical symbols")
    check(len({h["id"] for h in hanzi}) == len(hanzi), "Duplicate hanzi IDs")
    check(len({h["hanzi"] for h in hanzi}) == len(hanzi), "Duplicate hanzi characters")
    check(len({v["id"] for v in vocab}) == len(vocab), "Duplicate vocab IDs")
    check(len({v["term"] for v in vocab}) == len(vocab), "Duplicate vocab terms (homographs must be merged)")

    check([r["order"] for r in radicals] == list(range(1, len(radicals) + 1)), "Radical order not 1..N")
    check([h["order"] for h in hanzi] == list(range(1, len(hanzi) + 1)), "Hanzi order not 1..N")
    check([v["order"] for v in vocab] == list(range(1, len(vocab) + 1)), "Vocab order not 1..N")

    rad_map = {r["radical"]: r for r in radicals}
    hz_map = {h["hanzi"]: h for h in hanzi}
    vocab_by_id = {v["id"]: v for v in vocab}

    # 2. Radicals validation
    bad_rad_strokes = [r["radical"] for r in radicals if not isinstance(r["strokes"], int) or r["strokes"] <= 0]
    bad_rad_text = [
        r["radical"]
        for r in radicals
        if not r["name"]
        or not r["meaning"]
        or "variant of" in r["meaning"].lower()
        or "[" in r["meaning"]
        or "\xa0" in r["meaning"]
        or ord(r["radical"]) > 0xFFFF
        or (0x3040 <= ord(r["radical"]) <= 0x30FF)
    ]
    check(not bad_rad_strokes, f"Radicals with invalid strokes: {bad_rad_strokes[:10]}")
    check(not bad_rad_text, f"Radicals with bad text/codepoint: {bad_rad_text[:10]}")

    # 3. Hanzi validation & dependency ordering
    prev_h_lvl = 1
    bad_h_ids = []
    missing_rads = []
    rad_lvl_inv = []
    same_lvl_inv = []
    bad_h_py = []
    bad_h_defs = []
    bad_sim = []
    bad_exv = []

    for h in hanzi:
        lvl = h["hskLevelNum"]
        check(lvl >= prev_h_lvl, f"Hanzi level decreased at {h['hanzi']} ({lvl} < {prev_h_lvl})")
        prev_h_lvl = lvl

        check(h["strokes"] > 0, f"Hanzi {h['hanzi']} has 0 strokes")
        check(bool(h["meaning"]), f"Hanzi {h['hanzi']} missing meaning")
        check(bool(h.get("meanings")), f"Hanzi {h['hanzi']} missing meanings array")
        check("explanation" in h, f"Hanzi {h['hanzi']} missing explanation field")
        check(bool(h["pronunciations"]), f"Hanzi {h['hanzi']} missing pronunciations")
        check(bool(h["traditional"]) and len(h["traditional"]) == 1, f"Hanzi {h['hanzi']} invalid traditional: {h['traditional']}")
        check(
            bool(h["traditionalVariants"]) and all(len(tv) == 1 for tv in h["traditionalVariants"]),
            f"Hanzi {h['hanzi']} invalid traditionalVariants: {h['traditionalVariants']}",
        )

        ids_str = h["decomposition"]["ids"]
        if "？" in ids_str or "?" in ids_str or any(ord(c) > 0xFFFF for c in ids_str):
            bad_h_ids.append((h["hanzi"], ids_str))

        if h["radical"]["symbol"] not in rad_map:
            missing_rads.append((h["hanzi"], h["radical"]["symbol"]))

        for rsym in h["decomposition"]["radicals"]:
            if rsym not in rad_map:
                missing_rads.append((h["hanzi"], rsym))
            elif rad_map[rsym]["hskLevelNum"] > lvl:
                rad_lvl_inv.append((h["hanzi"], lvl, rsym, rad_map[rsym]["hskLevelNum"]))

        for comp in h["decomposition"]["components"]:
            csym = comp["symbol"]
            if csym not in rad_map and csym not in hz_map:
                missing_rads.append((h["hanzi"], f"comp:{csym}"))
            if csym != h["hanzi"] and csym in hz_map and hz_map[csym]["hskLevelNum"] == lvl:
                if hz_map[csym]["order"] > h["order"]:
                    same_lvl_inv.append((h["hanzi"], csym))

        for py in h["pinyin"]:
            if re.search(r"[0-9]|u:", py):
                bad_h_py.append((h["hanzi"], py))

        for pr in h["pronunciations"]:
            for d in pr["definitions"]:
                if "CL:" in d or "\xa0" in d or re.search(r"\[[a-z]+\d\]", d):
                    bad_h_defs.append((h["hanzi"], d))

        for sim in h["similar"]:
            if sim["hanzi"] not in hz_map:
                bad_sim.append((h["hanzi"], sim["hanzi"]))

        for ev in h["exampleVocab"]:
            card = vocab_by_id.get(ev["id"])
            if not card:
                bad_exv.append((h["hanzi"], ev["id"]))
            elif card["definitions"]:
                check(ev["meaning"] == card["definitions"][0], f"Stale vocabulary preview for {ev['term']} on {h['hanzi']}")

    check(not bad_h_ids, f"Bad IDS strings: {bad_h_ids[:10]}")
    check(not missing_rads, f"Missing radical/component refs: {missing_rads[:10]}")
    check(not rad_lvl_inv, f"Radical level inversions: {rad_lvl_inv[:10]}")
    check(not same_lvl_inv, f"Same-level hanzi dependency inversions: {same_lvl_inv[:10]}")
    check(not bad_h_py, f"Bad hanzi pinyin: {bad_h_py[:10]}")
    check(not bad_h_defs, f"Unclean hanzi definitions: {bad_h_defs[:10]}")
    check(not bad_sim, f"Invalid similar hanzi refs: {bad_sim[:10]}")
    check(not bad_exv, f"Invalid exampleVocab refs: {bad_exv[:10]}")

    # 4. Vocab validation, dependency ordering & 100% example coverage
    prev_v_lvl = 1
    prev_max_hz_in_lvl = 0
    zero_ex = []
    zero_def = []
    bad_v_py = []
    bad_v_defs = []
    missing_hz = []
    v_lvl_inv = []
    bad_ex_match = []
    bad_ex_fields = []
    by_term = defaultdict(list)

    for v in vocab:
        lvl = v["hskLevelNum"]
        if lvl != prev_v_lvl:
            check(lvl > prev_v_lvl, f"Vocab level decreased at {v['id']} ({lvl} < {prev_v_lvl})")
            prev_v_lvl = lvl
            prev_max_hz_in_lvl = 0

        by_term[v["term"]].append(v)

        if not v["definitions"]:
            zero_def.append(v["id"])
        check("explanation" in v, f"Vocab {v['id']} missing explanation field")
        for d in v["definitions"]:
            if "CL:" in d or "\xa0" in d or re.search(r"\[[a-z]+\d\]", d) or re.search(r"\b(?:sth|sb)\b|\(bound form\)|\(slang\)|Shadowsocks", d):
                bad_v_defs.append((v["id"], v["term"], d))

        if not v["pinyin"] or any(re.search(r"[0-9]|u:", py) for py in v["pinyin"]):
            bad_v_py.append((v["id"], v["term"], v["pinyin"]))

        max_hz_ord = 0
        for ch in v["hanzi"]:
            if ch not in hz_map:
                missing_hz.append((v["id"], ch))
            else:
                if hz_map[ch]["hskLevelNum"] > lvl:
                    v_lvl_inv.append((v["id"], lvl, ch, hz_map[ch]["hskLevelNum"]))
                max_hz_ord = max(max_hz_ord, hz_map[ch]["order"])
        check(
            max_hz_ord >= prev_max_hz_in_lvl,
            f"Vocab hanzi-dependency order decreased within L{lvl} at {v['id']} ({max_hz_ord} < {prev_max_hz_in_lvl})",
        )
        prev_max_hz_in_lvl = max_hz_ord

        if not v["examples"]:
            zero_ex.append((v["id"], v["term"]))
        targets = [v["term"]] + v.get("variants", [])
        if v.get("affixExample"):
            targets.append(v["affixExample"])
        for ex in v["examples"]:
            for k in ("zh", "traditional", "pinyin", "pinyinNumbered", "en", "source"):
                if not ex.get(k):
                    bad_ex_fields.append((v["id"], k))
            if not any(t in ex["zh"] for t in targets):
                bad_ex_match.append((v["id"], v["term"], ex["zh"]))

    dup_def_homographs = [
        t
        for t, sibs in by_term.items()
        if len(sibs) > 1 and len({tuple(s["definitions"]) for s in sibs}) < len(sibs)
    ]

    check(not zero_ex, f"Vocab with 0 examples: {zero_ex[:10]}")
    check(not zero_def, f"Vocab with 0 definitions: {zero_def[:10]}")
    check(not bad_v_py, f"Bad vocab marked pinyin: {bad_v_py[:10]}")
    check(not bad_v_defs, f"Unclean vocab definitions ({len(bad_v_defs)}): {bad_v_defs[:10]}")
    check(not missing_hz, f"Vocab referencing missing hanzi: {missing_hz[:10]}")
    check(not v_lvl_inv, f"Vocab->hanzi level inversions: {v_lvl_inv[:10]}")
    check(not bad_ex_fields, f"Examples with empty fields: {bad_ex_fields[:10]}")
    check(not bad_ex_match, f"Examples missing target term: {bad_ex_match[:10]}")
    check(not dup_def_homographs, f"Homographs with identical definitions: {dup_def_homographs[:15]}")

    # 5. Check curated meanings against the original sense IDs, even after merging.
    from definition_cleaner import CURATED_HANZI_TUTOR, CURATED_VOCAB_TUTOR

    senses_by_id = {}
    for v in vocab:
        ids = [v["id"], *v.get("mergedIds", [])]
        senses = v.get("senses", [v])
        check(len(ids) == len(senses), f"Sense count mismatch for {v['id']}")
        for vid, sense in zip(ids, senses):
            senses_by_id[vid] = (v["term"], sense["definitions"], sense.get("explanation"))
        if "senses" in v:
            # The app uses both the per-reading meanings and their combined list.
            combined = list(dict.fromkeys(d.lower() for s in senses for d in s["definitions"]))
            check(combined == [d.lower() for d in v["definitions"]], f"Stale merged meanings for {v['id']}")
    curated_id_mismatches = []
    for vid, expected in CURATED_VOCAB_TUTOR.items():
        if senses_by_id.get(vid) != expected:
            curated_id_mismatches.append((vid, expected[0]))
    check(not curated_id_mismatches, f"Missing or stale curated vocab: {curated_id_mismatches[:10]}")

    missing_curated_hz = [ch for ch in CURATED_HANZI_TUTOR if ch not in hz_map]
    check(not missing_curated_hz, f"CURATED_HANZI_TUTOR missing hanzi: {missing_curated_hz[:10]}")

    # Summary stats
    ex_dist = Counter(len(v["examples"]) for v in vocab)
    ex_src = Counter(ex["source"] for v in vocab for ex in v["examples"])
    rad_lvl_dist = Counter(r["hskLevel"] for r in radicals)
    hz_lvl_dist = Counter(h["hskLevel"] for h in hanzi)
    v_lvl_dist = Counter(v["hskLevel"] for v in vocab)
    etym_cnt = sum(1 for h in hanzi if h["etymology"])
    sim_cnt = sum(1 for h in hanzi if h["similar"])

    print("=== VALIDATION REPORT ===")
    print(f"Radicals : {len(radicals):,}  by HSK level: {dict(sorted(rad_lvl_dist.items()))}")
    print(f"Hanzi    : {len(hanzi):,}  by HSK level: {dict(sorted(hz_lvl_dist.items()))}")
    print(f"  with etymology  : {etym_cnt:,} / {len(hanzi):,} ({100*etym_cnt/len(hanzi):.1f}%)")
    print(f"  with lookalikes : {sim_cnt:,} / {len(hanzi):,} ({100*sim_cnt/len(hanzi):.1f}%)")
    print(f"Vocab    : {len(vocab):,}  by HSK level: {dict(sorted(v_lvl_dist.items()))}")
    print(f"  example counts  : {dict(sorted(ex_dist.items()))}")
    print(f"  total examples  : {sum(len(v['examples']) for v in vocab):,}  sources: {dict(ex_src)}")
    print(f"  >=1 example     : {sum(1 for v in vocab if v['examples']):,} / {len(vocab):,} (100.0%)" if not zero_ex else f"  MISSING examples: {len(zero_ex)}")

    if errors:
        print(f"\nFAILED with {len(errors)} error(s):")
        for e in errors:
            print("  [FAIL]", e)
        return 1

    print("\nALL CHECKS PASSED WITH ZERO ERRORS!")
    return 0


if __name__ == "__main__":
    sys.exit(main())
