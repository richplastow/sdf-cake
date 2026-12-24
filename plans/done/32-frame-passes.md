---
title: Split the frame into passes
description: Draws the shadows, the sponge occlusion and the reflections each at their own share of the resolution, or not at all, so a slow device can trade soft light for sharp pixels.
type: plan
---

## Context

- Delivers four quality levers for the WebGL renderer. The key light's
  shadow, the sponge's occlusion and the reflections each take a level,
  `max`, `half`, `quarter`, `eighth` or `off`; a level below `max` draws
  its term in a pass of its own, at that share of the resolution, and the
  full-resolution pass reads it back. The fourth lever pins the render
  scale. The page's query string sets all four for now;
  [Plan 33](../todo/33-performance-modal.md) adds the modal and Auto.
- Why: on a mid-range Android phone the adaptive render scale of
  [Plan 22](./22-frame-cost.md) holds the frame rate only by
  falling to its floor, 0.35, where the canvas is badly pixellated. These
  three terms are soft, so they survive a lower resolution far better
  than the cake's outline does.
- What it can win is bounded, reasoned from the code on 24 December 2026
  and not yet measured. Each pixel that hits the cake still marches from
  the camera and reads its normal at full resolution. The shadow march is
  at most 48 steps, on faces turned to the key light; the occlusion is 4
  samples, on holed sponge only; the reflection is at most 128 steps and
  a second shading, on plates and glossy toppings only. The `off` levels
  of Step 1 measure each term's whole share, the ceiling of what any
  lower resolution can save, before the passes are built.
- Builds on main()'s two-pass loop in
  [fragment.js](../../app/src/raymarch/fragment.js), which
  [Plan 23](./23-mobile-compile.md) shaped so the march, the normal
  and the shading each have one call site, on
  [Plan 31](./31-reflections.md)'s reflected ray, and on Plan 22's
  render scale. Bound by [Plan 21](./21-uniform-budget.md)'s uniform
  budget, and measured by
  [Plan 03's frame-time snippet](./03-frame-budget.md#manual-qa).
- Rests on Three.js r187, checked against its source on 24 December 2026:
  - a render target's `type`, `minFilter`, `magFilter` and `depthBuffer`
    options, and setSize(), which disposes of the old textures
    ([RenderTarget.js](https://github.com/mrdoob/three.js/blob/r187/src/core/RenderTarget.js#L59-L75));
  - a material drawn to a render target takes no tone mapping and the
    working colour space
    ([WebGLPrograms.js](https://github.com/mrdoob/three.js/blob/r187/src/renderers/webgl/WebGLPrograms.js#L179-L217)),
    so it is a second program variant, compiled apart from the canvas's
    ([WebGLRenderer.js](https://github.com/mrdoob/three.js/blob/r187/src/renderers/WebGLRenderer.js#L2550-L2569));
  - the renderer asks for `EXT_color_buffer_float` at start-up
    ([WebGLExtensions.js](https://github.com/mrdoob/three.js/blob/r187/src/renderers/webgl/WebGLExtensions.js#L33));
  - a sampler uniform whose value is `null` binds an empty texture
    ([WebGLUniforms.js](https://github.com/mrdoob/three.js/blob/r187/src/renderers/webgl/WebGLUniforms.js#L598));
  - render() forgets its cached material and camera at its end, so one
    render() a pass uploads that pass's uniforms
    ([WebGLRenderer.js](https://github.com/mrdoob/three.js/blob/r187/src/renderers/WebGLRenderer.js#L1833-L1835));
  - `renderer.info.programs` lists programs in the order built
    ([WebGLPrograms.js](https://github.com/mrdoob/three.js/blob/r187/src/renderers/webgl/WebGLPrograms.js#L642-L661));
  - an opaque material with `NormalBlending`, as the quad's is, draws
    with no blending, so a data channel is written as it is
    ([WebGLState.js](https://github.com/mrdoob/three.js/blob/r187/src/renderers/webgl/WebGLState.js#L765-L767));
  - a switch between canvas and target reuses the cached program, but
    rebuilds its uniform list, a small allocation inside Three.js each
    switch
    ([WebGLRenderer.js](https://github.com/mrdoob/three.js/blob/r187/src/renderers/WebGLRenderer.js#L2334-L2361)).
- Rewords two rules of CLAUDE.md's
  [SDF raymarching, not triangles](../../CLAUDE.md#sdf-raymarching-not-triangles),
  and records why in a new ADR 004 (Decision 12).

## Decisions

1. **The levels.** A term's level is `max`, `half`, `quarter`, `eighth`
   or `off`: computed for every pixel, for one pixel in 2 × 2, 4 × 4 or
   8 × 8, or not at all. A level's factor, `termFactorOf()`, is that
   block's side in pixels, 1, 2, 4 or 8, and 0 for `off`. The
   resolution's level is `auto`, the adaptive render scale as it is
   today; `max`, the ceiling; `full`, 1 pixel per reference CSS pixel;
   `half`, 0.5; or `third`, `MIN_RENDER_SCALE`, 0.35. Each pinned level
   is capped at the ceiling. With no query string the quality is as
   below, and the app draws exactly as it does today.

   ```json
   {
     "forceSplit": false,
     "occlusion": "max",
     "reflections": "max",
     "resolution": "auto",
     "shadows": "max"
   }
   ```

2. **The query string sets the quality at load**, as
   `?occlusion=quarter&reflections=off&resolution=half&shadows=half`,
   before the hash. A key or a value it does not know is ignored, so that
   lever keeps its default. `split=on` sets `forceSplit`, which draws the
   split frame of Decision 4 even when no term needs it, so the passes can
   be compared with the direct frame. Nothing is saved, and no UI shows
   the quality: that is Plan 33's.
3. **What `off` means.** Shadows: the key light's share is 1 on every
   face turned to it, so nothing casts a shadow. Occlusion: a holed
   layer's cavities take no occlusion, and keep their shade tint.
   Reflections: the reflected ray is not marched, so a plate or a glossy
   topping keeps the environment's sheen, as before Plan 31; the plate's
   colour bounced onto the cake is untouched.
4. **Two kinds of frame.** With every term at `max` or `off`, the frame
   is _direct_: one draw to the canvas, as today, each term computed in
   place or skipped. With any term between, or `forceSplit`, the frame is
   _split_, in this order:
   - `surface`, at full resolution, to a target: the camera march and the
     normal, and nothing else;
   - one pass for each term between `max` and `off`, to its own target at
     its own share of the resolution, reading the surface;
   - `composite`, at full resolution, to the canvas: the shading, reading
     the surface and each term's target, and computing in place any term
     at `max`.

   The list of passes is data, worked out once when the quality changes
   by a pure function, never per frame.
5. **One shader, told its pass by a uniform.** Every pass draws the one
   quad with the one material, and a `frameMode` uniform says which pass
   it is. main()'s loop keeps its shape: a pass that reads the surface
   takes its first hit and normal from the target where the direct frame
   marches, and a term's pass runs the same shading and writes out the
   term shadeAt() computed. So march(), normalAt(), shadeAt(),
   lightShareAt() and occlusionAt() keep one call site each, which is
   what keeps the shader compiling on Android (Plan 23). Three uniforms,
   `shadowsMode`, `occlusionMode` and `reflectionsMode`, say per draw
   whether a term is computed in place (`inline`), read from its target
   (`sampled`), or `off`:
   - `sampled` covers the first hit alone. A second hit, through a glaze
     or along a reflection marched in place, computes the term in place.
   - A term's pass has its own term `inline` and the others `off`, and
     stops once its term is written. The reflections pass is the
     exception: `shadows` and `occlusion` are `inline` where their level
     is not `off`, for the reflected hit, while its first hit skips
     both, which the shader knows from `frameMode`.
   - The surface pass and each term's pass write their data and return
     before the tone mapping, colour space and dithering chunks.
6. **The surface target** is RGBA, 32-bit float, nearest-filtered, with
   no depth buffer, the size of the drawing buffer: R the hit's distance
   along the pixel's ray, in metres, or −1 for a miss, which both of
   main()'s early returns for a miss write; G the material id, a flame's
   included, whose normal is never read; B and A the unit normal,
   octahedrally encoded
   ([Cigolle et al., 2014](https://jcgt.org/published/0003/02/01/)). A
   half float holds 11 significant bits, about half a millimetre at
   0.6 m, coarser than `SURFACE_EPSILON_METERS`, so the distance takes 32
   bits. Rendering to it needs
   [`EXT_color_buffer_float`](https://registry.khronos.org/webgl/extensions/EXT_color_buffer_float/);
   on a device without it the split frame is never drawn, and a level
   between `max` and `off` draws as `max`. An exported `isSplitSupported`
   says which, for Plan 33.
7. **A term's target** is RGBA, half float, nearest-filtered, with no
   depth buffer, the drawing buffer's size divided by the level's factor
   f and rounded up.
   - **Its pixel.** Texel (i, j) stands for one full-resolution pixel,
     the one at the middle of its block: (i·f + f/2, j·f + f/2), counted
     from 0 at the bottom left, so the upper right of an even block's
     four middle pixels. Each coordinate is clamped to the drawing buffer
     where a block hangs over its edge. The term's pass builds its ray
     from that pixel's centre, never from its own `vNdc`.
   - **Its value.** R holds that pixel's term, or −1 where the pixel has
     none: a miss, a flame, for shadows a face turned from the key light,
     and for occlusion a part with no cavities to occlude.
   - **The read.** The composite takes the four texels whose pixels
     surround its own, and weights each by its bilinear share, measured
     between those pixels' centres, not the blocks', over the texels it
     keeps.
   - **The test.** It keeps a texel that has a term and whose surface
     point, from its pixel's ray and the distance in the 32-bit surface
     target, lies within `TERM_DEPTH_TOLERANCE_TEXELS`, 2.0, unitless
     and a first guess to tune by eye, term-texel widths of the plane
     through the composite pixel's own hit and normal, while the
     composite pixel's hit lies as close to the plane through the
     texel's. A term-texel width is f pixel footprints at the pixel's hit
     distance d: 2·f·d·`cameraProjectionMatrixInverse[1][1]` over the
     drawing buffer's height.
   - **Why two planes.** A test of ray distance drops most texels on a
     face seen at a shallow angle. One plane alone is not enough: a
     silhouette's tangent plane is seen edge on, so the background just
     beyond it lies near that plane.

   Where the weights of the kept texels sum to 0, at an outline or a
   thin part, the composite computes the term in place, so an outline
   never takes light from the far side of an edge. This is joint
   bilateral upsampling with a hard geometry test
   ([Kopf et al., 2007](https://johanneskopf.de/publications/jbu/)).
8. **The reflections' target** holds, for a pixel that casts a reflected
   ray, the light that ray finds times its fade in RGB and the fade in A,
   both 0 where it finds nothing; and A = −1 where the pixel casts none:
   a miss, a flame, a translucent part, one that does not reflect, or a
   ray turned under the surface. The composite keeps texels and weights
   them as Decision 7 says, A of 0 or more counting as a term, and adds
   `hitWeight × RGB − W × E × A`, where `W`, `E` and `hitWeight` are its
   own pixel's specular weight, environment radiance and hit weight, as
   main() has them today. Where none is kept, it marches the reflection
   in place. The reflected hit is shaded inside the reflections pass,
   with its own shadow and occlusion in place unless their level is
   `off`. The glaze's refracted ray stays in the composite, in place and
   at full resolution: it is 32 steps at most, beneath translucent parts
   only, and its light is the look of the glaze itself.
9. **Targets are made on first use and kept.** A target is made when its
   pass first draws, follows the drawing buffer's size through setSize(),
   and is kept until the page goes, since the quality may return to it. The
   surface target's first use may be the compile of Decision 10.
   No Manual QA step counts textures: setSize() disposes of the old ones
   itself, and the renderer is not reachable from the console.
10. **The second program variant compiles under the loading screen**,
    and only when the quality at load draws a split frame, through the
    same compileAsync() as the first, with the surface target set, and
    unset afterwards. The canvas's variant compiles first, so
    `renderer.info.programs[0]`, which compileShader() reads, stays the
    canvas's. The second's link status is checked too, and its compile
    time is logged beside the first's. Plan 23 measured 2.2 to
    2.4 s for one program on a Galaxy Z Flip4, so the split frame may
    double the wait: Manual QA 14 records it.
11. **No pass samples the target it draws to.** For each draw, the
    sampler uniform of the target being drawn is set to `null`, as WebGL
    forbids a
    [feedback loop between a texture and the framebuffer](https://registry.khronos.org/webgl/specs/latest/1.0/)
    whenever the program has an active sampler on it, whether or not the
    draw reads it.
12. **Two rules change, recorded in ADR 004.** The quad stays the only
    geometry, but is drawn several times a frame, so "the fragment shader
    runs once per pixel" becomes once per pixel per pass. "Never read a
    texture or loop where a formula will do" gains its exception: a pass
    may read what an earlier pass of the same frame computed. ADR 004, at
    `adr/004-frame-passes.md`, gives the context, the decision and the
    alternatives weighed: a low-resolution prepass that only shortens the
    camera march, which the two bounding cylinders already keep short;
    marching a fraction of the pixels; and meshing the field.
13. **About six uniform vectors are added**: `frameMode`, the three term
    modes, the drawing buffer's size and the three factors as one `vec3`.
    Samplers count for nothing. The start-up log must stay under 224.

## Steps

### Step 1: The levels, the query string and the `off` switches

- `app/src/scene/quality.js`, new and pure: the term and resolution
  levels, `termFactorOf()` and `qualityOfQuery()`, which takes
  `location.search`.
- `app/src/scene/render-scale.js`: a pure `renderScaleOf()`, taking the
  ceiling and a resolution level other than `auto`.
- `app/src/raymarch/frame-terms.js`, new: the term mode constants,
  exported to JavaScript and written into its GLSL chunk.
- `app/src/scene/quad.js`: the `shadowsMode`, `occlusionMode` and
  `reflectionsMode` uniforms, each starting `inline`.
- `app/src/raymarch/fragment.js`: each term skipped when its mode is off,
  as Decision 3 says, inside the call site it already has.
- `app/src/main.js`: reads the quality once at load, writes the modes,
  `off` for a term at `off` and `inline` for any other, and holds the
  render scale at `renderScaleOf()` when the resolution is not `auto`.
  `IS_RENDER_SCALE_ADAPTIVE` goes, as `resolution` does its job.

- It should read each lever from the query string, and ignore what it
  does not know (Agent QA 1, 2, 5, 6).
- It should draw exactly as before with no query string (Manual QA 1).
- It should drop the cast shadows, the cavities' occlusion and the
  reflected cake, each alone, at `off` (Manual QA 2, 3, 4).
- It should hold the render scale at the level asked (Agent QA 3,
  Manual QA 5).

**Agent QA**

- Do: `node --input-type=module -e 'import { qualityOfQuery } from "./app/src/scene/quality.js"; console.log(JSON.stringify(qualityOfQuery("?shadows=half&reflections=off&resolution=half&split=on")));'`
  Expect: `{"forceSplit":true,"occlusion":"max","reflections":"off","resolution":"half","shadows":"half"}`
- Do: `node --input-type=module -e 'import { qualityOfQuery } from "./app/src/scene/quality.js"; console.log(JSON.stringify(qualityOfQuery("?shadows=bogus&cake=3")));'`
  Expect: `{"forceSplit":false,"occlusion":"max","reflections":"max","resolution":"auto","shadows":"max"}`
- Do: `node --input-type=module -e 'import { renderScaleOf } from "./app/src/scene/render-scale.js"; const all = (ceiling) => ["max", "full", "half", "third"].map((level) => renderScaleOf(ceiling, level)).join(" "); console.log(all(2), "|", all(0.4), renderScaleOf(0.8, "full"), renderScaleOf(3, "max"));'`
  Expect: `2 1 0.5 0.35 | 0.4 0.4 0.4 0.35 0.8 3`
- Do: `node --check app/src/raymarch/fragment.js && node --check app/src/raymarch/frame-terms.js && node --check app/src/main.js`
  Expect: no output.
- Do: `node --input-type=module -e 'import { qualityOfQuery } from "./app/src/scene/quality.js"; console.log(JSON.stringify(qualityOfQuery("?occlusion=eighth&reflections=third&resolution=third&shadows=auto&split=off")));'`
  Expect: `{"forceSplit":false,"occlusion":"eighth","reflections":"max","resolution":"third","shadows":"max"}`
- Do: `node --input-type=module -e 'import { qualityOfQuery } from "./app/src/scene/quality.js"; console.log(JSON.stringify(qualityOfQuery("?resolution=eighth&reflections=quarter")));'`
  Expect: `{"forceSplit":false,"occlusion":"max","reflections":"quarter","resolution":"auto","shadows":"max"}`
- Do: `node --input-type=module -e 'import { termFactorOf } from "./app/src/scene/quality.js"; console.log(["max", "half", "quarter", "eighth", "off"].map((level) => termFactorOf(level)).join(" "));'`
  Expect: `1 2 4 8 0`

### Step 2: The frame's passes, as data

- `app/src/scene/frame-passes.js`, new and pure: `framePassesOf()`, taking
  whether the split frame is supported and the quality, and giving the
  passes of Decision 4 in order, the terms' A to Z, each with its `kind`,
  its `factor` and the three term modes for that draw, as Decision 5 says.
  A `direct` pass has each term `inline`, or `off` at `off`. Below, the
  passes for `?shadows=half&reflections=off`:

  ```json
  [
    {
      "factor": 1,
      "kind": "surface",
      "occlusion": "off",
      "reflections": "off",
      "shadows": "off"
    },
    {
      "factor": 2,
      "kind": "shadows",
      "occlusion": "off",
      "reflections": "off",
      "shadows": "inline"
    },
    {
      "factor": 1,
      "kind": "composite",
      "occlusion": "inline",
      "reflections": "off",
      "shadows": "sampled"
    }
  ]
  ```

- It should give one `direct` pass when no term lies between `max` and
  `off`, and whenever the split frame is not supported (Agent QA 1, 3,
  7).
- It should give the surface, one pass per term between, and the
  composite, in that order (Agent QA 2, 4, 5, 6).

**Agent QA**

Each line runs
`node --input-type=module -e 'import { framePassesOf } from "./app/src/scene/frame-passes.js"; import { qualityOfQuery } from "./app/src/scene/quality.js"; const passes = (query, isSupported) => framePassesOf(isSupported, qualityOfQuery(query)); const show = (query, isSupported) => console.log(passes(query, isSupported).map((pass) => pass.kind + "/" + pass.factor).join(" ")); const modes = (query, isSupported) => console.log(passes(query, isSupported).map((pass) => pass.kind + ":" + [pass.occlusion, pass.reflections, pass.shadows].join(",")).join(" ")); <call>'`
with the call given.

- Do: `show("?shadows=off", true);`
  Expect: `direct/1`
- Do: `show("?shadows=half&occlusion=eighth&reflections=quarter", true);`
  Expect: `surface/1 occlusion/8 reflections/4 shadows/2 composite/1`
- Do: `show("?shadows=half", false); show("?split=on", true); show("?split=on", false);`
  Expect: `direct/1`, then `surface/1 composite/1`, then `direct/1`
- Do: `modes("?reflections=quarter&shadows=half", true);`
  Expect: `surface:off,off,off reflections:inline,inline,inline shadows:off,off,inline composite:inline,sampled,sampled`
- Do: `modes("?occlusion=quarter&reflections=half&shadows=off", true);`
  Expect: `surface:off,off,off occlusion:inline,off,off reflections:inline,inline,off composite:sampled,sampled,off`
- Do: `modes("?occlusion=off&reflections=off&split=on", true);`
  Expect: `surface:off,off,off composite:off,off,inline`
- Do: `modes("?shadows=off", true); modes("?shadows=half", false);`
  Expect: `direct:inline,inline,off`, then `direct:inline,inline,inline`

### Step 3: The surface and the composite, in the shader

- `app/src/raymarch/frame-terms.js`: its GLSL chunk gains the frame mode
  constants, exported to JavaScript too, the octahedral encode and decode
  with their source's URL, and the term reads of Decisions 7 and 8. Being
  imported by `fragment.js`, it lands in the shaders chunk, as
  `vignette.js` does, so `rollup.config.js` is untouched.
- `app/src/raymarch/fragment.js`: `frameMode`. In the surface pass,
  main() writes the hit and the normal, or a miss, and returns before any
  shading. In a pass that reads the surface, the first hit and its normal
  come from the target, at the one call site each has.
- `app/src/scene/quad.js`: `frameMode`, the drawing buffer's size, the
  factors and the four samplers, all `null` until Step 4.

- _(no observable behaviour: `frameMode` stays direct until Step 4)_

**Agent QA**

- Do: `grep -n "hit = march(\|normal = normalAt(\|light = shadeAt(\|flameRadianceAt(" app/src/raymarch/fragment.js | wc -l`
  Expect: `5`, as before this plan. Where a call's line must change shape,
  the count of each of the four calls stays what it was: one march, one
  normal, one shade and two flame radiance calls.
- Do: `grep -c "lightShareAt(\|occlusionAt(" app/src/raymarch/fragment.js`
  Expect: `4`, as before this plan: no new call.
- Do: `node --check app/src/raymarch/fragment.js && node --check app/src/raymarch/frame-terms.js`
  Expect: no output.

### Step 4: The targets and the pass loop

- `app/src/scene/frame-targets.js`, new: makes and sizes the targets of
  Decisions 6, 7 and 9, says whether the split frame is supported, and
  draws a frame's passes, one render() each, setting for each its target,
  its `frameMode`, its term modes and its samplers (Decision 11). The
  split frame is supported where
  `renderer.extensions.has("EXT_color_buffer_float")`. It sizes the
  targets from getDrawingBufferSize(), into a scratch vector, and itself
  allocates nothing per frame.
- `app/src/main.js`: works the passes out once from the quality, draws
  them where it called `renderer.render()`, and compiles the second
  variant as Decision 10 says, logging its time. The comment on
  `MAX_PIXEL_RATIO` says the shader runs once per pixel of each pass.

- It should draw the same picture split as direct (Manual QA 6).
- It should log the second variant's compile time, and no feedback-loop
  warning or other console noise (Manual QA 6).
- It should follow a resize, and a change of render scale, with nothing
  stretched or stale (Manual QA 11).

**Agent QA**

- Do: `node --check app/src/scene/frame-targets.js && node --check app/src/main.js`
  Expect: no output.
- Do: `grep -c "new WebGLRenderTarget(" app/src/scene/frame-targets.js`
  Expect: `1` or `2`: the surface's and the terms', made in one place
  each, never per frame.

### Step 5: Shadows and occlusion at their own resolution

- `app/src/raymarch/fragment.js` and `app/src/raymarch/frame-terms.js`: a
  term's pass writes its term, or −1, as Decision 7 says; the composite
  reads each as that Decision says, and computes it in place where no
  texel is kept, or the hit is a second one.
- `app/src/scene/frame-targets.js`: the two term targets.

- It should shade the cake at `half`, `quarter` and `eighth` much as at
  `max`, the shadows and cavities a little softer (Manual QA 7, 8).
- It should keep every outline sharp, with no light or dark fringe along
  an edge (Manual QA 7, 10).

**Agent QA**

- Do: `grep -c "TERM_DEPTH_TOLERANCE_TEXELS" app/src/raymarch/frame-terms.js`
  Expect: `2` or more: its definition and at least one use.
- Do: the call-site greps of Step 3.
  Expect: as in Step 3.

### Step 6: Reflections at their own resolution

- `app/src/raymarch/fragment.js` and `app/src/raymarch/frame-terms.js`:
  the reflections pass marches and shades the reflected ray of each pixel
  that reflects, skipping the shadow and occlusion of the first hit, and
  writes Decision 8's texel; the composite reads it, or marches in place.
- `app/src/scene/frame-targets.js`: the reflections target.

- It should mirror the cake in a plate, and the candles in a glossy
  topping, at `half`, `quarter` and `eighth`, softer but with no gap or
  block where the cake meets the plate (Manual QA 9).
- It should leave the glaze as it is at every level (Manual QA 10).

**Agent QA**

- Do: the call-site greps of Step 3, and
  `node --check app/src/raymarch/fragment.js`.
  Expect: as in Step 3, and no output.

### Step 7: The record, and the build

- `adr/004-frame-passes.md`, new, as Decision 12 says.
- `CLAUDE.md`: the two rules of Decision 12 reworded, with a link to
  ADR 004. The file is git-ignored and untracked, so the edit lands in
  this checkout only, and no commit holds it.
- `app/src/main.js`: its `@fileoverview` says how a frame is drawn and
  that the query string sets the quality.
- `npm run build`, and `docs/` with it.

- It should build, and serve the built site with the same behaviour
  (Manual QA 13).

**Agent QA**

- Do: CLAUDE.md [Agent checks](../../CLAUDE.md#agent-checks) 1 to 6.
  Expect: as CLAUDE.md says, Rollup's only warning being the known
  circular dependency.

## Done when

Every Agent QA block passes, CLAUDE.md's agent checks pass, and
`?shadows=quarter&occlusion=quarter&reflections=quarter` shows a cake
with sharp outlines whose light is hard to tell from the plain page's.
The figures of Manual QA 14 are in the Audit.

## Manual QA

Preconditions: from the repo root, run `npx serve app -p 2222`. Open
`http://localhost:2222/?resolution=full#3` in Chrome on the M4 MacBook
with the dev tools console open, and hard-reload. Turn off any extension
that rewrites page colours, such as Dark Reader. Keep that window as the
second window, to compare, with a first window of the same size beside
it, its dev tools open too. A step's query string goes in the first
window, before the hash, and in steps 2 to 4 and 6 to 9 it also takes
`&resolution=full`, as
`http://localhost:2222/?shadows=off&resolution=full#3`.

For steps 1 to 9, in both windows, turn on the dev tools' Rendering >
"Emulate CSS prefers-reduced-motion: reduce" before loading, so the
turntable and the flames stand still at the same angle. On `#3`, bring up
the whole cake in both: press Up until no more layers arrive, then Right
once, then Up once more. On `#artemis-offering`, press Up until the icing
and candles show, then Left until the cut is at its smallest; either key
pauses the tour.

Step 14 uses
[Plan 03's frame-time snippet](./03-frame-budget.md#manual-qa) and
a phone, its console reached through `chrome://inspect`.

1. **Do:** Load `http://localhost:2222/#3` with no query string in the
   first window, and the live site,
   `https://richplastow.com/sdf-cake/#3`, the code before this plan, in
   the second. Read the first's console.
   - **Expect:** The same Victoria sponge in both; one compile time
     logged, the uniform count under 224, and no error, warning or shader
     log. Then put the second window back to
     `http://localhost:2222/?resolution=full#3`.
2. **Do:** Load `?shadows=off`.
   - **Expect:** The cake casts no shadow on the plate or on itself;
     nothing else differs from the second window.
3. **Do:** Load `?occlusion=off`, and look into the cut.
   - **Expect:** The sponge's holes are a little lighter inside; nothing
     else differs.
4. **Do:** Load `?reflections=off#artemis-offering` in the first window,
   and `#artemis-offering` in the second.
   - **Expect:** The plate keeps its sheen but mirrors no cake, and the
     icing mirrors no candle.
5. **Do:** Load `?resolution=half`, then `third`, then `max`, each time
   running
   `(c => c.width / c.clientWidth)(document.querySelector("canvas.scene"))`.
   - **Expect:** About `0.5`, `0.35` and, on the Retina screen, `2`, each
     holding steady for ten seconds.
   - **Why:** The adaptive scale must not move a pinned one.
6. **Do:** Load `?split=on`, and read the console.
   - **Expect:** The same picture as the second window, with no seam,
     shift or change of colour; the compile log line also gives a time
     for the variant for targets; no "Feedback loop" warning and no other
     console noise.
   - **Why:** A wrong ray, normal or colour space shows here, before any
     term is read back.
7. **Do:** Load `?shadows=half`, then `quarter`, then `eighth`.
   - **Expect:** The shadows stay where they are and soften a little at
     each level; the cake's outline against the plate stays sharp, with
     no light or dark fringe.
8. **Do:** Load `?occlusion=quarter`, with a slice cut.
   - **Expect:** The holes shade much as in the second window.
9. **Do:** Load `?reflections=half#artemis-offering`, then `quarter`,
   then `eighth`.
   - **Expect:** The plate mirrors the cake and the icing the candles,
     softer at each level, with no gap or blocks where the cake stands
     on the plate.
10. **Do:** Turn the reduced-motion emulation off. Load
    `?shadows=eighth&occlusion=eighth&reflections=eighth#pepionkh-honey-cake`
    in the first window and `#pepionkh-honey-cake` in the second, with no
    `resolution` in either, so the render scale adapts. Press Up
    until the sesame shows, then Left until the cut is at its smallest.
    Drag to orbit, and scroll to zoom right in.
    - **Expect:** The honey's glaze looks as it does in the second
      window; outlines stay sharp at every zoom; no flicker.
11. **Do:** With step 10's page, drag the window's corner to resize it,
    slowly, then quickly.
    - **Expect:** The cake follows, never stretched, torn or stale.
12. **Do:** In the dev tools' device mode, pick a phone in portrait, then
    landscape, and reload step 10's page. Press T to change the colour
    scheme.
    - **Expect:** The same in each viewport and scheme, with no console
      noise.
13. **Do:** Run `npx serve docs -p 2223`, and load
    `http://localhost:2223/?shadows=quarter&reflections=quarter#artemis-offering`,
    with the same address on port 2222 in the second window.
    - **Expect:** As on port 2222.
14. **Do:** On the phone, load `#pepionkh-honey-cake` from the M4's
    address on the network, with `?resolution=half`. On each load, bring
    the whole cake up with the slider on the right, which pauses the
    tour, and stop the turntable in the Menu. Run the snippet for each
    of: no other key; `shadows=off`;
    `occlusion=off`; `reflections=off`; all three at `quarter`; all
    three at `eighth`; all three at `off`. Note both compile times from
    the last but one. Repeat on the M4 with `resolution=max`.
    - **Expect:** Each `off` and each lower level takes no longer than
      the first; the figures go into this plan's Audit, as the measure
      of what each term costs and what the passes win.
    - **Why:** It sets the baseline for Plan 33's Auto, and says whether
      a second compile is affordable on the phone.

### Looks wrong, but isn't

- At `eighth`, a shadow's edge or a reflection is visibly soft, and may
  shimmer a little as the turntable turns.
- A glaze looks the same at every level: its refracted ray is not one of
  the three terms.
- On a device that cannot render to float textures, `half`, `quarter`
  and `eighth` look and cost the same as `max`.

## Audit

- **2026-12-24T09:38:25Z** — **drafted**: the pass split, from the Lead Developer’s ruling of 24 December 2026 that each of shadows, occlusion and reflections takes its own factor and `off`. Proposed by the agent, not discussed: the query string as the only control until Plan 33, with `split=on`; the resolution’s named levels; one shader told its pass by a uniform; the 32-bit surface target and its fallback; the depth test and its tolerance of 2.0; the glaze left at full resolution; the second variant compiled under the loading screen; ADR 004 and the two reworded rules; no texture-count step.
- **2026-12-24T09:54:53Z** — **ruled**: the orchestrator’s ruling on Decision 7’s depth test, the Lead Developer away: keep its purpose, name and value, but test each texel’s surface point from the 32-bit surface target against the plane through the pixel’s own hit and normal, if more than a few per cent of a flat face’s pixels drop or lose texels. Measured in a throwaway port of a plate disc and a cylinder, marched at 860 and 1720 buffer rows, the ray-distance test dropped a texel on the cake’s top for 45, 72 and 86 per cent of pixels at `half`, `quarter` and `eighth` at the greatest zoom (all texels for 34, 18 and 17), 13, 47 and 61 at the view at load on 1720 rows, and lost all for 47 to 82 per cent on the cake’s top at an 8 degree tilt. The plane test dropped none. Alone it also took plate texels from behind the cake’s side at its silhouette (501 of 38,061 other-face taps at `eighth` at load), so the reviewer added the reverse test, against the plane through the texel’s own hit, which keeps flat faces at none and leaves 9 at most at 22 degrees. The target’s G distance channel went with it.
- **2026-12-24T09:54:53Z** — **reviewed**: round 1, no Major findings. Fixed: Decision 7 names each texel’s pixel, its ray, the invalid marker (−1) and the zero-weight fallback; Decision 8 states A for a reflected miss (0, not −1) and the composite’s formula; Decision 5 says what each mode covers in each pass; miss, compile order and target facts added; pinned levels capped at the ceiling; `renderScaleOf()` and `framePassesOf()` arguments put A to Z; `frame-terms.js` starts in Step 1; the `rollup.config.js` edit dropped, as the module lands in the shaders chunk without it (checked with Rollup); call-site counts stated as `5` and `4`; Agent QA lines added for factors, caps, unknown values and pass modes, all nineteen throwaway mutants now caught; Manual QA 1 compares with the live site, steps 1 to 9 pin the resolution and the motion and say how to bring up the whole cake, and step 10 moved from `#4`, which has no translucent part, to `#pepionkh-honey-cake`. Checked: r187’s uniform upload, program variants, `info.programs` order and blending; octahedral round trip to 1e-7; Decision 8’s split equals main()’s expression; 171 uniform vectors in the shader’s own declarations today, so six more stay under 224. No browser run.
- **2026-12-24T10:05:02Z** — **implemented**: Steps 1 to 7. New: `scene/quality.js`, `scene/frame-passes.js`, `scene/frame-targets.js`, `raymarch/frame-terms.js`, `adr/004-frame-passes.md`. Changed: `raymarch/fragment.js`, `scene/quad.js`, `scene/render-scale.js`, `main.js`, `docs/`, and CLAUDE.md’s two rules (git-ignored, in no commit). Step 4’s drawFrame() writes the term modes for every draw, so `main.js` does not write them itself, as Step 1 first had it. Every Agent QA block passes; Step 1’s first three, Step 2’s, Step 4’s and Step 5’s were seen to fail first, while Step 3’s two call-site counts are invariants and held before and after. Step 3’s first grep now matches `hit = march(`, `normal = normalAt(` and `light = shadeAt(`, as those lines changed shape; the count stays 5. Manual QA 6 reworded: the second compile time is on the same log line. The GLSL was read, not compiled.
- **2026-12-24T10:05:02Z** — **verified**: agent checks pass: every module under `app/src/` and `rollup.config.js` parses; no long lines but `index.html`’s favicon URL; app and built site served with status 200; vendored checksums match; two builds give the same `main.js` and `shaders.js`, `app/vendor` and `app/styles` match their copies, and the only Rollup warning is the known circular dependency. drawFrame() was run in Node against a stand-in renderer: targets sized, no sampler on the target drawn. No browser was run, so no GLSL has been compiled.
- **2026-12-24T10:15:34Z** — **quality-checked**: Fixed: none at fix tier; one report-tier sentence of ADR 004, which said a device without float targets draws every level as `max`, `off` included. Deferred: below `max`, the sponge’s pinhole cavities become fewer, larger soft spots (seen at `quarter`, 603 and 1206 rows), as each block takes one pixel’s occlusion and Decision 7’s plane test lets a cavity’s texel onto the face round it, so Manual QA 8 may fail by eye (also requiring `dot(tapNormal, normal) >= 0.9` helped in a scratch copy, but changes Decision 7); a term holds the edge block’s value over up to f/2 pixels at the frame’s edge, a bilinear clamp; a program that fails to link logs nothing, though compileShader()’s comment says Three.js has, pre-existing and read from r187’s source. Verified fine: the canvas and target variants, assembled from r187’s chunks, compile and link as GLSL ES 3.00 in ANGLE (Metal, M4) with no log, loaded by a script from VS Code’s libraries, with no browser; offscreen on four cakes, the new direct frame matches HEAD’s to 1 of 255, `split=on` matches direct to 1 of 255, and no draw raised a GL error; on synthetic surfaces the GLSL of upsampledTermAt() reads a linear term unshifted away from the edges and a constant to 6e-8 at factors 2, 4 and 8, keeps a term for every pixel of a plane at 8 to 22 degrees (under 2 % lose a tap), and takes nothing from the plate behind a cylinder, only within 1.5 tolerances of the contact; 14 mutants of the pure functions all caught; drawFrame()’s per-frame path and the targets’ sizing and life; every Agent QA line and agent check, after the last edit. Not checked: a browser, Android, Manual QA.
- **2026-12-24T13:48:36Z** — **done**: moved to plans/done/ on the Lead Developer’s word, before the full manual QA: they ran through the desktop checks (Manual QA 1 to 9), which basically seem to work. Not run: Manual QA 10 to 14, so no phone, no phone compile time and no frame timings on the phone or the M4. Plan 33’s Decision 5 and its Manual QA 14 count on those figures. Open: the occlusion’s soft spots below `max` were not ruled on.
