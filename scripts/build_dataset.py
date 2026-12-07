"""
Build progressive, dependency-ordered Chinese learning datasets for HSK 3.0 (Levels 1-9):
  - data/radicals.json  (Radicals & recurring visual components)
  - data/hanzi.json     (3,000 official HSK 3.0 characters with decompositions, etymology & lookalikes)
  - data/vocab.json     (11,092 official HSK 3.0 vocabulary entries with graded example sentences)

Prerequisites:
  Run scripts/fetch_sources.py first to populate .cache/.
"""
from __future__ import annotations

import bz2
import csv
import gzip
import heapq
import json
import re
import unicodedata
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

import jieba
from opencc import OpenCC
from pypinyin import Style, pinyin as pypinyin_fn

from definition_cleaner import clean_hanzi_meaning, clean_vocab_definitions
from radical_data import (
    COMPONENT_OVERRIDES,
    CURATED_BMP_DECOMP,
    CURATED_SIMILAR_GROUPS,
    KANGXI_214,
    RADICAL_NORMALIZE,
)

jieba.setLogLevel(60)

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache"
DATA_DIR = ROOT / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

T2S = OpenCC("t2s")
S2TW = OpenCC("s2t")

IDC_NAMES = {
    "⿰": "left-right",
    "⿱": "top-bottom",
    "⿲": "left-middle-right",
    "⿳": "top-middle-bottom",
    "⿴": "full-enclosure",
    "⿵": "surround-from-above",
    "⿶": "surround-from-below",
    "⿷": "surround-from-left",
    "⿸": "upper-left-surround",
    "⿹": "upper-right-surround",
    "⿺": "lower-left-surround",
    "⿻": "overlaid",
}
IDC_SET = set(IDC_NAMES.keys())
CIRCLED_SET = set("①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳")
CJK_CHAR_RE = re.compile(r"[\u4e00-\u9fff]")

# ---------------------------------------------------------------------------
# Pinyin utilities
# ---------------------------------------------------------------------------
TONE_MARKS = {
    "a": "āáǎàa",
    "e": "ēéěèe",
    "i": "īíǐìi",
    "o": "ōóǒòo",
    "u": "ūúǔùu",
    "ü": "ǖǘǚǜü",
    "A": "ĀÁǍÀA",
    "E": "ĒÉĚÈE",
    "I": "ĪÍǏÌI",
    "O": "ŌÓǑÒO",
    "U": "ŪÚǓÙU",
    "Ü": "ǕǗǙǛÜ",
}

MARK_TO_PLAIN_TONE: dict[str, tuple[str, int]] = {}
for base_v, forms in TONE_MARKS.items():
    for idx, ch in enumerate(forms[:4], start=1):
        MARK_TO_PLAIN_TONE[ch] = (base_v, idx)


def numbered_syllable_to_marked(syl: str) -> str:
    """Convert a single numbered pinyin syllable like 'nu:3' or 'lv4' or 'zhong1' -> 'nǚ', 'lǜ', 'zhōng'."""
    s = syl.replace("u:", "ü").replace("U:", "Ü").replace("v", "ü").replace("V", "Ü")
    # Handle attached erhua suffix like 'jin4r5' or 'dian3r5'
    erhua = False
    if s.lower().endswith("r5") and len(s) > 2 and s[-3].isdigit():
        s = s[:-2]
        erhua = True
    m = re.match(r"^([A-Za-züÜ]+)([1-5])$", s)
    if not m:
        return s + ("r" if erhua else "")
    body, tone_str = m.groups()
    tone = int(tone_str)
    if tone == 5:
        return body + ("r" if erhua else "")

    # Official Hanyu Pinyin tone mark placement
    low = body.lower()
    target_idx = -1
    if "a" in low:
        target_idx = low.index("a")
    elif "e" in low:
        target_idx = low.index("e")
    elif "ou" in low:
        target_idx = low.index("o")
    else:
        for i in range(len(low) - 1, -1, -1):
            if low[i] in ("i", "o", "u", "ü"):
                target_idx = i
                break
    if target_idx == -1:
        return body + ("r" if erhua else "")
    ch = body[target_idx]
    marked = TONE_MARKS.get(ch, ch * 5)[tone - 1]
    return body[:target_idx] + marked + body[target_idx + 1 :] + ("r" if erhua else "")


def normalize_numbered_pinyin(py_num: str) -> str:
    """Normalize CC-CEDICT numbered pinyin (u: -> v, clean spaces)."""
    s = py_num.replace("u:", "v").replace("U:", "V").replace("ü", "v").replace("Ü", "V")
    return " ".join(s.split())


def numbered_to_marked(py_num: str) -> str:
    """Convert numbered pinyin string like 'ni3 hao3' -> 'nǐ hǎo'."""
    if not py_num:
        return ""
    tokens = py_num.split()
    out = []
    for tok in tokens:
        # Handle erhua like 'dian3r5' or standalone 'r5'
        if tok.lower() == "r5" and out:
            out[-1] = out[-1] + "r"
            continue
        out.append(numbered_syllable_to_marked(tok))
    return " ".join(out)


def marked_to_numbered_token(tok: str) -> str:
    """Convert a single tone-marked syllable to numbered form (fallback when CEDICT lacks syllables)."""
    tone = 5
    chars = []
    for ch in tok:
        if ch in MARK_TO_PLAIN_TONE:
            plain, t = MARK_TO_PLAIN_TONE[ch]
            tone = t
            chars.append("v" if plain == "ü" else ("V" if plain == "Ü" else plain))
        elif ch == "ü":
            chars.append("v")
        elif ch == "Ü":
            chars.append("V")
        else:
            chars.append(ch)
    res = "".join(chars)
    if re.search(r"[A-Za-z]", res):
        return f"{res}{tone}"
    return res


def norm_py_key(py: str) -> str:
    """Aggressive normalization for comparing two pinyin strings."""
    return re.sub(r"[\s'’\-·…()（）]", "", py.lower()).replace("u:", "ü").replace("v", "ü")


def level_str_to_num(lvl: str) -> int:
    s = str(lvl).strip()
    if s in ("7-9", "7", "8", "9"):
        return 7
    return int(s)


def level_num_to_str(num: int) -> str:
    return "7-9" if num >= 7 else str(num)


# ---------------------------------------------------------------------------
# Loaders for raw upstream sources
# ---------------------------------------------------------------------------
def load_cedict():
    """Load CC-CEDICT indexed by exact key, lowercase key, and simplified headword."""
    exact: dict[str, tuple[str, str, str, list[str]]] = {}
    exact_ci: dict[str, tuple[str, str, str, list[str]]] = {}
    by_simp: dict[str, list[tuple[str, str, str, list[str]]]] = defaultdict(list)
    by_trad: dict[str, list[tuple[str, str, str, list[str]]]] = defaultdict(list)
    pat = re.compile(r"^(\S+)\s+(\S+)\s+\[([^\]]+)\]\s+/(.+)/\s*$")
    with gzip.open(CACHE / "cedict.txt.gz", "rt", encoding="utf-8") as f:
        for line in f:
            if line.startswith("#") or not line.strip():
                continue
            m = pat.match(line)
            if not m:
                continue
            trad, simp, py, defs_str = m.groups()
            defs = [d.strip() for d in defs_str.split("/") if d.strip()]
            rec = (trad, simp, py, defs)
            key = f"{trad}|{simp}[{py}]"
            exact[key] = rec
            exact_ci[key.lower()] = rec
            by_simp[simp].append(rec)
            by_trad[trad].append(rec)
    return exact, exact_ci, by_simp, by_trad


def clean_cedict_defs(
    defs: list[str],
    cedict_exact: dict,
    cedict_by_simp: dict,
    depth: int = 0,
    visited: set[tuple[str, str, str]] | None = None,
) -> tuple[list[str], list[str]]:
    """
    Clean CC-CEDICT definitions:
    - Extract CL:... and inline (CL:...) classifiers into a dedicated simplified list.
    - Resolve pure 'variant of ...' / 'erhua variant of ...' / 'see ...' redirects cleanly
      (tracking visited entries and preferring matching Traditional forms to avoid self-loops).
    - Clean inline 'Trad|Simp[py]' and '[py]' notation to readable 'Simp (pinyin)' / '(pinyin)'.
    """
    if visited is None:
        visited = set()

    classifiers: list[str] = []
    cleaned: list[str] = []
    variant_refs: list[tuple[str | None, str, str]] = []
    see_refs: list[tuple[str | None, str, str]] = []

    cl_re = re.compile(r"^CL:(.+)$")
    inline_cl_re = re.compile(r"\s*\(CL:([^)]+)\)")
    var_re = re.compile(
        r"^(?:(?:old|archaic|ancient|Japanese|Taiwan|erhua|colloquial)\s+)?(?:(?:variant|form|abbr\.)\s+(?:of|for)|also written|same as)\s+([^\[\s,;]+)(?:\[([^\]]+)\])?",
        re.IGNORECASE,
    )
    see_re = re.compile(r"^see\s+(?:also\s+)?([^\[\s,;]+)(?:\[([^\]]+)\])?", re.IGNORECASE)
    note_re = re.compile(r"^\(?Note:", re.IGNORECASE)
    inline_ref_re = re.compile(r"([\u4e00-\u9fff]+)\|([\u4e00-\u9fff]+)\[([^\]]+)\]")
    inline_single_re = re.compile(r"([\u4e00-\u9fff]+)\[([^\]]+)\]")
    inline_py_only_re = re.compile(r"\[([A-Za-z0-9:\s]+)\]")

    def norm_ref_py(py_str: str) -> str:
        return re.sub(r"\s*:\s*", ":", py_str).strip().lower()

    def extract_cls(cl_body: str) -> None:
        for item in cl_body.split(","):
            item = item.strip()
            no_py = re.sub(r"\[[^\]]*\]", "", item).strip()
            cl_simp = no_py.split("|")[1].strip() if "|" in no_py else no_py
            cl_simp = re.sub(r"\([^)]*\)", "", cl_simp).strip()
            if cl_simp and cl_simp not in classifiers:
                classifiers.append(cl_simp)

    def prettify_inline(text: str) -> str:
        text = text.replace("\xa0", " ")
        # Normalize occasional CC-CEDICT typos like "[nu : 3 hai2]"
        text = re.sub(r"\[([^\]]*)\]", lambda m: "[" + re.sub(r"\s*:\s*", ":", m.group(1)) + "]", text)
        # Extract any inline parenthetical (CL:...) first
        for m_icl in inline_cl_re.finditer(text):
            extract_cls(m_icl.group(1))
        text = inline_cl_re.sub("", text)
        text = inline_ref_re.sub(lambda m: f"{m.group(2)} ({numbered_to_marked(m.group(3))})", text)
        text = inline_single_re.sub(lambda m: f"{m.group(1)} ({numbered_to_marked(m.group(2))})", text)
        text = inline_py_only_re.sub(lambda m: numbered_to_marked(m.group(1)), text)
        return " ".join(text.split()).strip()

    for d in defs:
        d = d.replace("\xa0", " ").strip()
        m_cl = cl_re.match(d)
        if m_cl:
            extract_cls(m_cl.group(1))
            continue

        if note_re.match(d):
            continue

        m_var = var_re.match(d)
        if m_var:
            ref_tok = m_var.group(1).strip()
            ref_py = norm_ref_py(m_var.group(2) or "")
            if "|" in ref_tok:
                ref_trad, ref_simp = ref_tok.split("|", 1)
            else:
                ref_trad, ref_simp = None, ref_tok
            variant_refs.append((ref_trad, ref_simp, ref_py))
            continue

        m_see = see_re.match(d)
        if m_see:
            ref_tok = m_see.group(1).strip()
            ref_py = norm_ref_py(m_see.group(2) or "")
            if "|" in ref_tok:
                ref_trad, ref_simp = ref_tok.split("|", 1)
            else:
                ref_trad, ref_simp = None, ref_tok
            see_refs.append((ref_trad, ref_simp, ref_py))
            continue

        p = prettify_inline(d)
        if p:
            cleaned.append(p)

    # If no real definitions survived, resolve variant / erhua / see redirects cleanly!
    def _resolve_refs(refs: list[tuple[str | None, str, str]]) -> None:
        for ref_trad, ref_simp, ref_py in refs:
            cands = list(cedict_by_simp.get(ref_simp, []))
            if not cands:
                continue
            # Prefer exact Traditional match (e.g. 夥伴 over 伙伴, 記錄 over 紀錄) first!
            if ref_trad:
                cands.sort(key=lambda r: (0 if r[0] == ref_trad else 1))
            for trad, simp, py, rdefs in cands:
                rec_key = (trad, simp, py)
                if rec_key in visited:
                    continue
                if ref_py and norm_ref_py(py) != ref_py:
                    continue
                sub_defs, sub_cls = clean_cedict_defs(
                    rdefs, cedict_exact, cedict_by_simp, depth + 1, visited | {rec_key}
                )
                for sd in sub_defs:
                    if sd not in cleaned:
                        cleaned.append(sd)
                for sc in sub_cls:
                    if sc not in classifiers:
                        classifiers.append(sc)
                if cleaned:
                    return
            # Retry without strict pinyin tone match if tone differed (e.g. neutral tone / erhua)
            if not cleaned and ref_py:
                ref_bare = re.sub(r"[\s1-5]", "", ref_py)
                for trad, simp, py, rdefs in cands:
                    rec_key = (trad, simp, py)
                    if rec_key in visited:
                        continue
                    if re.sub(r"[\s1-5]", "", norm_ref_py(py)) != ref_bare:
                        continue
                    sub_defs, sub_cls = clean_cedict_defs(
                        rdefs, cedict_exact, cedict_by_simp, depth + 1, visited | {rec_key}
                    )
                    for sd in sub_defs:
                        if sd not in cleaned:
                            cleaned.append(sd)
                    for sc in sub_cls:
                        if sc not in classifiers:
                            classifiers.append(sc)
                    if cleaned:
                        return

    if not cleaned and depth < 3:
        if variant_refs:
            _resolve_refs(variant_refs)
        if not cleaned and see_refs:
            _resolve_refs(see_refs)

    # Final fallback: keep prettified raw non-CL defs (only at top level so recursion knows it failed)
    if not cleaned and depth == 0:
        for d in defs:
            if not d.startswith("CL:") and not note_re.match(d):
                p = prettify_inline(d)
                if p:
                    cleaned.append(p)

    dedup_defs = list(dict.fromkeys(cleaned))
    return dedup_defs, classifiers


def load_unihan():
    """Load official Unicode Unihan radical/strokes, readings, definitions, and traditional variants."""
    rs: dict[str, tuple[int, int]] = {}
    strokes: dict[str, int] = {}
    trad_variants: dict[str, list[str]] = defaultdict(list)
    unihan_def: dict[str, str] = {}
    unihan_mandarin: dict[str, list[str]] = {}

    with zipfile.ZipFile(CACHE / "Unihan.zip") as zf:
        for fname in ("Unihan_IRGSources.txt", "Unihan_RadicalStrokeCounts.txt"):
            for raw in zf.open(fname):
                s = raw.decode("utf-8").strip()
                if not s.startswith("U+"):
                    continue
                parts = s.split("\t")
                if len(parts) < 3:
                    continue
                ch = chr(int(parts[0][2:], 16))
                field, val = parts[1], parts[2]
                if field == "kRSUnicode" and ch not in rs:
                    first = val.split()[0]
                    m = re.match(r"^(\d+)'?\.(-?\d+)$", first)
                    if m:
                        rs[ch] = (int(m.group(1)), int(m.group(2)))
                elif field == "kTotalStrokes" and ch not in strokes:
                    first = val.split()[0]
                    if first.isdigit():
                        strokes[ch] = int(first)

        for raw in zf.open("Unihan_Variants.txt"):
            s = raw.decode("utf-8").strip()
            if not s.startswith("U+"):
                continue
            parts = s.split("\t")
            if len(parts) >= 3 and parts[1] == "kTraditionalVariant":
                ch = chr(int(parts[0][2:], 16))
                for tok in parts[2].split():
                    m = re.match(r"^U\+([0-9A-Fa-f]+)", tok)
                    if m:
                        v = chr(int(m.group(1), 16))
                        if v not in trad_variants[ch]:
                            trad_variants[ch].append(v)

        for raw in zf.open("Unihan_Readings.txt"):
            s = raw.decode("utf-8").strip()
            if not s.startswith("U+"):
                continue
            parts = s.split("\t")
            if len(parts) < 3:
                continue
            ch = chr(int(parts[0][2:], 16))
            if parts[1] == "kDefinition":
                unihan_def[ch] = parts[2]
            elif parts[1] == "kMandarin":
                unihan_mandarin[ch] = parts[2].split()

    return rs, strokes, trad_variants, unihan_def, unihan_mandarin


def load_mmh():
    mmh: dict[str, dict[str, Any]] = {}
    with open(CACHE / "makemeahanzi_dictionary.txt", encoding="utf-8") as f:
        for line in f:
            if line.strip():
                d = json.loads(line)
                mmh[d["character"]] = d
    return mmh


def load_cjkvi_ids():
    ids_map: dict[str, str] = {}
    with open(CACHE / "cjkvi_ids.txt", encoding="utf-8") as f:
        for line in f:
            if line.startswith("#") or not line.strip():
                continue
            parts = line.rstrip("\n").split("\t")
            if len(parts) < 3:
                continue
            ch = parts[1]
            decs = parts[2:]
            chosen = None
            for d in decs:
                if "[G" in d or "G]" in d:
                    chosen = re.sub(r"\[[^\]]*\]", "", d).strip()
                    break
            if not chosen:
                chosen = re.sub(r"\[[^\]]*\]", "", decs[0]).strip()
            ids_map[ch] = chosen
    return ids_map


# ---------------------------------------------------------------------------
# Decomposition helpers
# ---------------------------------------------------------------------------
def norm_sym(s: str) -> str:
    return RADICAL_NORMALIZE.get(s, s)


def is_clean_bmp_sym(ch: str) -> bool:
    cp = ord(ch)
    if ch in ("？", "?") or ch in CIRCLED_SET or ch in IDC_SET:
        return False
    if 0x31C0 <= cp <= 0x31EF:  # CJK Strokes block
        return False
    if 0x3040 <= cp <= 0x30FF:  # Hiragana/Katakana
        return False
    if cp > 0xFFFF:  # Non-BMP
        return False
    return True


def normalize_ids_string(seq: str) -> str:
    return "".join(norm_sym(ch) if ch not in IDC_SET else ch for ch in seq if not ch.isspace())


def parse_clean_ids(seq: str | None) -> tuple[str, list[str]] | None:
    if not seq:
        return None
    norm_seq = normalize_ids_string(seq)
    syms = [ch for ch in norm_seq if ch not in IDC_SET]
    if not syms or not all(is_clean_bmp_sym(s) for s in syms):
        return None
    return norm_seq, syms


def build_atomic_stop_set(mmh: dict, hsk_chars: list[str]) -> set[str]:
    kangxi_syms = set()
    for num, (canon, main, *_rest) in KANGXI_214.items():
        kangxi_syms.add(canon)
        kangxi_syms.add(main)
        for v in _rest[5]:
            kangxi_syms.add(norm_sym(v))
    mmh_rads = {norm_sym(mmh[ch]["radical"]) for ch in hsk_chars if ch in mmh}
    extra_atomic = {
        "一", "二", "三", "十", "七", "九", "八", "人", "入", "儿", "几", "了", "丁",
        "乃", "乜", "刁", "厂", "卜", "又", "力", "刀", "大", "小", "土", "士", "口",
        "囗", "工", "干", "山", "川", "巾", "广", "子", "女", "寸", "尸", "己", "已",
        "巳", "弓", "心", "戈", "户", "手", "支", "文", "斤", "方", "无", "木", "欠",
        "止", "火", "爪", "王", "玉", "白", "目", "石", "禾", "立", "竹", "米", "羊",
        "耳", "肉", "自", "舌", "舟", "虫", "衣", "见", "角", "言", "贝", "走", "足",
        "身", "车", "辛", "辰", "酉", "里", "金", "长", "门", "雨", "青", "非", "面",
        "革", "音", "页", "风", "飞", "食", "首", "香", "马", "骨", "高", "鬼", "鱼",
        "鸟", "鹿", "麦", "麻", "黄", "黑", "齐", "齿", "龙", "龟", "卤", "业", "东",
        "书", "买", "乐", "乡", "专", "发", "丰", "中", "井", "世", "且", "巴", "也",
        "民", "甲", "申", "由", "电", "央", "史", "出", "年", "永", "久", "之", "乎",
        "及", "以", "五", "水", "日", "月", "牛", "片", "牙", "瓜", "瓦", "斗", "氏",
        "母", "臣", "肃", "兆", "凸", "凹", "丐", "巨", "与", "承", "而", "千", "矛",
        "鼠", "鼎", "鼓", "鼻", "失", "矢", "生", "用", "田", "皮", "示", "禸", "穴",
        "缶", "网", "羽", "老", "耒", "聿", "至", "臼", "舛", "色", "虍", "血", "行",
        "西", "谷", "豆", "豕", "豸", "赤", "隹", "殳", "皿", "艮", "疋", "攴", "毋",
        "歹", "比", "毛", "气", "父", "爻", "爿", "釆", "隶", "阜", "邑", "辵", "艸",
        "糸", "疒", "癶", "甘", "玄", "犬", "彳", "彡", "彐", "弋", "廾", "廴", "幺",
        "尢", "宀", "夕", "夂", "夊", "厶", "卩", "匚", "匸", "匕", "勹", "凵", "冫",
        "冖", "冂", "亠", "亅", "乙", "丿", "丶", "丨", "乚", "乛", "乂", "丷", "〢",
    }
    return kangxi_syms | mmh_rads | set(COMPONENT_OVERRIDES.keys()) | extra_atomic


def build_datasets():
    print("Loading upstream authoritative sources...")
    cedict_exact, cedict_exact_ci, cedict_by_simp, _ = load_cedict()
    unihan_rs, unihan_strokes, unihan_trad, unihan_def, unihan_mandarin = load_unihan()
    mmh = load_mmh()
    ids_map = load_cjkvi_ids()

    with open(CACHE / "complete-hsk.json", encoding="utf-8") as f:
        complete_hsk_raw = json.load(f)
    complete_hsk: dict[str, dict] = {}
    for item in complete_hsk_raw:
        complete_hsk[item["simplified"]] = item

    with open(CACHE / "hsk30-chars.csv", encoding="utf-8") as f:
        char_rows = list(csv.DictReader(f))
    with open(CACHE / "hsk30.csv", encoding="utf-8") as f:
        vocab_rows = list(csv.DictReader(f))

    # Merge supplemental distinct HSK 2.0 vocab & constituent Hanzi (from Anki deck)
    supplement_path = ROOT / "scripts" / "hsk2_supplement.json"
    supplement_fallback_meaning: dict[str, str] = {}
    supplement_anki_example: dict[str, dict[str, str]] = {}
    if supplement_path.exists():
        supp = json.loads(supplement_path.read_text(encoding="utf-8"))
        existing_hz = {r["Hanzi"] for r in char_rows}
        for sh in supp.get("extraHanzi", []):
            ch = sh["hanzi"]
            if ch not in existing_hz:
                existing_hz.add(ch)
                trad_ch = S2TW.convert(ch)
                if len(trad_ch) != 1:
                    trad_ch = ch
                char_rows.append(
                    {
                        "Hanzi": ch,
                        "Traditional": trad_ch,
                        "Level": sh["level"],
                        "WritingLevel": "",
                        "Freq": "0",
                    }
                )
        for sv in supp.get("extraVocab", []):
            vocab_rows.append(
                {
                    "ID": sv["id"],
                    "Simplified": sv["term"],
                    "Traditional": sv["traditional"],
                    "Pinyin": sv["pinyin"],
                    "POS": sv.get("pos", ""),
                    "Level": sv["level"],
                    "CEDICT": "",
                }
            )
            if sv.get("fallbackMeaning"):
                supplement_fallback_meaning[sv["id"]] = sv["fallbackMeaning"]
            if sv.get("ankiExample"):
                supplement_anki_example[sv["id"]] = sv["ankiExample"]

    hsk_chars = [r["Hanzi"] for r in char_rows]
    hsk_char_set = set(hsk_chars)
    hsk_char_meta = {r["Hanzi"]: r for r in char_rows}
    hsk_char_level = {r["Hanzi"]: level_str_to_num(r["Level"]) for r in char_rows}

    atomic_stop = build_atomic_stop_set(mmh, hsk_chars)

    # -----------------------------------------------------------------------
    # Helper: clean decomposition for any char
    # -----------------------------------------------------------------------
    def get_direct_decomp(ch: str) -> tuple[str, list[str]]:
        if ch in CURATED_BMP_DECOMP:
            res = parse_clean_ids(CURATED_BMP_DECOMP[ch])
            if res:
                return res
        if ch in mmh:
            res = parse_clean_ids(mmh[ch].get("decomposition"))
            if res and not (len(res[1]) == 1 and res[1][0] == ch):
                return res
        if ch in ids_map:
            res = parse_clean_ids(ids_map[ch])
            if res and not (len(res[1]) == 1 and res[1][0] == ch):
                return res
        return ch, [ch]

    def get_atomic_radicals(ch: str, depth: int = 0, seen: frozenset[str] = frozenset()) -> list[str]:
        if ch in seen or depth > 8:
            return [norm_sym(ch)]
        if depth > 0 and ch in atomic_stop:
            return [norm_sym(ch)]
        _, syms = get_direct_decomp(ch)
        if len(syms) == 1 and syms[0] == ch:
            return [norm_sym(ch)]
        out: list[str] = []
        for s in syms:
            ns = norm_sym(s)
            if ns in atomic_stop:
                out.append(ns)
            else:
                out.extend(get_atomic_radicals(ns, depth + 1, seen | {ch}))
        return out

    # Precompute decompositions for all 3,000 HSK characters
    char_decomp: dict[str, dict[str, Any]] = {}
    radical_users: dict[str, list[str]] = defaultdict(list)

    for ch in hsk_chars:
        ids_str, direct_syms = get_direct_decomp(ch)
        is_atomic = len(direct_syms) == 1 and direct_syms[0] == ch
        structure = "atomic" if is_atomic else IDC_NAMES.get(ids_str[0], "compound")
        atomic_list = list(dict.fromkeys(get_atomic_radicals(ch)))
        # Primary Kangxi radical info
        kx_num = unihan_rs[ch][0] if ch in unihan_rs else None
        mmh_rad_sym = norm_sym(mmh[ch]["radical"]) if ch in mmh else None
        if kx_num and kx_num in KANGXI_214:
            kx_canon, kx_main, kx_name, *_ = KANGXI_214[kx_num]
            prim_sym = mmh_rad_sym if mmh_rad_sym else kx_main
        else:
            kx_canon = mmh_rad_sym or ch
            kx_name = ""
            prim_sym = mmh_rad_sym or ch

        char_decomp[ch] = {
            "ids": ids_str,
            "structure": structure,
            "direct": list(dict.fromkeys(direct_syms)),
            "atomic": atomic_list,
            "primary_radical_sym": prim_sym,
            "kangxi_num": kx_num,
            "kangxi_canon": kx_canon,
            "kangxi_name": kx_name,
        }

        # Track usage in radicals.json
        used_rads = set(atomic_list) | {prim_sym}
        for ds in direct_syms:
            if ds not in hsk_char_set:
                used_rads.add(ds)
        for rad in used_rads:
            radical_users[rad].append(ch)

    # -----------------------------------------------------------------------
    # 1. Build data/radicals.json
    # -----------------------------------------------------------------------
    print("Building radicals.json...")
    # Map Kangxi canonical/main glyphs to their Kangxi entry
    kangxi_lookup: dict[str, int] = {}
    for num, (canon, main, *_rest) in KANGXI_214.items():
        kangxi_lookup[canon] = num
        kangxi_lookup[main] = num

    def lookup_radical_info(sym: str) -> dict[str, Any]:
        # Priority 1: Explicit COMPONENT_OVERRIDES (positional variants & curated primitives)
        if sym in COMPONENT_OVERRIDES:
            name, meaning, py, py_num, strokes, cat, kx_num, canon, hint = COMPONENT_OVERRIDES[sym]
            variants = []
            if kx_num and kx_num in KANGXI_214:
                kx_canon, kx_main, _, _, _, _, _, kx_vars, _ = KANGXI_214[kx_num]
                all_v = [kx_canon, kx_main] + list(kx_vars)
                if sym == "阝":
                    all_v = ["阜", "邑"]
                variants = [v for v in dict.fromkeys(all_v) if v != sym]
            return {
                "name": name,
                "meaning": meaning,
                "pinyin": py,
                "pinyinNumbered": py_num,
                "strokes": strokes,
                "category": cat,
                "kangxiNumber": kx_num,
                "canonicalRadical": canon or sym,
                "variants": variants,
                "mnemonicHint": hint,
            }

        # Priority 2: Official Kangxi 214 entry
        if sym in kangxi_lookup:
            kx_num = kangxi_lookup[sym]
            canon, main, name, meaning, py, py_num, strokes, kx_vars, hint = KANGXI_214[kx_num]
            all_v = [canon, main] + list(kx_vars)
            variants = [v for v in dict.fromkeys(all_v) if v != sym]
            return {
                "name": name,
                "meaning": meaning,
                "pinyin": py,
                "pinyinNumbered": py_num,
                "strokes": unihan_strokes.get(sym, strokes),
                "category": "kangxi",
                "kangxiNumber": kx_num,
                "canonicalRadical": canon,
                "variants": variants,
                "mnemonicHint": hint,
            }

        # Priority 3: Regular CJK component from Make Me a Hanzi / CC-CEDICT / Unihan
        strokes = unihan_strokes.get(sym, 0)
        py_marked = ""
        py_num = ""
        meaning = ""
        if sym in mmh:
            if mmh[sym].get("pinyin"):
                py_marked = mmh[sym]["pinyin"][0]
            if mmh[sym].get("definition"):
                meaning = mmh[sym]["definition"].replace("\xa0", " ").strip()
        if sym in cedict_by_simp:
            # Prefer non-surname entry
            entries = cedict_by_simp[sym]
            best = next((e for e in entries if not e[2][0].isupper()), entries[0])
            c_defs, _ = clean_cedict_defs(best[3], cedict_exact, cedict_by_simp)
            if not py_num:
                py_num = normalize_numbered_pinyin(best[2])
            if not py_marked:
                py_marked = numbered_to_marked(py_num)
            if not meaning and c_defs:
                meaning = "; ".join(c_defs[:3])
        if not meaning and sym in unihan_def:
            meaning = unihan_def[sym]
        if py_marked and not py_num:
            py_num = marked_to_numbered_token(py_marked)
        if not py_marked and sym in unihan_mandarin:
            py_marked = unihan_mandarin[sym][0]
            py_num = marked_to_numbered_token(py_marked)

        # Derive short name from meaning
        short_name = meaning.split(";")[0].split(",")[0].strip() if meaning else sym
        if len(short_name) > 36:
            short_name = short_name[:36].rsplit(" ", 1)[0]

        kx_num = unihan_rs[sym][0] if sym in unihan_rs else None
        return {
            "name": short_name,
            "meaning": meaning or short_name,
            "pinyin": py_marked,
            "pinyinNumbered": py_num,
            "strokes": strokes,
            "category": "component",
            "kangxiNumber": None,
            "canonicalRadical": sym,
            "variants": [],
            "mnemonicHint": "",
        }

    radicals_list: list[dict[str, Any]] = []
    for sym, users in radical_users.items():
        if not is_clean_bmp_sym(sym):
            continue
        info = lookup_radical_info(sym)
        min_lvl = min(hsk_char_level[u] for u in users)
        users_sorted = sorted(users, key=lambda u: (hsk_char_level[u], -int(hsk_char_meta[u]["Freq"] or 0), u))
        radicals_list.append(
            {
                "radical": sym,
                "name": info["name"],
                "meaning": info["meaning"],
                "pinyin": info["pinyin"],
                "pinyinNumbered": info["pinyinNumbered"],
                "strokes": info["strokes"],
                "category": info["category"],
                "kangxiNumber": info["kangxiNumber"],
                "canonicalRadical": info["canonicalRadical"],
                "variants": info["variants"],
                "hskLevel": level_num_to_str(min_lvl),
                "hskLevelNum": min_lvl,
                "usedInCount": len(users),
                "exampleHanzi": users_sorted[:8],
                "mnemonicHint": info["mnemonicHint"],
            }
        )

    # Sort radicals progressively: earliest HSK level, then most frequent/useful, then simpler strokes
    radicals_list.sort(
        key=lambda r: (
            r["hskLevelNum"],
            -r["usedInCount"],
            r["strokes"] if r["strokes"] > 0 else 99,
            r["kangxiNumber"] if r["kangxiNumber"] is not None else 999,
            r["radical"],
        )
    )
    radical_order_map: dict[str, int] = {}
    radical_info_map: dict[str, dict[str, Any]] = {}
    for idx, r in enumerate(radicals_list, start=1):
        r["id"] = f"rad-{idx:03d}"
        r["order"] = idx
        radical_order_map[r["radical"]] = idx
        radical_info_map[r["radical"]] = r

    # Reorder keys nicely
    radicals_final = [
        {
            "id": r["id"],
            "order": r["order"],
            "radical": r["radical"],
            "name": r["name"],
            "meaning": r["meaning"],
            "pinyin": r["pinyin"],
            "pinyinNumbered": r["pinyinNumbered"],
            "strokes": r["strokes"],
            "category": r["category"],
            "kangxiNumber": r["kangxiNumber"],
            "canonicalRadical": r["canonicalRadical"],
            "variants": r["variants"],
            "hskLevel": r["hskLevel"],
            "hskLevelNum": r["hskLevelNum"],
            "usedInCount": r["usedInCount"],
            "exampleHanzi": r["exampleHanzi"],
            "mnemonicHint": r["mnemonicHint"],
        }
        for r in radicals_list
    ]
    radical_set = set(radical_info_map.keys())
    print(f"  Built {len(radicals_final)} radicals/components.")

    # -----------------------------------------------------------------------
    # 2. Build data/hanzi.json (3,000 official HSK 3.0 characters)
    # -----------------------------------------------------------------------
    print("Building hanzi.json...")

    # Pre-index single-char vocab readings from hsk30.csv to rank primary readings accurately
    hsk_single_char_py: dict[str, list[str]] = defaultdict(list)
    for vr in vocab_rows:
        s0 = re.sub(r"\d+$", "", vr["Simplified"].split("|")[0].split("（")[0].replace("…", "")).strip()
        if len(s0) == 1 and s0 in hsk_char_set:
            p0 = vr["Pinyin"].split("|")[0].split("(")[0].replace("…", "").strip()
            if p0 and p0 not in hsk_single_char_py[s0]:
                hsk_single_char_py[s0].append(p0)

    def get_hanzi_pronunciations(ch: str) -> tuple[list[dict[str, Any]], str, list[str]]:
        """Collect all accurate Mandarin readings & cleaned definitions for a single hanzi."""
        entries = cedict_by_simp.get(ch, [])
        # Group by normalized numbered pinyin (merging identical lowercase readings, preserving surname info only if needed)
        by_py: dict[str, dict[str, Any]] = {}
        trad_set: list[str] = []

        # Start with hsk30-chars official Traditional (splitting slash-separated 1-to-many forms like '發/髮')
        off_trad_raw = hsk_char_meta[ch]["Traditional"].strip()
        for part in off_trad_raw.split("/"):
            part = part.strip()
            if part and part not in trad_set:
                trad_set.append(part)

        # Collect non-surname, non-pure-variant entries first
        var_only_re = re.compile(
            r"^(?:(?:old|archaic|ancient|Japanese|Taiwan|erhua|colloquial)\s+)?(?:variant|abbr\.|also written|same as)\s+(?:of|for)\s+",
            re.IGNORECASE,
        )
        non_var = [e for e in entries if not all(var_only_re.match(d) for d in e[3])]
        base_entries = non_var if non_var else entries
        non_surname = [e for e in base_entries if not (e[2][0].isupper() and all("surname " in d.lower() for d in e[3]))]
        ordered_entries = non_surname if non_surname else base_entries

        for trad, simp, py_raw, raw_defs in ordered_entries:
            if trad and trad not in trad_set:
                trad_set.append(trad)
            c_defs, _ = clean_cedict_defs(raw_defs, cedict_exact, cedict_by_simp)
            # Skip pure archaic/surname noise if we already have real readings, unless it's a pure surname char
            if non_surname and all(d.lower().startswith("surname ") for d in c_defs):
                continue
            py_num = normalize_numbered_pinyin(py_raw.lower())
            py_marked = numbered_to_marked(py_num)
            if py_num not in by_py:
                by_py[py_num] = {"pinyin": py_marked, "numbered": py_num, "definitions": []}
            for d in c_defs:
                if d not in by_py[py_num]["definitions"]:
                    by_py[py_num]["definitions"].append(d)

        # Fallback if all entries got filtered (e.g. pure surname characters like 冯, 赵, 郭)
        if not by_py and entries:
            for trad, simp, py_raw, raw_defs in entries:
                c_defs, _ = clean_cedict_defs(raw_defs, cedict_exact, cedict_by_simp)
                py_num = normalize_numbered_pinyin(py_raw.lower())
                py_marked = numbered_to_marked(py_num)
                if py_num not in by_py:
                    by_py[py_num] = {"pinyin": py_marked, "numbered": py_num, "definitions": []}
                for d in c_defs:
                    if d not in by_py[py_num]["definitions"]:
                        by_py[py_num]["definitions"].append(d)

        # Only add Unihan kTraditionalVariant if no CEDICT modern traditional already differed, or if truly standard
        for tv in unihan_trad.get(ch, []):
            if tv not in trad_set and tv in cedict_by_simp or (tv not in trad_set and any(e[0] == tv for e in ordered_entries)):
                trad_set.append(tv)

        # Rank readings: HSK single-char reading > MMH primary reading > Unihan kMandarin > rest
        mmh_pys = [norm_py_key(p) for p in mmh.get(ch, {}).get("pinyin", [])]
        hsk_pys = [norm_py_key(p) for p in hsk_single_char_py.get(ch, [])]
        uni_pys = [norm_py_key(p) for p in unihan_mandarin.get(ch, [])]

        def py_rank(item: dict[str, Any]) -> tuple[int, int, str]:
            k = norm_py_key(item["pinyin"])
            if k in hsk_pys:
                return (0, hsk_pys.index(k), k)
            if k in mmh_pys:
                return (1, mmh_pys.index(k), k)
            if k in uni_pys:
                return (2, uni_pys.index(k), k)
            # Penalize neutral tone 5 slightly compared to full tone unless in HSK
            is_neutral = 1 if item["numbered"].endswith("5") else 0
            return (3 + is_neutral, -len(item["definitions"]), k)

        prons = sorted(by_py.values(), key=py_rank)
        # Keep definitions concise (up to 6 per reading)
        for p in prons:
            p["definitions"] = p["definitions"][:6]

        # Build concise summary meaning
        mmh_def = (mmh.get(ch, {}).get("definition") or "").replace("\xa0", " ").strip()
        if mmh_def:
            summary = mmh_def
        elif prons and prons[0]["definitions"]:
            summary = "; ".join(prons[0]["definitions"][:3])
        else:
            summary = unihan_def.get(ch, "").replace("\xa0", " ").strip()

        return prons, summary, trad_set

    # Topological sort within each HSK level!
    # Edge A -> B inside the same HSK level if A is a direct or atomic component of B (and A != B)
    hanzi_by_level: dict[int, list[str]] = defaultdict(list)
    for ch in hsk_chars:
        hanzi_by_level[hsk_char_level[ch]].append(ch)

    ordered_hanzi_chars: list[str] = []
    for lvl in sorted(hanzi_by_level.keys()):
        lvl_chars = hanzi_by_level[lvl]
        lvl_set = set(lvl_chars)
        adj: dict[str, list[str]] = defaultdict(list)
        indeg: dict[str, int] = {ch: 0 for ch in lvl_chars}

        for ch in lvl_chars:
            deps = (set(char_decomp[ch]["direct"]) | set(char_decomp[ch]["atomic"])) & lvl_set
            deps.discard(ch)
            for dep in deps:
                adj[dep].append(ch)
                indeg[ch] += 1

        def prio(ch: str) -> tuple[int, int, int, str]:
            is_rad = 0 if (ch in radical_set or char_decomp[ch]["structure"] == "atomic") else 1
            st = unihan_strokes.get(ch, 20)
            freq = int(hsk_char_meta[ch]["Freq"] or 0)
            return (is_rad, st, -freq, ch)

        heap = [(*prio(ch), ch) for ch in lvl_chars if indeg[ch] == 0]
        heapq.heapify(heap)
        lvl_ordered: list[str] = []
        visited: set[str] = set()

        while len(lvl_ordered) < len(lvl_chars):
            if not heap:
                # Cycle safeguard (rare IDS cycle): pick lowest priority remaining node
                rem = [ch for ch in lvl_chars if ch not in visited]
                rem.sort(key=prio)
                pick = rem[0]
                heapq.heappush(heap, (*prio(pick), pick))
            *_, cur = heapq.heappop(heap)
            if cur in visited:
                continue
            visited.add(cur)
            lvl_ordered.append(cur)
            for nxt in adj[cur]:
                indeg[nxt] -= 1
                if indeg[nxt] == 0 and nxt not in visited:
                    heapq.heappush(heap, (*prio(nxt), nxt))

        ordered_hanzi_chars.extend(lvl_ordered)

    hanzi_order_map = {ch: idx for idx, ch in enumerate(ordered_hanzi_chars, start=1)}

    # Precompute pronunciations & meanings for all 3,000 hanzi (needed for component annotations & similar chars)
    hanzi_prons_map: dict[str, list[dict[str, Any]]] = {}
    hanzi_meaning_map: dict[str, str] = {}
    hanzi_meanings_list_map: dict[str, list[str]] = {}
    hanzi_explanation_map: dict[str, str | None] = {}
    hanzi_trad_map: dict[str, tuple[str, list[str]]] = {}
    for ch in ordered_hanzi_chars:
        raw_prons, raw_summary, trads = get_hanzi_pronunciations(ch)
        clean_summary, clean_meanings, clean_expl, clean_prons = clean_hanzi_meaning(
            ch, raw_summary, raw_prons
        )
        hanzi_prons_map[ch] = clean_prons
        hanzi_meaning_map[ch] = clean_summary
        hanzi_meanings_list_map[ch] = clean_meanings
        hanzi_explanation_map[ch] = clean_expl
        primary_trad = trads[0] if trads else ch
        hanzi_trad_map[ch] = (primary_trad, trads if trads else [primary_trad])

    # Precompute visually similar / easily confused hanzi!
    # Combine curated learner trap groups + algorithmic shared-component structural similarity
    curated_sim: dict[str, list[str]] = defaultdict(list)
    for grp in CURATED_SIMILAR_GROUPS:
        valid = [ch for ch in grp if ch in hsk_char_set]
        for ch in valid:
            for other in valid:
                if other != ch and other not in curated_sim[ch]:
                    curated_sim[ch].append(other)

    # Index characters by direct components for fast algorithmic lookalike search
    comp_to_chars: dict[str, list[str]] = defaultdict(list)
    for ch in ordered_hanzi_chars:
        for comp in char_decomp[ch]["direct"]:
            if comp != ch:
                comp_to_chars[comp].append(ch)

    def find_similar_hanzi(ch: str, limit: int = 6) -> list[dict[str, Any]]:
        ch_direct = set(char_decomp[ch]["direct"])
        ch_atomic = set(char_decomp[ch]["atomic"])
        ch_strokes = unihan_strokes.get(ch, 0)
        ch_struct = char_decomp[ch]["structure"]
        ch_rad = char_decomp[ch]["primary_radical_sym"]
        ch_phon = (mmh.get(ch, {}).get("etymology") or {}).get("phonetic")

        scores: dict[str, float] = {}

        # 1. Curated trap groups get top priority!
        for idx_c, other in enumerate(curated_sim.get(ch, [])):
            # Higher score for closer neighbors in the group & lower HSK level
            scores[other] = 100.0 - idx_c * 0.5 - hsk_char_level[other] * 0.5

        # 2. Algorithmic component-sharing candidates (same phonetic / shared major component)
        candidates: set[str] = set()
        for comp in ch_direct:
            if comp != ch and len(comp_to_chars[comp]) <= 180:
                candidates.update(comp_to_chars[comp])
        candidates.discard(ch)

        for other in candidates:
            o_direct = set(char_decomp[other]["direct"])
            shared_d = ch_direct & o_direct
            if not shared_d:
                continue
            # Prefer sharing a NON-radical phonetic/body component (like 青 in 请/清/晴/情/睛)
            # over merely sharing a very common left radical (like 氵 or 扌)!
            non_rad_shared = [s for s in shared_d if s != ch_rad and s != char_decomp[other]["primary_radical_sym"]]
            sc = 0.0
            if non_rad_shared:
                sc += 35.0 * len(non_rad_shared)
                # Huge bonus if both share the exact same phonetic component!
                o_phon = (mmh.get(other, {}).get("etymology") or {}).get("phonetic")
                if ch_phon and o_phon and ch_phon == o_phon:
                    sc += 20.0
            else:
                # Only share a radical; require sharing >=2 atomic components or very close stroke count
                shared_a = ch_atomic & set(char_decomp[other]["atomic"])
                if len(shared_a) >= 2:
                    sc += 12.0 * len(shared_a)
                else:
                    continue
            if char_decomp[other]["structure"] == ch_struct:
                sc += 8.0
            stroke_diff = abs(ch_strokes - unihan_strokes.get(other, 0))
            if stroke_diff <= 2:
                sc += (3 - stroke_diff) * 3.0
            # Slight preference for earlier/more useful HSK levels
            sc -= hsk_char_level[other] * 0.8
            scores[other] = max(scores.get(other, 0.0), sc)

        ranked = sorted(scores.items(), key=lambda kv: (-kv[1], hanzi_order_map[kv[0]]))[:limit]
        result = []
        for other, _ in ranked:
            o_direct = set(char_decomp[other]["direct"])
            if other in ch_direct:
                shared = [other]
                diff_this = [s for s in char_decomp[ch]["direct"] if s != other]
                diff_other = []
            elif ch in o_direct:
                shared = [ch]
                diff_this = []
                diff_other = [s for s in char_decomp[other]["direct"] if s != ch]
            else:
                shared = sorted(ch_direct & o_direct)
                diff_this = [s for s in char_decomp[ch]["direct"] if s not in o_direct]
                diff_other = [s for s in char_decomp[other]["direct"] if s not in ch_direct]
            result.append(
                {
                    "hanzi": other,
                    "pinyin": hanzi_prons_map[other][0]["pinyin"] if hanzi_prons_map[other] else "",
                    "meaning": hanzi_meaning_map[other].split(";")[0].strip(),
                    "sharedComponents": shared,
                    "differentiator": {
                        "thisHas": diff_this,
                        "otherHas": diff_other,
                    },
                }
            )
        return result

    def describe_component(sym: str, ch_etym: dict | None) -> dict[str, Any]:
        role = "component"
        if ch_etym:
            sem = norm_sym(ch_etym.get("semantic") or "")
            phon = norm_sym(ch_etym.get("phonetic") or "")
            if sym == sem and sym == phon:
                role = "semantic-phonetic"
            elif sym == sem:
                role = "semantic"
            elif sym == phon:
                role = "phonetic"
        if sym in radical_info_map:
            rinfo = radical_info_map[sym]
            meaning = rinfo["name"]
            py = rinfo["pinyin"]
        elif sym in hanzi_meaning_map:
            meaning = hanzi_meaning_map[sym].split(";")[0].strip()
            py = hanzi_prons_map[sym][0]["pinyin"] if hanzi_prons_map[sym] else ""
        else:
            meaning = sym
            py = ""
        return {
            "symbol": sym,
            "meaning": meaning,
            "pinyin": py,
            "role": role,
            "inRadicals": sym in radical_set,
            "inHanzi": sym in hsk_char_set,
        }

    # Assemble hanzi records (exampleVocab will be backfilled after vocab.json is built!)
    hanzi_records: dict[str, dict[str, Any]] = {}
    for ch in ordered_hanzi_chars:
        row = hsk_char_meta[ch]
        dec = char_decomp[ch]
        prons = hanzi_prons_map[ch]
        prim_trad, trad_vars = hanzi_trad_map[ch]
        etym_raw = mmh.get(ch, {}).get("etymology")
        etym = None
        if etym_raw:
            etym = {
                "type": etym_raw.get("type", ""),
                "semantic": norm_sym(etym_raw["semantic"]) if etym_raw.get("semantic") else None,
                "phonetic": norm_sym(etym_raw["phonetic"]) if etym_raw.get("phonetic") else None,
                "hint": (etym_raw.get("hint") or "").replace("\xa0", " ").strip(),
            }

        kx_num = dec["kangxi_num"]
        rad_sym = dec["primary_radical_sym"]
        rad_name = (
            radical_info_map[rad_sym]["name"]
            if rad_sym in radical_info_map
            else (dec["kangxi_name"] or rad_sym)
        )

        # Ensure every atomic radical is guaranteed to exist in radicals.json
        atomic_rads = [s for s in dec["atomic"] if s in radical_set]
        if not atomic_rads and rad_sym in radical_set:
            atomic_rads = [rad_sym]

        writing_lvl = row["WritingLevel"].strip() or None
        hanzi_records[ch] = {
            "id": f"hz-{hanzi_order_map[ch]:04d}",
            "order": hanzi_order_map[ch],
            "hanzi": ch,
            "traditional": prim_trad,
            "traditionalVariants": trad_vars,
            "hskLevel": row["Level"].strip(),
            "hskLevelNum": hsk_char_level[ch],
            "writingLevel": writing_lvl,
            "strokes": unihan_strokes.get(ch, 0),
            "frequency": int(row["Freq"]) if row["Freq"].isdigit() else 0,
            "pinyin": [p["pinyin"] for p in prons],
            "pinyinNumbered": [p["numbered"] for p in prons],
            "meaning": hanzi_meaning_map[ch],
            "meanings": hanzi_meanings_list_map[ch],
            "explanation": hanzi_explanation_map[ch],
            "pronunciations": prons,
            "radical": {
                "symbol": rad_sym,
                "canonical": dec["kangxi_canon"],
                "kangxiNumber": kx_num,
                "name": rad_name,
            },
            "decomposition": {
                "ids": dec["ids"],
                "structure": dec["structure"],
                "components": [describe_component(s, etym) for s in dec["direct"]],
                "radicals": atomic_rads,
            },
            "etymology": etym,
            "similar": find_similar_hanzi(ch, limit=6),
            "exampleVocab": [],
        }

    print(f"  Built {len(hanzi_records)} hanzi entries.")

    # -----------------------------------------------------------------------
    # 3. Load sentence corpora (no7z + Tatoeba)
    # -----------------------------------------------------------------------
    print("Loading and indexing example sentence corpora...")
    with open(CACHE / "no7z_hsk_sentences/dist/sentences.json", encoding="utf-8") as f:
        no7z_sentences = json.load(f)

    # Index no7z by (word, norm_py), (word, trad_present), word, and raw text
    no7z_by_word_py: dict[tuple[str, str], list[int]] = defaultdict(list)
    no7z_by_word: dict[str, list[int]] = defaultdict(list)
    for idx, s in enumerate(no7z_sentences):
        seen_wp = set()
        seen_w = set()
        for tok in s.get("tokens", []):
            w = tok.get("word", "")
            p = norm_py_key(tok.get("pinyin", ""))
            if not w:
                continue
            if (w, p) not in seen_wp:
                no7z_by_word_py[(w, p)].append(idx)
                seen_wp.add((w, p))
            if w not in seen_w:
                no7z_by_word[w].append(idx)
                seen_w.add(w)

    # Load Tatoeba cmn-eng pairs
    tat_cmn: dict[str, str] = {}
    with bz2.open(CACHE / "tatoeba_cmn_sentences.tsv.bz2", "rt", encoding="utf-8") as f:
        for line in f:
            parts = line.rstrip("\n").split("\t")
            if len(parts) >= 3:
                tat_cmn[parts[0]] = parts[2]
    tat_eng: dict[str, str] = {}
    with bz2.open(CACHE / "tatoeba_eng_sentences.tsv.bz2", "rt", encoding="utf-8") as f:
        for line in f:
            parts = line.rstrip("\n").split("\t")
            if len(parts) >= 3:
                tat_eng[parts[0]] = parts[2]

    tat_pairs: list[tuple[str, str, str]] = []  # (simp, trad, en)
    seen_tat_zh: set[str] = set()
    with bz2.open(CACHE / "tatoeba_links.bz2", "rt", encoding="utf-8") as f:
        for line in f:
            parts = line.rstrip("\n").split("\t")
            if len(parts) < 2:
                continue
            a, b = parts[0], parts[1]
            if a in tat_cmn and b in tat_eng:
                zh_raw, en = tat_cmn[a], tat_eng[b]
            elif b in tat_cmn and a in tat_eng:
                zh_raw, en = tat_cmn[b], tat_eng[a]
            else:
                continue
            zh_s = T2S.convert(zh_raw).strip()
            en = en.strip()
            # Filter noisy Tatoeba entries (too short, too long, URLs, pure ASCII, awkward symbols)
            if not (5 <= len(zh_s) <= 36) or not (8 <= len(en) <= 180):
                continue
            if "http" in en or "www." in en or "Tom" in en and len(zh_s) < 7:
                continue
            if zh_s in seen_tat_zh:
                continue
            if len(CJK_CHAR_RE.findall(zh_s)) < 4:
                continue
            seen_tat_zh.add(zh_s)
            # Use original if it already differs from simplified (likely native Traditional), else convert s2t
            zh_t = zh_raw.strip() if zh_raw.strip() != zh_s else S2TW.convert(zh_s)
            tat_pairs.append((zh_s, zh_t, en))

    # Pre-clean all HSK 3.0 vocab entries & register multi-char words in jieba
    def parse_vocab_row(r: dict[str, str]) -> dict[str, Any]:
        raw_s = r["Simplified"].strip()
        raw_t = r["Traditional"].strip()
        raw_p = r["Pinyin"].strip()
        pos_raw = r["POS"].strip()

        s_parts = [x.strip() for x in raw_s.split("|")]
        t_parts = [x.strip() for x in raw_t.split("|")]
        p_parts = [x.strip() for x in raw_p.split("|")]

        s0 = s_parts[0]
        t0 = t_parts[0]
        p0 = p_parts[0]
        variants: list[str] = []
        variant_pys: list[str] = []
        affix_example = None

        if len(s_parts) > 1:
            for sp, pp in zip(s_parts[1:], p_parts[1:] if len(p_parts) == len(s_parts) else [""] * (len(s_parts) - 1)):
                if sp and sp != s0:
                    variants.append(sp)
                    if pp:
                        variant_pys.append(pp)

        m = re.match(r"^(.+?)（(.+?)）(.*)$", s0)
        if m:
            pre, inside, post = m.groups()
            mt = re.match(r"^(.+?)（(.+?)）(.*)$", t0)
            if post:
                # Optional infix: 有（一）些 -> primary 有些, variant 有一些
                s0 = pre + post
                variants.append(pre + inside + post)
                if mt:
                    t0 = mt.group(1) + mt.group(3)
                p_clean = re.sub(r"\([^)]*\)", "", p0).strip()
                p_full = p0.replace("(", "").replace(")", "").strip()
                p0 = p_clean
                if p_full != p_clean:
                    variant_pys.append(p_full)
            elif pos_raw in ("Prefix", "Suffix"):
                # Affix with syllabus example: 第（第二） -> term 第, affixExample 第二
                s0 = pre
                affix_example = inside
                if mt:
                    t0 = mt.group(1)
                p0 = re.sub(r"\s*\([^)]*\)", "", p0).strip()
            else:
                # Optional suffix: 茅台（酒） -> term 茅台, variant 茅台酒
                s0 = pre
                variants.append(pre + inside)
                if mt:
                    t0 = mt.group(1)
                p_clean = re.sub(r"\([^)]*\)", "", p0).strip()
                p_full = p0.replace("(", "").replace(")", "").strip()
                p0 = p_clean
                if p_full != p_clean:
                    variant_pys.append(p_full)

        s0 = re.sub(r"\d+$", "", s0.replace("…", "")).strip()
        t0 = re.sub(r"\d+$", "", t0.replace("…", "")).strip()
        p0 = p0.replace("…", "").strip()

        display = raw_s if (raw_s != s0 and not re.search(r"\d$", raw_s)) else None
        return {
            "id": r["ID"].strip(),
            "raw_s": raw_s,
            "term": s0,
            "traditional": t0,
            "display": display,
            "variants": list(dict.fromkeys(variants)),
            "variant_pys": list(dict.fromkeys(variant_pys)),
            "affix_example": affix_example,
            "pinyin_raw": p0,
            "pos_raw": pos_raw,
            "level": r["Level"].strip(),
            "level_num": level_str_to_num(r["Level"]),
            "cedict_key": r["CEDICT"].strip(),
        }

    parsed_vocab = [parse_vocab_row(r) for r in vocab_rows]

    # Add all multi-char HSK words to jieba so word segmentation respects HSK boundaries
    for pv in parsed_vocab:
        for w in [pv["term"]] + pv["variants"] + ([pv["affix_example"]] if pv["affix_example"] else []):
            if len(w) >= 2:
                jieba.add_word(w, freq=50000)

    print(f"  Indexing {len(tat_pairs):,} Tatoeba sentences with jieba...")
    tat_by_word: dict[str, list[int]] = defaultdict(list)
    for idx, (zh_s, _, _) in enumerate(tat_pairs):
        for w in set(jieba.cut(zh_s)):
            tat_by_word[w].append(idx)

    # Identify homograph terms (appearing >1 time in HSK 3.0) so we enforce strict sense/pinyin/traditional matching!
    term_counts = Counter(pv["term"] for pv in parsed_vocab)
    homograph_terms = {t for t, cnt in term_counts.items() if cnt > 1}

    # -----------------------------------------------------------------------
    # Helper: POS normalization & sense-matched definitions for each vocab entry
    # -----------------------------------------------------------------------
    POS_MAP = {
        "N": "noun",
        "V": "verb",
        "Adj": "adjective",
        "Adv": "adverb",
        "Pron": "pronoun",
        "Pr": "pronoun",
        "Prep": "preposition",
        "Conj": "conjunction",
        "M": "measure word",
        "Num": "numeral",
        "Aux": "auxiliary",
        "Part": "particle",
        "Int": "interjection",
        "Onom": "onomatopoeia",
        "Prefix": "prefix",
        "Suffix": "suffix",
        "Idiom": "idiom",
        "Phrase": "phrase",
        "Name": "proper noun",
    }

    def parse_pos(pos_raw: str) -> list[str]:
        if not pos_raw:
            return []
        tags = []
        for tok in re.split(r"[/,;\s]+", pos_raw):
            tok = tok.strip()
            if not tok:
                continue
            mapped = POS_MAP.get(tok, tok.lower())
            if mapped not in tags:
                tags.append(mapped)
        return tags

    # Specific sense overrides for the few disambiguated HSK homographs where CC-CEDICT lumps both senses together
    CURATED_VOCAB_DEFS: dict[str, list[str]] = {
        "L2-0062": ["to weigh (on a scale)"],  # 称1 (HSK 2)
        "L5-0101": ["to call", "to name", "to address as", "to state", "to praise"],  # 称2 (HSK 5)
        "L2-0377": ["face", "side", "surface", "aspect", "classifier for flat objects (mirrors, flags, drums)"],  # 面1
        "L2-0378": ["flour", "noodles", "dough", "powder"],  # 面2 (麵)
        "L2-0722": ["at this time", "at this moment", "now"],  # 这时候|这时
        "L1-0006": ["white", "snowy", "pure", "bright", "blank"],  # 白 Adj (HSK 1)
        "L3-0009": ["in vain", "for nothing", "free of charge", "without result"],  # 白 Adv (HSK 3)
        "L1-0022": ["classifier for books, periodicals, files, etc.", "notebook", "edition"],  # 本 M (HSK 1)
        "L6-0030": ["this", "current", "one's own", "originally", "fundamentally"],  # 本 Pron/Adv (HSK 6)
        "L1-0025": ["do not", "don't", "must not"],  # 别 Adv (HSK 1)
        "L4-0046": ["to leave", "to depart", "to separate", "to pin / fasten", "to distinguish"],  # 别 V (HSK 4)
        "L1-0053": ["time (occurrence)", "classifier for enumerated events"],  # 次 M (HSK 1)
        "L4-0124": ["second", "next in sequence", "inferior", "substandard"],  # 次 Adj (HSK 4)
        "L1-0056": ["to hit", "to strike", "to beat", "to play (ball)", "to make (a phone call)", "to type"],  # 打 dǎ V
        "L4-0134": ["dozen (12 items)"],  # 打 dá M
        "L5-0153": ["from", "since (preposition)"],  # 打 dǎ Prep
        "L1-0066": ["structural particle linking an adverbial modifier to a verb (-ly)"],  # 地 de Aux
        "L1-0069": ["earth", "ground", "floor", "field", "place", "land"],  # 地 dì N
        "L1-0068": ["to wait", "to await"],  # 等 V (HSK 1)
        "L2-0120": ["et cetera", "and so on", "rank", "grade", "class"],  # 等 Aux/N (HSK 2)
        "L1-0071": ["place", "area", "spot", "room", "part"],  # 地方 dìfang
        "L4-0181": ["local", "regional (as opposed to central government)"],  # 地方 dìfāng
        "L1-0092": ["right", "correct", "true"],  # 对 Adj
        "L2-0145": ["toward", "to", "for", "regarding", "to face", "to match"],  # 对 Prep/V
        "L1-0094": ["many", "much", "a lot of", "numerous"],  # 多 Adj/Pron
        "L2-0148": ["how (interrogative degree)", "to what extent", "more (than)"],  # 多 Adv
        "L1-0109": ["minute", "point (score)", "cent (0.01 yuan)", "fraction"],  # 分 N/M
        "L2-0164": ["to divide", "to separate", "to distribute", "to distinguish"],  # 分 V
        "L1-0111": ["dry", "clean", "dried (food)", "in vain"],  # 干 gān (乾)
        "L1-0113": ["to do", "to work", "to manage", "tree trunk", "capable"],  # 干 gàn (幹)
        "L1-0125": ["to close", "to shut", "to turn off", "to lock up"],  # 关 V
        "L4-0288": ["mountain pass", "checkpoint", "customs", "barrier", "critical juncture"],  # 关 N
        "L1-0131": ["to cross", "to pass", "to spend (time)", "to celebrate", "to exceed"],  # 过 guò V
        "L2-0210": ["experiential aspect particle (indicates having had the experience of doing sth)"],  # 过 guo Aux
        "L1-0132": ["still", "yet", "also", "in addition", "even more"],  # 还 hái Adv
        "L1-0153": ["to return", "to give back", "to repay"],  # 还 huán V
        "L1-0138": ["good", "well", "fine", "nice", "easy to"],  # 好 hǎo Adj
        "L2-0214": ["very", "quite", "so (intensifier)", "in order to"],  # 好 hǎo Adv
        "L4-0317": ["to be fond of", "to like", "to have a tendency to"],  # 好 hào V
        "L1-0150": ["flower", "blossom"],  # 花 N
        "L2-0232": ["to spend (money or time)", "to expend"],  # 花 V
        "L4-0327": ["multicolored", "patterned", "blurred (vision)", "fancy"],  # 花 Adj
        "L1-0154": ["to return", "to go back", "to reply", "to turn around"],  # 回 V
        "L2-0243": ["classifier for occurrences, times, chapters, or matters"],  # 回 M
        "L1-0160": ["can", "to know how to", "to be able to", "will / be likely to"],  # 会 V
        "L2-0245": ["meeting", "conference", "gathering", "association", "union"],  # 会 N
        # Complete POS-specific disambiguation for all remaining HSK 3.0 homograph pairs
        "L1-0401": ["small", "tiny", "few", "young"],  # 小 Adj
        "L2-0602": ["prefix for affection/familiarity before a surname or first name (e.g. 小王)"],  # 小 Prefix
        "L1-0231": ["jiao (one tenth of a yuan / 10 cents, colloquial)"],  # 毛 M
        "L3-0475": ["hair", "feather", "down", "wool", "mildew"],  # 毛 N
        "L1-0207": ["old (of people)", "aged", "outdated", "experienced", "tough (of food)"],  # 老 Adj
        "L2-0339": ["always", "constantly", "all the time", "very (colloquial)"],  # 老 Adv
        "L2-0340": ["prefix of familiarity or seniority before a surname or numeral (e.g. 老王)"],  # 老 Prefix
        "L1-0389": ["down", "below", "under", "next", "to go down", "to get off", "to fall (rain/snow)"],  # 下 N/V
        "L2-0589": ["classifier for brief actions, strokes, or blows (a time / a bit)"],  # 下 M
        "L1-0434": ["one time", "a bit", "briefly (after a verb, softens tone)"],  # 一下儿
        "L5-0893": ["in an instant", "all at once", "all of a sudden"],  # 一下儿 Adv
        "L1-0472": ["just", "precisely", "in the middle of (doing sth)", "right (now/here)"],  # 正 Adv
        "L3-0896": ["straight", "upright", "proper", "main", "positive (math/electric)", "pure"],  # 正 Adj
        "L1-0176": ["to be called", "to call", "to shout", "to order", "to ask (sb to do sth)"],  # 叫 V
        "L3-0355": ["by (passive marker, colloquial equivalent of 被)"],  # 叫 Prep
        "L1-0432": ["a moment", "a little while"],  # 一会儿
        "L2-0649": ["in a moment", "soon", "now... now... (alternating)"],  # 一会儿 Adv
        "L1-0254": ["that", "those"],  # 那 Pron
        "L2-0387": ["then", "in that case", "well then"],  # 那 Conj
        "L1-0215": ["two (before a measure word)", "both", "a couple of"],  # 两 Num
        "L2-0356": ["tael (traditional unit of weight = 50 grams)"],  # 两 M
        "L1-0423": ["to want", "to need", "to ask for", "must", "will / be going to"],  # 要 V
        "L4-0860": ["if", "supposing (short for 要是)"],  # 要 Conj
        "L1-0169": ["home", "family", "classifier for businesses, shops, and families"],  # 家 N/M
        "L2-0257": ["suffix denoting a specialist or practitioner (-ist, -er, e.g. 科学家)"],  # 家 Suffix
        "L1-0461": ["station", "stop (bus/train)", "post", "branch"],  # 站 N
        "L2-0713": ["to stand", "to halt", "to take a stand"],  # 站 V
        "L2-0070": ["exit", "way out"],  # 出口 N
        "L4-0107": ["to export (goods)", "to speak / utter"],  # 出口 V
        "L2-0477": ["to be born", "to give birth", "to grow", "to produce", "to get (sick/angry)"],  # 生 V
        "L3-0628": ["raw", "uncooked", "unripe", "unfamiliar", "stiff"],  # 生 Adj
        "L2-0376": ["meter (unit of length)"],  # 米 M
        "L3-0487": ["rice (husked/uncooked)", "shelled grain or seed"],  # 米 N
        "L2-0209": ["to go over", "to pass by", "to cross over"],  # 过去 V
        "L3-0279": ["the past", "former times", "previously"],  # 过去 N
        "L2-0055": ["long (in length or time)", "length", "strong point"],  # 长 cháng Adj
        "L2-0715": ["to grow", "to develop", "to increase", "to acquire"],  # 长 zhǎng V
        "L6-1043": ["suffix denoting a chief, head, or leader (e.g. 秘书长, 校长)"],  # 长 zhǎng Suffix
        "L2-0046": ["only then", "not until", "just (now)", "only (emphasizing smallness or lateness)"],  # 才 Adv
        "L4-0059": ["talent", "ability", "gifted person"],  # 才 N
        "L2-0570": ["for", "for the sake of", "because of", "in order to"],  # 为 wèi Prep
        "L3-0751": ["to act as", "to serve as", "to become", "to be", "to do"],  # 为 wéi V
        "L3-0752": ["by (formal passive marker, often with 所)"],  # 为 wéi Prep
        "L2-0549": ["head", "top", "end", "chief", "classifier for livestock or garlic"],  # 头 N/M
        "L2-0550": ["noun suffix (e.g. 里头, 木头, 石头)"],  # 头 tou Suffix
        "L3-0724": ["first", "leading", "previous", "top"],  # 头 Adj
        "L2-0288": ["festival", "holiday", "section", "joint", "classifier for class periods or segments"],  # 节 N/M
        "L6-0443": ["to economize", "to save", "to abridge"],  # 节 V
        "L2-0063": ["to become", "to turn into", "to succeed", "to accomplish", "okay / all right"],  # 成 V
        "L6-0123": ["one tenth (10 percent)"],  # 成 M
        "L2-0487": ["really", "truly", "indeed", "honestly"],  # 实在 Adv
        "L2-0488": ["honest", "dependable", "solid", "down-to-earth", "real"],  # 实在 Adj
        "L2-0324": ["quarter of an hour (15 minutes)", "moment"],  # 刻 M
        "L5-0441": ["to carve", "to engrave", "to cut"],  # 刻 V
        "L2-0406": ["to be afraid of", "to fear", "to dread"],  # 怕 V
        "L3-0521": ["perhaps", "I'm afraid that (short for 恐怕)"],  # 怕 Adv
        "L2-0172": ["should", "ought to", "to be one's turn", "to owe"],  # 该 V
        "L7-1233": ["this", "that", "the aforementioned (formal)"],  # 该 Pron
        "L2-0139": ["degree (temperature/angle)", "extent", "kilowatt-hour", "time / occasion"],  # 度 N/M
        "L7-0948": ["suffix denoting degree, level, or extent (e.g. 知名度, 速度)"],  # 度 Suffix
        "L2-0617": ["letter", "mail", "message", "trust", "evidence"],  # 信 N
        "L3-0800": ["to believe", "to trust", "to profess faith in"],  # 信 V
        "L2-0017": ["to recite from memory", "to memorize", "to turn one's back to"],  # 背 bèi V
        "L3-0028": ["to carry on one's back", "to bear (a burden)"],  # 背 bēi V
        "L3-0030": ["the back (of a body or object)", "reverse side"],  # 背 bèi N
        "L2-0169": ["classifier for sealed items such as letters, emails, or telegrams"],  # 封 M
        "L5-0246": ["to seal", "to close", "to blockade", "to confer (a title)"],  # 封 V
        "L2-0481": ["province (administrative division)"],  # 省 N
        "L2-0482": ["to save", "to economize", "to omit", "to spare"],  # 省 V
        "L2-0541": ["very", "quite", "rather (colloquial)"],  # 挺 Adv
        "L4-0718": ["to straighten up", "to stick out", "to hold out", "to endure"],  # 挺 V
        "L2-0407": ["row", "line", "platoon", "raft", "classifier for rows of things"],  # 排 N/M
        "L3-0523": ["to arrange in order", "to line up", "to discharge", "to rehearse"],  # 排 V
        "L2-0601": ["to resemble", "to be like", "such as", "to seem"],  # 像 V
        "L7-4547": ["portrait", "statue", "image", "likeness"],  # 像 N
        "L3-0311": ["fire", "flame", "anger", "temper"],  # 火 N
        "L4-0340": ["popular", "booming", "hot (trending)", "fiery", "urgent"],  # 火 Adj
        "L3-0515": ["ox", "cow", "bull", "cattle", "beef"],  # 牛 N
        "L5-0530": ["awesome", "impressive", "stubborn", "arrogant (colloquial)"],  # 牛 Adj
        "L3-0443": ["power", "force", "strength", "effort", "ability"],  # 力 N
        "L6-0536": ["suffix denoting power, capacity, or ability (e.g. 影响力, 生产力)"],  # 力 Suffix
        "L3-0024": ["newspaper", "periodical", "report", "telegram"],  # 报 N
        "L7-0109": ["to report", "to announce", "to inform", "to repay", "to sign up"],  # 报 V
        "L3-0691": ["place", "office", "institute", "classifier for houses, schools, hospitals"],  # 所 N/M
        "L6-0778": ["structural particle placed before a verb to nominalize it (that which...)"],  # 所 Aux
        "L3-0730": ["earth", "soil", "clay", "dust", "land"],  # 土 N
        "L6-0824": ["local", "homemade", "unfashionable", "rustic"],  # 土 Adj
        "L3-0902": ["classifier for pens, rifles, songs, teams, or stick-like objects"],  # 支 M
        "L4-0952": ["to support", "to prop up", "to pay / draw (money)", "to send away"],  # 支 V
        "L3-0598": ["to appoint", "to assume a post", "to allow", "to let"],  # 任 V
        "L3-0599": ["no matter (how/what)", "even if"],  # 任 Conj
        "L3-0052": ["and", "furthermore", "actually / really (used before negatives for emphasis)"],  # 并 Adv/Conj
        "L4-0051": ["to combine", "to merge", "to incorporate"],  # 并 V
        "L3-0006": ["disposal preposition marking a direct object (shifts object before the verb)"],  # 把 Prep
        "L3-0007": ["classifier for objects with handles (chairs, knives, umbrellas) or handfuls"],  # 把 M
        "L3-0102": ["at first", "initially", "for the first time"],  # 初 Adv
        "L3-0103": ["prefix for the first 10 days of a lunar month or early school grades (e.g. 初一)"],  # 初 Prefix
        "L3-0722": ["painful", "sore", "aching", "sad", "grieved"],  # 痛 Adj
        "L7-4145": ["bitterly", "thoroughly", "deeply", "to one's heart's content"],  # 痛 Adv
        "L4-0236": ["not", "must", "simply have to (often in 非…不可)"],  # 非 Adv
        "L7-1095": ["prefix meaning non-, un-, or anti- (e.g. 非金属)"],  # 非 Prefix
        "L4-0660": ["classifier for poems and songs"],  # 首 M
        "L6-0752": ["head", "chief", "leader", "first", "beginning"],  # 首 N
        "L4-0555": ["to criticize", "to comment on", "to approve officially", "to wholesale"],  # 批 V
        "L4-0556": ["batch", "lot", "group (classifier for batches of goods or people)"],  # 批 M
        "L4-0287": ["strange", "odd", "unusual", "quite / rather (colloquial adverb)"],  # 怪 Adj/Adv
        "L5-0295": ["to blame", "to find fault with"],  # 怪 V
        "L4-0422": ["bureau", "office", "situation", "game / match", "gatherings"],  # 局 N
        "L6-0479": ["classifier for games, sets, or rounds (chess, tennis, matches)"],  # 局 M
        "L4-0548": ["plate", "tray", "dish", "disc", "classifier for dishes of food or coils"],  # 盘 N/M
        "L7-3056": ["to coil", "to wind", "to check / audit", "to interrogate", "to build (a stove)"],  # 盘 V
        "L5-0558": ["to taste", "to savor", "to judge / appraise"],  # 品 V
        "L5-0559": ["suffix denoting a product, article, or item (e.g. 工艺品, 食品)"],  # 品 Suffix
        "L5-0579": ["to sign (one's name)", "to endorse"],  # 签 V
        "L7-3251": ["label", "tag", "slip", "bamboo stick / toothpick", "lot (for drawing)"],  # 签 N
        "L5-0035": ["to edit", "to compile"],  # 编辑 V
        "L5-0036": ["editor", "compiler"],  # 编辑 N
        "L6-0592": ["life", "fate", "destiny", "order / command"],  # 命 N
        "L7-2904": ["to order", "to command", "to name / designate"],  # 命 V
        "L6-0452": ["boundary", "border", "scope", "extent", "kingdom (biology)"],  # 界 N
        "L6-0453": ["suffix denoting a circle, world, or community (e.g. 文艺界, 体育界)"],  # 界 Suffix
        "L6-1127": ["clan", "ethnic group", "nationality", "family / class"],  # 族 N
        "L6-1128": ["suffix denoting a social group or tribe (e.g. 上班族, 月光族)"],  # 族 Suffix
        "L6-0546": ["to expect", "to anticipate", "to manage / tend to"],  # 料 V
        "L6-0547": ["material", "ingredients", "stuff", "grain feed"],  # 料 N
        "L6-0290": ["deputy", "vice-", "assistant", "secondary", "auxiliary"],  # 副 Adj
        "L6-0291": ["classifier for paired objects (gloves, glasses), sets, or facial expressions"],  # 副 M
        "L7-3302": ["just", "for the time being", "even", "almost"],  # 且 Adv
        "L7-3303": ["and", "moreover", "both... and..."],  # 且 Conj
        "L7-0448": ["to come of age", "to reach adulthood"],  # 成年 V
        "L7-0449": ["year after year", "all year round"],  # 成年 Adv
        "L7-2761": ["hemp", "flax", "sesame", "pockmark"],  # 麻 N
        "L7-2762": ["numb", "tingling", "numbingly spicy (Sichuan pepper)", "pitted / rough"],  # 麻 Adj
        "L7-5339": ["him", "her", "it", "them (classical object pronoun)"],  # 之 Pron
        "L7-5340": ["of (literary possessive/attributive particle, equivalent to 的)"],  # 之 Aux
        "L7-5216": ["then", "in that case", "whereas", "however (formal conjunction)"],  # 则 Conj
        "L7-5217": ["classifier for short written items (news reports, notices, rules, stories)"],  # 则 M
        "L7-2773": ["to stack", "to pile up neatly"],  # 码 V
        "L7-2774": ["yard (unit of length)", "size (clothing/shoes)", "classifier for separate matters (一码事)"],  # 码 M
    }

    def resolve_vocab_defs_and_py(pv: dict[str, Any]) -> tuple[list[dict[str, str]], list[str], str | None, list[str], int]:
        """Resolve accurate pronunciations, cleaned learner definitions, explanation, classifiers, and frequency."""
        term = pv["term"]
        trad = pv["traditional"]
        ck = pv["cedict_key"]

        matched_recs: list[tuple[str, str, str, list[str]]] = []
        if ck:
            for sub_key in ck.split("/"):
                sub_key = sub_key.strip()
                if sub_key in cedict_exact:
                    matched_recs.append(cedict_exact[sub_key])
                elif sub_key.lower() in cedict_exact_ci:
                    matched_recs.append(cedict_exact_ci[sub_key.lower()])

        # Fallback: match by simplified + pinyin (ignoring neutral tone 5 mismatch)
        if not matched_recs and term in cedict_by_simp:
            target_np = norm_py_key(pv["pinyin_raw"])
            for rec in cedict_by_simp[term]:
                rec_marked = numbered_to_marked(normalize_numbered_pinyin(rec[2]))
                if norm_py_key(rec_marked) == target_np:
                    matched_recs.append(rec)
            if not matched_recs:
                # Match ignoring tones (for neutral tone diffs like 'shi4 bu4 shi4' vs 'shi4 bu5 shi4')
                target_bare = re.sub(r"[1-5]", "", "".join(marked_to_numbered_token(t) for t in pv["pinyin_raw"].split())).lower()
                for rec in cedict_by_simp[term]:
                    rec_bare = re.sub(r"[\s1-5]", "", normalize_numbered_pinyin(rec[2])).lower()
                    if rec_bare == target_bare:
                        matched_recs.append(rec)
            if not matched_recs:
                matched_recs.extend(cedict_by_simp[term][:2])

        defs: list[str] = []
        classifiers: list[str] = []
        prons: list[dict[str, str]] = []
        seen_py_num: set[str] = set()

        # Primary pronunciation from matched CEDICT (best syllable spacing + exact numbers) or syllabus
        if matched_recs:
            for m_trad, m_simp, py_raw, raw_defs in matched_recs:
                py_num = normalize_numbered_pinyin(py_raw)
                py_marked = numbered_to_marked(py_num)
                if py_num.lower() not in seen_py_num:
                    seen_py_num.add(py_num.lower())
                    prons.append({"pinyin": py_marked, "numbered": py_num})
                c_defs, c_cls = clean_cedict_defs(
                    raw_defs, cedict_exact, cedict_by_simp, visited={(m_trad, m_simp, py_raw)}
                )
                for d in c_defs:
                    if d not in defs:
                        defs.append(d)
                for cl in c_cls:
                    if cl not in classifiers:
                        classifiers.append(cl)
        else:
            # Pull from complete-hsk.json
            ch_entry = complete_hsk.get(term)
            if ch_entry and ch_entry.get("forms"):
                for form in ch_entry["forms"]:
                    tr = form.get("transcriptions", {})
                    py_num = normalize_numbered_pinyin(tr.get("numeric", ""))
                    py_marked = tr.get("pinyin", "") or numbered_to_marked(py_num)
                    py_marked = re.sub(r"r5\b", "r", py_marked)
                    if py_num and py_num.lower() not in seen_py_num:
                        seen_py_num.add(py_num.lower())
                        prons.append({"pinyin": py_marked, "numbered": py_num})
                    for m_str in form.get("meanings", []):
                        if m_str and m_str not in defs:
                            defs.append(m_str)
                    for cl in form.get("classifiers", []):
                        cl_s = cl.split("|")[1] if "|" in cl else cl
                        cl_s = re.sub(r"\[[^\]]*\]", "", cl_s).strip()
                        if cl_s and cl_s not in classifiers:
                            classifiers.append(cl_s)

        # Ensure syllabus pronunciation is always present if prons is empty
        if not prons:
            # Generate numbered pinyin via pypinyin
            syls = [x[0] for x in pypinyin_fn(term, style=Style.TONE3, neutral_tone_with_five=True)]
            py_num = normalize_numbered_pinyin(" ".join(syls))
            py_marked = pv["pinyin_raw"] or numbered_to_marked(py_num)
            prons.append({"pinyin": py_marked, "numbered": py_num})

        # Add variant pronunciations (e.g., 爸爸|爸 -> bàba, bà; 有时候|有时 -> yǒushíhou, yǒushí)
        for v_term in pv["variants"]:
            if v_term in cedict_by_simp:
                v_rec = cedict_by_simp[v_term][0]
                v_num = normalize_numbered_pinyin(v_rec[2])
                if v_num.lower() not in seen_py_num:
                    seen_py_num.add(v_num.lower())
                    prons.append({"pinyin": numbered_to_marked(v_num), "numbered": v_num})

        # Apply curated sense-specific definitions for key disambiguated homographs
        if pv["id"] in CURATED_VOCAB_DEFS:
            defs = list(CURATED_VOCAB_DEFS[pv["id"]])

        # Clean up any leftover empty defs from complete-hsk or HSK 2.0 supplement fallback
        if not defs and term in complete_hsk:
            for form in complete_hsk[term].get("forms", []):
                defs.extend(form.get("meanings", []))
        if not defs and pv["id"] in supplement_fallback_meaning:
            defs.extend(
                [p.strip() for p in supplement_fallback_meaning[pv["id"]].split(";") if p.strip()]
            )

        defs = list(dict.fromkeys(d.strip() for d in defs if d and d.strip()))
        pos_list = parse_pos(pv["pos_raw"])
        clean_defs, explanation = clean_vocab_definitions(pv["id"], term, defs, pos_list)

        freq = 99999
        if term in complete_hsk and complete_hsk[term].get("frequency"):
            freq = int(complete_hsk[term]["frequency"])

        return prons, clean_defs, explanation, classifiers, freq

    # -----------------------------------------------------------------------
    # Helper: Pinyin generation for Tatoeba sentences
    # -----------------------------------------------------------------------
    PUNCT_NO_SPACE_BEFORE = set("，。！？；：、）》」』”’,.!?;:)]")
    PUNCT_NO_SPACE_AFTER = set("（《「『“‘([")

    def format_sentence_pinyin(zh_s: str) -> tuple[str, str]:
        """Generate clean, phrase-aware tone-marked and numbered pinyin for a Chinese sentence."""
        words = list(jieba.cut(zh_s))
        marked_parts: list[str] = []
        num_parts: list[str] = []
        for w in words:
            if not CJK_CHAR_RE.search(w):
                # Punctuation or ASCII
                if marked_parts and w in PUNCT_NO_SPACE_BEFORE:
                    marked_parts[-1] += w
                    num_parts[-1] += w
                else:
                    marked_parts.append(w)
                    num_parts.append(w)
                continue
            syls_num = [x[0] for x in pypinyin_fn(w, style=Style.TONE3, neutral_tone_with_five=True)]
            syls_num = [normalize_numbered_pinyin(s) for s in syls_num]
            syls_mk = [numbered_syllable_to_marked(s) for s in syls_num]
            mk_word = "".join(syls_mk)
            num_word = "".join(syls_num)
            if marked_parts and marked_parts[-1] in PUNCT_NO_SPACE_AFTER:
                marked_parts[-1] += mk_word
                num_parts[-1] += num_word
            else:
                marked_parts.append(mk_word)
                num_parts.append(num_word)
        mk_str = " ".join(marked_parts)
        num_str = " ".join(num_parts)
        # Capitalize first letter of sentence
        if mk_str:
            mk_str = mk_str[0].upper() + mk_str[1:]
        if num_str:
            num_str = num_str[0].upper() + num_str[1:]
        return mk_str, num_str

    # -----------------------------------------------------------------------
    # Helper: Curated high-quality example sentences for edge cases & tricky homographs
    # -----------------------------------------------------------------------
    CURATED_EXAMPLES: dict[str, list[dict[str, str]]] = {
        "L2-0062": [  # 称1 (to weigh)
            {"zh": "请你站上去称一下体重。", "traditional": "請你站上去稱一下體重。", "en": "Please step on and weigh yourself."},
            {"zh": "帮我称两斤苹果吧。", "traditional": "幫我稱兩斤蘋果吧。", "en": "Please weigh two jin of apples for me."},
        ],
        "L5-0101": [  # 称2 (to call / name / state)
            {"zh": "大家都称他为老师。", "traditional": "大家都稱他為老師。", "en": "Everyone addresses him as teacher."},
            {"zh": "这座城市被称为花园城市。", "traditional": "這座城市被稱為花園城市。", "en": "This city is known as the Garden City."},
        ],
        "L2-0377": [  # 面1 (face / side / surface / measure word for flat objects)
            {"zh": "墙上挂着一面大镜子。", "traditional": "牆上掛著一面大鏡子。", "pinyin": "Qiángshàng guàzhe yī miàn dà jìngzi.", "pinyinNumbered": "Qiang2shang4 gua4zhe5 yi1 mian4 da4 jing4zi5.", "en": "A large mirror is hanging on the wall."},
            {"zh": "他们面对面坐着聊天。", "traditional": "他們面對面坐著聊天。", "pinyin": "Tāmen miàn duì miàn zuòzhe liáotiān.", "pinyinNumbered": "Ta1men5 mian4 dui4 mian4 zuo4zhe5 liao2tian1.", "en": "They sat face to face chatting."},
        ],
        "L2-0378": [  # 面2 (麵 noodles/flour)
            {"zh": "我中午想吃一碗牛肉面。", "traditional": "我中午想吃一碗牛肉麵。", "pinyin": "Wǒ zhōngwǔ xiǎng chī yī wǎn niúròumiàn.", "pinyinNumbered": "Wo3 zhong1wu3 xiang3 chi1 yi1 wan3 niu2rou4mian4.", "en": "I want to eat a bowl of beef noodles for lunch."},
            {"zh": "做饺子需要用很多白面。", "traditional": "做餃子需要用很多白麵。", "pinyin": "Zuò jiǎozi xūyào yòng hěn duō báimiàn.", "pinyinNumbered": "Zuo4 jiao3zi5 xu1yao4 yong4 hen3 duo1 bai2mian4.", "en": "Making dumplings requires a lot of wheat flour."},
        ],
        "L3-0475": [  # 毛 N (hair / fur / feather)
            {"zh": "这只小猫的毛又白又软。", "traditional": "這隻小貓的毛又白又軟。", "pinyin": "Zhè zhī xiǎomāo de máo yòu bái yòu ruǎn.", "pinyinNumbered": "Zhe4 zhi1 xiao3mao1 de5 mao2 you4 bai2 you4 ruan3.", "en": "This kitten's fur is both white and soft."},
            {"zh": "冬天穿毛衣很暖和。", "traditional": "冬天穿毛衣很暖和。", "pinyin": "Dōngtiān chuān máoyī hěn nuǎnhuo.", "pinyinNumbered": "Dong1tian1 chuan1 mao2yi1 hen3 nuan3huo5.", "en": "Wearing a wool sweater in winter is very warm."},
        ],
        "L3-0009": [  # 白 Adv (in vain / free)
            {"zh": "我走了半个小时，结果商店关门了，真是白跑一趟。", "traditional": "我走了半個小時，結果商店關門了，真是白跑一趟。", "en": "I walked for half an hour only to find the shop closed—what a wasted trip."},
            {"zh": "这么好的机会，别白浪费了。", "traditional": "這麼好的機會，別白浪費了。", "en": "Don't waste such a great opportunity in vain."},
        ],
        "L4-0134": [  # 打 dá M (dozen)
            {"zh": "我买了一打铅笔和两本笔记本。", "traditional": "我買了一打鉛筆和兩本筆記本。", "pinyin": "Wǒ mǎile yī dá qiānbǐ hé liǎng běn bǐjìběn.", "pinyinNumbered": "Wo3 mai3le5 yi1 da2 qian1bi3 he2 liang3 ben3 bi3ji4ben3.", "en": "I bought a dozen pencils and two notebooks."},
            {"zh": "这种鸡蛋按打卖，一打十二个。", "traditional": "這種雞蛋按打賣，一打十二個。", "pinyin": "Zhè zhǒng jīdàn àn dá mài, yī dá shí'èr gè.", "pinyinNumbered": "Zhe4 zhong3 ji1dan4 an4 da2 mai4, yi1 da2 shi2er4 ge4.", "en": "These eggs are sold by the dozen, twelve to a dozen."},
        ],
        "L5-0153": [  # 打 dǎ Prep (from)
            {"zh": "她打小就非常喜欢画画儿。", "traditional": "她打小就非常喜歡畫畫兒。", "en": "She has loved drawing ever since she was little."},
            {"zh": "我们打北京坐高铁去上海。", "traditional": "我們打北京坐高鐵去上海。", "en": "We are taking the high-speed train from Beijing to Shanghai."},
        ],
        "L4-0046": [  # 别 V (to separate / pin)
            {"zh": "她在胸前别了一朵小红花。", "traditional": "她在胸前別了一朵小紅花。", "en": "She pinned a small red flower on her chest."},
            {"zh": "一别三年，老朋友终于又见面了。", "traditional": "一別三年，老朋友終於又見面了。", "en": "After three years apart, the old friends finally met again."},
        ],
        "L4-0124": [  # 次 Adj (inferior / second-rate)
            {"zh": "这家店的东西虽然便宜，但是质量太次了。", "traditional": "這家店的東西雖然便宜，但是質量太次了。", "en": "Although the items in this shop are cheap, their quality is too poor."},
        ],
        "L4-0181": [  # 地方 dìfāng (local / regional)
            {"zh": "地方政府出台了新的环保政策。", "traditional": "地方政府出臺了新的環保政策。", "en": "The local government introduced new environmental protection policies."},
            {"zh": "这种小吃很有地方特色。", "traditional": "這種小吃很有地方特色。", "en": "This snack has strong local character."},
        ],
        "L4-0317": [  # 好 hào V (be fond of)
            {"zh": "他从小就很好学，总是喜欢问问题。", "traditional": "他從小就很好學，總是喜歡問問題。", "pinyin": "Tā cóngxiǎo jiù hěn hàoxué, zǒngshì xǐhuan wèn wèntí.", "pinyinNumbered": "Ta1 cong2xiao3 jiu4 hen3 hao4xue2, zong3shi4 xi3huan5 wen4 wen4ti2.", "en": "He has been eager to learn since childhood and always likes asking questions."},
            {"zh": "那个人很好面子，不愿意承认错误。", "traditional": "那個人很好面子，不願意承認錯誤。", "pinyin": "Nàge rén hěn hào miànzi, bù yuànyì chéngrèn cuòwù.", "pinyinNumbered": "Na4ge5 ren2 hen3 hao4 mian4zi5, bu4 yuan4yi4 cheng2ren4 cuo4wu4.", "en": "That person cares a lot about saving face and is reluctant to admit mistakes."},
        ],
        "L4-0327": [  # 花 Adj (patterned / blurred)
            {"zh": "奶奶年纪大了，眼睛有点儿花了。", "traditional": "奶奶年紀大了，眼睛有點兒花了。", "en": "Grandma is getting old and her eyesight is becoming blurry."},
            {"zh": "她穿了一条很漂亮的花裙子。", "traditional": "她穿了一條很漂亮的花裙子。", "en": "She wore a very pretty patterned dress."},
        ],
        "L4-0039": [  # 避 V (to avoid / evade)
            {"zh": "外面下大雨了，我们快进屋避避雨吧。", "traditional": "外面下大雨了，我們快進屋避避雨吧。", "en": "It's pouring outside; let's hurry inside to shelter from the rain."},
            {"zh": "开车时要注意避让行人。", "traditional": "開車時要注意避讓行人。", "en": "Be careful to yield to pedestrians when driving."},
        ],
        "L5-0023": [  # 辈 N (generation / lifetime)
            {"zh": "我们应当尊重长辈，爱护晚辈。", "traditional": "我們應當尊重長輩，愛護晚輩。", "en": "We should respect our elders and care for the younger generation."},
            {"zh": "他比我大一辈，我得叫他叔叔。", "traditional": "他比我大一輩，我得叫他叔叔。", "en": "He is one generation older than me, so I should call him uncle."},
        ],
        "L6-0386": [  # 护 V (to protect / guard)
            {"zh": "母鸡张开翅膀护着小鸡。", "traditional": "母雞張開翅膀護著小雞。", "en": "The hen spread her wings to protect her chicks."},
            {"zh": "大家要一起爱护公共环境。", "traditional": "大家要一起愛護公共環境。", "en": "Everyone should work together to protect the public environment."},
        ],
        "L6-0934": [  # 洋 Adj (foreign / Western / modern)
            {"zh": "这条老街上保留了许多洋式建筑。", "traditional": "這條老街上保留了許多洋式建築。", "en": "Many Western-style buildings are preserved along this old street."},
            {"zh": "她穿这件大衣看起来很洋气。", "traditional": "她穿這件大衣看起來很洋氣。", "en": "She looks very stylish in this coat."},
        ],
        "L6-0944": [  # 野 Adj (wild / untamed)
            {"zh": "山坡上开满了各种颜色的野花。", "traditional": "山坡上開滿了各種顏色的野花。", "en": "The hillside is covered with wildflowers of every color."},
            {"zh": "不要随便采摘森林里的野蘑菇。", "traditional": "不要隨便採摘森林裡的野蘑菇。", "en": "Don't randomly pick wild mushrooms in the forest."},
        ],
        "L6-1072": [  # 止 V (to stop / cease)
            {"zh": "雨一直下到傍晚才止住。", "traditional": "雨一直下到傍晚才止住。", "en": "The rain didn't stop until dusk."},
            {"zh": "吃点药就能止痛了。", "traditional": "吃點藥就能止痛了。", "en": "Taking some medicine will relieve the pain."},
        ],
        "L7-0334": [  # 残 V (to damage / incomplete / remaining)
            {"zh": "暴风雨过后，花园里满地都是残花败叶。", "traditional": "暴風雨過後，花園裡滿地都是殘花敗葉。", "en": "After the storm, the garden ground was strewn with withered flowers and fallen leaves."},
            {"zh": "这部古籍虽然有些残缺，但仍极具研究价值。", "traditional": "這部古籍雖然有些殘缺，但仍極具研究價值。", "en": "Although this ancient book is somewhat incomplete, it still holds great research value."},
        ],
        "L7-2523": [  # 浪 N (wave)
            {"zh": "海风很大，阵阵海浪拍打着礁石。", "traditional": "海風很大，陣陣海浪拍打著礁石。", "en": "The sea wind was strong, and waves crashed against the rocks one after another."},
            {"zh": "渔船在大风大浪中艰难前行。", "traditional": "漁船在大風大浪中艱難前行。", "en": "The fishing boat struggled forward through heavy winds and waves."},
        ],
        "L7-3634": [  # 审 V (to examine / review / try in court)
            {"zh": "这篇文章还需要主编再审一遍才能发表。", "traditional": "這篇文章還需要主編再審一遍才能發表。", "en": "This article still needs to be reviewed once more by the chief editor before publication."},
            {"zh": "法院将于下周公开审理这起案件。", "traditional": "法院將於下週公開審理這起案件。", "en": "The court will publicly try this case next week."},
        ],
        "L7-4416": [  # 稀 Adj (sparse / thin / watery / rare)
            {"zh": "这碗粥煮得太稀了，再多加点米吧。", "traditional": "這碗粥煮得太稀了，再多加點米吧。", "en": "This porridge is too watery; add a bit more rice next time."},
            {"zh": "山顶的空气很稀薄，爬起来很费力。", "traditional": "山頂的空氣很稀薄，爬起來很費力。", "en": "The air at the mountaintop is very thin, making the climb exhausting."},
        ],
        "L7-4813": [  # 扬 V (to raise / hoist / scatter / praise)
            {"zh": "汽车驶过土路，扬起了一阵灰尘。", "traditional": "汽車駛過土路，揚起了一陣灰塵。", "en": "The car drove down the dirt road, kicking up a cloud of dust."},
            {"zh": "船帆高高扬起，货轮缓缓驶离港口。", "traditional": "船帆高高揚起，貨輪緩緩駛離港口。", "en": "With sails hoisted high, the vessel slowly left the harbor."},
        ],
        "L7-5471": [  # 注 N/V (to pour / annotate / focus / bet)
            {"zh": "书页下方有详细的注释，方便读者理解。", "traditional": "書頁下方有詳細的注釋，方便讀者理解。", "en": "There are detailed annotations at the bottom of the page to help readers understand."},
            {"zh": "他把全部心血都倾注在了这项研究上。", "traditional": "他把全部心血都傾注在了這項研究上。", "en": "He poured all his heart and effort into this research."},
        ],
        "L2-0611": [  # 笑话儿
            {"zh": "他最喜欢在聚会上给大家讲笑话儿。", "traditional": "他最喜歡在聚會上給大家講笑話兒。", "en": "He loves telling jokes to everyone at parties."},
            {"zh": "别闹出笑话儿来，做事要认真点儿。", "traditional": "別鬧出笑話兒來，做事要認真點兒。", "en": "Don't make a fool of yourself—be a little more careful."},
        ],
        "L2-0684": [  # 有空儿
            {"zh": "你周末有空儿吗？我们一起去看电影吧。", "traditional": "你週末有空兒嗎？我們一起去看電影吧。", "en": "Are you free this weekend? Let's go see a movie together."},
            {"zh": "等我有空儿了，一定去拜访你。", "traditional": "等我有空兒了，一定去拜訪你。", "en": "When I have free time, I'll definitely come visit you."},
        ],
        "L4-0522": [  # 名牌儿
            {"zh": "她从不盲目追求名牌儿，只买适合自己的衣服。", "traditional": "她從不盲目追求名牌兒，只買適合自己的衣服。", "en": "She never blindly chases designer brands; she only buys clothes that suit her."},
            {"zh": "这家商店专门卖各种名牌儿运动鞋。", "traditional": "這家商店專門賣各種名牌兒運動鞋。", "en": "This store specializes in selling all kinds of name-brand sneakers."},
        ],
        "L4-0897": [  # 有劲儿
            {"zh": "大家一起干活儿特别有劲儿。", "traditional": "大家一起幹活兒特別有勁兒。", "en": "Working together makes everyone feel really energetic."},
            {"zh": "吃饱了饭，浑身都有劲儿了。", "traditional": "吃飽了飯，渾身都有勁兒了。", "en": "After eating a full meal, I feel full of energy."},
        ],
        "L5-0326": [  # 胡同儿
            {"zh": "北京的老胡同儿里藏着许多地道的小吃店。", "traditional": "北京的老胡同兒裡藏著許多地道的小吃店。", "en": "Many authentic snack shops are tucked away in Beijing's old hutongs."},
            {"zh": "傍晚时分，胡同儿里非常安静。", "traditional": "傍晚時分，胡同兒裡非常安靜。", "en": "At dusk, the alleyway is very quiet."},
        ],
        "L6-0573": [  # 蒙 mēng V (to cheat / guess blindly / dazed)
            {"zh": "这道选择题我完全不会，只好随便蒙了一个答案。", "traditional": "這道選擇題我完全不會，只好隨便蒙了一個答案。", "pinyin": "Zhè dào xuǎnzétí wǒ wánquán bù huì, zhǐhǎo suíbiàn mēngle yīgè dá'àn.", "pinyinNumbered": "Zhe4 dao4 xuan3ze2ti2 wo3 wan2quan2 bu4 hui4, zhi3hao3 sui2bian4 meng1le5 yi1ge4 da2an4.", "en": "I had no idea on this multiple-choice question, so I just guessed an answer at random."},
            {"zh": "你别蒙我了，这件事我早就知道了。", "traditional": "你別蒙我了，這件事我早就知道了。", "pinyin": "Nǐ bié mēng wǒ le, zhè jiàn shì wǒ zǎojiù zhīdào le.", "pinyinNumbered": "Ni3 bie2 meng1 wo3 le5, zhe4 jian4 shi4 wo3 zao3jiu4 zhi1dao4 le5.", "en": "Don't try to fool me—I already knew about this."},
        ],
        "L6-0557": [  # 露 lòu V (to show / reveal / betray — colloquial reading lòu)
            {"zh": "他已经好几个月没有公开露面了。", "traditional": "他已經好幾個月沒有公開露面了。", "pinyin": "Tā yǐjīng hǎo jǐ gè yuè méiyǒu gōngkāi lòumiàn le.", "pinyinNumbered": "Ta1 yi3jing1 hao3 ji3 ge4 yue4 mei2you3 gong1kai1 lou4mian4 le5.", "en": "He hasn't shown his face in public for several months."},
            {"zh": "今天的厨艺比赛上，她打算露一手。", "traditional": "今天的廚藝比賽上，她打算露一手。", "pinyin": "Jīntiān de chúyì bǐsài shàng, tā dǎsuàn lòu yīshǒu.", "pinyinNumbered": "Jin1tian1 de5 chu2yi4 bi3sai4 shang4, ta1 da3suan4 lou4 yi1shou3.", "en": "She plans to show off her skills at today's cooking competition."},
        ],
        "L7-2153": [  # 尽 jǐn 儘 V/Adv (to the greatest extent / prioritize)
            {"zh": "大家尽着最喜欢的菜夹，不用客气。", "traditional": "大家儘著最喜歡的菜夾，不用客氣。", "pinyin": "Dàjiā jǐnzhe zuì xǐhuan de cài jiā, bùyòng kèqi.", "pinyinNumbered": "Da4jia1 jin3zhe5 zui4 xi3huan5 de5 cai4 jia1, bu4yong4 ke4qi5.", "en": "Help yourselves to whichever dishes you like most—don't stand on ceremony."},
            {"zh": "请您尽早把材料提交上来。", "traditional": "請您儘早把材料提交上來。", "pinyin": "Qǐng nín jǐnzǎo bǎ cáiliào tíjiāo shànglái.", "pinyinNumbered": "Qing3 nin2 jin3zao3 ba3 cai2liao4 ti2jiao1 shang4lai2.", "en": "Please submit the materials as early as possible."},
        ],
        "L7-0748": [  # 担 dàn 擔 M (picul / carrying-pole load)
            {"zh": "过去村民们每天都要去河边挑两担水。", "traditional": "過去村民們每天都要去河邊挑兩擔水。", "pinyin": "Guòqù cūnmínmen měitiān dōu yào qù hébiān tiāo liǎng dàn shuǐ.", "pinyinNumbered": "Guo4qu4 cun1min2men5 mei3tian1 dou1 yao4 qu4 he2bian1 tiao1 liang3 dan4 shui3.", "en": "In the past, villagers had to fetch two carrying-pole loads of water from the river every day."},
            {"zh": "他从山上挑回了一担干柴。", "traditional": "他從山上挑回了一擔乾柴。", "pinyin": "Tā cóng shānshàng tiāohuíle yī dàn gānchái.", "pinyinNumbered": "Ta1 cong2 shan1shang4 tiao1hui2le5 yi1 dan4 gan1chai2.", "en": "He carried a load of dry firewood down from the mountain on a shoulder pole."},
        ],
        "L7-1672": [  # 哄 hòng 鬨 V (uproar / jeer / disperse in clamor)
            {"zh": "台下几个调皮的观众一直在起哄。", "traditional": "臺下幾個調皮的觀眾一直在起鬨。", "pinyin": "Táixià jǐ gè tiáopí de guānzhòng yīzhí zài qǐhòng.", "pinyinNumbered": "Tai2xia4 ji3 ge4 tiao2pi2 de5 guan1zhong4 yi1zhi2 zai4 qi3hong4.", "en": "Several mischievous spectators in the audience kept jeering and making a commotion."},
            {"zh": "听说比赛取消了，围观的人群一哄而散。", "traditional": "聽說比賽取消了，圍觀的人群一鬨而散。", "pinyin": "Tīngshuō bǐsài qǔxiāo le, wéiguān de rénqún yīhòng'érsàn.", "pinyinNumbered": "Ting1shuo1 bi3sai4 qu3xiao1 le5, wei2guan1 de5 ren2qun2 yi1hong4er2san4.", "en": "Hearing the match was canceled, the crowd of onlookers dispersed in an uproar."},
        ],
    }

    # Build raw-text lookup helper for the few multi-word phrases split differently by no7z tokenizer
    # (e.g., 报到, 岸上, 表面上, 快活)
    no7z_usage_count: Counter[int] = Counter()
    tat_usage_count: Counter[int] = Counter()

    def make_no7z_example(s: dict[str, Any]) -> dict[str, str]:
        return {
            "zh": s["chinese"],
            "traditional": s["traditional"],
            "pinyin": s["pinyin"],
            "pinyinNumbered": s["pinyin_numbered"],
            "en": s["translation"]["en"],
            "source": "hsk-sentences",
        }

    def make_tat_example(zh_s: str, zh_t: str, en: str) -> dict[str, str]:
        py_mk, py_num = format_sentence_pinyin(zh_s)
        return {
            "zh": zh_s,
            "traditional": zh_t,
            "pinyin": py_mk,
            "pinyinNumbered": py_num,
            "en": en,
            "source": "tatoeba",
        }

    def select_examples_for_vocab(pv: dict[str, Any], prons: list[dict[str, str]], max_examples: int = 3) -> list[dict[str, str]]:
        chosen: list[dict[str, str]] = []
        seen_zh: set[str] = set()

        # 0. Curated examples first for explicitly disambiguated homographs / rare standalone morphemes
        if pv["id"] in CURATED_EXAMPLES:
            for ce in CURATED_EXAMPLES[pv["id"]]:
                if "pinyin" in ce and "pinyinNumbered" in ce:
                    py_mk, py_num = ce["pinyin"], ce["pinyinNumbered"]
                else:
                    py_mk, py_num = format_sentence_pinyin(ce["zh"])
                chosen.append(
                    {
                        "zh": ce["zh"],
                        "traditional": ce["traditional"],
                        "pinyin": py_mk,
                        "pinyinNumbered": py_num,
                        "en": ce["en"],
                        "source": "curated",
                    }
                )
                seen_zh.add(ce["zh"])
            if len(chosen) >= 2:
                return chosen[:max_examples]

        term = pv["term"]
        trad = pv["traditional"]
        lvl = pv["level_num"]
        is_homograph = term in homograph_terms
        target_pys = {norm_py_key(p["pinyin"]) for p in prons}
        target_pys.add(norm_py_key(pv["pinyin_raw"]))

        # Search candidates: prefer no7z exact (word + pinyin), then no7z word, then Tatoeba
        cand_no7z_indices: list[tuple[int, int]] = []  # (tier, idx)
        seen_idx: set[int] = set()

        search_terms = [term] + pv["variants"]
        if pv["affix_example"]:
            # For affixes like 第（第二）, 家（科学家）, 员（服务员）, match the exemplar compound first!
            search_terms = [pv["affix_example"]] + search_terms

        # Tier 0: exact (word, pinyin) in no7z
        for st in search_terms:
            for tp in target_pys:
                for idx in no7z_by_word_py.get((st, tp), []):
                    if idx not in seen_idx:
                        # For homographs with distinct traditional forms (e.g. 干->乾/幹, 面->面/麵), verify trad!
                        if is_homograph and trad != term and trad not in no7z_sentences[idx]["traditional"]:
                            continue
                        seen_idx.add(idx)
                        cand_no7z_indices.append((0, idx))

        # Tier 1: word token in no7z (skip for distinct-pinyin homographs so we don't mix readings!)
        if len(cand_no7z_indices) < max_examples:
            for st in search_terms:
                for idx in no7z_by_word.get(st, []):
                    if idx in seen_idx:
                        continue
                    s = no7z_sentences[idx]
                    if is_homograph:
                        # Verify at least one token matches target pinyin or traditional
                        tok_ok = any(
                            tok.get("word") == st and norm_py_key(tok.get("pinyin", "")) in target_pys
                            for tok in s.get("tokens", [])
                        )
                        if not tok_ok:
                            continue
                        if trad != term and trad not in s["traditional"]:
                            continue
                    seen_idx.add(idx)
                    cand_no7z_indices.append((1, idx))

        # Tier 2: substring match in no7z for multi-char compounds/erhua split across tokens (e.g., 报到, 岸上, 表面上, 快活)
        if not cand_no7z_indices and len(term) >= 2:
            for idx, s in enumerate(no7z_sentences):
                if term in s["chinese"]:
                    if is_homograph and trad != term and trad not in s["traditional"]:
                        continue
                    seen_idx.add(idx)
                    cand_no7z_indices.append((2, idx))
                    if len(cand_no7z_indices) >= 10:
                        break

        # Score and pick up to 2 best no7z sentences
        def score_no7z(tier_idx: tuple[int, int]) -> tuple[int, int, int, int, int]:
            tier, idx = tier_idx
            s = no7z_sentences[idx]
            slvl = int(s.get("hsk_level", 7))
            # Prefer exact same HSK level, or <= target level, avoid much higher levels
            lvl_pen = 0 if slvl == lvl else (1 if slvl < lvl else (slvl - lvl) * 3)
            zlen = len(s["chinese"])
            len_pen = abs(zlen - 13)
            reuse_pen = no7z_usage_count[idx]
            return (tier, lvl_pen, reuse_pen, len_pen, idx)

        cand_no7z_indices.sort(key=score_no7z)
        no7z_cap = 2 if not is_homograph else max_examples
        for _, idx in cand_no7z_indices:
            if len(chosen) >= no7z_cap:
                break
            s = no7z_sentences[idx]
            if s["chinese"] not in seen_zh:
                seen_zh.add(s["chinese"])
                chosen.append(make_no7z_example(s))
                no7z_usage_count[idx] += 1

        # Supplement with 1-2 clean Tatoeba sentences (if not full yet!)
        if len(chosen) < max_examples:
            tat_cands: list[int] = []
            seen_t: set[int] = set()
            for st in search_terms:
                for idx in tat_by_word.get(st, []):
                    if idx in seen_t:
                        continue
                    zh_s, zh_t, en = tat_pairs[idx]
                    if zh_s in seen_zh:
                        continue
                    # For homographs with distinct traditional forms, check traditional match
                    if is_homograph and trad != term and trad not in zh_t:
                        continue
                    # For single-char homographs, skip Tatoeba if we already have >= 1 sense-verified no7z sentence
                    if is_homograph and len(term) == 1 and len(chosen) >= 1:
                        continue
                    seen_t.add(idx)
                    tat_cands.append(idx)

            def score_tat(idx: int) -> tuple[int, int, int]:
                zh_s, _, en = tat_pairs[idx]
                # Prefer clean natural length 8-20 chars, avoid over-reused sentences, avoid weird names
                name_pen = 1 if ("Tom" in en or "Mary" in en or "Sami" in en) else 0
                return (tat_usage_count[idx], name_pen, abs(len(zh_s) - 12))

            tat_cands.sort(key=score_tat)
            for idx in tat_cands:
                if len(chosen) >= max_examples:
                    break
                zh_s, zh_t, en = tat_pairs[idx]
                if zh_s not in seen_zh:
                    seen_zh.add(zh_s)
                    chosen.append(make_tat_example(zh_s, zh_t, en))
                    tat_usage_count[idx] += 1

        # Last-resort substring search in Tatoeba for multi-char compounds if still empty
        if not chosen and len(term) >= 2:
            for idx, (zh_s, zh_t, en) in enumerate(tat_pairs):
                if term in zh_s and zh_s not in seen_zh:
                    seen_zh.add(zh_s)
                    chosen.append(make_tat_example(zh_s, zh_t, en))
                    tat_usage_count[idx] += 1
                    if len(chosen) >= 2:
                        break

        # Fallback to Anki HSK 2.0 sentence for supplemental vocab if neither corpus matched
        if not chosen and pv["id"] in supplement_anki_example:
            ae = supplement_anki_example[pv["id"]]
            py_mk, py_num = format_sentence_pinyin(ae["zh"])
            chosen.append(
                {
                    "zh": ae["zh"],
                    "traditional": ae.get("traditional") or S2TW.convert(ae["zh"]),
                    "pinyin": py_mk,
                    "pinyinNumbered": py_num,
                    "en": ae["en"],
                    "source": "anki-hsk2",
                }
            )

        return chosen

    # -----------------------------------------------------------------------
    # 4. Build data/vocab.json (11,092 entries, HSK + hanzi-dependency ordered!)
    # -----------------------------------------------------------------------
    print("Building vocab.json...")
    vocab_items: list[dict[str, Any]] = []
    zero_ex_ids: list[tuple[str, str, str]] = []
    zero_def_ids: list[tuple[str, str, str]] = []

    for pv in parsed_vocab:
        prons, defs, explanation, classifiers, freq = resolve_vocab_defs_and_py(pv)
        hanzi_list = [ch for ch in CJK_CHAR_RE.findall(pv["term"]) if ch in hsk_char_set]
        max_hz_order = max((hanzi_order_map[ch] for ch in hanzi_list), default=0)
        examples = select_examples_for_vocab(pv, prons, max_examples=3)

        if not examples:
            zero_ex_ids.append((pv["id"], pv["term"], pv["level"]))
        if not defs:
            zero_def_ids.append((pv["id"], pv["term"], pv["level"]))

        rec: dict[str, Any] = {
            "id": pv["id"],
            "order": 0,  # filled after sorting
            "term": pv["term"],
            "traditional": pv["traditional"],
            "hskLevel": pv["level"],
            "hskLevelNum": pv["level_num"],
            "pos": parse_pos(pv["pos_raw"]),
            "pinyin": [p["pinyin"] for p in prons],
            "pinyinNumbered": [p["numbered"] for p in prons],
            "pronunciations": prons,
            "definitions": defs,
            "explanation": explanation,
            "classifiers": classifiers,
            "hanzi": hanzi_list,
            "maxHanziOrder": max_hz_order,
            "frequency": freq if freq < 99999 else None,
            "examples": examples,
        }
        if pv["display"]:
            rec["display"] = pv["display"]
        if pv["variants"]:
            rec["variants"] = pv["variants"]
        if pv["affix_example"]:
            rec["affixExample"] = pv["affix_example"]

        vocab_items.append(rec)

    # Sort vocab progressively:
    # 1. HSK level (1..7)
    # 2. maxHanziOrder (so every vocab word unlocks only AFTER all its constituent hanzi!)
    # 3. Shorter words first (single-char -> 2-char -> 3-char -> idioms)
    # 4. Frequency rank (more common first)
    # 5. Official HSK ID
    vocab_items.sort(
        key=lambda v: (
            v["hskLevelNum"],
            v["maxHanziOrder"],
            len(v["hanzi"]),
            v["frequency"] if v["frequency"] is not None else 999999,
            v["id"],
        )
    )
    for idx, v in enumerate(vocab_items, start=1):
        v["order"] = idx
        del v["maxHanziOrder"]

    # Backfill exampleVocab on hanzi_records (up to 6 most common/earliest vocab words per character)
    char_to_vocab: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for v in vocab_items:
        for ch in dict.fromkeys(v["hanzi"]):
            char_to_vocab[ch].append(v)

    for ch, hrec in hanzi_records.items():
        vlist = char_to_vocab.get(ch, [])
        # Prefer multi-char compounds or earliest HSK + highest frequency
        vlist_sorted = sorted(
            vlist,
            key=lambda v: (
                v["hskLevelNum"],
                0 if len(v["term"]) >= 2 else 1,
                v["frequency"] if v["frequency"] is not None else 999999,
                v["order"],
            ),
        )
        seen_terms: set[str] = set()
        ex_v = []
        for v in vlist_sorted:
            if v["term"] not in seen_terms:
                seen_terms.add(v["term"])
                ex_v.append(
                    {
                        "id": v["id"],
                        "term": v["term"],
                        "pinyin": v["pinyin"][0] if v["pinyin"] else "",
                        "meaning": v["definitions"][0] if v["definitions"] else "",
                        "hskLevel": v["hskLevel"],
                    }
                )
                if len(ex_v) >= 6:
                    break
        hrec["vocabCount"] = len(vlist)
        hrec["exampleVocab"] = ex_v

    hanzi_final = [hanzi_records[ch] for ch in ordered_hanzi_chars]

    # -----------------------------------------------------------------------
    # 5. Write output JSON files
    # -----------------------------------------------------------------------
    print("Writing JSON output files...")
    for fname, payload in [
        ("radicals.json", radicals_final),
        ("hanzi.json", hanzi_final),
        ("vocab.json", vocab_items),
    ]:
        out_path = DATA_DIR / fname
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
        size_mb = out_path.stat().st_size / (1024 * 1024)
        print(f"  Wrote {out_path.name}: {len(payload):,} entries ({size_mb:.2f} MB)")

    # Print summary diagnostics
    ex_counts = Counter(len(v["examples"]) for v in vocab_items)
    print("\n=== BUILD SUMMARY ===")
    print(f"Radicals : {len(radicals_final):,}")
    print(f"Hanzi    : {len(hanzi_final):,}")
    print(f"Vocab    : {len(vocab_items):,}")
    print(f"Vocab example count distribution: {dict(sorted(ex_counts.items()))}")
    print(f"Vocab with 0 examples   : {len(zero_ex_ids)} -> {zero_ex_ids[:20]}")
    print(f"Vocab with 0 definitions: {len(zero_def_ids)} -> {zero_def_ids[:20]}")


if __name__ == "__main__":
    build_datasets()
