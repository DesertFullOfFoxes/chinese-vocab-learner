# Chinese Vocabulary Dataset (HSK 3.0 + HSK 2.0 Supplement)

This directory contains the progressive, dependency-ordered three-tier Mandarin Chinese curriculum dataset (`Radicals → Hanzi → Vocab`) built from the official **HSK 3.0 (GF0025-2021)** standard across **Levels 1–6 and 7–9** plus **483 distinct HSK 2.0 vocabulary words** (and their 62 additional constituent characters), using Simplified Chinese as the primary script with Traditional Chinese variants included throughout.

## Summary Statistics

| File | Entries | Size | Description |
| :--- | ---: | ---: | :--- |
| `radicals.json` | 555 | ~0.3 MB | Kangxi radicals, positional/simplified variants, and recurring visual components |
| `hanzi.json` | 3,062 | ~11.2 MB | 3,000 official HSK 3.0 characters + 62 HSK 2.0 constituent characters with decompositions, etymology, and lookalikes |
| `vocab.json` | 11,575 | ~18.2 MB | 11,092 official HSK 3.0 entries (`L1-`..`L7-`) + 483 distinct HSK 2.0 entries (`H2-`) with 27,112 example sentences (100% coverage) |
| `anki_progress.json` | 1,493 | ~0.3 MB | Translated Anki SRS progress (`769` matched vocab + `724` derived hanzi; `49` leech-suspended cards excluded as unlearned) |

### Distribution by Level

| HSK Level | Radicals (first introduced) | Hanzi | Vocab |
| :--- | ---: | ---: | ---: |
| Level 1 | 203 | 300 | 500 |
| Level 2 | 82 | 300 | 775 |
| Level 3 | 45 | 300 | 983 |
| Level 4 | 39 | 300 | 1,005 |
| Level 5 | 53 | 305 | 1,110 |
| Level 6 | 31 | 346 | 1,408 |
| Levels 7–9 | 102 | 1,211 | 5,794 |
| **Total** | **555** | **3,062** | **11,575** |

## Dependency Ordering Guarantees

All three datasets are verified by `scripts/validate_dataset.py` to uphold strict progressive unlocking:

1. **Radicals → Hanzi**: Every atomic building block in `hanzi.decomposition.radicals` (and every `hanzi.radical.symbol`) exists in `radicals.json` with `radical.hskLevelNum <= hanzi.hskLevelNum`.
2. **Hanzi → Hanzi (within each level)**: Within every HSK level, characters are topologically ordered (Kahn's algorithm) so simpler/component characters appear strictly before compound characters that contain them.
3. **Hanzi → Vocab**: Every CJK character in `vocab.hanzi` exists in `hanzi.json` with `hanzi.hskLevelNum <= vocab.hskLevelNum` (0 level inversions). Within each HSK level, vocabulary entries are ordered monotonically by the maximum `order` of their constituent hanzi so learners only unlock vocabulary after learning its characters.

---

## Schemas

### 1. `data/radicals.json`

```json
{
  "id": "rad-007",
  "order": 7,
  "radical": "氵",
  "name": "water (left)",
  "meaning": "water; liquid; river",
  "pinyin": "shuǐ",
  "pinyinNumbered": "shui3",
  "strokes": 3,
  "category": "variant",
  "kangxiNumber": 85,
  "canonicalRadical": "水",
  "variants": ["水", "氺"],
  "hskLevel": "1",
  "hskLevelNum": 1,
  "usedInCount": 173,
  "exampleHanzi": ["没", "洗", "汽", "汉", "渴", "流", "海", "法"],
  "mnemonicHint": "THREE drops of water (河, 海, 洗, 清) — distinguish from 冫 (TWO drops, ice)."
}
```

- `category`: `"kangxi"` | `"variant"` | `"component"`
- `hskLevel`: `"1"`..`"6"` | `"7-9"` (`hskLevelNum`: `1..7`)
- `mnemonicHint`: Recognition & lookalike differentiation tips (especially for confusable radicals like `氵` vs `冫`, `礻` vs `衤`, `土` vs `士`, `阝` left vs right, `宀` vs `冖`, `厂` vs `广`).

### 2. `data/hanzi.json`

```json
{
  "id": "hz-0245",
  "order": 245,
  "hanzi": "请",
  "traditional": "請",
  "traditionalVariants": ["請"],
  "hskLevel": "1",
  "hskLevelNum": 1,
  "writingLevel": "1",
  "strokes": 10,
  "frequency": 14,
  "pinyin": ["qǐng"],
  "pinyinNumbered": ["qing3"],
  "meaning": "to ask; to request; to invite",
  "meanings": ["to ask", "to request", "to invite", "please"],
  "explanation": null,
  "pronunciations": [
    {
      "pinyin": "qǐng",
      "numbered": "qing3",
      "definitions": ["to ask", "to invite", "please (do sth)", "to treat (to a meal etc)", "to request"]
    }
  ],
  "radical": {
    "symbol": "讠",
    "canonical": "言",
    "kangxiNumber": 149,
    "name": "speech (left)"
  },
  "decomposition": {
    "ids": "⿰讠青",
    "structure": "left-right",
    "components": [
      { "symbol": "讠", "meaning": "speech (left)", "pinyin": "yán", "role": "semantic", "inRadicals": true, "inHanzi": false },
      { "symbol": "青", "meaning": "blue-green", "pinyin": "qīng", "role": "phonetic", "inRadicals": true, "inHanzi": true }
    ],
    "radicals": ["讠", "青"]
  },
  "etymology": {
    "type": "pictophonetic",
    "semantic": "讠",
    "phonetic": "青",
    "hint": "speech"
  },
  "similar": [
    {
      "hanzi": "清",
      "pinyin": "qīng",
      "meaning": "clean, pure",
      "sharedComponents": ["青"],
      "differentiator": { "thisHas": ["讠"], "otherHas": ["氵"] }
    }
  ],
  "vocabCount": 14,
  "exampleVocab": [
    { "id": "L1-0299", "term": "请问", "pinyin": "qǐng wèn", "meaning": "Excuse me, may I ask...?", "hskLevel": "1" }
  ]
}
```

- `decomposition.components`: Immediate visual/phonetic building blocks with semantic/phonetic roles.
- `decomposition.radicals`: Atomic leaf radicals guaranteed to exist in `radicals.json`.
- `etymology`: Present for 2,800 / 3,000 characters (93.3%).
- `similar`: Up to 6 visually confusable HSK characters with explicit `sharedComponents` and `differentiator` (`thisHas` vs `otherHas`), covering 2,803 / 3,000 characters (93.4%).

### 3. `data/vocab.json`

```json
{
  "id": "L1-0097",
  "order": 11,
  "term": "儿子",
  "traditional": "兒子",
  "hskLevel": "1",
  "hskLevelNum": 1,
  "pos": ["noun"],
  "pinyin": ["ér zi"],
  "pinyinNumbered": ["er2 zi5"],
  "pronunciations": [
    { "pinyin": "ér zi", "numbered": "er2 zi5" }
  ],
  "definitions": ["son"],
  "explanation": null,
  "classifiers": ["个"],
  "hanzi": ["儿", "子"],
  "frequency": 1356,
  "examples": [
    {
      "zh": "这是我儿子，那是我女儿。",
      "traditional": "這是我兒子，那是我女兒。",
      "pinyin": "zhè shì wǒ ér zi nà shì wǒ nǚ ér",
      "pinyinNumbered": "zhe4 shi4 wo3 er2 zi5 na4 shi4 wo3 nv3 er2",
      "en": "This is my son, that is my daughter.",
      "source": "hsk-sentences"
    }
  ]
}
```

- `definitions`: 1–4 concise, easy-to-type primary English meanings (cleaned of dictionary shorthand, slang, archaic trivia, and parenthetical clutter).
- `explanation`: Optional tutor note (`string | null`) capturing grammar usage, register (formal/colloquial/idiom), measure-word scope, or broader/secondary meanings that cannot be distilled into a few words.
- Optional fields when applicable: `display` (syllabus notation such as `第（第二）` or `…极了`), `variants` (e.g., `["爸"]`, `["有一点儿"]`), `affixExample` (e.g., `"第二"`).
- `examples`: **100% coverage** across all 11,092 entries (26,318 total sentences: 6,678 entries with 3 examples, 1,870 with 2, and 2,544 with 1).
- Homographs with distinct readings, Traditional forms, or parts of speech introduced at different HSK levels (e.g., `地` `de` vs `dì`, `面` face vs `麵` noodles, `毛` jiao vs hair, `打` hit vs dozen vs from) are cleanly disambiguated with distinct definitions and matching examples.

---

## Rebuilding & Validating

```bash
python -m venv .venv
.venv/Scripts/pip install -r scripts/requirements.txt
.venv/Scripts/python scripts/fetch_sources.py
.venv/Scripts/python scripts/build_dataset.py
.venv/Scripts/python scripts/validate_dataset.py
```

---

## Data Sources & Licenses

This dataset aggregates and cleans data from the following open-source linguistic projects:

- **HSK 3.0 Syllabus Lists (`ivankra/hsk30`)** — Official HSK 3.0 (GF0025-2021) vocabulary & 3,000-character lists (MIT License).
- **Complete HSK Vocabulary (`drkameleon/complete-hsk-vocabulary`)** — Word frequency & supplementary metadata (MIT License).
- **CC-CEDICT (MDBG)** — Mandarin definitions, readings, Traditional/Simplified mappings, and classifiers (CC BY-SA 4.0).
- **Unicode Unihan Database** — Official Kangxi radical indices (`kRSUnicode`), stroke counts (`kTotalStrokes`), and variants (Unicode License v3).
- **Make Me a Hanzi (`skishore/makemeahanzi`)** — Character decompositions and semantic/phonetic etymologies (`dictionary.txt`, LGPL-3.0).
- **CJKVI IDS (`cjkvi/cjkvi-ids`)** — Supplementary Ideographic Description Sequences (GPLv2 / CHISE terms).
- **HSK Sentences Audio (`no7z/hsk-sentences-audio`)** — HSK 3.0 level-graded example sentences with token glosses (CC BY / MIT).
- **Tatoeba Project (`tatoeba.org`)** — Supplementary Mandarin–English human-translated sentences (CC BY 2.0 FR).
