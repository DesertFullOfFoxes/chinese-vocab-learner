# Chinese Vocab v2 Prototype — Agent Handoff

## 1. Summary & Current State

A complete, standalone UI overhaul prototype of **Chinese Vocab** lives in `v2-prototype/` (Vite + React 19 + TypeScript). It captures **100% of production features and study logic** from `app/` while introducing a cohesive lexicographic design system (**"The Lexicon Press"**, documented in [DESIGN.md](./DESIGN.md)).

- **Production untouched:** `app/`, `prototyping/`, `data/`, and `scripts/` have **not** been modified (`git status --short` shows only untracked `v2-prototype/`).
- **Dataset sharing:** [vite.config.ts](./vite.config.ts) serves `../data/*.json` (`radicals.json`, `hanzi.json`, `vocab.json`, `dictionary.json`, `anki_progress.json`) directly at `/data/*.json` in dev and copies them into `dist/data/` on build (no ~32 MB duplication).
- **Build & QA status:** `npm.cmd run build` (`tsc --noEmit && vite build`) passes with zero errors. Visually verified in Chrome/Playwright across Desktop (`1280px–1440px`), Mobile (`390×844`, zero horizontal overflow), Dark and Light themes.
- **Dev server:** Configured on port **`5174`** (`npm.cmd run dev` inside `v2-prototype/`).

---

## 2. Locked-In Design Decisions (Do Not Regress)

Every item below was iteratively reviewed and explicitly approved (or explicitly rejected) by the user while testing the live app. Preserve these invariants when porting to `app/` or iterating further:

### Visual System & Shell
- **Architecture:** Persistent warm pine-soot left rail (`240px` on desktop, collapsing to a compact topbar + 4-tab bottom bar at `<= 820px`) paired with Xuan rice-paper light surfaces (`#f4f0e7` / `#fcfbf7`) and warm inkstone dark surfaces (`#131210` / `#1b1917`).
- **Strict Semantic Dual-Coding:** Cinnabar red (`--hanzi`) exclusively for single **Hanzi**, Qinghua cobalt (`--vocab`) exclusively for **Vocabulary**, Aged Ochre (`--burned`) for **Burned** mastery, Celadon Jade (`--correct`), Vermilion (`--incorrect`).
- **Minimal Word Clutter:** Keep copy stripped down—no redundant page subtitles, no self-evident setting descriptions, no eyebrow/kicker labels above headings, no nested cards, and no Unicode symbols (`✓`, `×`, `→`, `★`) standing in for SVG icons (all icons live in [Icons.tsx](./src/components/Icons.tsx)).
- **Unboxed Character Specimens:** The user explicitly disliked framing boxes/crosshairs around CJK glyphs. [TianzigeSpecimen.tsx](./src/components/TianzigeSpecimen.tsx) renders **clean, unboxed CJK typography** on the study stage, dossier header, Settings font preview, and sign-in showcase (the component/class names were kept to minimize churn, but all SVG grid lines and boxes were removed).

### Quiz Stage & Review Flow (`QuizEngine.tsx`)
- **Prompt Strip:** High-contrast light parchment (**Meaning**) vs. deep pine-soot ink (**Pinyin**) strip preserved in both Light and Dark modes. **No `VOCAB` / `HANZI` tag** inside the strip—the banner background color already communicates item kind.
- **No Traditional in Review Banner:** Do **not** show Traditional characters in the top review banner while quizzing.
- **Traditional Gated on Full Correct Completion:** Traditional characters (the dedicated **Traditional** modal row, sense-level traditional tags, and CC-CEDICT `trad.` badges) stay **completely hidden during reviews until BOTH the Reading and Meaning halves have been answered correctly** (`isReviewFullyCompleted = Boolean(otherHalfDone && grade?.status === 'correct')`), and only when `settings.showTraditional` is enabled and the traditional form differs from simplified.

### Quiz Reveal Modal (`ItemInfoPanel.tsx`, `variant="margin-rail"`)
- **Two-Tone Tinted Margin Layout:** `124px` recessed left label gutter (`--surface-subtle`) + crisp right content column (`--surface`), stacking cleanly at `<= 640px`.
- **Section Order:**
  - **Vocab:** `Meaning` → `Reading` → `Examples` (target word highlighted with `<mark class="example-hl">`, Pinyin toggle pill docked in the `Examples` gutter) → `Traditional` *(when eligible)* → `CC-CEDICT`.
  - **Hanzi:** `Meaning` → `Reading` → `Breakdown` → `Traditional` *(when eligible)* → `CC-CEDICT`.
- **Hanzi Breakdown Rules:** Keep Hanzi structurally parallel to Vocab, adding only neutral horizontal component chips (`symbol + meaning + pinyin`). **No role color coding** (semantic/phonetic badges) and **no etymology/breakdown explanation prose**.
- **CC-CEDICT Rules** (used by the author as a comparison/debug cross-check against the official dictionary):
  - **Auto-shown** (expanded by default whenever `settings.showDictionary` is on), styled in calmer `--text-muted` / `--text-faint` ink so **Meaning** stays visually dominant.
  - **Always a consistent single-column vertical list** (one sense per line — **never** 2-column zig-zag grids and **never** inline horizontal `·` run-on paragraphs).
  - **Smart sorting:** `normalizeDictionaryEntries()` sorts entries matching the item's primary `pinyin` and `traditional` form first (fixing cases like `冬` where raw `dictionary.json` put the rare 2-gloss homograph `鼕` *beating a drum* ahead of `winter`, or `年` where `秊` preceded `year`).
  - **Trailing register tags:** Known CC-CEDICT tags (`bound form`, `onom.`, `literary`, `archaic`, `dialect`, `coll.`, etc.) move to the **end of each line** in faint italics so all English glosses align on a single vertical scanline.
  - **Clean secondary data:** Single-gloss entries omit redundant `1.` numbering; standalone `CL:` classifier notes and `Taiwan pr.` notes sit in a quiet `.dict-meta` line; differing merged traditional characters render as a legible `trad. 鼕` tag (omitted when all entries share the same traditional form); surname-only entries fold onto a single quiet footer line (`Surname · Dōng`, or `Also used as a surname` when Pinyin is hidden); mega-entries with `> 2` rare secondary entries (e.g. `台`) fold overflow behind a `+N more` pill.
  - **Spoiler safety:** During Meaning quizzes (`section === 'quiz-meaning'`, `hidePinyin === true`), Pinyin is stripped from glosses/headers and multi-reading entries display `Reading 1`, `Reading 2`, etc. placeholders so splits remain intelligible without leaking Pinyin.

---

## 3. Architecture & Component Mapping (`app/` → `v2-prototype/`)

| Production (`app/src/`) | v2 Prototype (`v2-prototype/src/`) | Notes / Key Changes |
|---|---|---|
| `components/VocabApp.tsx` | `components/VocabApp.tsx` | Desktop pine-soot rail + mobile topbar/bottom tab bar, `⌘K` Quick Lookup modal, Dossier Drawer history stack, localStorage state + auto-seeded Anki progress. |
| `components/Dashboard.tsx` | `components/Dashboard.tsx` | Adaptive Daily Action Deck (Hanzi/Vocab split ratio bar), clickable Mastery Distribution spectrum ribbon, interactive stacked **7-Day Forecast** with click-to-inspect day drawer, segmented HSK 3.0 rows. |
| `components/BrowseView.tsx` | `components/BrowseView.tsx` | Full-text search + pill/segmented filters, compact SVG status dots, Pick Words mode with prerequisite Hanzi auto-calculation and sticky selection dock. |
| `components/ItemDetailModal.tsx` | `components/ItemDetailDrawer.tsx` | Replaced centered popup with a `500px` slide-over Dossier Drawer (bottom sheet on mobile) with a `Back` navigation stack when drilling into constituent Hanzi, Similar Characters, or Used-in-Vocab items. |
| `components/SettingsModal.tsx` + `FeedbackModal.tsx` | `components/SettingsView.tsx` | Promoted to a full-canvas 4-section view (`Study`, `Display` with live unboxed specimen preview, `Account` with Anki loader / JSON backup / inline typed-`RESET` Danger Zone, `Feedback` with local submission log). |
| `components/ItemInfoPanel.tsx` | `components/ItemInfoPanel.tsx` | Supports both `variant="margin-rail"` (Quiz Reveal) and `variant="stack"` (Lessons & Dossier Drawer), `allowTraditional` completion gate, neutral Hanzi Breakdown chips, dedicated `Traditional` row, and redesigned `CC-CEDICT` vertical list. |
| `components/QuizEngine.tsx` | `components/QuizEngine.tsx` | Full FSRS-5 dual-question engine (window of 10, spoiler shield + `Reveal all`, 900ms wrong-advance lock, `Wrap up` stash/restore, live Pinyin + smart Backspace, mobile tone bar, clickable summary chips). Removed prompt kind tag and banner traditional pill; passes `allowTraditional={isReviewFullyCompleted}`. |
| `components/LessonSession.tsx` | `components/LessonSession.tsx` | Distraction-free lesson stage, dynamic tabs, visited batch chips, swipe + keyboard nav. |
| `components/AcceptAnswerModal.tsx` | `components/AcceptAnswerModal.tsx` | Missed-meaning `+ Add & accept` modal logging reports locally via `prototypeStore.ts`. |
| `components/AudioButton.tsx` | `components/AudioButton.tsx` | Web Speech Mandarin TTS (`pill` and compact icon variants). |
| `components/LoggedOutView.tsx` | `components/LoggedOutView.tsx` | Split-screen editorial auth showcase preview. |
| *(net new)* | `components/CommandPalette.tsx` | Global `⌘K` / `Ctrl+K` instant lexicon search with keyboard nav. |
| *(net new)* | `components/Icons.tsx` | Uniform `1.75px` SVG icon library + geometric `中` `BrandSeal`. |
| *(net new)* | `components/TianzigeSpecimen.tsx` | Unboxed CJK specimen display component (`stage`, `drawer`, `preview`). |
| `lib/*.ts` (except `studyApiAuth.ts`) | `lib/*.ts` | Production logic copied verbatim (`audio.ts`, `backup.ts`, `curriculum.ts`, `fsrs.ts`, `grading.ts`, `pinyin.ts`, `types.ts`, `userDefinitions.ts`). |
| *(net new)* | `lib/forecast.ts` | 7-day forecast calculator returning Hanzi/Vocab split and clickable sample items per day. |
| *(net new)* | `lib/prototypeStore.ts` | Prototype-only localStorage persistence for feedback logs, definition reports, sample due-review seeding, and balanced Anki seed normalization (`normalizePrototypeAnkiSeed`). |
| `app/(frontend)/styles.css` | `styles/tokens.css` + `styles/app.css` | Complete token system (`tokens.css`) and responsive stylesheet (`app.css`). |

---

## 4. Guide for Porting v2 into Production (`app/`)

If the next task is shipping this v2 UI into the production Next.js + Payload CMS app in `app/`, follow this order:

1. **Fonts & Styles (`app/src/app/(frontend)/`):**
   - Load `Source Sans 3` (400/500/600/700) and `JetBrains Mono` (400/500/600) in `app/src/app/(frontend)/layout.tsx` (via `next/font/google` or Google Fonts `<link>`, matching [index.html](./index.html)).
   - Replace or merge `app/src/app/(frontend)/styles.css` with `v2-prototype/src/styles/tokens.css` + `v2-prototype/src/styles/app.css` (keep Payload admin CSS isolated in `(payload)/custom.css`).
2. **Copy UI Components & Helpers:**
   - Copy `Icons.tsx`, `TianzigeSpecimen.tsx`, `CommandPalette.tsx`, `ItemDetailDrawer.tsx`, `SettingsView.tsx`, `AudioButton.tsx`, `AcceptAnswerModal.tsx`, `BrowseView.tsx`, `Dashboard.tsx`, `ItemInfoPanel.tsx`, `LessonSession.tsx`, `LoggedOutView.tsx`, `QuizEngine.tsx`, and `lib/forecast.ts` into `app/src/`.
   - Add `'use client'` at the top of client components as required by Next.js App Router.
   - Remove unused legacy modal components (`ItemDetailModal.tsx`, `SettingsModal.tsx`, `FeedbackModal.tsx`) once replaced.
3. **Reconnect Real Backend Persistence in `VocabApp.tsx`, `SettingsView.tsx`, and `AcceptAnswerModal.tsx`:**
   - Do **not** port `prototypeStore.ts` or the prototype-only Account toggles (`Simulate logged out`, `Seed sample due reviews`).
   - Wire `VocabApp.tsx` back to the existing Payload routes in `app/src/app/study-api/`:
     - `GET /study-api/state` (hydrate profile, FSRS records, notes, settings)
     - `POST /study-api/sync` (sync reviews/lessons/settings/stats)
     - `POST /study-api/note` (save custom synonyms & personal mnemonics)
     - `POST /study-api/reset` (Danger Zone typed-`RESET` action)
     - `POST /study-api/feedback` (Settings → Feedback form submission)
     - `POST /study-api/definition-report` (`AcceptAnswerModal` "Also report for review" checkbox)
   - Reconnect `LoggedOutView` sign-in CTA to the production auth flow (keeping `app/src/lib/studyApiAuth.ts` intact).
4. **Optional Data-Pipeline Improvement:**
   - `scripts/build_dictionary.mjs` currently breaks ties between same-pinyin CC-CEDICT entries by `b.d.length - a.d.length`, which is why `鼕` precedes `冬` and `秊` precedes `年` in `data/dictionary.json`. `ItemInfoPanel.tsx` already corrects this at render time using `h.traditional` / `v.traditional`, so porting `ItemInfoPanel.tsx` handles it automatically—optionally mirror the `matchesPrimaryTrad` sort criterion in `scripts/build_dictionary.mjs` as well.
5. **Verify:**
   - Run Next.js typecheck & build inside `app/`.
   - Visually test Dark & Light modes, mobile (`390×844`) and desktop (`1280px+`), review completion Traditional gating, spoiler shielding, `⌘K` lookup, Dossier Drawer `Back` navigation, and 7-day forecast inspection.

---

## 5. Open / Optional Polish Notes

- **CC-CEDICT hidden-Pinyin labels (`Reading 1–4`):** During Meaning quizzes before Reading is answered, multi-reading CC-CEDICT entries like `差` show `Reading 1`–`Reading 4` placeholders so Pinyin isn't spoiled. The user asked what `Reading` meant and hasn't explicitly picked an alternative yet—keep as-is unless they ask to rename (e.g. `Pronunciation 1 (hidden)`), flatten, or hide CC-CEDICT until both halves complete.

---

## 6. Local Dev & Environment Notes (Windows / PowerShell 5.1)

- Use `npm.cmd` instead of `npm` in Windows PowerShell (execution policy blocks `npm.ps1`).
- Chain commands with `;` (not `&&`) in PowerShell 5.1.
- Start v2 dev server:
  ```powershell
  npm.cmd --prefix c:\Users\Justin\Desktop\coding_stuff\chinese-vocab-learner\v2-prototype run dev
  ```
- Typecheck + production build:
  ```powershell
  npm.cmd --prefix c:\Users\Justin\Desktop\coding_stuff\chinese-vocab-learner\v2-prototype run build
  ```
- Automated headless browser checks: Playwright is installed in `app/node_modules/playwright` and launches cleanly via `chromium.launch({ headless: true, channel: 'chrome' })`.
