---
name: Chinese Vocab v2 — The Lexicon Press
description: Progressive HSK 3.0 Mandarin Hanzi & Vocabulary trainer grounded in contemporary CJK lexicography, pine-soot ink navigation, Xuan paper surfaces, and Tiánzìgé specimen framing.
colors:
  rail-ink: "#171513"
  rail-elevated: "#24201c"
  rail-text: "#f4efe6"
  xuan-paper: "#f4f0e7"
  vellum-surface: "#fcfbf7"
  paper-subtle: "#ece7db"
  paper-border: "#dfd8c9"
  pine-soot: "#1b1917"
  ink-muted: "#5c554c"
  ink-faint: "#726a5f"
  cinnabar-hanzi: "#b52622"
  cinnabar-soft: "#f9ebea"
  qinghua-vocab: "#1a4b78"
  qinghua-soft: "#eaf1f8"
  ochre-burned: "#9a6012"
  celadon-correct: "#177245"
  vermilion-incorrect: "#c63022"
  reading-ink: "#1a1816"
typography:
  page-title:
    fontFamily: "Source Sans 3, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1.6rem"
    fontWeight: 600
    lineHeight: 1.18
    letterSpacing: "-0.025em"
  section-title:
    fontFamily: "Source Sans 3, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1.02rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Source Sans 3, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.94rem"
    fontWeight: 400
    lineHeight: 1.5
  cjk-stage:
    fontFamily: "PingFang SC, Hiragino Sans GB, Noto Sans SC, Microsoft YaHei, sans-serif"
    fontSize: "4.9rem"
    fontWeight: 400
    lineHeight: 1
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "0.78rem"
    fontWeight: 500
    lineHeight: 1.2
rounded:
  sm: "6px"
  md: "10px"
  lg: "14px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.pine-soot}"
    textColor: "{colors.vellum-surface}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "38px"
  button-hanzi:
    backgroundColor: "{colors.cinnabar-hanzi}"
    textColor: "{colors.vellum-surface}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "38px"
  button-vocab:
    backgroundColor: "{colors.qinghua-vocab}"
    textColor: "{colors.vellum-surface}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "38px"
  term-seal-hanzi:
    backgroundColor: "{colors.cinnabar-hanzi}"
    textColor: "{colors.vellum-surface}"
    rounded: "5px"
    padding: "3px 10px"
  term-seal-vocab:
    backgroundColor: "{colors.qinghua-vocab}"
    textColor: "{colors.vellum-surface}"
    rounded: "5px"
    padding: "3px 10px"
---

# Design System: Chinese Vocab v2 — The Lexicon Press

## Overview
**Creative North Star: "The Lexicon Press"**

Chinese Vocab v2 treats daily Mandarin study as precision lexicography rather than gamified trivia. A committed warm pine-soot navigation rail anchors the desktop workspace beside calm Xuan rice-paper grounds and vellum surfaces, giving the interface unmistakable architectural weight without competing with the Chinese characters themselves. During active lessons and FSRS-5 review sessions, all workspace navigation recedes so the full-bleed stage and Tiánzìgé (田字格) character specimen grid command total focus.

This system explicitly rejects two category ruts: cartoonish gamification (mascots, XP confetti, neon progress rings) and flat wireframe SaaS chrome (monochrome bordered stacks, raw browser dropdowns, and modal-on-modal dialogs).

**Key Characteristics:**
- Committed pine-soot left rail (`240px` desktop) collapsing into a thumb-zone bottom tab bar on phones (`<820px`).
- Strict semantic color dual-coding: Cinnabar seal red exclusively for Hanzi, Qinghua cobalt blue exclusively for Vocabulary, Ochre gold exclusively for Burned mastery.
- Subtle Tiánzìgé (田字格) crosshair frames on character specimens across the study stage, dossier header, and live typography preview.
- High-contrast Meaning (light vellum) versus Reading (deep pine-soot ink) prompt strip preserved across both light and dark themes for instant peripheral recall cueing.

## Colors
Restrained warm paper and ink neutrals carry structure, while five high-contrast semantic pigments do real informational work.

### Primary & Semantic Roles
- **Cinnabar Seal Red** (`#b52622`, soft `#f9ebea`, dark `#c2322d`): Reserved strictly for single Hanzi items, Hanzi lesson banners, Hanzi forecast segments, and the geometric `中` brand seal.
- **Qinghua Porcelain Blue** (`#1a4b78`, soft `#eaf1f8`, dark `#235c8e`): Reserved strictly for Vocabulary items, Vocab lesson banners, Vocab forecast segments, active toggle switches, and focus indicators.
- **Aged Ochre Gold** (`#9a6012`, soft `#fbf3e2`, dark `#e3ab4f`): Reserved strictly for Burned FSRS mastery (`S >= 180d`, `elapsed >= 90d`) and streak flame markers.
- **Celadon Jade** (`#177245`, soft `#e8f5ee`, dark `#1e8752`): Correct review validation and active review badges.
- **Vermilion Alert** (`#c63022`, soft `#fdeceb`, dark `#d23d2f`): Incorrect review validation, sync warning banners, and destructive Danger Zone controls.

### Neutral
- **Pine-Soot Rail** (`#171513` light / `#0c0b0a` dark): Persistent left navigation rail and mobile header spine.
- **Xuan Paper Ground** (`#f4f0e7` light / `#131210` dark): Main workspace background canvas.
- **Vellum Surface** (`#fcfbf7` light / `#1b1917` dark): Primary content panels, cards, drawers, and inputs.
- **Ink Text Scale** (`#1b1917`, `#5c554c`, `#726a5f` in light; `#f2ede4`, `#b0a79a`, `#8c8378` in dark): Tuned to clear WCAG AA contrast (≥4.5:1) across both Xuan paper and vellum surfaces.

### Named Rules
**The Unmistakable Prompt Rule.** Meaning prompts always render on light vellum (`#fcfbf7` / `#ebe4d6` in dark) and Reading prompts always render on deep ink (`#1a1816` / `#090807` in dark) with clean `Meaning` / `Pinyin` labels (banner color already signals Hanzi vs Vocab), so learners never confuse input mode even at high review speed.

**The Pigment Ownership Rule.** Never use Cinnabar or Qinghua purely as decorative accents. Every red element must refer to Hanzi (or the `中` brand mark); every blue element must refer to Vocabulary or active system selection.

## Typography
**UI Sans:** Source Sans 3 (with system sans fallback) — chosen specifically for clean tone-marked Pinyin diacritics (`ā á ǎ à ǖ ǘ ǚ ǜ`), balanced humanist legibility at compact Operate densities, and native harmony with Noto Sans SC / Source Han Sans.
**CJK Specimen:** User-selectable via Settings (`Sans`: PingFang SC / Noto Sans SC; `Serif`: Songti SC / Noto Serif SC; `Kai`: Kaiti SC / LXGW WenKai Screen) with selectable stroke weights (`Light`, `Regular`, `Bold`) previewed live in Settings.
**Monospace:** JetBrains Mono for queue indices, session counters (`3/12`), FSRS metrics, and keyboard shortcut caps (`⌘K`, `F`, `J`, `↵`).

### Hierarchy
- **Page Title** (600, `1.6rem`, line-height `1.18`, tracking `-0.025em`): One per workspace view, paired with a single muted metadata subtitle.
- **Section Title** (600, `1.02rem`, line-height `1.3`, tracking `-0.015em`): Anchors workspace bands with `32px` above and `12px` below.
- **CJK Stage Specimen** (dynamic weight, `4.9rem` Hanzi / `4.1rem` Vocab / `3rem` long Vocab, line-height `1`): Centered inside Tiánzìgé cells on the full-bleed study banner.
- **Body & Definitions** (400–600, `0.94rem`–`1.12rem`, max measure `65ch` for explanations and notes).

## Layout
- **Desktop (`> 820px`):** `240px` sticky pine-soot rail + fluid workspace canvas (`max-width: 960px`, `36px 40px 80px` padding).
- **Tablet (`<= 900px`):** Action deck collapses from `1.15fr 1fr` to 1 column; Settings sidebar switches to horizontal scrolling tabs.
- **Phone (`<= 820px`):** Rail switches to a compact `58px` dark topbar (brand + quick search) and a fixed 4-column bottom tab bar (`Today`, `Lexicon`, `Pick`, `Settings`) with safe-area insets. Study stage scales Tiánzìgé cells down (`88px` Hanzi / `72px` Vocab) so the banner, prompt strip, input, and mobile tone bar stay comfortably above the virtual keyboard.

## Elevation & Depth
Warm ink-tinted elevation steps distinguish interactive chrome from grounded paper panels without harsh halos:
- **Shadow XS** (`0 1px 2px rgba(27, 25, 23, 0.05)`): Buttons and surface panels.
- **Shadow SM** (`0 2px 6px rgba(27, 25, 23, 0.06), 0 1px 2px rgba(27, 25, 23, 0.04)`): Primary Daily Action Deck cards and Session Summary card.
- **Shadow Drawer** (`-12px 0 36px rgba(27, 25, 23, 0.14)`): Slide-over Character Dossier Drawer.

## Shapes
- **Small (`6px`):** Buttons, inputs, segmented controls, component tiles, and Tiánzìgé drawer cells.
- **Medium (`10px`):** Surface panels, Daily Action Deck cards, answer input field, and lesson content cards.
- **Large (`14px`):** Focused dialogs, Quick Lookup palette, and Session Summary card.
- **Pill (`999px`):** Filter chips, status badges, split indicators, and toggle tracks.

## Components
- **Character Specimen (`TianzigeSpecimen`):** Clean, unboxed CJK typography sized for `stage`, `drawer`, and `preview` contexts so strokes command attention without framing boxes.
- **Two-Tone Tinted Margin Reveal (`ItemInfoPanel`):** Quiz reveal card pairing a recessed `124px` left label gutter (`--surface-subtle`) with crisp right content (`--surface`), ordering **Meaning** above **Reading**, neutral component **Breakdown** chips for Hanzi (no role color coding or etymology prose), highlighted **Examples** with an inline Pinyin eye toggle, a dedicated **Traditional** row below Examples/Breakdown (shown in quizzes only after both Reading and Meaning are answered correctly, when toggled on and differing from simplified), and an auto-shown **CC-CEDICT** row in a calm, single-column vertical list (primary reading/form first, trailing muted register tags, clear `Reading 1`/`Reading 2` labels when Pinyin is hidden, and quiet surname/overflow footers).
- **Character Dossier Drawer (`ItemDetailDrawer`):** `500px` right slide-over (bottom sheet on mobile) with a **navigation history stack** (`Back to <previous term>`) so drilling into constituent Hanzi or Similar Characters never loses context.
- **Interactive 7-Day Forecast (`Dashboard`):** Stacked Cinnabar (Hanzi) + Qinghua (Vocab) bars; clicking any day expands an inline detail band listing that day's split and clickable upcoming items.
- **Quick Lookup Palette (`CommandPalette`):** `⌘K` / `Ctrl+K` keyboard-navigable jump search across all 14,000+ curriculum entries and custom user synonyms.
- **Full-Canvas Settings (`SettingsView`):** Four-section in-shell settings workspace with a live CJK typography specimen preview, inline Danger Zone reset confirmation (zero nested modals), and local Feedback/Definition Report log.
- **Custom SVG Iconography (`Icons.tsx`):** Uniform `1.75px` stroke-weight vector icons across all chrome, badges, and controls; zero raw Unicode glyphs or emojis standing in for UI icons.

## Do's and Don'ts
### Do:
- **Do** use `term-seal--hanzi` (`#b52622`) for single characters and `term-seal--vocab` (`#1a4b78`) for vocabulary words everywhere they appear.
- **Do** keep `font-variant-numeric: tabular-nums` on every review counter, forecast bar number, HSK ratio, and FSRS stability readout.
- **Do** preserve keyboard-first review flow (`Enter` submit/next, `Backspace` retry, `F` info toggle, `J` audio playback, `⌘K` global lookup).
- **Do** preserve spoiler shielding in Meaning/Reading quiz reveals until both halves of an item pass or the learner clicks `Reveal all`.

### Don't:
- **Don't** place eyebrow/kicker labels above headings, nest cards inside cards, or put colored vertical accent bars on one side of a rounded box.
- **Don't** revert Settings or Item Inspection back into cramped modal-on-modal popups.
- **Don't** substitute Unicode characters (`★`, `✓`, `×`, `↺`, `→`) for SVG icons in buttons or status badges.
- **Don't** lower input font size below `16px` on mobile breakpoints (prevents iOS Safari auto-zoom).
