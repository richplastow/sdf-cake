---
title: Mobile shader compile and loading screen
description: Makes the shader link on Android by inlining the field once per call site, shows a loading screen while it compiles, and raises the cake above the caption.
type: plan
---

## Context

- Delivers a cake on Android phones and tablets, which showed a blank
  canvas, plus a loading screen while the shader compiles and a cake set
  higher in a portrait view, clear of the caption and toolbar.
- Diagnosed on a Galaxy Z Flip4 over wireless `adb` (28 November 2026):
  `THREE.WebGLProgram: Shader Error 0 - VALIDATE_STATUS false` with an
  empty program log, then `CONTEXT_LOST_WEBGL`. A link that fails with no
  log and loses the context is the driver's compiler crashing, which
  Inigo Quilez's
  [normals article](https://iquilezles.org/articles/normalsSDF/) names:
  inlining the field at every call "can crash the shader compiler (often
  happens in WebGL)".
- GLSL has no real calls, so the driver inlined `cakeFieldOf()` about 24
  times: 4 per normal, and `throughTranslucent()`, with its own march,
  normal and shading, at three call sites.
- Follows [Plan 21](./21-uniform-budget.md), whose start-up log
  this extends; [Plan 22](../todo/22-frame-cost.md) builds on the code this
  plan leaves.
- Written after the work, as a record: the steps below are what was
  built.

## Decisions

1. **A zero the compiler cannot prove.** `normalAt()`'s four reads and
   main()'s passes loop from `min(decorationCount, 0)`, as the article's
   `ZERO` does, so neither loop is unrolled. No new uniform.
2. **Two passes in main().** Pass 0 marches from the camera and shades
   the hit; pass 1, only beneath a translucent part, marches the
   refracted ray with the part hidden and shades the part beneath.
   march() takes what is hidden, a step factor and a step limit, so the
   glaze's march (factor 1, `GLAZE_MARCH_STEPS`) shares it;
   throughTranslucent() only blends. `cakeFieldOf()` is inlined 3 times,
   `shadeAt()` once. The look is unchanged.
3. **Compile before anything runs.** main.js awaits Three.js's
   `compileAsync()`, which polls without blocking where the browser
   offers `KHR_parallel_shader_compile`, before any listener, dialog or
   autoplay starts, and logs
   `Fragment uniforms: <n> of <limit> vectors; compiled and linked in <ms> ms`.
4. **A loading screen in the HTML**, last in `docs/index.html`, opaque,
   with a spinner and "Baking cakes…". It fades once a frame after the
   first arrives within `LOADING_STEADY_FRAME_SECONDS` (0.25 s), as a GPU
   can stall for seconds on the first draw: the background over
   `--loading-fade-duration` (1 s), the spinner and words four times
   faster. A lost context or a failed link swaps them for an apology and
   never starts the animation loop.
5. **The cake raised by an off-centre frustum.** `setViewOffset()` shifts
   the picture up while the cake still turns and zooms about its centre:
   `CAKE_RAISE_SHARE` 0.1 of the view's height, `GUESS_CAKE_RAISE_SHARE`
   0.05 on a guess page, which has no caption, springing between them at
   the camera's pace. cakeRaiseOf() caps it at the room above a sphere
   fitted to the width, so a landscape view is not raised.

## Steps

### Step 1: The normals loop

- Changed normalAt() in `docs/src/raymarch/fragment.js` (Decision 1).
- It should link on the Galaxy Z Flip4 (Manual QA 1).

### Step 2: Two passes in main()

- Changed march(), throughTranslucent() and main(), and added
  marchStepFactor(), in `docs/src/raymarch/fragment.js`; removed the
  now unused cakeField() from `docs/src/sdf/cake.js` (Decision 2).
- It should leave every glaze, topping and layer looking as on the live
  site (Manual QA 3).
- It should cut the phone's compile and link time (Manual QA 1).

**Agent QA**

1. Do: `grep -n "cakeFieldOf(" docs/src/raymarch/fragment.js | grep -vc "//"`
   Expect: `3` call sites: the shadow ray, the march and the normal
2. Do: `grep -rn "cakeField(" docs/src`
   Expect: nothing

### Step 3: Compile first, behind a loading screen

- Changed `docs/src/main.js`, `docs/index.html` and
  `docs/styles/main.css` (Decisions 3 and 4).
- It should cover the page until frames come steadily, then fade (Manual
  QA 2).

### Step 4: The cake raised

- Added cakeRaiseOf() to `docs/src/camera/fit.js`; changed
  `docs/src/main.js` (Decision 5).
- It should raise the cake 10%, or 5% on a guess page, in portrait only
  (Manual QA 4).

**Agent QA**

1. Do: `node --input-type=module -e 'import { cakeRaiseOf } from "./docs/src/camera/fit.js"; console.log(cakeRaiseOf(390, 844, 0.2), cakeRaiseOf(1440, 900, 0.2), cakeRaiseOf(700, 800, 0.2));'`
   Expect: `168.8 0 50`

## Done when

Every Agent QA block passes, the agent checks in CLAUDE.md pass, and the
Galaxy Z Flip4 draws the cake behind the loading screen.

## Manual QA

Preconditions: `npx serve docs -p 2222` on the Mac; the phone paired
over wireless `adb`, with
`adb -s <IP:port> reverse tcp:2222 tcp:2222`, and inspected from
`chrome://inspect/#devices`.

1. **Do:** On the phone, hard-reload
   `http://localhost:2222/#pepionkh-honey-cake` five times.
   - **Expect:** The cake each time; the console's
     `compiled and linked in … ms` well under the 5,000 to 5,500 ms that
     Steps 1 and 3 alone gave.
2. **Do:** Watch the load on the phone and on the Mac.
   - **Expect:** The loading screen until the cake is drawn; the spinner
     and words gone in about a quarter of a second, the background in
     about one.
3. **Do:** On the Mac, compare `#2`, `#4`, `#artemis-offering` and
   `#sachertorte` with the live site.
   - **Expect:** Identical glazes, toppings and jam.
4. **Do:** Visit the guess pages, then the presentation cakes, in
   portrait on the phone, then widen the Mac window to landscape.
   - **Expect:** The cake a little above centre on a guess page, a
     little more elsewhere, gliding between; centred in landscape.

## Audit

- **2026-11-28T19:49:08Z** — **drafted**: written after the work, as a
  record of the mobile compile fixes, the loading screen and the cake
  raise, built in the session that diagnosed the blank canvas on Android.
- **2026-11-28T19:49:08Z** — **implemented**: all four steps, as built
  through the session; the Lead Developer set the raise to 10% and 5%,
  the words to "Baking cakes…", and the fades to 1 s and a quarter of
  that.
- **2026-11-28T19:49:08Z** — **verified**: agent checks pass: changed
  modules parse, no line over 80 columns, changed files serve 200 from
  port 2222, vendored checksums match; Step 2's greps print `3` and
  nothing, Step 4's line `168.8 0 50`. Not run: `/final-quality-check-plan`.
- **2026-11-28T19:49:39Z** — **done**: manual QA passed: the Galaxy Z
  Flip4 draws every cake, compiling and linking in 2,200 to 2,400 ms,
  down from 5,000 to 5,500 ms after Steps 1 and 3 alone and a failed link
  before; the fades, the raise and the glazes accepted on the Mac.
