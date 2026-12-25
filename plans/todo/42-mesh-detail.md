---
title: Detail, Auto and the default engine
description: Adds the mesh view's Detail lever to the Performance dialog and to Auto, and makes WebGPU the engine a supporting browser starts in.
type: plan
---

## Context

The ninth plan of [batch 34](batch-34-webgpu-mesh-brief.md). It needs
[Plan 39](39-mesh-pixels.md), whose mesh view draws at one fixed
density, and feeds [Plan 43](43-glb-download.md) and
[Plan 44](44-lazy-webgl-start.md). It is where the batch pays off on a
phone: a slow device gets a coarser mesh and cheaper pixels but keeps
its sharp outline, where the WebGL renderer could only blur; and a
browser with WebGPU starts in it. Plan 44 then spares that start the
WebGL shader's compile, which is the wait at load.

It implements the brief's
[Decisions 13 and 19](batch-34-webgpu-mesh-brief.md#decisions). It
builds on the Performance dialog and Auto of
[Plan 33](../done/33-performance-modal.md): `app/src/scene/quality.js`,
`app/src/scene/auto-quality.js` and `app/src/ui/performance-dialog.js`.

Agent QA below writes `$SCRATCH` and `$UP` as
[Plan 36](36-wgsl-field-whole.md#context) defines them, and `$MESH` for
`document.querySelector("canvas.scene-webgpu").dataset`.

## Decisions

1. **The levels.** `DETAIL_LEVELS`, `max`, `high`, `medium` and `low`,
   is exported by `app/src/scene/quality.js`, which the page loads at
   once; what each sets is `detailSettingsOf()` in
   `app/src/webgpu/mesh/detail.js`:

   ```json
   {
     "max": { "gridScale": 1, "relief": true, "fieldNormals": true, "shadowMapSize": 1024 },
     "high": { "gridScale": 0.75, "relief": true, "fieldNormals": true, "shadowMapSize": 1024 },
     "medium": { "gridScale": 0.5, "relief": true, "fieldNormals": false, "shadowMapSize": 512 },
     "low": { "gridScale": 0.3, "relief": false, "fieldNormals": false, "shadowMapSize": 512 }
   }
   ```

   `gridScale` multiplies each face's columns and rows, rounded up to a
   multiple of 4. `relief` and `fieldNormals` reach the shader as
   uniforms, never as a new shader. detailSettingsOf() takes a level's
   name and imports nothing from `src/scene/`, as
   [Plan 34](34-webgpu-scaffold.md)'s Decision 8 requires of the
   chunk. Every level keeps four-sample
   antialiasing (the brief's Decision 19 rules what follows if `low` is
   too slow).
2. **The quality gains `detail`.** qualityOfQuery() reads `detail` from
   the query string; naming it starts in Manual, as naming any lever
   does. Unnamed, it is `high`.
3. **The dialog.** A Detail setting, radios named `detail`, in the
   style of the others. CSS on `html[data-engine]` shows it and hides
   Shadows, Occlusion and Reflections while the engine is `webgpu`, and
   the reverse in `webgl`. Resolution shows in both. In Auto its radios
   are disabled and show Auto's level, as the others do. The dialog's
   sync() disables every level but `max` and `off` of a lever other
   than Resolution where the split frame is unsupported (checked 25
   December 2026): Detail is exempt, since it needs no split frame.
4. **Auto in WebGPU** is a small controller of its own,
   `app/src/scene/auto-detail.js`, pure, with two levers: it lowers
   Detail a notch, then Resolution a notch, in turn, while frames are
   slow, and raises them in the reverse order while frames are fast. It
   judges by the frame-time thresholds and the settle and measure waits
   of `auto-quality.js`, which exports them, and repeats none of its
   numbers. Its functions mirror that module's createAutoState(),
   qualityOfAuto(), settleAuto() and stepAuto():
   `createAutoDetailState(quality)`, `qualityOfAutoDetail(state)`,
   `settleAutoDetail(state)` and
   `stepAutoDetail(ceiling, frameSeconds, state)`, where `ceiling` is
   what stepAuto() takes. It starts from the quality's levels, Detail
   at `high`, and moves Detail between `max` and `low`. Frames slower
   than the urgent threshold lower both levers in one step, as
   stepAuto()'s round does. A switch of engine starts the other's
   controller afresh.
5. **A change of Detail** resizes the faces' buffers, disposing of the
   old ones, and meshes again; `data-detail` says the level drawn.
6. **The default.** `DEFAULT_ENGINE` becomes `"webgpu"`: engineOfQuery()
   gives `webgpu` where it is supported unless the query says
   `renderer=webgl`. A WebGPU start still compiles the WebGL shader
   first, as every start does today, until
   [Plan 44](44-lazy-webgl-start.md) defers it.

## Steps

### Step 1: Check the names

Reads the code as Plans 38 to 41 left it, and compares the names this
plan uses: `FACES`, the relief and normal branches of the mesh's shader,
`SHADOW_MAP_SIZE`, `DEFAULT_ENGINE`, engineOfQuery(), and what
`auto-quality.js` exports. Where a name differs, the code's is used, and
the difference goes in the `implemented` Audit entry.

_(no observable behaviour)_

### Step 2: The levels and the controller [P]

- Changes `app/src/scene/quality.js` (Decisions 1 and 2) and
  `app/src/scene/auto-quality.js`, which exports its thresholds and
  waits.
- Adds `app/src/webgpu/mesh/detail.js` and
  `app/src/scene/auto-detail.js` (Decisions 1 and 4).
- Changes `app/src/scene/engine.js` (Decision 6).

It should give each level its settings, and scale a face's grid to a
multiple of 4 (Agent QA 1).

It should read `detail` from the query, and start in Manual when it is
named (Agent QA 2).

It should lower Detail first and Resolution second under slow frames,
and raise them in the reverse order under fast ones (Agent QA 3).

It should start in WebGPU where it is supported, and in WebGL where it
is not or where the query says so (Agent QA 4).

**Agent QA**

1. **Do:** `node --input-type=module -e 'import { detailSettingsOf, gridOf } from "./app/src/webgpu/mesh/detail.js"; console.log(detailSettingsOf("low").relief, detailSettingsOf("max").gridScale, JSON.stringify(gridOf({ columns: 384, rows: 128 }, "low")), JSON.stringify(gridOf({ columns: 384, rows: 128 }, "max")));'`
   - **Expect:** `false 1 {"columns":116,"rows":40} {"columns":384,"rows":128}`
2. **Do:** `node --input-type=module -e 'import { qualityOfQuery } from "./app/src/scene/quality.js"; const a = qualityOfQuery(true, "?detail=low"), b = qualityOfQuery(true, ""); console.log(a.detail, a.mode, b.detail, b.mode);'`
   - **Expect:** `low manual high auto`
3. **Do:** a throwaway Node script in `$SCRATCH` that imports
   `./app/src/scene/auto-detail.js`, steps a fresh state with 0.05
   second frames for 60 seconds, printing the levels at each change,
   then with 0.008 second frames for 120 seconds.
   - **Expect:** Detail falls one notch, then Resolution one, in turn,
     to the lowest of each; then they rise in the reverse order.
4. **Do:** `node --input-type=module -e 'import { engineOfQuery } from "./app/src/scene/engine.js"; console.log(engineOfQuery(true, ""), engineOfQuery(true, "?renderer=webgl"), engineOfQuery(false, ""), engineOfQuery(false, "?renderer=webgpu"));'`
   - **Expect:** `webgpu webgl webgl webgl`

### Step 3: The dialog, the mesh and the start

- Changes `app/index.html`, `app/styles/main.css` and
  `app/src/ui/performance-dialog.js` (Decision 3);
  `app/src/webgpu/renderer.js`, `mesh/mesher.js`, `mesh/shader.js` and
  `mesh/shadow-map.js` (Decisions 1 and 5); and `app/src/main.js`
  (Decision 4).
- Changes the sentence [Plan 34](34-webgpu-scaffold.md) wrote in
  `CLAUDE.md` that calls WebGL the engine a page starts in. `CLAUDE.md`
  is git-ignored, so no commit holds the edit: the `implemented` Audit
  entry quotes the sentence as reworded, and Manual QA 9 has the Lead
  Developer read it. `README.md` names no renderer and needs no change.

It should show Detail in WebGPU and the three terms in WebGL, and draw
a chosen level at once, with `data-detail` agreeing (Agent QA 1, Manual
QA 2 and 3).

It should draw fewer triangles at each lower level, and keep the
outline sharp at `low` (Agent QA 1 and 2, Manual QA 3).

It should show Auto's Detail and Resolution, disabled, as Auto moves
them (Manual QA 4).

It should print no error or warning at any level, in either engine
(Agent QA 1 to 3, Manual QA 1).

**Agent QA**

1. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --url "http://localhost:2222/?detail=max#3" --eval "$UP; new Promise((done) => setTimeout(() => done(document.documentElement.dataset.engine + ' ' + $MESH.detail + ' ' + $MESH.triangleCount), 8000))" --out $SCRATCH/42-3-max.png`, then the same with `detail=low` and `--out $SCRATCH/42-3-low.png`; open both.
   - **Expect:** `eval: "webgpu max <count>"`, then `webgpu low` with a
     count under a fifth of the first; `console: 0 errors, 0 warnings`
     both times. The `low` cake has the same sharp outline, and smooth
     sponge.
2. **Do:** the first command with `detail=medium` and
   `--out $SCRATCH/42-3-medium.png`; open it.
   - **Expect:** pores, a shadow, and a count between the other two.
3. **Do:** `npm run build`, serve `docs/` on 2223 as Agent check 3
   says, and run Agent QA 1's first command against port 2223.
   - **Expect:** as there.

## Done when

Every Agent QA block passes, CLAUDE.md's Agent checks 1 to 7 pass, and
the page opens in the mesh view, at a Detail that Auto or the visitor
sets.

## Manual QA

**Preconditions.** From the repo root run `npx serve app -p 2222`. Open
`http://localhost:2222/#3` in the Ecosia Browser, open its dev tools
console, and hard-reload. Steps 7 and 8 need the phone and the published
site, so they come after the push.

1. **Do:** Watch the console as the page loads, and press `h`.
   - **Expect:** No error and no warning. WebGPU is selected.
2. **Do:** Press `x`, then `q`. Choose Manual. Press `r` twice, watching
   the popup.
   - **Expect:** In WebGPU the popup shows Detail and Resolution; in
     WebGL it shows Shadows, Occlusion, Reflections and Resolution.
3. **Do:** In WebGPU, in Manual, choose each Detail in turn, with the
   cake's reveal slider at its top.
   - **Expect:** At Max and High a pitted sponge; at Medium flatter
     pores; at Low smooth sponge. At every level the cake's and the
     plate's outlines stay sharp and round.
4. **Do:** Choose Auto, open the dev tools' Performance panel, set the
   CPU throttle to 6x slowdown, and watch the popup for a minute; then
   remove the throttle and watch for two more.
   - **Expect:** Detail and Resolution step down in turn, greyed out,
     if the frames a second fall under about 30; and step back up once
     the throttle is off. On a fast machine they may not move: say so.
5. **Do:** Open `http://localhost:2222/?detail=low&resolution=half#4`
   and press `q`.
   - **Expect:** Manual, with Low and Half selected.
6. **Do:** Open `http://localhost:2222/#3` in Safari and in Firefox.
   - **Expect:** A cake in each, in whichever engine the browser
     supports, with a clean console.
7. **Do:** On the phone, after the push, open
   `https://richplastow.com/sdf-cake/#1`, press the Menu button, then
   Performance.
   - **Expect:** The cake appears with no long freeze. Record the
     frames a second, the Detail and the Resolution Auto settles at,
     and how the cake looks, in the plan's Audit.
   - **Why:** the measurement the whole batch exists for. If the mesh
     view is slower or uglier than
     `https://richplastow.com/sdf-cake/?renderer=webgl#1`, the brief's
     Decision 19 says what changes.
8. **Do:** On the phone, turn the cake, pinch to zoom, and walk through
   pages `#2`, `#3` and `#4`.
   - **Expect:** Sharp outlines at every level Auto chooses, and no
     sparkle.
9. **Do:** In `CLAUDE.md`, read What this repo is.
   - **Expect:** It says a browser with WebGPU starts in the WebGPU
     renderer, and that the WebGL one is the fallback.
   - **Why:** `CLAUDE.md` is git-ignored, so no diff shows the
     sentence reworded.

**Looks wrong, but isn't**

- In WebGPU the Shadows, Occlusion and Reflections settings are gone:
  the mesh view has one lever in their place.

## Audit

- **2026-12-25T22:27:02Z** — **drafted**: the Detail lever, Auto and
  the default, from the brief's Decisions 13 and 19. The agent proposed
  every local Decision and the levels' numbers, all first guesses, and
  inferred the criteria.
- **2026-12-25T23:30:36Z** — **ruled**: The Lead Developer ruled, in the
  batch's review: the deferred WebGL compile leaves this plan for a new
  Plan 44, since it reworks main.js's start and can be judged apart;
  this plan keeps Detail, Auto and the default.
- **2026-12-25T23:30:36Z** — **reviewed**: in the batch's review,
  against the code. Fixed: the Performance dialog's sync() must exempt
  Detail from its split-frame rule; stepAutoDetail()'s signature, Auto's
  range and its urgent step are stated; detail.js imports nothing from
  scene/; README.md needs no change, and Manual QA 9 reads CLAUDE.md's
  sentence. Now 8 criteria and 9 Manual QA steps.
