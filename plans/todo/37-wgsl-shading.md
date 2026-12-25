---
title: The shading in WGSL
description: Ports the physical shading, the lights, the key light's shadow, the crumb's occlusion, the vignette and the tone mapping to WGSL, so the march view matches the WebGL cake.
type: plan
---

## Context

The fourth plan of [batch 34](batch-34-webgpu-mesh-brief.md). It needs
[Plan 36](36-wgsl-field-whole.md), whose march view draws every part in
flat colours, and feeds [Plan 38](38-mesher.md), whose mesh view shades
its pixels with what this plan ports. It ends the port: after it, `r`
flips between two cakes that are recognisably the same, which is the
gate for everything the mesh plans build.

The WebGL renderer shades with Three.js's shader chunks. Raw WebGPU has
none, so by the brief's
[Decision 1](batch-34-webgpu-mesh-brief.md#decisions) each is ported
from the pinned release's unminified source and cited beside the port.
The chunks, each at
`https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/<name>.glsl.js`:
`common`, `lights_pars_begin`, `lights_physical_pars_fragment`,
`lights_fragment_begin`, `tonemapping_pars_fragment`,
`colorspace_pars_fragment` and `dithering_pars_fragment`, each of which
answers at that address (checked 25 December 2026). The repo's own
GLSL it ports is, from `app/src/raymarch/fragment.js`, lightShareAt(),
eatenFaceTermAt(), occlusionAt(), plateBumpNormal(),
environmentRadianceAt(), shadeAt(), totalOf() and emptyColorAt(), and
all of `app/src/raymarch/vignette.js`. It implements the brief's
Decisions 6, 8 and 16.

Agent QA below writes `$SCRATCH`, `$UP` and `$RIGHT` as
[Plan 36](36-wgsl-field-whole.md#context) defines them.

## Decisions

1. **Three modules.** `app/src/webgpu/shading/brdf.js` holds what comes
   from Three.js's chunks; `surface.js` holds shadeAt() and the repo's
   own functions it calls; `output.js` holds the vignette, the tone
   mapping, the colour space conversion, the dithering and
   emptyColorAt(). None of the three marches, so the mesh view can
   paste them unchanged. lightShareAt(), eatenFaceTermAt() and
   occlusionAt() join `app/src/webgpu/march/trace.js`
   ([Plan 35](35-wgsl-field-stack.md)'s Decision 6), since the mesh
   view calls occlusionAt() too. The WGSL shadeAt() takes the key
   light's share and the occlusion as plain arguments: its caller
   works both out first, under the GLSL's own guards, which give
   occlusion only to a layer whose holes are open and a share only
   where the normal faces the key light. The GLSL's `inout` pair and
   its `NO_TERM` paths, by which shadeAt() calls the two itself, are
   not ported; of its `out` values, one that only the reflected or the
   refracted march reads is dropped, and any other comes back in a
   returned struct.
2. **Lighting is done in world space.** The GLSL converts the hit to
   view space because Three.js keeps its lights there. The WGSL keeps
   the hit in world space and reads the lights' world directions from
   `frame`, which gives the same result with fewer transforms.
3. **The DFG term is a formula, not a texture.** The pinned chunk reads
   the `dfgLUT` texture and has no analytic fallback (checked against
   r187's source, 25 December 2026), so the port uses Karis's
   approximation, from
   [Physically Based Shading on Mobile](https://www.unrealengine.com/en-US/blog/physically-based-shading-on-mobile),
   cited beside it, returning the scale and bias pair that the chunk's
   `material.dfg` holds. A texture would need a derivative-free sample
   in compute, and the difference is a slightly different sheen.
4. **Tone mapping is the Neutral operator** at exposure 1, which is
   what `renderer.toneMapping = NeutralToneMapping` gives the WebGL
   picture, ported from `tonemapping_pars_fragment`.
5. **No reflections and no refraction**, as the brief's Decision 8
   says: the march view never marches a reflected or a refracted ray. A
   translucent part shades as an opaque one of its own albedo.
6. **Light and dark.** `frame.colorSchemeBlend`, `frame.sheenTint` and
   `frame.grazingDim` are already packed by Plan 34; this plan is the
   first to read them.
7. **What the port resolves by hand**, since WGSL has no preprocessor
   and no `gl_FragCoord`:
   - the chunks' `#if NUM_…` blocks and `#pragma unroll_loop` become
     plain loops over the four directional lights and the one
     hemisphere light, in the order of
     [Plan 34](34-webgpu-scaffold.md)'s Decision 7, each treated by
     its index as the GLSL's loop treats it;
   - there is no ambient light and the exposure is 1, so neither is
     packed;
   - dithering() and vignetteBackdrop() read `gl_FragCoord`, so each
     takes the pixel's position as an argument, and the normalised
     device coordinates come from the vertex shader, y up, since
     WebGPU's fragment position has y down;
   - with no `frameMode`, emptyColorAt() is vignetteBackdrop() of those
     coordinates;
   - `modFloor()`, which the brief's Decision 7 names, lives beside the
     port of `common`'s rand(), the one caller of `mod()`;
   - `PI` and `PI_HALF` are already declared, by
     [Plan 35](35-wgsl-field-stack.md)'s Decision 4;
   - plateBumpNormal() is ported here, with shadeAt(), and reads the
     plateWearAt() and plateHeightAt() of
     [Plan 36](36-wgsl-field-whole.md).

## Steps

### Step 1: The three shading modules

- Adds `app/src/webgpu/shading/brdf.js`, `surface.js` and `output.js`,
  exporting `brdfWgsl`, `surfaceWgsl` and `outputWgsl` (Decision 1).
  Every function ported from a chunk carries that chunk's URL in a
  comment, and every function ported from the repo's GLSL keeps its
  name.

It should cite the pinned chunk beside each function taken from one
(Agent QA 1).

**Agent QA**

1. **Do:** `grep -c "raw.githubusercontent.com/mrdoob/three.js/r187" app/src/webgpu/shading/brdf.js app/src/webgpu/shading/output.js`
   - **Expect:** a count of 3 or more for `brdf.js` and 3 or more for
     `output.js`.
2. **Do:** `for f in shadeAt plateBumpNormal environmentRadianceAt totalOf; do grep -q "fn $f(" app/src/webgpu/shading/surface.js || echo "missing $f"; done; grep -q "fn emptyColorAt(" app/src/webgpu/shading/output.js || echo "missing emptyColorAt"`
   - **Expect:** prints nothing.
3. **Do:** `for f in app/src/webgpu/shading/*.js; do node --check "$f"; done; awk 'length > 80 { print FILENAME ":" FNR }' app/src/webgpu/shading/*.js`
   - **Expect:** prints nothing.

### Step 2: The march view shades with them

- Changes `app/src/webgpu/march/trace.js`: ports lightShareAt(),
  eatenFaceTermAt() and occlusionAt() (Decision 1).
- Changes `app/src/webgpu/march/shader.js`: replaces the provisional
  colours with shadeAt(), then the vignette, the tone mapping, the
  colour space and the dithering; and draws emptyColorAt() where the
  ray misses.
- Changes `app/src/webgpu/renderer.js` and `uniforms.js` only as the
  shader needs.

It should compile, with no error or warning in the console, on pages
`#1`, `#2`, `#4` and `#artemis-offering` (Agent QA 1 and 2).

It should give each part the colour and brightness the WebGL picture
gives it, closely enough that a glance cannot tell which engine drew
the sponge, the cream or the plate, in the dark scheme and in the light
one (Agent QA 1 to 3, Manual QA 2 and 3).

It should cast the key light's soft shadow from the cake onto the plate
and into the cut, and from a decoration onto the topping (Agent QA 1,
Manual QA 4).

It should darken and warm the crumb's cavities, as WebGL's occlusion
does at `max` (Agent QA 1, Manual QA 5).

It should shine a metal plate, show a worn one's dents and scratches,
and tint the back light's rim, where the recipe has them (Agent QA 2,
Manual QA 6).

It should glow a candle's flame in its own light, brighter than
anything lit (Agent QA 1, Manual QA 4).

It should fade the canvas into the page with the vignette and its
backdrop band, with no visible edge or banding (Agent QA 1, Manual
QA 7).

It should keep the lights beside the viewer as the turntable turns: the
highlights and the shadow stay put on screen while the cake turns under
them (Manual QA 4).

**Agent QA**

1. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --url "http://localhost:2222/?renderer=webgpu#4" --eval "$UP; $RIGHT" --settle 8000 --out $SCRATCH/37-4-webgpu.png`, then the same with `--url "http://localhost:2222/?shadows=max&occlusion=max&reflections=off#4"` and `--out $SCRATCH/37-4-webgl.png`; open both.
   - **Expect:** `console: 0 errors, 0 warnings` both times. The two
     cakes agree in colour, brightness, shadow and the darkness of the
     pores. Say in the Audit entry what still differs.
2. **Do:** the same pair for `#1`, `#2` and `#artemis-offering`, one
   run at a time.
   - **Expect:** the same agreement, but for a translucent topping,
     which WebGPU draws opaque, and `console: 0 errors, 0 warnings`
     every time.
3. **Do:** Agent QA 1's two commands with
   `--eval "window.dispatchEvent(new KeyboardEvent('keydown', { key: 't' })); $UP; $RIGHT"`,
   whose one press of `t` moves the colour scheme from System to Light
   in the check's fresh profile, and with
   `--out $SCRATCH/37-4-light-webgpu.png` and `37-4-light-webgl.png`.
   - **Expect:** both pictures on a light page, and agreeing with each
     other as Agent QA 1's did. If Agent QA 1's pictures were already
     on a light page, because macOS is in its light appearance, press
     `t` twice here, which the cycle of System, Light, Dark makes Dark,
     and expect a dark page.

## Done when

Every Agent QA block passes, CLAUDE.md's Agent checks 1 to 7 pass, and
`r` flips between two cakes that are recognisably the same on every
page.

## Manual QA

**Preconditions.** From the repo root run `npx serve app -p 2222`. Open
`http://localhost:2222/?shadows=max&occlusion=max&reflections=off#4` in
the Ecosia Browser, open its dev tools console, hard-reload, and press
the Right arrow once, the Up arrow until the reveal slider is at its
top, then the Left arrow once: a guess page holds its last reveal back
until a first slice is eaten.

1. **Do:** Press `r`, and watch the console.
   - **Expect:** No error and no warning.
2. **Do:** Press `r` every second or so, ten times.
   - **Expect:** The cake barely changes: the same colours, the same
     brightness, the same shadow. It is a beautiful cake in both.
3. **Do:** Press `t` until the page is light, then `r` a few times;
   then `t` back to dark.
   - **Expect:** The two engines agree in the light scheme too, and
     each fades between the schemes smoothly.
4. **Do:** In WebGPU, press Space to start the turntable if it is
   stopped, and watch a full turn.
   - **Expect:** The shadow on the plate and the highlights stay on the
     same side of the screen while the cake turns. Candle flames glow
     and flicker. Nothing sparkles or crawls.
5. **Do:** Press the Right arrow three times and zoom in on the cut
   face, then press `r`.
   - **Expect:** The pores are dark and warm inside in both engines.
6. **Do:** Open `http://localhost:2222/?renderer=webgpu&reflections=off#artemis-offering`,
   let autoplay show the whole cake, and press `r` a few times.
   - **Expect:** The plate shines the same way in both, with the same
     dents and scratches, apart from reflections of the cake in it,
     which neither draws here.
7. **Do:** In WebGPU, look at the edges of the window, in the dark
   scheme and the light one.
   - **Expect:** The picture fades into the page with no box, line or
     stepped band around the canvas.
8. **Do:** In the dev tools' device toolbar choose a phone, and reload
   `http://localhost:2222/?renderer=webgpu#2`.
   - **Expect:** The cheesecake draws, fitted to the view, with a clean
     console.

**Looks wrong, but isn't**

- With WebGL's reflections on, a glossy plate or topping mirrors the
  cake in WebGL only.
- A jam or glaze you can see through in WebGL is opaque in WebGPU.
- WebGPU's march view is slow on a phone. It is the like-for-like port,
  kept to measure against; the mesh view replaces it from Plan 38.

## Audit

- **2026-12-25T22:27:02Z** — **drafted**: the shading's port, from the
  brief's Decisions 1, 6, 8 and 16. The agent proposed the local
  Decisions and inferred the criteria.
- **2026-12-25T23:30:36Z** — **reviewed**: in the batch's review,
  against the code and r187's chunks. Fixed: the bsdfs chunk is not
  needed; shadeAt() takes the share and the occlusion as plain
  arguments, where the GLSL's works them out itself behind a sentinel;
  the pinned chunk has no analytic DFG, so Karis's approximation it is;
  Decision 7 lists what the port resolves by hand; lightShareAt(),
  eatenFaceTermAt() and occlusionAt() join march/trace.js, since Plan 39
  calls occlusionAt(); a worn plate's dents are checked here; the
  light-scheme check allows for macOS in its light appearance. Still 9
  criteria and 8 Manual QA steps.
