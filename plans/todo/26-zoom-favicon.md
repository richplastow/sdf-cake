---
title: Sharp canvas at any browser zoom, and an adaptive favicon
description: Keeps the canvas equally sharp whatever the browser zoom, and tints the favicon and mobile address bar to the current cake and colour scheme.
type: plan
---

## Context

- The third of five launch-polish plans; follows
  [25](../done/25-bouncy-buttons.md).
- Browser zoom (Command + “+” / “−”) changes `window.devicePixelRatio`,
  which [main.js](../../docs/src/main.js) caps at `MAX_PIXEL_RATIO = 2`
  (`renderScaleCeilingNow()`), so at high zoom the canvas is drawn at
  fewer pixels than the screen has and looks pixelated. The adaptive
  render scale from [plan 22](../done/22-frame-cost.md) also works in
  pixels per CSS pixel.
- The favicon is a pink square, a `data:` URL in
  [index.html](../../docs/index.html).

## Decisions

1. **Cap the render scale in device pixels, not per CSS pixel**, so the
   canvas’s backing size, in device pixels, is the same at every browser
   zoom. How to get the zoom-free ratio is settled in Step 1, from
   [MDN’s `devicePixelRatio`](https://developer.mozilla.org/en-US/docs/Web/API/Window/devicePixelRatio)
   and the
   [`devicePixelContentBoxSize`](https://developer.mozilla.org/en-US/docs/Web/API/ResizeObserverEntry/devicePixelContentBoxSize)
   of a `ResizeObserver`; plan 22’s adaptive scale keeps working beneath
   that cap.
2. **The default favicon is a white circle**, an SVG `data:` URL in
   `index.html`.
3. **The favicon takes the cake’s topping colour**, or its top layer’s
   colour when it has no topping, and reverts to the white circle on a
   page with no cake. It blends between colours over a duration that is
   `_TBD_`, redrawn no more than a rate that is `_TBD_`, since browsers
   repaint the tab on every change.
4. **`<meta name="theme-color">` follows the colour scheme**, including
   plan 24’s Light, Dark and System Modes, so a phone’s address bar
   matches the page.

## Steps

### Step 1: Render scale independent of browser zoom

- Changes `docs/src/main.js` and, if the pure logic moves,
  `docs/src/scene/render-scale.js`.
- It should keep the canvas equally sharp at 50 %, 100 % and 200 % browser
  zoom (Manual QA 1).
- It should keep plan 22’s adaptive render scale working (Manual QA 2).

**Agent QA**

- Do: `node --check docs/src/main.js docs/src/scene/render-scale.js`.
  Expect: no output.

### Step 2: Adaptive favicon and theme colour

- Changes `docs/index.html`, `docs/src/main.js`; adds
  `docs/src/ui/favicon.js`.
- It should show a white circle on load and on pages with no cake (Manual
  QA 3).
- It should take the topping colour, else the top layer’s colour, of each
  cake, blending between them (Manual QA 4).
- It should tint the phone’s address bar to match Light and Dark Mode
  (Manual QA 5).

**Agent QA**

- Do: `grep -c 'name="theme-color"' docs/index.html`.
  Expect: 1 or more.
- Do: `node --check docs/src/ui/favicon.js`.
  Expect: no output.

## Open questions

- **Favicon blend duration (seconds) and maximum redraw rate (per
  second).** Owner: the Lead Developer, raised 2026-11-28.

## Done when

Every Agent QA block passes, the agent checks in CLAUDE.md pass, the
canvas looks equally sharp at every browser zoom, and the favicon follows
the cake.

## Manual QA

Preconditions: `npx serve docs -p 2222`, desktop Chrome at
`http://localhost:2222/` with the console open, hard-reloaded, on a
Retina screen.

1. **Do:** zoom the browser to 200 %, then 50 %, with Command + “+” and
   “−”; in the console, compare
   `document.querySelector("canvas").width` at each.
   - **Expect:** the cake looks as sharp at each zoom; the width in device
     pixels stays the same for the same window.
2. **Do:** at 100 % zoom, record 10 s of the presentation in the
   Performance panel, before and after this plan.
   - **Expect:** frame times match the baseline; informs, does not gate.
3. **Do:** hard-reload and look at the tab.
   - **Expect:** a white circle; it returns on the welcome and thanks
     pages.
4. **Do:** step through three cakes.
   - **Expect:** the favicon blends to each cake’s topping colour, or top
     layer’s colour where it has no topping.
5. **Do:** on an Android phone, switch between Light and Dark Mode.
   - **Expect:** the address bar matches each.
6. **Do:** check the console.
   - **Expect:** no errors or warnings.

## Audit

- **2026-11-28T21:11Z** — **drafted**: split from the launch-polish
  wishlist (tmp-delt.md) as the third of plans 24 to 28.
