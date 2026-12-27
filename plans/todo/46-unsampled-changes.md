---
title: No antialiasing while the cake changes
description: Draws the WebGPU mesh view one sample a pixel while any face is shaded live, and antialiased again once the cake rests.
type: plan
---

## Context

After [Plan 45](../done/45-baked-face-textures.md) a still cake is drawn from
baked textures, and only a changing one reads the field for each pixel.
Antialiasing multiplies that cost: on a Galaxy Z Flip4 the live view ran
at 14 to 43 frames a second with `samples=1`, against 8 to 30 with the
four samples a pixel of
[pass.js](../../app/src/webgpu/mesh/pass.js) (26 December 2026, the
table in [Plan 45](../done/45-baked-face-textures.md#context)). A change
moves the whole cake at once, so jagged edges during it should pass
unseen. Its last live frame comes 2.5 to 3.3 seconds after it starts
([Plan 45](../done/45-baked-face-textures.md#decisions), Decision 6), up
to a second after the cake looks still, and Manual QA 1 judges that
second. This plan drops antialiasing for exactly the live frames.

## Decisions

1. **The signal.** A frame is drawn one sample a pixel while Plan 45's
   `liveFaceCount` is above 0, and antialiased otherwise.
2. **A second set of pipelines.** A pipeline's sample count is fixed
   when it is made, and must be its render pass's, so every pipeline of
   the colour pass is made a second time, at one sample. The baked one
   is among them, where there is one: each face goes stale and is baked
   on its own, so a frame with one live face may draw the rest from
   their textures. Until the whole set is ready a changing cake stays
   antialiased.
3. **When the set is made.** The first `draw()` starts it once it has
   submitted its frame, so the wait at load does not grow. It compiles
   one pipeline at a time, as
   [pass.js](../../app/src/webgpu/mesh/pass.js) explains, and in turn
   with the pipelines `exportGlb()` makes at the first export: whichever
   starts second waits for the other's to finish, failed or not. A
   pipeline that fails is reported once, with `console.error()`, and
   the changing cake stays antialiased for good. A lost or destroyed
   device needs no code: its pending pipelines resolve
   ([WebGPU](https://www.w3.org/TR/webgpu/#dom-gpudevice-createrenderpipelineasync)),
   and nothing draws with them.
4. **The textures.** `resize()` makes the one-sample depth texture
   beside the four-sample pair, whether or not the second set is ready,
   so both always fit the canvas. A one-sample frame needs no colour
   texture: it draws straight to the view, and a four-sample one
   resolves to it.
5. **The measuring switches.** `samples=1` still draws every frame one
   sample a pixel, and then no second set is made. `shading=flat` and
   `shading=live` bake no face, so their still cake is now drawn at one
   sample too. To measure what they save, add `samples=1` to both sides
   of the comparison.
6. **The count.** `sampleCount` is the samples a pixel of the frame just
   drawn, 0 before the first and, like the other counts, in the march
   view.

## Steps

### Step 1: Draw a changing cake one sample a pixel

Changes [pass.js](../../app/src/webgpu/mesh/pass.js): the second set of
pipelines and the textures of Decisions 2 to 4, and `draw()` choosing a
set, with its own pass descriptor, by Decision 1, allocating nothing.
Changes [renderer.js](../../app/src/webgpu/renderer.js): it passes
`liveFaceCount` to the pass each frame, as the last argument, since the
march view's `draw()` takes none; starts the second set and keeps it in
turn with the export, by Decision 3; and gives `sampleCount` in `counts`,
which [main.js](../../app/src/main.js), unchanged, writes to the canvas's
`dataset`. Changes the doc comment of `costsOfQuery()` in
[engine.js](../../app/src/scene/engine.js), by Decision 5. Brings the doc
comments of the first two up to date. Runs `npm run build`.

- It should draw one sample a pixel while a face is live, and four once
  none is, switching both ways in one page (Agent QA 1 to 3).
- It should show the first frame no later than before (Manual QA 3).
- It should download a model asked for as the page loads, and still make
  the second set (Agent QA 4).

**Agent QA**

`$SCRATCH` and `$MESH` are as
[Plan 45](../done/45-baked-face-textures.md#context) writes them.

1. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/?detail=medium#4" --wait 6000 --out $SCRATCH/46-still.png --eval "$MESH.sampleCount"`
   **Expect:** `console: 0 errors, 0 warnings`, `4`, and smooth edges in
   the screenshot.
2. **Do:** the same with `&shading=live` and `46-live.png`.
   **Expect:** a clean console, `1`, and jagged edges.
3. **Do:** line 1 with no `--out`, and `--eval "new Promise((r) => { const seen = []; const look = () => { const now = $MESH.sampleCount; if (now !== seen.at(-1)) seen.push(now); requestAnimationFrame(look); }; look(); location.hash = '#3'; setTimeout(() => r(seen), 8000); })"`
   **Expect:** a clean console, and `["4","1","4"]`: the cake rests,
   changes to `#3`, and rests again.
4. **Do:** line 1 at `--wait 1000` with no `--out`, and `--eval "new Promise((r) => { HTMLAnchorElement.prototype.click = function () { location.hash = '#3'; setTimeout(() => r([this.download, $MESH.sampleCount]), 1000); }; document.querySelector('.download-button').click(); })"`
   **Expect:** a clean console, and `["sdf-cake-4.glb","1"]`: the file is
   made, though not saved, and the change to `#3` that follows it is
   drawn by the second set. A `4` may only mean that the set was not yet
   ready: repeat once with 1000 raised to 2000.
5. **Do:** CLAUDE.md's [Agent checks](../../CLAUDE.md#agent-checks) 1
   to 7. **Expect:** each passes.

## Done when

The Agent QA block passes, and a settled cake `#4` in the built site
reports a `sampleCount` of 4 with a clean console.

## Manual QA

Preconditions: from the repo root run `npx serve docs -p 2223`, open
`http://localhost:2223/#4` in the Ecosia Browser with the dev tools
console open, and hard-reload. Step 3 needs the work committed, pushed
and published, and the Galaxy Z Flip4 in energy saver.

1. **Do:** step through the cakes with the Next button, one press a
   second, watching the cake's outline.
   - **Expect:** edges are smooth whenever the cake rests. During a
     change, and for up to a second after the cake looks still, they may
     be jagged; judge whether that, or the switch back to smooth, is
     noticed. The console stays clean.
2. **Do:** press Next several times quickly, resize the window while the
   cake is changing, then stop.
   - **Expect:** no black or blank frame, a clean console, and smooth
     edges within about a second of the cake looking still.
   - **Why:** each switch of sample count changes which textures the
     pass draws to.
3. **Do:** on the phone, open `https://richplastow.com/sdf-cake/#4` and
   step through three cakes.
   - **Expect:** the page appears as quickly as before; the changes are
     smoother than before this plan. Record the impression in this
     plan's Audit.

## Audit

- **2026-12-26T20:16:12Z** — **drafted**: draws one sample a pixel while any
  face is live; the idea is the agent’s, approved by the Lead Developer
  on 26 December 2026, and the second set of pipelines is the agent’s
  proposal
- **2026-12-27T00:08:39Z** — **ruled**: the baked pipeline gets a one-sample copy too,
  where there is one, as a frame may mix baked and live faces in one render
  pass; ruled by the orchestrator by default, and the Lead Developer may
  overturn it. Checked in `pass.js`, `face-textures.js` and
  `bake-schedule.js`
- **2026-12-27T00:08:39Z** — **reviewed**: no Major finding; applied the ruling to
  Decision 2. Minor fixes: the plan now says what starts the second set, how
  it takes turns with the export, and what a failure or a lost device does
  (Decision 3), when its textures are made (4), what the `shading` switches
  now measure (5) and what `sampleCount` reads in the march view (6);
  `engine.js` joins Step 1; the Context’s length of a change, about a
  second, was wrong; Step 1 gains a criterion and Agent QA 3 and 4; Manual
  QA 1 and 2 follow
- **2026-12-27T00:12:59Z** — **implemented**: Step 1, in `mesh/pass.js`,
  `renderer.js`, the doc comment of `costsOfQuery()` in `engine.js`, and
  `docs/webgpu.js` by the build. Agent QA 1 failed before the work, with
  `undefined`, and 1 to 5 pass after it. Also run: cakes `#1` to `#5` a
  second apart, with the canvas resized during each change, gave a clean
  console; a second set made to fail, then restored, logged one error, kept
  WebGPU antialiased and did not stop the download; `view=march` counts 0,
  and `samples=1` 1. Agent QA and Manual QA unchanged
- **2026-12-27T00:12:59Z** — **verified**: agent checks 1 to 7 pass: 92 modules
  parse, no long lines, all files served, vendored checksums match, the build
  is deterministic. The built site’s `#4` reports a `sampleCount` of 4 with a
  clean console. The only browser run was the headless Chrome of check 7: load
  time, frame rate, touch, other browsers and the phone were not checked
- **2026-12-27T00:15:47Z** — **quality-checked**: Fixed: none; Deferred: Auto judges
  frames while the second set compiles, though `main.js` holds it while an
  engine is made or a model exported, so a phone whose frames the compiling
  slows could lose a level just after load, and raise it again later. It was
  not seen: on this Mac the set was ready one 17 ms frame after the first
  draw. The fix, if the phone shows it, is in `main.js`, which Step 1 leaves
  unchanged. Verified fine: the source diff in full; disposal, resizing and
  the per-frame path of both targets; `samples=1`, the march view and a lost
  device, by reading; the turn-taking, by reading only, as no QA line would
  catch its loss; Agent QA 1 to 5, all passing; Manual QA, against the code,
  unchanged. No code edited
