---
title: The glaze shell
description: Draws a translucent topping in the mesh view as a blended shell over the cake beneath, dimmed by its thickness.
type: plan
---

## Context

The eighth plan of [batch 34](batch-34-webgpu-mesh-brief.md). It needs
[Plan 39](39-mesh-pixels.md), whose mesh view draws every topping
opaque, and nothing later needs it. In the WebGL renderer a topping with
a `translucency`, such as the cheesecake's glaze on page `#2`, shows the
cake beneath by a refracted march, which a mesh cannot do. This plan
gives the mesh view the cheap part of that look: the cake beneath seen
through a tinted, shiny layer.

It implements the brief's
[Decision 12](batch-34-webgpu-mesh-brief.md#decisions). The GLSL it
draws its numbers from is throughTranslucent() in
`app/src/raymarch/fragment.js`, which absorbs by the
[Beer–Lambert law](https://en.wikipedia.org/wiki/Beer%E2%80%93Lambert_law)
and weights by Schlick's Fresnel term.

Agent QA below writes `$SCRATCH` and `$UP` as
[Plan 36](36-wgsl-field-whole.md#context) defines them, and `$TRIANGLES`
for
`Number(document.querySelector("canvas.scene-webgpu").dataset.triangleCount)`.

## Decisions

1. **Only where the topping is translucent.** While
   `cake.toppingTranslucency` is 0 nothing changes: the topping stays in
   the opaque mesh, and no shell is meshed or drawn.
2. **Two meshes of the top and the side.** While it is above 0, the
   mesher traces the `top` and `side` faces with the topping hidden,
   for the opaque mesh, and again with it shown, for the shell. `hidden`
   is tested by equality, so two values cannot be joined: where
   [Plan 40](40-mesh-instances.md) has landed, this plan adds
   `HIDE_TOPPING_AND_DECORATIONS`, 24, one past `HIDE_DECORATIONS`, and
   the field's tests for it; where it has not, `HIDE_TOPPING` serves.
   The shell keeps every cell with a corner on the topping, and its
   pixels are discarded where the field's material is not the
   topping's, so a drip's edge is the field's, not the grid's. A shell
   vertex stores, as its spare number, the topping's thickness in
   metres: how far a march along its inward normal travels, with the
   topping hidden, to the cake beneath, capped at the topping's
   greatest thickness, its thickness and its pile together. Its pixels
   take the discard of [Plan 38](38-mesher.md)'s Decision 10, as the
   top's and the side's do.
3. **Blending.** The shell is drawn after the opaque faces and the
   instances, testing depth but not writing it, with premultiplied
   blending, by throughTranslucent()'s own sum, with one number in
   place of its three channels. With `tr` the translucency, the pixel
   is the topping's sheen in full, plus its own shaded colour times
   `1 - tr`, plus what is beneath times `tr * (1 - fresnel) * t`. Here
   `t` is the mean over the three channels of throughTranslucent()'s
   absorption, over the thickness divided by the cosine between the
   normal and the viewer, floored at `GLAZE_MIN_COSINE`, 0.2. At a
   translucency of 0 that is the opaque topping, so a transition
   cannot pop.
4. **No refraction and no tint by channel**, by the brief's
   Decision 12: what lies beneath is dimmed, never bent or recoloured.

## Steps

### Step 1: Check the names

Reads `app/src/webgpu/mesh/` as Plans 38 to 40 left it, and compares
the names this plan uses with the code: `HIDE_TOPPING`,
`HIDE_DECORATIONS`, stackFieldOf(), the faces, the vertex layout, the
discards, the order of the pass's draws, and the uniforms that give the
topping's thickness and pile. Where a name differs, the code's is used,
and the
difference goes in the `implemented` Audit entry. If Plan 40 was parked,
the decorations are still part of the field: the shell is then drawn
after the opaque faces alone, and the entry says so.

_(no observable behaviour)_

### Step 2: The shell

- Adds `app/src/webgpu/mesh/glaze.js`: the shell's buffers, its
  pipeline and its draw (Decisions 2 and 3).
- Changes `app/src/webgpu/mesh/mesher.js`, `shader.js` and `pass.js`,
  and `app/src/webgpu/renderer.js`.

It should show the cake beneath a translucent topping, dimmer where the
topping is thicker (Agent QA 1, Manual QA 2).

It should keep the topping's shine and its own colour over what shows
through (Agent QA 1, Manual QA 2).

It should leave a cake with an opaque topping exactly as it was, with
no more triangles (Agent QA 2).

It should fade between the two as a transition changes the
translucency, with no pop (Manual QA 3).

It should compile and run with no error or warning, on pages `#2` and
`#4` (Agent QA 1 and 2).

**Agent QA**

1. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --size 900x900 --url "http://localhost:2222/?renderer=webgpu#2" --eval "$UP" --settle 8000 --out $SCRATCH/41-2-mesh.png`, then the same with `--url "http://localhost:2222/?reflections=off#2"` and `--out $SCRATCH/41-2-webgl.png`; open both.
   - **Expect:** `console: 0 errors, 0 warnings` both times. In both,
     the cheesecake shows through its glaze, darker at the glaze's
     thick edges, under a shine. WebGPU's is not bent or tinted.
2. **Do:** before this step's changes, run `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --url "http://localhost:2222/?renderer=webgpu#4" --eval "new Promise((done) => { $UP; setTimeout(() => done($TRIANGLES), 8000); })" --out $SCRATCH/41-4-before.png`; after them, the same to `41-4-after.png`; open both.
   - **Expect:** the same count both times, the same picture, and
     `console: 0 errors, 0 warnings`.

## Done when

Every Agent QA block passes, CLAUDE.md's Agent checks 1 to 7 pass, and
the cheesecake of page `#2` shows through its glaze in the mesh view.

## Manual QA

**Preconditions.** From the repo root run `npx serve app -p 2222`. Open
`http://localhost:2222/?renderer=webgpu#2` in the Ecosia Browser, open
its dev tools console, hard-reload, and press the Right arrow once, the Up
arrow until the reveal slider is at its top, then the Left arrow once:
a guess page holds its last reveal back until a first slice is eaten.

1. **Do:** Watch the console.
   - **Expect:** No error and no warning.
2. **Do:** Look at the glaze from above and from the side, then press
   `r` a few times.
   - **Expect:** In WebGPU the cake shows through the glaze, darker
     where the glaze is thick, with a shine on top. It reads as the
     same glazed cheesecake as WebGL's, and looks good to eat.
3. **Do:** Press the Down arrow once, then the Up arrow once, slowly.
   - **Expect:** The glaze leaves and returns smoothly, with no flash
     or pop.
4. **Do:** Open `http://localhost:2222/?renderer=webgpu#4`.
   - **Expect:** The birthday cake's opaque topping looks as it did
     before this plan.
5. **Do:** In the dev tools' device toolbar choose a phone, and reload
   `http://localhost:2222/?renderer=webgpu#2`.
   - **Expect:** The glazed cheesecake draws, fitted to the view, with
     a clean console.

**Looks wrong, but isn't**

- What shows through the glaze is not shifted or magnified, as it is in
  WebGL.
- A see-through layer, such as jam, is still opaque.

## Audit

- **2026-12-25T22:27:02Z** — **drafted**: the glaze shell, from the
  brief's Decision 12. The agent proposed every local Decision and
  constant, and inferred the criteria.
- **2026-12-25T23:30:36Z** — **ruled**: The Lead Developer ruled, in the
  batch's review: the glaze's thickness is measured along the normal and
  its blend follows the GLSL's formula, and a new
  HIDE_TOPPING_AND_DECORATIONS, 24, stands in for two values joined, as
  put to them with the mesher's design.
- **2026-12-25T23:30:36Z** — **reviewed**: in the batch's review,
  against the GLSL. Fixed: the drafted blend popped as translucency
  neared 0; the shell keeps any cell that touches the topping and
  discards by material, so a drip's edge is the field's; a phone-sized
  step joins Manual QA. Now 5 criteria and 5 Manual QA steps.
