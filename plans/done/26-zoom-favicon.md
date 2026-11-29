---
title: Sharp canvas at any browser zoom, and an adaptive favicon
description: Keeps the canvas equally sharp whatever the browser zoom, and tints the favicon and mobile address bar to the current cake and colour scheme.
type: plan
---

## Context

- The third of five launch-polish plans; follows
  [25](./25-bouncy-buttons.md).
- Browser zoom (Command + “+” / “−”) changes `window.devicePixelRatio`,
  which [main.js](../../docs/src/main.js) caps at `MAX_PIXEL_RATIO = 2`
  (`renderScaleCeilingNow()`), so at high zoom the canvas is drawn at
  fewer pixels than the screen has and looks pixelated. The adaptive
  render scale from [plan 22](./22-frame-cost.md) also works in
  pixels per CSS pixel.
- The favicon is a pink square, a `data:` URL in
  [index.html](../../docs/index.html).

## Decisions

1. **Cap the render scale in device pixels, not per CSS pixel**, so the
   canvas’s backing size, in device pixels, is the same at every browser
   zoom. Browsers expose no zoom-free ratio: per
   [MDN’s `devicePixelRatio`](https://developer.mozilla.org/en-US/docs/Web/API/Window/devicePixelRatio),
   page zoom changes `devicePixelRatio`, and nothing separates that from a
   move to another display. The
   [`devicePixelContentBoxSize`](https://developer.mozilla.org/en-US/docs/Web/API/ResizeObserverEntry/devicePixelContentBoxSize)
   of a `ResizeObserver` is the same product, the CSS size times that
   ratio, and MDN marks it “Limited availability”, so the app does not rely
   on it. Step 1 sets out the method; plan 22’s adaptive scale keeps
   working beneath the cap.
2. **The default favicon is a white circle**, an SVG `data:` URL in
   `index.html`.
3. **The favicon takes the cake’s topping colour**, or its top layer’s
   colour when it has no topping or an invisible one (`isInvisible`), and
   reverts to the white circle on a page with no cake: the welcome page
   and the interludes. It reads the recipe, not the reveal slider’s stop.
   It blends in sRGB channels between colours over
   `FAVICON_BLEND_SECONDS`, 0.6 s, and is redrawn at most
   `FAVICON_MAX_REDRAWS_PER_SECOND`, 10, since browsers repaint the tab on
   every change.
4. **`<meta name="theme-color">` follows the colour scheme**, including
   plan 24’s Light, Dark and System Modes, so a phone’s address bar
   matches the page. One tag; main.js sets its `content` to the body’s
   computed `background-color`, so `--page-color` stays the one source, at
   load, on each Mode cycle and when the system scheme changes. It does not
   blend: the browser eases the bar itself.

## Steps

### Step 1: Render scale independent of browser zoom

- Changes `docs/src/main.js` and `docs/src/scene/render-scale.js`.
- **The method** (Decision 1). The reference ratio is the lowest
  `devicePixelRatio` seen this session, from load, taken as the ratio at
  100 % zoom. The controller keeps its units, now pixels per *reference*
  CSS pixel (the CSS pixel at the reference ratio), so `START_RENDER_SCALE`,
  `MIN_RENDER_SCALE` and `MAX_PIXEL_RATIO` keep their values and the
  controller itself is unchanged. Four pure functions in `render-scale.js`,
  arguments A-Z:
  - `createZoomState(ratio)` returns `{ lowestRatio: ratio }`.
  - `stepLowestRatio(ratio, state)` lowers `state.lowestRatio` to `ratio`
    in place when `ratio` is lower, and returns the factor
    `ratio / previous`, else 1. The loop multiplies the controller’s
    `scale` by it, so a zoom out below any seen keeps the same share of the
    device’s pixels. It allocates nothing.
  - `renderScaleCeilingOf(lowestRatio, maxRatio)` returns the smaller.
  - `drawnPixelRatioOf(lowestRatio, ratio, scale)` returns
    `scale * ratio / lowestRatio`, the pixel ratio per actual CSS pixel
    that `renderer.setPixelRatio()` takes.
- In `main.js`, one helper reads `window.devicePixelRatio` (its only
  reader), steps the zoom state, and serves both `resize()` and the
  animation loop, which today each call `renderScaleCeilingNow()`. The
  `MAX_PIXEL_RATIO` comment then says per reference CSS pixel.
- Worked through: a Retina screen loaded at 100 % has a reference of 2 and
  a ceiling of 2; at 200 % zoom the ratio is 4, so the canvas draws at up to
  4 per CSS pixel, the device’s own pixels, as it does at 100 %. A phone at
  a constant 3 has a ceiling of 2, drawn at 2 per CSS pixel, as today.
- Where it falls short, by design, with no browser API needed and so the
  same in Chrome, Firefox and Safari: a page loaded already zoomed in
  (browsers keep zoom per site) takes that ratio as its reference and
  draws as it does today, until the visitor zooms out once; and moving a
  window to a lower-density display lowers the reference the same way.
- It should keep the canvas equally sharp at 50 %, 100 % and 200 % browser
  zoom (Manual QA 1).
- It should draw a page loaded zoomed in as it does today, and sharpen it
  after one zoom out (Manual QA 2).
- It should keep the ceiling on high-density screens: a phone’s stays 2
  (Agent QA 2).
- It should keep plan 22’s adaptive render scale working (Manual QA 3).

**Agent QA**

1. Do: `node --check docs/src/main.js docs/src/scene/render-scale.js`.
   Expect: no output.
2. Do:

   ```sh
   node --input-type=module -e '
   import {
     createZoomState, drawnPixelRatioOf, renderScaleCeilingOf,
     stepLowestRatio,
   } from "./docs/src/scene/render-scale.js";
   const z = createZoomState(2);
   const got = JSON.stringify([
     stepLowestRatio(2, z), stepLowestRatio(4, z), z.lowestRatio,
     stepLowestRatio(1, z), z.lowestRatio, stepLowestRatio(1, z),
     stepLowestRatio(2, z),
     renderScaleCeilingOf(2, 2), renderScaleCeilingOf(3, 2),
     renderScaleCeilingOf(1, 2),
     drawnPixelRatioOf(2, 2, 1), drawnPixelRatioOf(2, 4, 1),
     drawnPixelRatioOf(2, 1, 1), drawnPixelRatioOf(3, 3, 2),
   ]);
   console.log(got === "[1,1,2,0.5,1,1,1,2,2,1,1,2,0.5,2]" ? "pass" : got);
   '
   ```

   Expect: `pass`.
3. Do: `grep -c "devicePixelRatio" docs/src/main.js`.
   Expect: `1`, the one helper.

### Step 2: Adaptive favicon and theme colour

- Changes `docs/index.html` (the `<link rel="icon">` becomes the SVG white
  circle, and one `<meta name="theme-color">` is added) and
  `docs/src/main.js`.
- Adds `docs/src/ui/favicon-color.js`, pure, importing only
  `../cake/materials.js`, and `docs/src/ui/favicon.js`, which owns the
  `<link>` and imports it. Arguments A-Z:
  - `faviconColorOf(recipe)` returns an sRGB `#rrggbb`: `#ffffff` for
    `null`, else the topping’s material colour, else the last layer’s.
  - `createFaviconState(hex)`, `faviconHexOf(state)`,
    `retargetFavicon(hex, state)` (blends on from the colour now shown)
    and `stepFavicon(deltaSeconds, state)`, which advances the blend and
    returns true when a redraw is due: the colour has changed and
    `1 / FAVICON_MAX_REDRAWS_PER_SECOND` has passed since the last. It
    allocates nothing; the hex string is made only when a redraw is due.
- main.js retargets the favicon in `goToPage()` (the page’s recipe on a
  cake page, `null` otherwise) and steps it in the animation loop.
- It should show a white circle on load and on pages with no cake (Manual
  QA 4).
- It should take the topping colour, else the top layer’s colour, of each
  cake, blending between them, redrawn at most 10 times a second (Agent QA
  3, Manual QA 5).
- It should tint the phone’s address bar to match Light and Dark Mode
  (Manual QA 6).

**Agent QA**

1. Do: `grep -c 'name="theme-color"' docs/index.html`.
   Expect: `1`.
2. Do: `grep -c 'image/svg+xml' docs/index.html`, then
   `grep -c 'image/png' docs/index.html`.
   Expect: `1`, then `0`: the PNG pink square is gone.
3. Do:

   ```sh
   node --input-type=module -e '
   import { MATERIALS } from "./docs/src/cake/materials.js";
   import {
     createFaviconState, faviconColorOf, faviconHexOf, retargetFavicon,
     stepFavicon,
   } from "./docs/src/ui/favicon-color.js";
   const out = [];
   const layers = [{ material: "sponge" }, { material: "chocolateSponge" }];
   out.push(faviconColorOf(null));
   out.push(faviconColorOf({ layers, topping: { material: "jam" } }));
   out.push(faviconColorOf({
     layers, topping: { isInvisible: true, material: "jam" },
   }));
   out.push(faviconColorOf({ layers, topping: null }));
   let s = createFaviconState("#ffffff");
   retargetFavicon("#000000", s);
   out.push(stepFavicon(0.3, s), faviconHexOf(s));
   out.push(stepFavicon(0.3, s), faviconHexOf(s), stepFavicon(0.2, s));
   s = createFaviconState("#ffffff");
   retargetFavicon("#000000", s);
   out.push(stepFavicon(0.05, s), stepFavicon(0.06, s));
   stepFavicon(10, s);
   out.push(faviconHexOf(s));
   s = createFaviconState("#ffffff");
   retargetFavicon("#000000", s);
   stepFavicon(0.3, s);
   retargetFavicon("#ffffff", s);
   out.push(faviconHexOf(s));
   stepFavicon(0.6, s);
   out.push(faviconHexOf(s));
   const want = [
     "#ffffff", MATERIALS.jam.color, MATERIALS.chocolateSponge.color,
     MATERIALS.chocolateSponge.color, true, "#808080", true, "#000000",
     false, false, true, "#000000", "#808080", "#ffffff",
   ];
   console.log(JSON.stringify(out) === JSON.stringify(want) ? "pass" : out);
   '
   ```

   Expect: `pass`: the white default, the topping’s colour, the top layer’s
   for an invisible and an absent topping, the midpoint after 0.3 s, the
   target after 0.6 s, no redraw before 0.1 s or once settled, a clamp
   past the end, and a retarget that starts from the colour shown.
4. Do: `node --check docs/src/ui/favicon-color.js docs/src/ui/favicon.js`.
   Expect: no output.

## Open questions

None.

## Done when

Every Agent QA block passes, the agent checks in CLAUDE.md pass, the
canvas looks equally sharp at every browser zoom, and the favicon follows
the cake.

## Manual QA

Preconditions: `npx serve docs -p 2222`, desktop Chrome at
`http://localhost:2222/` with the console open and docked where it stays,
on a Retina screen. Reset the zoom to 100 % (Command + 0) before each
hard reload, since the page takes its 100 % ratio from its load.

1. **Do:** hard-reload at 100 %, then zoom to 200 %, then 50 %, with
   Command + “+” and “−”, without resizing the window; in the console,
   compare `document.querySelector("canvas").width` at each.
   - **Expect:** the cake looks as sharp at each zoom; the width in device
     pixels stays the same to within a few pixels, as CSS sizes are
     fractional at some zooms.
2. **Do:** zoom to 200 %, hard-reload, then zoom out to 100 %, then back
   to 200 %.
   - **Expect:** after the reload the cake looks as it does on the live
     site at 200 %; after zooming out, and back in, it is sharp at 200 %.
3. **Do:** at 100 % zoom, record 10 s of the presentation in the
   Performance panel on `http://localhost:2222/`, and again on the live
   site, `https://richplastow.com/sdf-cake/`, which is the baseline.
   - **Expect:** frame times match the baseline; informs, does not gate.
4. **Do:** hard-reload and look at the tab.
   - **Expect:** a white circle; it returns, blending, on the welcome,
     fun-facts and thanks pages.
5. **Do:** step to `#1`, `#pancake` and `#pepionkh-honey-cake`.
   - **Expect:** the favicon blends over about half a second to each
     cake’s colour: Black Forest’s cream topping, the pancake’s own top
     layer (no topping), and the honey cake’s flatbread layer (an
     invisible topping).
6. **Do:** on an Android phone, switch between Light and Dark Mode.
   - **Expect:** the address bar matches each.
7. **Do:** check the console.
   - **Expect:** no errors or warnings.
8. **Do:** if Safari is to hand, open the page and look at the tab.
   - **Expect:** informs, does not gate: either the white circle, or no icon
     if Safari ignores an SVG `data:` URL favicon, which is a ruling for the
     Lead Developer.

## Audit

- **2026-11-28T21:11Z** — **drafted**: split from the launch-polish
  wishlist (tmp-delt.md) as the third of plans 24 to 28.
- **2026-11-29T13:15Z** — **ruled**: the Lead Developer, 29 November 2026, settled the
  open question: the favicon blends over 0.6 s and is redrawn at most 10
  times a second; folded into Decision 3.
- **2026-11-29T13:15Z** — **reviewed**: no Major finding. Step 1 now holds the zoom
  method (lowest `devicePixelRatio` seen as the 100 % reference, controller
  units unchanged, four pure functions, Agent QA 2 and 3, mutation-checked),
  Decision 1 cites why `devicePixelContentBoxSize` is not used; Decision 3
  covers the invisible topping and the interludes; Decision 4 names its
  colour source; pure favicon logic split into `favicon-color.js` with
  Agent QA 3; Manual QA gained a load-zoomed step and a Safari info step,
  and takes its baseline from the live site.
- **2026-11-29T13:18Z** — **implemented**: Step 1 and Step 2 built. Touched `docs/src/main.js` (readPixelRatio() as the one `devicePixelRatio` reader, zoom state, `drawnRenderScale` replaced by `drawnPixelRatio`, favicon retarget in goToPage() and step in the loop, theme-color meta synced at load, on a Mode cycle and on the system scheme change), `docs/src/scene/render-scale.js` (four zoom functions, comments say per reference CSS pixel), `docs/index.html` (SVG white circle, one theme-color meta) and new `docs/src/ui/favicon-color.js` and `docs/src/ui/favicon.js`. Agent QA 1.1 to 1.3 and 2.1 to 2.4 pass; Step 2 check was seen failing first (module not found); Manual QA unchanged.
- **2026-11-29T13:18Z** — **verified**: agent checks pass: 4 changed modules parse, no long lines bar the favicon `data:` URL, all files served on the Lead Developer’s server (pid 59826), vendored checksums match; browser not run.
- **2026-11-29T13:20Z** — **quality-checked**: Fixed: none at fix tier; polish of new code only: `favicon.js` dropped `START_HEX`, which duplicated the white of `faviconColorOf(null)` (now the one source for the starting colour); Deferred: (1) `readPixelRatio()` multiplies `renderScaleState.scale` on a new low without scaling `trialFromScale`, so a revert during an active raise trial, at the instant of a new-low zoom out, returns to the old unit once and the next frame’s ceiling clamp corrects any excess (rare, one trial, no failure beyond a brief share jump; fix would be a controller method); (2) a scale scaled below `MIN_RENDER_SCALE` stays there until the next slow-frame judgement lifts it, same device-pixel share as before the zoom, so by design; (3) no Agent QA exercises `favicon.js` beyond `node --check`, since it needs the DOM; Verified fine: per-frame path (`favicon.step()`, `stepFavicon()`, `stepLowestRatio()`, `readPixelRatio()`, `drawnPixelRatioOf()` allocate nothing; the hex string and `data:` URL are made only on a due redraw; no `getComputedStyle` outside load, `cycleColorScheme()` and the `darkScheme` handler); order at load (`zoomState` is made by `loadPixelRatio` before any `renderScaleCeilingNow()`, and `resize()` and `renderFrame()` call `readPixelRatio()` first); `isDirty` holds until a redraw at full progress; `devicePixelRatio` read once in `main.js`; `body` background has no CSS transition, so `syncThemeColor()` reads the settled colour; `index.html` theme-color start `#181818` matches dark `--page-color`; no scene resources created or removed, so no disposal change; pure-function mutants (reversed factor, `max` for `min`, swapped drawn-ratio terms, `isDirty` always false or true, `<=` rate check, dropped from-colour update, ignored `isInvisible`, unclamped blend) all caught by Agent QA 1.2 and 2.3, one equivalent (`>=` to `>` in `stepLowestRatio()`, equal ratios give factor 1 and no change either way); Agent QA 1.1 to 1.3 and 2.1 to 2.4 pass after the last edit; browser not run.
- **2026-11-29T13:33Z** — **done**: passed the Lead Developer’s manual QA; moved to plans/done/.
