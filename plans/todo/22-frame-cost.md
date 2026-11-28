---
title: Frame cost
description: Cuts per-pixel work on the metal plates and the anthill cake’s sprinkle drop, and stops the layer loops at the last layer in use, with every cake looking as it does today.
type: plan
---

## Context

- Delivers a faster frame on the cakes that miss 60 fps: the two metal
  plates (`#artemis-offering`, brushed gold, and `#pepionkh-honey-cake`,
  brushed copper) and `#bolo-formigueiro` while its sprinkles fall. Every
  change is exact, so no cake looks different.
- Builds on [Plan 21](../done/21-uniform-budget.md), whose six layer slots and
  packed uniforms it reads, and on the frame budget of
  [Plan 03](../done/03-frame-budget.md), whose frame-time snippet measures
  it.
- Where the time goes, read from the code on 28 November 2026 and not yet
  measured on a GPU:
  - **Metal plates:** there is no reflection march. Each metal-plate
    pixel's bump normal calls plateHeightAt() 4 times
    (`docs/src/raymarch/fragment.js:450-454`), each running the dents and
    the scratches, and the roughness then runs the scratches and the
    patina again, and the colour the patina once more: the scratches 5
    times a pixel and the patina twice.
  - **Every cake:** the layer loops run all slots at every march step,
    whether a slot holds a layer or not, so the one-layer anthill cake
    pays for six. Every pixel also runs the two plate lights'
    `RE_Direct()`, though their share, the metalness, is 0 on all but
    metal.
  - **The sprinkle drop:** the sprinkles are already one jittered grid,
    one item a cell, checking the 2 × 2 nearest cells
    (scatterNearest(), `docs/src/sdf/decorations.js`), as the sponge
    holes are. That check caps the field at `0.6 × cell − reach`, about
    1.3 mm on the anthill cake, so a ray crawls under a millimetre a step
    wherever sprinkles may be. During the drop the bound rises 120 mm
    (`DROP_HEIGHT_METERS`), and every ray through that column, misses
    included, crawls through it.

## Decisions

1. **`layerCount`, the layers in use**, an `int` uniform: one more than
   the highest slot whose height is above 0, worked out in
   writeCakeUniforms() each frame from the heights, never stored. Every
   GLSL loop over `LAYER_SLOTS` breaks at it, as the decoration loop
   breaks at `decorationCount`; cakeFieldOf() fills `levels` above it
   with the top level, as `levels[LAYER_SLOTS]` is read after the loop.
   Exact: layerTopOffsetAt() returns 0 for a slot of height 0, and every
   other loop already skips one.
2. **The sprinkles check 3 × 3 cells**, centred on the point's own cell,
   in place of 2 × 2. An item in an unchecked cell then lies at least
   `1.5 − SCATTER_JITTER` cells away, against `1.0 − SCATTER_JITTER`
   today, so `SCATTER_UNCHECKED_CELLS` becomes `1.5 - SCATTER_JITTER`
   with its comment re-derived. On the anthill cake (10.2 mm cells,
   4.8 mm reach) the cap rises from about 1.3 mm to about 6.4 mm: about
   five times longer steps for 9 cells instead of 4, so roughly half the
   work. The field is still never an overestimate, so the hit points are
   the same.
3. **The worn metal's wear is worked out once a pixel.** A new
   plateWearAt() in `docs/src/sdf/plate.js` gives, at the hit point, the
   patina, the scratch and the bump height. plateAlbedoAt(),
   plateRoughnessAt() and plateBumpNormal() take it instead of calling
   patinaAt() and scratchAt() again, and the bump's base tap is its
   height. Each metal pixel then runs the scratches 4 times, not 5, and
   the patina once, not twice: roughly a fifth of the plate's noise. The
   three taps 0.1 mm away stay, as sharing their noise would change the
   bump.
4. **The plate lights skip non-metal pixels.** In shadeAt()'s unrolled
   light loop, `RE_Direct()` runs for the third and fourth lights only
   where `metalness > 0.0`. Their share is `vec3(metalness)` today, so a
   non-metal pixel gains nothing from them: 2 of 4 direct lights saved on
   most pixels of every cake.
5. **Look-changing options are left out.** A screen-space derivative bump
   (`dFdx`, `dFdy`), fewer scratch strokes on gold, the sprinkles
   falling as a sheet or a shorter fall, and no sprinkles in shadow rays
   would each save more, but each changes the look.

## Steps

### Step 1: Stop the layer loops at the last layer in use

- Changes `docs/src/sdf/cake.js` (the uniform, its write, and the loops
  in cakeFieldOf()), `docs/src/sdf/layers.js` (the loops in
  layerStackTopOffsetAt(), layerFrameAt() and layersField()) and
  `docs/src/raymarch/fragment.js` (the step-factor loop in marchStepFactor())
  (Decision 1).
- It should break every loop over `LAYER_SLOTS` at `layerCount` (Agent
  QA 1).
- It should leave every cake, its transitions and its bites as they were
  (Manual QA 2 and 3).

**Agent QA**

1. Do: `grep -rn "< LAYER_SLOTS" docs/src/sdf docs/src/raymarch | grep -c "for (int"`
   and `grep -rn "layerCount) break" docs/src/sdf docs/src/raymarch | wc -l`
   Expect: the same number twice
2. Do: `grep -c "uniform int layerCount" docs/src/sdf/layers.js`
   Expect: `1`

### Step 2: The sprinkles check 3 × 3 cells [P]

- Changes scatterNearest() and `SCATTER_UNCHECKED_CELLS` in
  `docs/src/sdf/decorations.js` (Decision 2). decorationAlbedoOf(), which
  finds a sprinkle's colour again from its cell, keeps finding the same
  cell.
- It should loop over 9 cells and clamp to the re-derived bound (Agent
  QA 1).
- It should leave the sprinkles, falling and settled, as they were
  (Manual QA 5).
- It should cut the frame time during the anthill cake's drop (Manual
  QA 6).

**Agent QA**

1. Do: `grep -n "SCATTER_UNCHECKED_CELLS = \|i < 9" docs/src/sdf/decorations.js`
   Expect: `SCATTER_UNCHECKED_CELLS = 1.5 - SCATTER_JITTER;` and one
   loop of 9

### Step 3: The worn metal's wear once a pixel [P]

- Adds plateWearAt() to `docs/src/sdf/plate.js`; changes
  plateAlbedoAt(), plateRoughnessAt() and, in
  `docs/src/raymarch/fragment.js`, plateBumpNormal() and their callers
  (Decision 3).
- It should call patinaAt() once and scratchAt() once outside
  plateHeightAt() (Agent QA 1).
- It should leave both metal plates as they were (Manual QA 4).

**Agent QA**

1. Do: `awk '/vec3 plateAlbedoAt|float plateRoughnessAt/,/^  }/' docs/src/sdf/plate.js | grep -c "patinaAt(\|scratchAt("`
   Expect: `0` (it prints `3` before the step)
2. Do: `grep -c "patinaAt(p)" docs/src/sdf/plate.js`
   Expect: `1`, in plateWearAt()

### Step 4: The plate lights skip non-metal pixels [P]

- Changes shadeAt() in `docs/src/raymarch/fragment.js` (Decision 4).
- It should run the plate lights' `RE_Direct()` only where
  `metalness > 0.0` (Agent QA 1).
- It should leave every plate, metal and not, as it was (Manual QA 2
  and 4).

**Agent QA**

1. Do: `grep -n "metalness > 0.0" docs/src/raymarch/fragment.js`
   Expect: one line, inside the unrolled light loop, guarding
   `RE_Direct(`

## Done when

Every Agent QA block passes, the agent checks in CLAUDE.md pass, every
cake looks as it does on the live site, and the frame time on the metal
plates and the sprinkle drop is lower than Plan 21's baseline.

## Manual QA

Preconditions: [Plan 21](../done/21-uniform-budget.md) done, with its frame
time noted in its Audit. From the repo root run `npx serve docs -p 2222`,
open `http://localhost:2222/#artemis-offering` in Chrome on the M4
MacBook with the dev tools console open, and hard-reload. Keep the live
site, `https://richplastow.com/sdf-cake/`, open at the same hash in a
second window of the same size, to compare. Every step also expects no
error, warning or shader log in the console, beyond Plan 21's
`Fragment uniforms` line.

1. **Do:** Read the console after the reload.
   - **Expect:** Plan 21's `Fragment uniforms` line, still under 224.
2. **Do:** Visit each of the twelve cakes in turn in both windows,
   pressing Right through every beat of each, and compare.
   - **Expect:** The same cake, plate and lighting in both windows at
     every beat.
3. **Do:** Go from `#bolo-formigueiro` (one layer) to `#artemis-offering`
   (six), pressing Right, and watch the layers grow in.
   - **Expect:** Every layer appears and grows as on the live site; none
     pops in late or flickers.
   - **Why:** A wrong `layerCount` during a transition would cut a
     growing layer.
4. **Do:** On `#artemis-offering` and `#pepionkh-honey-cake`, zoom in on
   the plate's rim and orbit slowly.
   - **Expect:** The same scratches, dents, patina and glints as on the
     live site.
5. **Do:** On `#bolo-formigueiro`, press Right until the sprinkles fall,
   then zoom in on them once settled, and orbit.
   - **Expect:** The same fall, the same sprinkles in the same places and
     colours, and their shadows as on the live site; no gaps, seams or
     sprinkles cut in half.
   - **Why:** A wrong 3 × 3 bound cuts sprinkles at cell edges.
6. **Do:** Set `MAX_PIXEL_RATIO` in `docs/src/main.js` to `2` and
   hard-reload both windows at `#bolo-formigueiro`. In each, start a
   recording in the Performance panel, press Right until the sprinkles
   have fallen and settled, and stop it. Restore the value to `1`
   afterwards.
   - **Expect:** Shorter frames during the fall than the live site's;
     note both windows' typical frame time during the fall in the Audit
     entry.
7. **Do:** With `MAX_PIXEL_RATIO` still `2`, hard-reload both windows at
   `#artemis-offering`, step until every candle is animating, and run
   [Plan 03's frame-time snippet](../done/03-frame-budget.md#manual-qa)
   in both; repeat at `#pepionkh-honey-cake`.
   - **Expect:** Lower than Plan 21's figure and the live site's; note
     all of them in the Audit entry.
8. **Do:** Resize to a phone width in device mode (iPhone 12 Pro), and
   repeat step 5 briefly.
   - **Expect:** As in step 5.

## Audit

- **2026-11-28T17:14:28Z** — **drafted**: cuts the frame cost without
  changing the look: stops the layer loops at the last layer in use,
  checks 3 × 3 sprinkle cells for longer steps, works out the worn
  metal’s wear once a pixel, and skips the plate lights on non-metal
  pixels; the Lead Developer chose exact changes only, and rotated
  sprinkle grids were set aside as the sprinkles already repeat on one
  grid.
