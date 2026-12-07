# chinese-vocab-learner

A progressive Mandarin Chinese vocabulary learning application built around a three-tier **Radicals → Hanzi → Vocab** curriculum covering **HSK 3.0 Levels 1–9** (Simplified primary, Traditional variants included).

## Project Structure

```text
chinese-vocab-learner/
├── data/
│   ├── radicals.json   # 556 Kangxi radicals, positional variants & recurring visual components
│   ├── hanzi.json      # 3,000 official HSK 3.0 characters (decompositions, etymology, lookalikes)
│   ├── vocab.json      # 11,092 official HSK 3.0 vocabulary entries (26,318 example sentences)
│   └── README.md       # Detailed schemas, statistics, dependency guarantees & source licenses
└── scripts/
    ├── fetch_sources.py      # Downloads upstream open-source linguistic datasets into .cache/
    ├── radical_data.py       # Curated Kangxi 214 metadata, component overrides & lookalike groups
    ├── build_dataset.py      # Builds dependency-ordered JSON files in data/
    ├── validate_dataset.py   # Runs schema, cleanliness, cross-ref & dependency checks
    └── requirements.txt      # Python dependencies for rebuilding the dataset
```

See [data/README.md](data/README.md) for full JSON schemas, statistics, and upstream attributions.

## Rebuilding & Verifying the Dataset

Raw downloaded sources are cached in `.cache/` (gitignored). To rebuild and validate from scratch:

```bash
python -m venv .venv
.venv/Scripts/pip install -r scripts/requirements.txt
.venv/Scripts/python scripts/fetch_sources.py
.venv/Scripts/python scripts/build_dataset.py
.venv/Scripts/python scripts/validate_dataset.py
```
