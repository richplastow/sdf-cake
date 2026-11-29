---
title: Quicksand font, self-hosted
description: Self-hosts Google Font Quicksand, weight 500 for body text and 700 for headings, under docs/vendor/fonts/ with its licence and checksums.
type: plan
---

## Context

- The fourth of five launch-polish plans; follows
  [26](../done/26-zoom-favicon.md).
- **Blocked:** a vendored font is a new dependency, which needs the Lead
  Developer’s explicit approval and an ADR, per CLAUDE.md’s
  [Absolute minimum dependencies](../../CLAUDE.md#critical-absolute-minimum-dependencies).
- [Quicksand](https://fonts.google.com/specimen/Quicksand) is licensed
  under the [SIL Open Font License 1.1](https://openfontlicense.org/),
  which allows self-hosting.

## Decisions

1. **Self-host only.** The font is downloaded once into
   `docs/vendor/fonts/quicksand/`; the app never loads it from Google at
   runtime, so no visitor’s address reaches Google.
2. **WOFF2, Latin subset.** Prefer one variable font covering weights 500
   and 700, if Google ships Quicksand as one; otherwise one static file
   per weight. Verified in Step 1.
3. **`font-display: swap`**, so text shows at once in the fallback font.
4. **Provenance as for Three.js**: the source URL, licence and SHA-256 of
   each file recorded in `docs/vendor/fonts/README.md`, with the `OFL.txt`
   beside the files.

## Steps

### Step 1: ADR and download

- Adds `adr/002-quicksand-font.md`, `docs/vendor/fonts/quicksand/*.woff2`,
  `docs/vendor/fonts/quicksand/OFL.txt` and `docs/vendor/fonts/README.md`;
  updates CLAUDE.md’s layout and dependency list.
- _(no observable behaviour)_

**Agent QA**

- Do: `shasum -a 256 docs/vendor/fonts/quicksand/*.woff2`.
  Expect: the checksums in `docs/vendor/fonts/README.md`.

### Step 2: Use it

- Changes `docs/styles/main.css`.
- It should render body text in Quicksand 500 and headings in Quicksand
  700 (Manual QA 1).
- It should show fallback text at once on a slow network, then swap
  (Manual QA 2).

**Agent QA**

- Do: with the server running, `curl -s -o /dev/null -w "%{http_code}"`
  each font file.
  Expect: `200`.

## Done when

The ADR is approved, every Agent QA block passes, the agent checks in
CLAUDE.md pass, and the page reads in Quicksand.

## Manual QA

Preconditions: `npx serve docs -p 2222`, desktop Chrome at
`http://localhost:2222/` with the console open, hard-reloaded.

1. **Do:** inspect body text and a heading; read “Rendered Fonts” in the
   Computed pane.
   - **Expect:** Quicksand at 500 and 700.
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
