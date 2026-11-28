---
title: Frame cost
description: Cuts per-pixel work on the metal plates and the anthill cake’s sprinkle drop, stops the layer loops at the last layer in use, and adapts the render scale to the frame time.
type: plan
---

## Context

- Delivers a faster frame on the cakes that miss 60 fps: the two metal
  plates (`#artemis-offering`, brushed gold, and `#pepionkh-honey-cake`,
  brushed copper) and `#bolo-formigueiro` while its sprinkles fall. Steps 1
  to 4 are exact, so no cake looks different. Step 5 adapts the render
  scale to the frame time, which trades sharpness for speed on a device
  that cannot hold 30 fps, and for sharpness on one with headroom.
- Builds on [Plan 21](./21-uniform-budget.md), whose six layer slots and
  packed uniforms it reads, on [Plan 23](./23-mobile-compile.md), whose
  shader and loading screen it keeps, and on the frame budget of
  [Plan 03](./03-frame-budget.md), whose frame-time snippet measures
  it.
- Why the render scale: on 28 November 2026 a Galaxy Z Flip4 showing
  `#pepionkh-honey-cake` became so unresponsive that even Android’s
  navigation buttons stopped answering, on the live site as on a local
  build. The shader saturates the phone’s GPU, which the system’s own
  compositor shares. Since Plan 23 the phone compiles the shader in 2.2 to
  2.4 s, and it draws at a pixel ratio of 1 (`MAX_PIXEL_RATIO`,
  `docs/src/main.js:167`), about 412 × 1000 CSS pixels. The cost of a
  frame goes with the pixel count, the square of the render scale, so half
  the scale is about a quarter of the work.
- Where the time goes, read from the code on 28 November 2026 and not yet
  measured on a GPU:
  - **Metal plates:** there is no reflection march. Each metal-plate
    pixel's bump normal calls plateHeightAt() 4 times
    (`docs/src/raymarch/fragment.js:450-454`), each running the dents and
    the scratches, and the roughness then runs the scratches and the
    patina again, and the colour the patina once more: the scratches 5
    times a pixel and the patina twice.
  - **Every cake:** the layer loops visit all slots at every march step,
    whether a slot holds a layer or not, so the one-layer anthill cake
    still tests the height of six, and the loop counts stay in the
    compiled code. Every pixel also runs the two plate lights'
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
   the highest slot whose height is above 0, worked out each frame by a
   pure layerCountOf() in `docs/src/cake/slots.js`, which writeCakeUniforms()
   calls, never stored. Every GLSL loop over `LAYER_SLOTS` breaks at it,
   as the decoration loop breaks at `decorationCount`, except two:
   cakeFieldOf()'s `levels` loop, which must fill every level because
   `levels[LAYER_SLOTS]` is read after it, and layerFrameAt()'s `beneath`
   loop, which `slot` already bounds, a hit slot being one of height
   above 0. Exact: layerTopOffsetAt() returns 0 for a slot of height 0,
   every other loop already skips one, and the slots at and above
   `layerCount` are all of height 0, for a shadow ray and a normal as for
   the march. A slot of height 0 that still holds an irregularity, as a
   layer shrinking away may, no longer sets marchStepFactor()'s factor,
   which is right, as the field does not read it.
2. **The camera march's sprinkles check 3 × 3 cells**, centred on the
   point's own cell, in place of 2 × 2. An item in an unchecked cell then
   lies at least `1.5 − SCATTER_JITTER` cells away, against
   `1.0 − SCATTER_JITTER` today, so `SCATTER_UNCHECKED_CELLS` becomes
   `1.5 - SCATTER_JITTER` with its comment re-derived. On the anthill cake
   (10.2 mm cells, 4.8 mm reach) the cap rises from about 1.3 mm to about
   6.5 mm: about five times longer steps for 9 cells instead of 4, so
   roughly half the work. The field is still never an overestimate, so
   every hit lands on the same surface, to within
   `SURFACE_EPSILON_METERS`. A normal reads the same field.
   - **A shadow ray keeps the 2 × 2 check and its cap**, as a new
     `SCATTER_SHADOW_UNCHECKED_CELLS = 1.0 - SCATTER_JITTER`. Its share is
     the least of `h / (SHADOW_LIGHT_SIZE * t)`, which reads the field as a
     near miss of a caster, so a larger cap would lighten the penumbra
     over the sprinkled top while the drop's bound rises, and longer steps
     would sample a sprinkle's penumbra more coarsely: either changes a
     shadow. scatterNearest() takes `isShadowRay`, which decorationsField()
     passes on and decorationAlbedoOf() gives as `false`.
3. **The worn metal's wear is worked out once a pixel.** A new
   plateWearAt() in `docs/src/sdf/plate.js` gives, at the hit point, a
   `vec3`: x the patina, y the scratch and z the bump height, in metres.
   shadeAt() works it out once, only for a worn-metal plate pixel (a
   `vec3(0.0)` elsewhere), and hands it to cakeAlbedoOf(), cakeRoughnessOf()
   and plateBumpNormal(). cakeAlbedoOf(), plateAlbedoAt() and
   plateRoughnessAt() take it instead of calling patinaAt() and scratchAt()
   again, and the bump's base tap is its height. Each takes it as
   `plateWear`, after the arguments that sort before it. Each metal pixel
   then runs the scratches 4 times, not 5, and the patina once, not twice:
   roughly a fifth of the plate's noise. The three taps 0.1 mm away stay,
   each through plateHeightAt(), as sharing their noise would change the
   bump.
4. **The plate lights skip non-metal pixels.** In shadeAt()'s unrolled
   light loop, `RE_Direct()` runs only where
   `UNROLLED_LOOP_INDEX < 2 || metalness > 0.0`, so the third and fourth
   lights need a metal. Their share is `vec3(metalness)` today, and
   RE_Direct_Physical() scales every term it adds by that share, so a
   non-metal pixel gains nothing from them: 2 of 4 direct lights saved on
   most pixels of every cake.
5. **Look-changing options are left out.** A screen-space derivative bump
   (`dFdx`, `dFdy`), fewer scratch strokes on gold, the sprinkles
   falling as a sheet or a shorter fall, and no sprinkles in shadow rays
   would each save more, but each changes the look.
6. **Render quality is the render scale**: drawing-buffer pixels per CSS
   pixel, set with `renderer.setPixelRatio()`. In r187
   ([`WebGLRenderer.js:642-650`](https://github.com/mrdoob/three.js/blob/r187/src/renderers/WebGLRenderer.js#L642-L650),
   verified 28 November 2026) it stores the ratio and calls
   `this.setSize(_width, _height, false)`, so the canvas's CSS size is
   untouched and the browser upscales a smaller buffer: a softer image,
   never a smaller one. resize() in `docs/src/main.js` uses the current
   scale, capped at the ceiling, in place of
   `Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO)`.
   - **Range:** `MIN_RENDER_SCALE` 0.35 up to a ceiling of
     `Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO)`, with
     `MAX_PIXEL_RATIO` raised from 1 to 2, so a fast desktop with headroom
     draws sharper on a Retina screen. The scale starts at
     `START_RENDER_SCALE` 1, as the app draws today.
7. **The controller keeps the frame time between 30 and about 55 fps**,
   from the animation loop's `deltaSeconds`. Every value is a named
   constant:

   | Constant                         | Value  | Unit             |
   | -------------------------------- | ------ | ---------------- |
   | `FAST_FRAME_SECONDS`             | 1 / 55 | seconds          |
   | `FRAME_TIME_SMOOTHING_SECONDS`   | 0.5    | seconds          |
   | `MAX_MEASURED_FRAME_SECONDS`     | 0.25   | seconds          |
   | `MIN_RENDER_SCALE`               | 0.35   | pixels per pixel |
   | `RAISE_BACKOFF_SECONDS`          | 30     | seconds          |
   | `RAISE_HOLD_SECONDS`             | 3      | seconds          |
   | `RENDER_SCALE_MARGIN`            | 0.9    | ratio            |
   | `RENDER_SCALE_RAISE_FACTOR`      | 1.1    | ratio            |
   | `RENDER_SCALE_SETTLE_SECONDS`    | 0.5    | seconds          |
   | `SLOW_FRAME_SECONDS`             | 1 / 30 | seconds          |
   | `START_RENDER_SCALE`             | 1      | pixels per pixel |

   - **Measuring:** each frame time is clamped to
     `MAX_MEASURED_FRAME_SECONDS`, then smoothed by an exponential moving
     average with time constant `FRAME_TIME_SMOOTHING_SECONDS`, whose
     blend weight is `min(deltaSeconds / FRAME_TIME_SMOOTHING_SECONDS, 1)`.
     The controller runs only once the loading screen has begun to fade
     (`isLoading` is false in `docs/src/main.js`), so the first draw's
     stall never counts.
   - **Settling:** after any change, and at the start, the controller
     restarts its average and waits `RENDER_SCALE_SETTLE_SECONDS` before
     judging, so the first judgement reads half a second of frames, never
     a single hitch.
   - **Lowering, the 30 fps floor:** when the smoothed frame time passes
     `SLOW_FRAME_SECONDS`, the scale drops at once to
     `scale × √(SLOW_FRAME_SECONDS / smoothed) × RENDER_SCALE_MARGIN`,
     never below `MIN_RENDER_SCALE`. The cost goes with the square of the
     scale, so the square root of the frame-time ratio lands near 30 fps
     in one step, not several, which matters when the whole phone is
     frozen. The margin makes every drop at least a tenth.
   - **Raising, comfortably above 60 fps:** `requestAnimationFrame` never
     runs faster than the display, so "comfortably above 60 fps" reads as a
     smoothed frame time of `FAST_FRAME_SECONDS` or less, held for
     `RAISE_HOLD_SECONDS`. The scale then rises by
     `RENDER_SCALE_RAISE_FACTOR`, up to the ceiling. Between the two
     thresholds it holds.
   - **Known limit:** a browser that caps `requestAnimationFrame` at 30 fps
     whatever the load, as iOS's Low Power Mode and Android's Battery Saver
     do, delivers frames at about `SLOW_FRAME_SECONDS`, which the controller
     reads as slow, so it would walk the scale down to `MIN_RENDER_SCALE`
     and never raise it. The plan does not handle it.
   - **A raise is a trial:** once it has settled, if the smoothed frame
     time no longer holds `FAST_FRAME_SECONDS`, the scale reverts to what
     it was and raising pauses for `RAISE_BACKOFF_SECONDS`. The hold keeps
     counting through the pause, so a raise follows its end. Without the
     trial, raising would climb until frames fell below 55 fps and stay
     there, trading a desktop's 60 fps for sharpness.
8. **The controller is a pure function**, stepRenderScale(), in the new
   `docs/src/scene/render-scale.js`, which imports nothing, so Node runs it.
   It takes `(state, ceiling, deltaSeconds)`, state first as the repo's other
   step functions take theirs, then A-Z; it mutates the state, returns it,
   and allocates nothing. createRenderScaleState(scale) makes the state,
   already settling. The module exports both, with `MIN_RENDER_SCALE` and
   `START_RENDER_SCALE`. `docs/src/main.js` calls stepRenderScale() in
   renderFrame() and, only when the scale changed, calls
   `renderer.setPixelRatio()`. The state's fields are in A-Z order;
   `trialFromScale` is 0 when no trial is pending, and
   `smoothedFrameSeconds` is 0 until a frame has been measured:

   ```json
   {
     "backoffSeconds": 0,
     "holdSeconds": 0,
     "scale": 1,
     "settleSeconds": 0.5,
     "smoothedFrameSeconds": 0,
     "trialFromScale": 0
   }
   ```

9. **An off switch for measuring:** `IS_RENDER_SCALE_ADAPTIVE` in
   `docs/src/main.js`, `true`. When `false`, the scale holds at
   `START_RENDER_SCALE` (capped at the ceiling), so a frame-time
   measurement compares like with like.

## Steps

### Step 1: Stop the layer loops at the last layer in use

- Adds layerCountOf() to `docs/src/cake/slots.js`. Changes
  `docs/src/sdf/cake.js` (the uniform in createCakeUniforms(), its write in
  writeCakeUniforms(), and cakeFieldOf()'s second loop),
  `docs/src/sdf/layers.js` (the `uniform int layerCount` declaration, and
  the loops in layerStackTopOffsetAt() and layersField()),
  `docs/src/sdf/topping.js` (the loop in toppingCarveDistance()) and
  `docs/src/raymarch/fragment.js` (the loop in marchStepFactor())
  (Decision 1). cakeFieldOf()'s `levels` loop and layerFrameAt()'s
  `beneath` loop stay as they are.
- It should break every loop over `LAYER_SLOTS` but those two at
  `layerCount`, one more than the highest slot of height above 0 (Agent
  QA 1 and 3).
- It should leave every cake, its transitions and its bites as they were
  (Manual QA 2 and 3).

**Agent QA**

1. Do: `grep -rn "< LAYER_SLOTS" docs/src/sdf docs/src/raymarch | grep -c "for (int"`
   and `grep -rn "layerCount) break" docs/src/sdf docs/src/raymarch | wc -l`
   Expect: `7`, then `5`: the two loops left alone are cakeFieldOf()'s
   `levels` loop and layerFrameAt()'s `beneath` loop
2. Do: `grep -c "uniform int layerCount" docs/src/sdf/layers.js`
   Expect: `1`
3. Do:

   ```sh
   node --input-type=module -e '
   import { layerCountOf as count } from "./docs/src/cake/slots.js";
   const of = (...heights) =>
     count(heights.map((heightMeters) => ({ heightMeters })));
   console.log(
     of(0, 0, 0, 0, 0, 0),
     of(0.1, 0, 0, 0, 0, 0),
     of(0.1, 0, 0.05, 0, 0, 0),
     of(0, 0, 0, 0, 0, 0.01),
     of(-1, 0.2, -1, 0, 0, 0),
   );
   '
   ```

   Expect: `0 1 3 6 2`: no layer, one, the highest of two with a gap, a
   lone top layer, and negative heights counted as 0. A count of the
   layers in use prints `0 1 2 1 1`; a count one short prints
   `0 0 2 5 1`; a test of `>= 0` prints `6` in every place.

### Step 2: The sprinkles check 3 × 3 cells [P]

- Changes scatterNearest(), its callers in decorationsField() and
  decorationAlbedoOf(), and `SCATTER_UNCHECKED_CELLS`, and adds
  `SCATTER_SHADOW_UNCHECKED_CELLS`, in `docs/src/sdf/decorations.js`
  (Decision 2). decorationAlbedoOf(), which finds a sprinkle's colour again
  from its cell, keeps finding the same cell.
- It should loop over 9 cells for the camera march, clamp to the
  re-derived bound, and keep the 2 × 2 check and old bound for a shadow
  ray (Agent QA 1 and 2).
- It should leave the sprinkles, falling and settled, and their shadows
  as they were (Manual QA 5).
- It should cut the frame time during the anthill cake's drop (Manual
  QA 9).

**Agent QA**

1. Do: `grep -n "UNCHECKED_CELLS = \|i < 9" docs/src/sdf/decorations.js`
   Expect: `SCATTER_UNCHECKED_CELLS = 1.5 - SCATTER_JITTER;`,
   `SCATTER_SHADOW_UNCHECKED_CELLS = 1.0 - SCATTER_JITTER;` and one loop of 9
2. Do: `grep -n "scatterNearest(\|SCATTER_SHADOW_UNCHECKED_CELLS" docs/src/sdf/decorations.js`
   Expect: scatterNearest()'s definition taking `isShadowRay`, its calls in
   decorationsField() and decorationAlbedoOf(), and the shadow bound's
   definition and one use

### Step 3: The worn metal's wear once a pixel [P]

- Adds plateWearAt() to `docs/src/sdf/plate.js`; changes
  plateAlbedoAt() and plateRoughnessAt() there, cakeAlbedoOf() and
  cakeRoughnessOf() in `docs/src/sdf/cake.js`, and plateBumpNormal() and
  shadeAt(), their caller, in `docs/src/raymarch/fragment.js` (Decision 3).
- It should call patinaAt() once and scratchAt() once outside
  plateHeightAt(), and take the bump's base tap from the wear (Agent
  QA 1 to 3).
- It should leave both metal plates as they were (Manual QA 4).

**Agent QA**

1. Do: `awk '/vec3 plateAlbedoAt|float plateRoughnessAt/,/^  }/' docs/src/sdf/plate.js | grep -c "patinaAt(\|scratchAt("`
   Expect: `0` (it prints `3` before the step)
2. Do: `grep -c "patinaAt(p)" docs/src/sdf/plate.js`
   Expect: `1`, in plateWearAt()
3. Do: `awk '/vec3 plateBumpNormal/,/^  }/' docs/src/raymarch/fragment.js | grep -c "plateHeightAt("`
   Expect: `3`, the taps (it prints `4` before the step)

### Step 4: The plate lights skip non-metal pixels [P]

- Changes shadeAt() in `docs/src/raymarch/fragment.js` (Decision 4).
- It should run the plate lights' `RE_Direct()` only where
  `metalness > 0.0`, and the key and back lights always (Agent QA 1).
- It should leave every plate, metal and not, as it was (Manual QA 2
  and 4).

**Agent QA**

1. Do: `grep -n "metalness > 0.0" docs/src/raymarch/fragment.js`
   Expect: one line, `UNROLLED_LOOP_INDEX < 2 || metalness > 0.0`, inside
   the unrolled light loop, guarding `RE_Direct(`

### Step 5: Adaptive render scale

- Adds `docs/src/scene/render-scale.js` (Decisions 7 and 8). Changes
  `docs/src/main.js`: `MAX_PIXEL_RATIO` becomes 2 with its comment
  rewritten as the ceiling's cap, resize() uses the current scale,
  renderFrame() calls stepRenderScale() once `isLoading` is false and
  `IS_RENDER_SCALE_ADAPTIVE` is true, and calls `renderer.setPixelRatio()`
  only when the scale changed, before `renderer.render()`, so the canvas
  that the call clears is drawn again in the same frame (Decisions 6 and
  9).
- It should lower the scale in one step on slow frames, from an average
  that a hitch cannot spike and a drop restarts (Agent QA 2 and 6).
- It should never take the scale below `MIN_RENDER_SCALE` or above the
  ceiling (Agent QA 2 and 3).
- It should raise the scale only after the hold, and revert a failed trial
  with a backoff (Agent QA 3 and 4).
- It should hold the scale between the two thresholds, and lose the hold on
  a slow frame (Agent QA 5 and 6).
- It should keep the phone responsive, with the cake on screen at 30 fps
  or better (Manual QA 11 and 12).
- It should draw sharper on the Mac where there is headroom, still at
  60 fps (Manual QA 7).

**Agent QA**

1. Do: `node --check docs/src/scene/render-scale.js && grep -c "^import" docs/src/scene/render-scale.js`
   Expect: no syntax error, then `0`
2. Do:

   ```sh
   node --input-type=module -e '
   import { createRenderScaleState as make, stepRenderScale as step }
     from "./docs/src/scene/render-scale.js";
   const run = (s, seconds, frames, ceiling = 2) => {
     for (let i = 0; i < frames; i++) step(s, ceiling, seconds);
     return s;
   };
   const a = run(make(1), 0.1, 6);
   const b = run(make(0.4), 0.25, 3);
   const c = run(make(3), 0.016, 1);
   console.log(a.scale.toFixed(4), b.scale, c.scale);
   '
   ```

   Expect: `0.5196 0.35 2`: 0.1 s frames take 1 to
   `√(1/3) × 0.9` in one step; 0.25 s frames take 0.4 to the 0.35 floor;
   a scale of 3 under a ceiling of 2 drops to 2. A dropped square root
   prints `0.3500` first; a missing floor prints `0.13145…` second; a
   missing ceiling clamp prints `3` third.
3. Do:

   ```sh
   node --input-type=module -e '
   import { createRenderScaleState as make, stepRenderScale as step }
     from "./docs/src/scene/render-scale.js";
   const s = make(1);
   let frames = 0;
   while (s.scale === 1 && frames < 1000) { step(s, 2, 0.016); frames++; }
   console.log(frames, s.scale.toFixed(4), s.trialFromScale);
   const t = make(1.9);
   for (let i = 0; i < 400 && t.scale === 1.9; i++) step(t, 2, 0.016);
   console.log(t.scale);
   '
   ```

   Expect: `219 1.1000 1` then `2`: the first raise comes on the 219th
   frame, after the 0.5 s settle and the 3 s hold at 16 ms, as a trial from
   scale 1; a raise from 1.9 stops at the ceiling, 2. No hold prints `32`
   first; no ceiling clamp prints `2.09` second.
4. Do:

   ```sh
   node --input-type=module -e '
   import { createRenderScaleState as make, stepRenderScale as step }
     from "./docs/src/scene/render-scale.js";
   const s = make(1);
   for (let i = 0; i < 1000 && s.scale === 1; i++) step(s, 2, 0.016);
   const raised = s.scale.toFixed(4);
   for (let i = 0; i < 40 && s.scale !== 1; i++) step(s, 2, 0.02);
   console.log(raised, s.scale, s.backoffSeconds);
   for (let i = 0; i < 1700; i++) step(s, 2, 0.016);
   console.log(s.scale);
   for (let i = 0; i < 250; i++) step(s, 2, 0.016);
   console.log(s.scale.toFixed(4));
   '
   ```

   Expect: `1.1000 1 30`, then `1`, then `1.1000`: a trial that settles
   at 20 ms reverts to 1 and starts the 30 s backoff; 27.2 s later it is
   still 1; 31.2 s later the raise returns. No revert prints `1.1000 1.1 0`
   first; no backoff prints `1.1000 1 0` first, then `1.9487…`.
5. Do:

   ```sh
   node --input-type=module -e '
   import { createRenderScaleState as make, stepRenderScale as step }
     from "./docs/src/scene/render-scale.js";
   const s = make(1);
   for (let i = 0; i < 600; i++) step(s, 2, 0.025);
   console.log(s.scale, s.holdSeconds);
   '
   ```

   Expect: `1 0`: 15 s at 25 ms, between 1/55 s and 1/30 s, neither
   lowers nor raises. A raise that ignores the fast threshold prints a hold
   above 0, or a raised scale.
6. Do:

   ```sh
   node --input-type=module -e '
   import { createRenderScaleState as make, stepRenderScale as step }
     from "./docs/src/scene/render-scale.js";
   const run = (s, seconds, frames) => {
     for (let i = 0; i < frames; i++) step(s, 2, seconds);
     return s;
   };
   const held = make(1);
   run(held, 0.016, 150);
   run(held, 0.025, 200);
   run(held, 0.016, 150);
   const restarted = make(1);
   run(restarted, 0.125, 4);
   run(restarted, 0.016, 40);
   const hitched = make(1);
   run(hitched, 0.016, 40);
   run(hitched, 2, 1);
   console.log(
     held.scale,
     restarted.scale.toFixed(4),
     hitched.scale.toFixed(4),
   );
   '
   ```

   Expect: `1 0.4648 0.4506`: 2.4 s fast, 5 s between the thresholds, then
   2.4 s fast gives no raise, as the slow frames cleared the hold; four
   0.125 s frames lower 1 to `√(1/3.75) × 0.9` once, and 40 fast frames
   after do not lower it again, the drop having restarted the average; a
   2 s hitch after 40 fast frames counts as 0.25 s. A hold that survives
   slow frames prints `1.1` first; an average that is not restarted prints
   `0.3500` second; an unclamped hitch prints `0.3500` third.
7. Do:

   ```sh
   node --input-type=module -e '
   import { createRenderScaleState as make, stepRenderScale as step }
     from "./docs/src/scene/render-scale.js";
   const hitched = make(1);
   step(hitched, 2, 2);
   const capped = make(2);
   for (let i = 0; i < 225; i++) step(capped, 2, 0.016);
   console.log(
     hitched.scale,
     capped.scale,
     capped.trialFromScale,
     capped.holdSeconds > 0,
   );
   '
   ```

   Expect: `1 2 0 true`: a 2 s hitch in the first frame counts as 0.25 s, so
   half of the settle remains and nothing is judged; a scale already at its
   ceiling starts no trial, and its hold keeps counting. A settle timer
   fed the unclamped hitch prints `0.35` first; a raise allowed at the
   ceiling prints `1 2 2 false`.

## Done when

Every Agent QA block passes, the agent checks in CLAUDE.md pass, every
cake looks as it does on the live site at the same render scale, the
frame time on the metal plates and the sprinkle drop on the Galaxy Z Flip4
is lower than the live site's, and the phone stays responsive on
`#pepionkh-honey-cake`.

## Manual QA

Every step also expects no error, warning or shader log in the console.
Read the current render scale with
`(c => c.width / c.clientWidth)(document.querySelector("canvas.scene"))`.
Take a frame time with
[Plan 03's frame-time snippet](./03-frame-budget.md#manual-qa).

### Mac

Preconditions: in `docs/src/main.js`, set `IS_RENDER_SCALE_ADAPTIVE` to
`false`, and keep `START_RENDER_SCALE`, in `docs/src/scene/render-scale.js`,
at `1`, so the Mac draws as the live site does, at a scale of 1, until
step 7. From the repo root run
`npx serve docs -p 2222`, open `http://localhost:2222/#artemis-offering`
in Chrome on the M4 MacBook with the dev tools console open, and
hard-reload. Keep the live site, `https://richplastow.com/sdf-cake/`, open
at the same hash in a second window of the same size, to compare.

1. **Do:** Read the console after the reload, then read the render scale
   in both windows.
   - **Expect:** The `Fragment uniforms` line, still under 224, and a scale
     of 1 in both windows, still 1 after ten seconds.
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
6. **Do:** Set `START_RENDER_SCALE`, in `docs/src/scene/render-scale.js`,
   to `2` and hard-reload the local window only, at `#artemis-offering`. Step until every candle is
   animating, and run the frame-time snippet; repeat at
   `#pepionkh-honey-cake`. Restore `START_RENDER_SCALE` to `1` afterwards.
   - **Expect:** A scale of 2, and a mean frame time for each cake; note
     both in the Audit entry. At a scale of 1 the Mac holds the display's
     16.7 ms whatever the true cost, so the live site gives no baseline
     here: these figures only set one for later changes.
7. **Do:** Set `IS_RENDER_SCALE_ADAPTIVE` to `true`, hard-reload at
   `#bolo-formigueiro`, and leave it for 40 seconds, reading the render
   scale every ten. Run the frame-time snippet once it has stopped
   changing.
   - **Expect:** A scale that climbs above 1, in steps of 10%, with the
     rim visibly sharper than in the live window; the snippet reads no more
     than 18.2 ms. A scale that falls back to 1 and tries again about every
     half a minute means the cake is too heavy at 2 for the Mac: note it.
   - **Why:** Raising without the trial would settle below 55 fps.

### Phone

Preconditions: the Galaxy Z Flip4 paired over wireless `adb`, served
through `adb -s <IP:port> reverse tcp:2222 tcp:2222`, and inspected from
`chrome://inspect/#devices`, as
[Plan 23's Manual QA](./23-mobile-compile.md#manual-qa) sets out.
Steps 8 and 9 run with `IS_RENDER_SCALE_ADAPTIVE` at `false` and
`START_RENDER_SCALE` at `1`, so the local build draws as the live site
does. The live site may make the phone unresponsive on
`#pepionkh-honey-cake`: if so, wait for it to recover and note it in the
Audit entry.

8. **Do:** On the phone, open `https://richplastow.com/sdf-cake/` and the
   local build at `#artemis-offering`, and run the frame-time snippet in
   each from the inspector; repeat at `#pepionkh-honey-cake`.
   - **Expect:** A lower mean frame time on the local build for both
     plates; note all four in the Audit entry. Frames run far slower than
     the display here, so the figure means something.
9. **Do:** On the phone, at `#bolo-formigueiro` on the live site and the
   local build in turn, start a recording in the inspector's Performance
   panel, press Right until the sprinkles have fallen and settled, and stop
   it.
   - **Expect:** Shorter frames during the fall on the local build; note
     both typical frame times in the Audit entry. The sprinkles look the
     same in both.
10. **Do:** Set `IS_RENDER_SCALE_ADAPTIVE` back to `true`, and hard-reload
    the local build on the phone at `#pepionkh-honey-cake`.
    - **Expect:** The cake appears behind the loading screen, as in Plan
      23, with the console's `compiled and linked in … ms` within about a
      tenth of the 2.2 to 2.4 s that Plan 23 left.
    - **Why:** The new uniform and loop breaks must not slow the link.
11. **Do:** Within a few seconds of the cake appearing, press the phone's
    Back, Home and Recents buttons in turn.
    - **Expect:** Each answers at once, and the cake is still on screen on
      return; the render scale, read from the inspector, is below 1, and
      not below 0.35.
    - **Why:** The saturated GPU is what froze the navigation buttons.
12. **Do:** Wait 10 seconds, then run the frame-time snippet on the phone,
    and read the render scale.
    - **Expect:** A mean frame time of 33.3 ms or less (30 fps or better),
      and a scale that no longer drops. The cake is softer than on the Mac,
      never smaller.
13. **Do:** Visit `#artemis-offering`, `#bolo-formigueiro` and
    `#sachertorte` in turn, pressing Right through a few beats of each, and
    read the scale on each.
    - **Expect:** No flicker, blank frame or console error as the scale
      changes; the scale differs by cake, each holding 30 fps or better.

## Audit

- **2026-11-28T17:14:28Z** — **drafted**: cuts the frame cost without
  changing the look: stops the layer loops at the last layer in use,
  checks 3 × 3 sprinkle cells for longer steps, works out the worn
  metal’s wear once a pixel, and skips the plate lights on non-metal
  pixels; the Lead Developer chose exact changes only, and rotated
  sprinkle grids were set aside as the sprinkles already repeat on one
  grid.
- **2026-11-28T20:12:49Z** — **ruled**: adaptive render scale folded in at the Lead
  Developer’s request, with the values below set by the orchestrator, open
  to the Lead Developer’s overruling.
- **2026-11-28T20:23:10Z** — **reviewed**: round 1, no Major findings;
  Plan 23’s code, r187 setPixelRatio() and RE_Direct_Physical() checked, and
  Step 5’s Agent QA values re-derived from a separate module, with 14
  mutations caught. Fixed: topping.js’s carve loop missing from Step 1,
  whose `levels` and `beneath` loops stay, so Agent QA 1 reads 7 then 5;
  a pure layerCountOf() with Step 1’s Agent QA 3; shadow rays keep the
  2 × 2 check and old cap, as a larger cap and longer steps would change
  their shares (Decision 2); wear callers named (cake.js, shadeAt()) and
  Step 3’s Agent QA 3 for the bump taps; Step 4’s exact condition;
  stepRenderScale() takes `(state, ceiling, deltaSeconds)`; Step 5’s Agent
  QA 6 for the hold reset, the restarted average and the hitch clamp; the
  30 fps browser cap noted as a known limit; the setPixelRatio() call
  placed before render(); Manual QA 6’s file and 10’s compile time. Added
  Agent QA lines and no criteria; the criteria of Steps 1, 2, 3 and 5 name them.
- **2026-11-28T20:28:47Z** — **implemented**: all five steps, unattended. Step 1: layerCountOf() in `slots.js`, the `layerCount` uniform (cake.js, layers.js) and 5 breaks (cakeFieldOf()'s second loop, layerStackTopOffsetAt(), layersField(), toppingCarveDistance(), marchStepFactor()); Agent QA 1 to 3 print 7, 5, 1 and `0 1 3 6 2`. Step 2: decorations.js, one loop of 9, 3 × 3 ids for the camera march with `1.5 - SCATTER_JITTER`, a shadow ray's 2 × 2 ids and `SCATTER_SHADOW_UNCHECKED_CELLS` kept as they were; Agent QA 1 and 2 as expected. Step 3: plateWearAt() and a shared plateHeightFrom() in plate.js (plateHeightAt() now calls it, so the height formula lives once), wear taken by plateAlbedoAt(), plateRoughnessAt(), cakeAlbedoOf(), cakeRoughnessOf() and plateBumpNormal(); Agent QA prints 0, 1, 3. Step 4: the `RE_Direct()` guard in shadeAt(), one match. Step 5: `docs/src/scene/render-scale.js` and main.js (`MAX_PIXEL_RATIO` 2, `IS_RENDER_SCALE_ADAPTIVE`, resize() and renderFrame() wiring); Agent QA 1 to 6 print every expected value. The Mac and Flip4 frame-time figures of Manual QA 6, 8, 9 and 12 are the Lead Developer’s to fill in. Manual QA unchanged: each Do and Expect line matches the code, and no criteria or QA lines were edited.
- **2026-11-28T20:28:47Z** — **verified**: agent checks pass: every module under `docs/src` parses, no changed line passes 80 columns (bar the existing quaternion URL in decorations.js), `/` and the changed files return 200 from the Lead Developer’s server on port 2222, vendored checksums match the README; browser not run, so no shader compile, console or visual check has been done.
- **2026-11-28T20:34:03Z** — **quality-checked**: Fixed: plateHeightFrom() took `(p, surface, scratch)`, against CLAUDE.md’s A-Z argument order, so now `(p, scratch, surface)` with its three uses and comment (plate.js; same formula, no behaviour change); render-scale.js’s overview said the scale rises “well above 55 fps”, where the code raises at 55 fps or better; added Agent QA 7 to Step 5, as mutants `<=` for `<` on the ceiling (a spurious trial at the ceiling) and an unclamped settle timer (a 2 s hitch ending the settle at once) survived Agent QA 1 to 6. Deferred: stepRenderScale() with a NaN or negative `deltaSeconds` would poison the average for good (Timer never gives one, so no scenario); the loading screen lifts only on a frame under 0.25 s and the controller starts after it (known risk, Plan 23); equal-threshold mutants (`<=` or `<` at exactly 1/55 s or 1/30 s) are equivalent. Verified fine: all 7 loops over `LAYER_SLOTS` (5 break at `layerCount`, the `levels` and `beneath` loops rightly do not; slots at and above the count are height 0, and layerTopOffsetAt() is 0 there); `layerCount` declared in layers.js before topping, decorations, fragment; one more uniform vector against the 195 Plan 21 estimated; a shadow ray’s scatterNearest() path is the old code (same 2 × 2 ids and order, same `1.0 - SCATTER_JITTER` bound, `i >= 4` break), the camera path’s 3 × 3 bound `1.5 - SCATTER_JITTER` re-derived, AO reads layerDistance() alone and the normal sits inside the bound, so neither changes; plateHeightFrom() equals the old formula term for term, the bump’s base height is plateWear.z gated by the same worn-metal test; the `RE_Direct()` guard scales terms by the light’s colour, 0 at share 0, with no declaration inside the unrolled loop and its nested braces safe for Three.js’s unroll regex; GLSL ES 3.00 validity of `i % 3`, `i / 3`, the `vec2` ternaries, uniform `int` against loop index, no backtick or `${` in added GLSL; Agent QA 1 to 6 of Step 5 and Steps 1 to 4 re-run with the expected output; renderFrame() allocates nothing new, setPixelRatio() runs only on a change and before render(), resize() and drawnRenderScale agree, and the off switch holds `min(START_RENDER_SCALE, ceiling)`; r187’s setPixelRatio() calls setSize(_width, _height, false) (read from source); no scene resource, geometry, material or texture added, so nothing to dispose; agent checks pass; browser not run, so no shader compile, console or visual check.
- **2026-11-28T20:48:53Z** — **done**: manual QA passed: every group of
  the orchestrated run's walk (the Mac and the Galaxy Z Flip4, adaptive
  scale off and on, and the diff), as the Lead Developer confirmed.
