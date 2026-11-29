---
title: Quicksand font, self-hosted
description: Self-hosts Google Font Quicksand, weight 500 for body text and 700 for headings, under docs/vendor/fonts/ with its licence and checksums.
type: plan
---

## Context

- The fourth of five launch-polish plans; follows
  [26](./26-zoom-favicon.md).
- A vendored font is a new dependency. The Lead Developer approved it on
  29 November 2026, and ADR 002 (Step 1) records the approval, per
  CLAUDE.md’s
  [Absolute minimum dependencies](../../CLAUDE.md#critical-absolute-minimum-dependencies).
- [Quicksand](https://fonts.google.com/specimen/Quicksand) is licensed
  under the [SIL Open Font License 1.1](https://openfontlicense.org/),
  which allows self-hosting. Its Reserved Font Name is “Quicksand”, so the
  files are stored exactly as Google serves them, never modified.
- Today `docs/styles/main.css` sets `font-family: system-ui, sans-serif;`
  once, on `:root`. Buttons and key caps already say `font: inherit`, and
  no rule sets a `font-weight`, so headings are bold only by the browser’s
  default and body text is 400.

## Decisions

1. **Self-host only.** The font is downloaded once into
   `docs/vendor/fonts/quicksand/`; the app never loads it from Google at
   runtime, so no visitor’s address reaches Google.
2. **One variable WOFF2, Latin subset.** Verified on 29 November 2026:
   Google’s CSS API returns the same Latin file for weights 500 and 700,
   so Quicksand ships as one variable font. Its `@font-face` declares
   `font-weight: 500 700` and the Latin `unicode-range`, so the Latin-ext
   and Vietnamese subsets are never fetched and their glyphs fall back to
   `system-ui`. The page’s text, curly quotes and ellipsis included, is
   inside the Latin range; the arrow glyphs on the key caps are not, and
   fall back as they do today.
3. **`font-display: swap`**, so text shows at once in the fallback font.
4. **Weights are named constants**: `--body-font-weight: 500` and
   `--heading-font-weight: 700` on `:root`, applied to the root and to
   `h1, h2`. Quicksand has no italic, so `.hint` is synthesised oblique.
5. **Provenance**: the source URL, Google’s file version (`v37`), the
   download date, the licence and the SHA-256 of each file are recorded in
   `docs/vendor/fonts/README.md`, with `OFL.txt` beside the files. The
   files are stored unchanged, so each has one checksum, not Three.js’s
   “as downloaded” and “as stored” pair.
6. **No preload.** A `<link rel="preload">` is left out, so the swap
   shows; the Lead Developer can ask for one later.

## Steps

### Step 1: ADR and download

- Adds `adr/002-quicksand-font.md`, `docs/vendor/fonts/quicksand/`
  holding `quicksand-latin.woff2` and `OFL.txt`, and
  `docs/vendor/fonts/README.md`. The ADR records the approval, the
  licence, that Google (US) is only the one-off source and never a runtime
  service, and that the files are unmodified.
- Sources, fetched once with `curl` (the Latin file is 28,336 bytes; the
  `v37` path is what the CSS API returned on 29 November 2026):
  - `https://fonts.gstatic.com/s/quicksand/v37/6xKtdSZaM9iE8KbpRA_hK1QNYuDyPw.woff2`
    saved as `quicksand-latin.woff2`.
  - `https://raw.githubusercontent.com/google/fonts/main/ofl/quicksand/OFL.txt`
    saved as `OFL.txt`.
  - Latin `unicode-range`: `U+0000-00FF, U+0131, U+0152-0153,
    U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329,
    U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF,
    U+FFFD`.
- Updates CLAUDE.md: the layout gains `vendor/fonts/quicksand/`; “the one
  approved dependency” becomes two, Three.js and Quicksand; the rule
  against reading `docs/vendor/` says `docs/vendor/fonts/README.md` and
  `OFL.txt` are prose and may be read, while the `.woff2` files are binary
  and never printed; Agent checks gains the font checksum check. Also
  rewords “the app’s only dependency” in `docs/vendor/three/README.md`.
- _(no observable behaviour)_

**Agent QA**

- Do: `shasum -a 256 docs/vendor/fonts/quicksand/*.woff2`.
  Expect: the checksums in `docs/vendor/fonts/README.md`.
- Do: `head -c 4 docs/vendor/fonts/quicksand/quicksand-latin.woff2 | xxd`
  (prints four bytes only).
  Expect: `774f 4632` (“wOF2”), so a real font, not an error page.

### Step 2: Use it

- Changes `docs/styles/main.css`: adds the `@font-face` for “Quicksand”
  (`src` is `../vendor/fonts/quicksand/quicksand-latin.woff2`, relative to
  the stylesheet); adds the two weight custom properties; changes the
  `:root` `font-family` to `"Quicksand", system-ui, sans-serif` and gives
  it `font-weight: var(--body-font-weight)`; adds an `h1, h2` rule setting
  `font-weight: var(--heading-font-weight)`. `.bouncy` and `.key-cap`
  already inherit, so no other rule changes.
- It should render body text in Quicksand 500 and headings in Quicksand
  700 (Manual QA 1).
- It should show fallback text at once on a slow network, then swap
  (Manual QA 2).
- It should load nothing from Google (Manual QA 3, Agent QA).
- It should keep every text inside its button or caption (Manual QA 4).

**Agent QA**

- Do: with the server running, `curl -s -o /dev/null -w "%{http_code}"`
  `/styles/main.css` and
  `/vendor/fonts/quicksand/quicksand-latin.woff2`.
  Expect: `200` for each.
- Do: `grep -rn "googleapis\|gstatic" docs/index.html docs/styles docs/src`.
  Expect: no output.

## Done when

ADR 002 is written, every Agent QA block passes, the agent checks in
CLAUDE.md pass, and the page reads in Quicksand.

## Manual QA

Preconditions: `npx serve docs -p 2222`, desktop Chrome at
`http://localhost:2222/` with the console open, hard-reloaded.

1. **Do:** inspect body text and a heading, such as “Happy International Cake
   Day!”; read “Rendered Fonts” in the
   Computed pane.
   - **Expect:** the Computed pane’s `font-weight` is 500 for body text
     and 700 for the heading, and “Rendered Fonts” lists Quicksand
     (Network resource) for both.
2. **Do:** set Network throttling to Slow 4G and hard-reload.
   - **Expect:** text shows at once, then changes to Quicksand.
3. **Do:** filter the Network panel by “google”.
   - **Expect:** no requests.
4. **Do:** check the layout at a phone-sized viewport.
   - **Expect:** no text overflows its button or caption.
5. **Do:** check the console.
   - **Expect:** no errors or warnings.

## Audit

- **2026-11-28T21:11Z** — **drafted**: split from the launch-polish
  wishlist (tmp-delt.md) as the fourth of plans 24 to 28; blocked on
  approval and an ADR.
- **2026-11-29T13:40Z** — **ruled**: the Lead Developer approved the
  Quicksand dependency (SIL OFL 1.1, WOFF2, downloaded once from Google
  Fonts, never loaded from Google at runtime); ADR 002 stays in Step 1.
- **2026-11-29T13:41Z** — **reviewed**: no Major finding. Settled Decision 2 (one
  variable Latin WOFF2, exact URLs and `unicode-range` in Step 1); named the
  `:root`, `h1, h2` and `@font-face` changes in Step 2; added weight
  constants, a Google-free grep, a WOFF2 magic-byte check and two
  criteria; fixed Manual QA 1’s unreadable weight Expect; added CLAUDE.md
  and Three.js README edits to Step 1.
- **2026-11-29T13:43Z** — **implemented**: Steps 1 and 2 done. Added `adr/002-quicksand-font.md`, `docs/vendor/fonts/README.md` and `docs/vendor/fonts/quicksand/` (`quicksand-latin.woff2`, 28,336 bytes, `wOF2` magic bytes; `OFL.txt`), both fetched with `curl` straight to their final paths. Changed `docs/styles/main.css` (`@font-face`, two weight properties, `:root` font-family and weight, `h1, h2` rule), `docs/vendor/three/README.md` (opening line reworded) and CLAUDE.md (layout, two dependencies, font-folder exception to the vendor-reading rule, Agent check 5; CLAUDE.md is git-ignored, so it is absent from the diff). Agent QA: checksums match the font README, magic bytes `774f 4632`, `200` for `/styles/main.css` and the `.woff2`, Google grep prints nothing. Manual QA unchanged. The download came before the checks, so no check was run red first.
- **2026-11-29T13:43Z** — **verified**: agent checks pass (no changed modules under `docs/src/`, no CSS line over 80 columns, files served on the Lead Developer's server on port 2222, Three.js and font checksums match their READMEs); browser not run.
- **2026-11-29T13:44Z** — **quality-checked**: Fixed: none to code (no fix-tier finding); two over-80-column prose lines in `docs/vendor/three/README.md` and `docs/vendor/fonts/README.md` (and one list item in the latter) rewrapped, wording unchanged; Deferred: the welcome dialog’s keyboard paragraph mixes ↑ ↓ (inside `unicode-range`, so Quicksand) with ← → (outside it, so `system-ui`), a small visual mismatch to judge in the browser, fixable by adding U+2190 and U+2192 to the range only if the font file holds them (unchecked, never printed); the key caps’ ⬆ ⬇ ◀ ▶ (U+2B06, U+2B07, U+25C0, U+25B6) are all outside the range, so Decision 2’s wording holds; Verified fine: `@font-face` (`src` resolves from `docs/styles/`, `font-weight: 500 700` valid, `unicode-range` identical to Step 1), cascade (`.bouncy` and `.key-cap` `font: inherit` take the root’s 500, no other `font-weight` rule, `h1, h2` rule reaches the dialogs, `.caption > h2` and `[data-cake-name]`; no `<strong>`, `<b>` or `<th>`), Manual QA 1 to 5 against the code (no edit), ADR 002 (281 words, British English, links resolve), font and Three.js README links, CLAUDE.md edits read directly, no Google reference in `docs/index.html`, `docs/styles` or `docs/src`, no Three.js scene or loop change so no Three.js sweep; agent checks 1 to 5 and every Agent QA block re-run after the last edit and pass; browser not run.
- **2026-11-29T15:10Z** — **done**: passed the Lead Developer’s manual QA, with the SVG loading words and bold button text added by hand; moved to plans/done/.
