"""
Fetch authoritative open-source Chinese linguistic datasets into .cache/
for building radicals.json, hanzi.json, and vocab.json.
"""
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache"
CACHE.mkdir(parents=True, exist_ok=True)

HEADERS = {"User-Agent": "chinese-vocab-learner-builder/1.0"}


def download(url: str, dest: Path, required: bool = True) -> bool:
    if dest.exists() and dest.stat().st_size > 0:
        print(f"[cached] {dest.name} ({dest.stat().st_size:,} bytes)")
        return True
    dest.parent.mkdir(parents=True, exist_ok=True)
    print(f"[fetch]  {url} -> {dest.name}")
    req = urllib.request.Request(url, headers=HEADERS)
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            tmp = dest.with_suffix(dest.suffix + ".part")
            with open(tmp, "wb") as f:
                while True:
                    chunk = resp.read(1024 * 256)
                    if not chunk:
                        break
                    f.write(chunk)
            tmp.replace(dest)
        print(f"[ok]     {dest.name} ({dest.stat().st_size:,} bytes)")
        return True
    except Exception as e:
        print(f"[{'ERROR' if required else 'warn'}]  {url}: {e}")
        if required:
            raise
        return False


def download_first(urls: list[str], dest: Path, required: bool = True) -> bool:
    if dest.exists() and dest.stat().st_size > 0:
        print(f"[cached] {dest.name} ({dest.stat().st_size:,} bytes)")
        return True
    for url in urls:
        if download(url, dest, required=False):
            return True
    if required:
        raise RuntimeError(f"Failed all URLs for {dest.name}: {urls}")
    return False


def fetch_github_repo_files(owner_repo: str, subdir: Path, exts: tuple[str, ...], max_size: int = 50_000_000) -> list[Path]:
    """Inspect a GitHub repo tree and download data files matching extensions."""
    downloaded: list[Path] = []
    for branch in ("main", "master"):
        api_url = f"https://api.github.com/repos/{owner_repo}/git/trees/{branch}?recursive=1"
        req = urllib.request.Request(api_url, headers=HEADERS)
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                tree = json.loads(resp.read().decode("utf-8"))
        except Exception:
            continue
        files = [
            item for item in tree.get("tree", [])
            if item.get("type") == "blob"
            and item.get("path", "").lower().endswith(exts)
            and item.get("size", 0) <= max_size
        ]
        print(f"[github] {owner_repo}@{branch}: found {len(files)} matching files")
        for item in files:
            rel = item["path"]
            raw_url = f"https://raw.githubusercontent.com/{owner_repo}/{branch}/{rel}"
            dest = subdir / rel
            if download(raw_url, dest, required=False):
                downloaded.append(dest)
        break
    return downloaded


def main() -> None:
    # 1. HSK 3.0 official lists
    download_first(
        [
            "https://raw.githubusercontent.com/ivankra/hsk30/master/hsk30.csv",
            "https://raw.githubusercontent.com/ivankra/hsk30/main/hsk30.csv",
        ],
        CACHE / "hsk30.csv",
    )
    download_first(
        [
            "https://raw.githubusercontent.com/ivankra/hsk30/master/hsk30-expanded.csv",
            "https://raw.githubusercontent.com/ivankra/hsk30/main/hsk30-expanded.csv",
        ],
        CACHE / "hsk30-expanded.csv",
        required=False,
    )
    download_first(
        [
            "https://raw.githubusercontent.com/ivankra/hsk30/master/hsk30-chars.csv",
            "https://raw.githubusercontent.com/ivankra/hsk30/main/hsk30-chars.csv",
        ],
        CACHE / "hsk30-chars.csv",
    )
    download_first(
        [
            "https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/complete.json",
            "https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/master/complete.json",
        ],
        CACHE / "complete-hsk.json",
    )

    # 2. CC-CEDICT
    download_first(
        [
            "https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz",
            "https://www.mdbg.net/chinese/export/cedict/cedict.txt.gz",
        ],
        CACHE / "cedict.txt.gz",
    )

    # 3. Character decomposition, radicals, etymology, stroke data
    download(
        "https://raw.githubusercontent.com/skishore/makemeahanzi/master/dictionary.txt",
        CACHE / "makemeahanzi_dictionary.txt",
    )
    download(
        "https://raw.githubusercontent.com/cjkvi/cjkvi-ids/master/ids.txt",
        CACHE / "cjkvi_ids.txt",
    )
    download(
        "https://www.unicode.org/Public/UCD/latest/ucd/Unihan.zip",
        CACHE / "Unihan.zip",
    )

    # 4. Example sentence corpora
    # 4a. Tatoeba Mandarin + English + links
    download(
        "https://downloads.tatoeba.org/exports/per_language/cmn/cmn_sentences.tsv.bz2",
        CACHE / "tatoeba_cmn_sentences.tsv.bz2",
        required=False,
    )
    download(
        "https://downloads.tatoeba.org/exports/per_language/eng/eng_sentences.tsv.bz2",
        CACHE / "tatoeba_eng_sentences.tsv.bz2",
        required=False,
    )
    download_first(
        [
            "https://downloads.tatoeba.org/exports/per_language/cmn/cmn-eng_links.tsv.bz2",
            "https://downloads.tatoeba.org/exports/per_language/eng/eng-cmn_links.tsv.bz2",
            "https://downloads.tatoeba.org/exports/links.tar.bz2",
        ],
        CACHE / "tatoeba_links.bz2",
        required=False,
    )
    # 4b. no7z/hsk-sentences-audio (text/json/csv data only, skip audio)
    fetch_github_repo_files(
        "no7z/hsk-sentences-audio",
        CACHE / "no7z_hsk_sentences",
        exts=(".json", ".jsonl", ".csv", ".tsv"),
    )
    # 4c. krmanik/Chinese-Example-Sentences
    fetch_github_repo_files(
        "krmanik/Chinese-Example-Sentences",
        CACHE / "krmanik_sentences",
        exts=(".json", ".jsonl", ".csv", ".tsv", ".txt"),
    )

    print("\nAll downloads attempted.")


if __name__ == "__main__":
    main()
