---
title: The mesh's pixels
description: Gives the mesh view carved pores, field normals, the crumb's occlusion and a soft shadow map from the key light.
type: plan
---

## Context

The sixth plan of [batch 34](batch-34-webgpu-mesh-brief.md). It needs
[Plan 38](38-mesher.md), whose mesh has the right outline but smooth
sponge and no shadow, and feeds [Plan 40](40-mesh-instances.md). It is
where the mesh view comes to look like the cake: the mesh carries the
outline, and each pixel asks the field for the rest, at a handful of
evaluations in place of the march view's hundreds.

It implements the brief's
[Decision 10](batch-34-webgpu-mesh-brief.md#decisions), and uses its
definitions of relief, smooth field and detailed field. The shadow map
is the standard technique, a depth texture drawn from the light and
compared per pixel with
[textureSampleCompareLevel()](https://www.w3.org/TR/WGSL/#texturesamplecomparelevel).

Agent QA below writes `$SCRATCH`, `$UP` and `$RIGHT` as
[Plan 36](36-wgsl-field-whole.md#context) defines them.

## Decisions

1. **Relief.** The fragment shader reads the detailed field,
   `cakeFieldOf(position, HIDE_NONE, false)`, at the pixel's position on
   the smooth mesh. Where the distance is above
   `RELIEF_START_METERS`, 0.0003, the pixel lies over a pore: it
   marches the detailed field along the view ray, for at most
   `RELIEF_MAX_STEPS`, 8, and `RELIEF_MAX_METERS`, 0.008, and shades
   where it lands, or where it stops. Other pixels shade where they are.
2. **The normal** of a relief pixel, and of any pixel of a layer with a
   crumb or of a plate whose texture pits the field, as stone and
   earthenware do, is the detailed field's gradient at the point
   shaded, by normalAt(). Every other pixel keeps the vertices' normal,
   which costs nothing. A worn metal plate's dents and scratches are
   not in the field: shadeAt() bends the normal for them itself, by
   plateBumpNormal(), in either view.
3. **Occlusion is asked for, not baked.** The GLSL's occlusionAt()
   returns 1.0 at or above a layer's plain surface, which is where
   every vertex of the smooth mesh lies, so a bake would store a
   constant (checked 25 December 2026). A relief pixel calls the ported
   occlusionAt() at the point it shades, under the guards the march
   view applies; every other pixel passes 1.0. A vertex's spare number
   stays 1.0.
4. **The shadow map.** One `depth32float` texture, `SHADOW_MAP_SIZE`
   1024 texels square, drawn from the key light with an orthographic
   projection fitted to the sphere that bounds the plate's and the
   stack's bounding cylinders. It is drawn every frame, since the light
   rides the rig and turns with the turntable, from the same vertex
   buffers, by a pipeline with no colour target, whose fragment stage
   only makes the discards of [Plan 38](38-mesher.md)'s Decision 10,
   so an eaten slice casts no shadow. `frame.keyShadowMatrix` is new in
   `FRAME_UNIFORM_TABLE`.
5. **Reading it.** The key light's share is the mean of a 3 by 3 block
   of comparisons, each already filtered by a `linear` comparison
   sampler, spaced `SHADOW_FILTER_TEXELS`, 1.5, apart, with a
   slope-scaled bias: `SHADOW_BIAS_METERS`, 0.0015, plus
   `SHADOW_SLOPE_BIAS_METERS`, 0.004, times one minus the cosine to the
   light. A relief pixel reads it at the point it shades. A texture's
   v runs down where clip space's y runs up, so the lookup flips y.
6. **shadeAt() is called as the march view calls it**, with the share
   from Decision 5 in place of the marched one, and the occlusion of
   Decision 3.

## Steps

### Step 1: Check the mesh's names

Reads `app/src/webgpu/mesh/` as Plan 38 left it, and compares the names
this plan uses with the code: the vertex layout, the mesher's entry
points, the discards of Plan 38's Decision 10, `FRAME_UNIFORM_TABLE`,
and in `app/src/webgpu/march/trace.js` occlusionAt(), eatenFaceTermAt()
and normalAt(), with shadeAt().
Where a name differs, the code's is used, and the difference goes in the
`implemented` Audit entry.

_(no observable behaviour)_

### Step 2: Relief, normals and occlusion

- Changes `app/src/webgpu/mesh/shader.js` (Decisions 1, 2, 3 and 6).

It should carve the sponge's pores into the mesh's surface, so a layer's
side and a cut face look as they do in the march view (Agent QA 1,
Manual QA 2).

It should darken and warm a pore as the march view's occlusion does,
and shade its wall by its own normal (Agent QA 1, Manual QA 2).

It should show a worn plate's dents and scratches, as the march view
does (Agent QA 2, Manual QA 3).

It should not sparkle or crawl as the cake turns (Manual QA 4).

**Agent QA**

1. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --size 900x900 --url "http://localhost:2222/?renderer=webgpu#3" --eval "$UP; $RIGHT" --settle 8000 --out $SCRATCH/39-3-mesh.png`, then the same with `--url "http://localhost:2222/?renderer=webgpu&view=march#3"` and `--out $SCRATCH/39-3-march.png`; open both.
   - **Expect:** `console: 0 errors, 0 warnings` both times. The sponge
     is pitted with dark pores in both, on the side and on the cut
     face, of about the same size and number.
2. **Do:** the same pair for `#artemis-offering`, without `--eval`.
   - **Expect:** the plate's surface shows the same wear in both.

### Step 3: The shadow map

- Adds `app/src/webgpu/mesh/shadow-map.js` (Decision 4).
- Changes `app/src/webgpu/mesh/shader.js` and `pass.js` (Decision 5),
  `app/src/webgpu/uniforms.js` and `app/src/webgpu/renderer.js`.

It should cast the cake's shadow onto the plate, and into the cut,
where the march view casts it, with no shadow from a slice that has
been eaten (Agent QA 1, Manual QA 5).

It should soften the shadow's edge, with no stripes on lit surfaces and
no gap between a part and its shadow (Agent QA 1, Manual QA 5).

It should keep the shadow on the same side of the screen as the cake
turns (Manual QA 4).

It should compile and run with no error or warning, on pages `#1`,
`#2`, `#3` and `#4` (Agent QA 1 and 2).

**Agent QA**

1. **Do:** open `$SCRATCH/39-3-mesh.png` and `$SCRATCH/39-3-march.png`
   again, after re-running step 2's Agent QA 1.
   - **Expect:** a shadow on the plate on the same side in both, soft
     at its edge, with no striping on the top or the plate, and the cut
     shaded where the march view shades it.
2. **Do:** step 2's Agent QA 1, mesh half only, for `#1`, `#2` and
   `#4`, one run at a time.
   - **Expect:** `console: 0 errors, 0 warnings` every time, and a
     shadow on each plate.

## Done when

Every Agent QA block passes, CLAUDE.md's Agent checks 1 to 7 pass, and
the mesh view's cake has the march view's pores and shadow.

## Manual QA

**Preconditions.** From the repo root run `npx serve app -p 2222`. Open
`http://localhost:2222/?renderer=webgpu#3` in the Ecosia Browser, open
its dev tools console, hard-reload, and press the Right arrow three
times, then the Up arrow until the reveal slider is at its top: a guess
page holds its last reveal back until a first slice is eaten.

1. **Do:** Watch the console.
   - **Expect:** No error and no warning.
2. **Do:** Zoom in on the cut face and on the side of a sponge layer.
   - **Expect:** Pores that look carved: dark inside, with lit edges.
     A beautiful sponge, not a flat picture of one.
3. **Do:** Open `http://localhost:2222/?renderer=webgpu#artemis-offering`
   and look at the plate once it shows.
   - **Expect:** The plate's wear shows as relief.
4. **Do:** Go back to `#3`, press Space if the turntable is stopped,
   and watch a full turn at the default zoom.
   - **Expect:** The shadow stays on the same side of the screen.
     Nothing sparkles, crawls or flickers on the sponge or the plate.
5. **Do:** Look at the shadow's edge on the plate, and at where the
   cake meets the plate.
   - **Expect:** A soft edge. No stripes on the cake's top, no bright
     gap under the cake, and no shadow shaped like the eaten slices.
6. **Do:** Press `q` and read the frames a second in the mesh view;
   then open `http://localhost:2222/?renderer=webgpu&view=march#3`,
   bring it to the same state, and read it again.
   - **Expect:** Record both numbers, with the window's size, in the
     plan's Audit. They inform and do not gate: on a desktop both may
     sit at the screen's refresh rate.
   - **Why:** the first measurement of the mesh against the
     like-for-like port.
7. **Do:** In the dev tools' device toolbar choose a phone, and reload
   `http://localhost:2222/?renderer=webgpu#3`.
   - **Expect:** The cake draws with pores and a shadow.

**Looks wrong, but isn't**

- A pore's rim at the cake's outline is smooth: the outline is the
  mesh's.
- Decorations are still lumps, and cast lumpy shadows: Plan 40.

## Audit

- **2026-12-25T22:27:02Z** — **drafted**: the mesh's pixels, from the
  brief's Decision 10. The agent proposed every local Decision and
  constant, all first guesses, and inferred the criteria.
- **2026-12-25T23:30:36Z** — **ruled**: The Lead Developer ruled, in the
  batch's review: occlusion is not baked into the vertices, where the
  GLSL's occlusionAt() would store a constant 1.0; a pore's pixel asks
  occlusionAt() for it, as put to them with the mesher's design.
- **2026-12-25T23:30:36Z** — **reviewed**: in the batch's review,
  against the GLSL. Fixed: field normals are for crumb layers and pitted
  plates only, a worn metal plate's dents coming from shadeAt(); the
  shadow map's pass makes the cut's discards, so an eaten slice casts no
  shadow; the lookup flips y; the preconditions press Right first. Still
  8 criteria and 7 Manual QA steps.
