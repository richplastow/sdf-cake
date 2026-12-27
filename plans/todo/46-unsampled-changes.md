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
table in [Plan 45](../done/45-baked-face-textures.md#context)). A change lasts
about a second and moves everything at once, so jagged edges during it
pass unseen. This plan drops antialiasing for exactly those frames.

## Decisions

1. **The signal.** A frame is drawn one sample a pixel while Plan 45's
   `liveFaceCount` is above 0, and antialiased otherwise.
2. **A second set of pipelines.** A pipeline's sample count is fixed
   when it is made, so every pipeline of the colour pass but the baked
   one is made a second time, at one sample, with a one-sample depth
   texture. They are compiled after the first frame is drawn, one at a
   time, as [pass.js](../../app/src/webgpu/mesh/pass.js) explains, so
   the wait at load does not grow. Until they are ready a changing cake
   stays antialiased.
3. **The measuring switch stands.** `samples=1` still draws every frame
   one sample a pixel, and then no second set is made.

## Steps

### Step 1: Draw a changing cake one sample a pixel

Changes [pass.js](../../app/src/webgpu/mesh/pass.js): the second set of
pipelines and the depth texture of Decision 2, and `draw()` choosing a
set by Decision 1, allocating nothing.
[renderer.js](../../app/src/webgpu/renderer.js) passes the count each
frame, and gives `sampleCount`, the samples of the frame just drawn, in
`counts`, which [main.js](../../app/src/main.js) writes to the canvas's
`dataset`. Runs `npm run build`.

- It should draw one sample a pixel while a face is live, and four once
  none is (Agent QA 1 and 2).
- It should show the first frame no later than before (Manual QA 3).

**Agent QA**

`$SCRATCH` and `$MESH` are as
[Plan 45](../done/45-baked-face-textures.md#context) writes them.

1. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/?detail=medium#4" --wait 6000 --out $SCRATCH/46-still.png --eval "$MESH.sampleCount"`
   **Expect:** `console: 0 errors, 0 warnings`, `4`, and smooth edges in
   the screenshot.
2. **Do:** the same with `&shading=live` and `46-live.png`.
   **Expect:** a clean console, `1`, and jagged edges.
3. **Do:** CLAUDE.md's [Agent checks](../../CLAUDE.md#agent-checks) 1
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
     change they may be jagged; judge whether that is noticed. The
     console stays clean.
2. **Do:** press Next several times quickly, then stop.
   - **Expect:** no black or blank frame, and smooth edges within half
     a second of the cake resting.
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
