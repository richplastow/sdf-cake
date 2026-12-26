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
   light's share and the occlusion as plain arguments, and returns its
   `ReflectedLight` alone:
   `shadeAt(materialId, normal, point, toViewer, keyShare,
   cavityOcclusion)`. Its caller works both numbers out first, under
   the GLSL's own guards: occlusionAt() only for a layer with a hole
   strength above 0 whose holes are not filled, and lightShareAt() only
   where the normal faces the key light; otherwise it passes 1.0.
   shadeAt() still fades the occlusion in with the hole strength, and
   still gives the key light no share where the normal is turned from
   it, as the GLSL's does, so a caller may pass 1.0 for either. The
   GLSL's `inout` pair, its `NO_TERM` paths and `hidden`, which only
   lightShareAt() reads, are not ported, nor are its three `out`
   values, which only the reflected march reads. output.js also holds
   `outputColorOf(light, ndc, position)`, the end of the GLSL's main():
   the vignette's exposure and glow, the tone mapping, the colour space
   and the dithering, for a hit and a flame alike. A miss is
   `emptyColorAt(ndc, position)`.
2. **Lighting is done in world space.** The GLSL converts the hit to
   view space because Three.js keeps its lights there. The WGSL keeps
   the hit in world space and reads the lights' world directions from
   `frame`, which gives the same result with fewer transforms.
3. **The DFG term is a formula, not a texture.** The pinned chunk reads
   the `dfgLUT` texture and has no analytic fallback (checked against
   r187's source, 25 December 2026), so the port uses Karis's
   approximation, from
   [Physically Based Shading on Mobile](https://www.unrealengine.com/en-US/blog/physically-based-shading-on-mobile),
   cited beside it, returning the pair that the chunk's `material.dfg`
   holds: `x`, which scales the specular colour, and `y`, which is
   added to it. It is the formula of DFGApprox() in
   [r160's chunk](https://raw.githubusercontent.com/mrdoob/three.js/r160/src/renderers/shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js).
   A texture would need a derivative-free sample in compute. Measured
   against r187's table (26 December 2026), over roughness 0.045 to 1
   and dotNV 0 to 1, `x` is off by 0.11 on average and 0.41 at most,
   `y` by 0.012 and 0.087, their sum by 0.12 and 0.45, and the sum
   never falls below 0.35 in either; a dielectric at roughness 0.3 to
   0.9 takes an environment weight within 0.035 of the table's at dotNV
   0.2 or more, and within 0.067 nearer grazing, while a metal of F0
   0.8 at roughness 0.4 to 0.5, about the gold and copper plates, takes
   11 to 21 % more direct highlight, which is accepted.
4. **Tone mapping is the Neutral operator** at exposure 1, which is
   what `renderer.toneMapping = NeutralToneMapping` gives the WebGL
   picture, ported from `tonemapping_pars_fragment`.
5. **No reflections and no refraction**, as the brief's Decision 8
   says: the march view never marches a reflected or a refracted ray. A
   translucent part shades as an opaque one of its own albedo.
6. **Light and dark.** `frame.colorSchemeBlend`, `frame.sheenTint`,
   `frame.grazingDim`, `frame.viewportAspect`, the lights' colours and
   the hemisphere light are already packed by Plan 34; this plan is the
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
   - dithering() reads `gl_FragCoord`, and vignetteBackdrop() calls
     it, so each takes the pixel's position as an argument, and the
     normalised device coordinates come from the vertex shader, y up,
     since WebGPU's fragment position has y down;
   - with no `frameMode`, emptyColorAt() is vignetteBackdrop() of those
     coordinates;
   - `modFloor()`, which the brief's Decision 7 names, lives beside the
     port of `common`'s rand(), the one caller of `mod()`;
   - `PI` and `PI_HALF` are already declared, by
     [Plan 35](35-wgsl-field-stack.md)'s Decision 4;
   - plateBumpNormal() is ported here, with shadeAt(), and both read
     the plate's functions of [Plan 36](36-wgsl-field-whole.md).

## Steps

### Step 1: The three shading modules

- Adds `app/src/webgpu/shading/brdf.js`, `surface.js` and `output.js`,
  exporting `brdfWgsl`, `surfaceWgsl` and `outputWgsl` (Decision 1).
  Every function ported from a chunk carries that chunk's URL in a
  comment, and every function ported from the repo's GLSL keeps its
  name.
- Changes `app/styles/main.css`: the comment above `--page-color` names
  `webgpu/shading/output.js` beside `raymarch/vignette.js`, since both
  hold copies of the two page colours, to be changed together.

It should cite the pinned chunk beside each function taken from one
(Agent QA 1).

**Agent QA**

1. **Do:** `grep -c "raw.githubusercontent.com/mrdoob/three.js/r187" app/src/webgpu/shading/brdf.js app/src/webgpu/shading/output.js`
   - **Expect:** a count of 3 or more for `brdf.js` and 3 or more for
     `output.js`.
2. **Do:** `for f in shadeAt plateBumpNormal environmentRadianceAt totalOf; do grep -q "fn $f(" app/src/webgpu/shading/surface.js || echo "missing $f"; done; grep -q "fn emptyColorAt(" app/src/webgpu/shading/output.js || echo "missing emptyColorAt"`
   - **Expect:** prints nothing.
3. **Do:** `for f in app/src/webgpu/shading/*.js; do node --check "$f"; done; awk 'length > 80 && !/https:/ { print FILENAME ":" FNR }' app/src/webgpu/shading/*.js`
   - **Expect:** prints nothing. A line that holds a citation's URL, which
     no wrap can shorten, is exempt.

### Step 2: The march view shades with them

- Changes `app/src/webgpu/march/trace.js`: ports lightShareAt(),
  eatenFaceTermAt() and occlusionAt() (Decision 1).
- Changes `app/src/webgpu/march/shader.js`: replaces the provisional
  colours, litColorOf() and srgbColorOf() with shadeAt(), then
  outputColorOf(), which a flame's flameRadianceAt() goes through too;
  and draws emptyColorAt() where the ray misses.
- Changes `app/src/webgpu/renderer.js` and `uniforms.js` only as the
  shader needs.

It should compile, with no error or warning in the console, on pages
`#1`, `#2`, `#4` and `#artemis-offering` (Agent QA 1 and 2).

It should give each part the colour and brightness the WebGL picture
gives it, closely enough that a glance cannot tell which engine drew
the sponge, the cream or the plate, in the dark scheme and in the light
one (Agent QA 1 to 3, Manual QA 2 and 3).

It should cast the key light's soft shadow from the cake onto the plate
and into the cut, and from a decoration onto the topping (Agent QA 1
and 2, Manual QA 4).

It should darken and warm the crumb's cavities, as WebGL's occlusion
does at `max` (Agent QA 2, Manual QA 5).

It should shine a metal plate, show a worn one's dents and scratches,
and tint the back light's rim, where the recipe has them (Agent QA 2
and 3, Manual QA 6).

It should glow a candle's flame in its own light, brighter than
anything lit (Agent QA 1, Manual QA 4).

It should fade the canvas into the page with the vignette and its
backdrop band, with no visible edge or banding (Agent QA 1, Manual
QA 7).

It should keep the lights beside the viewer as the turntable turns: the
highlights and the shadow stay put on screen while the cake turns under
them (Agent QA 4, Manual QA 4).

**Agent QA**

1. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --url "http://localhost:2222/?renderer=webgpu#4" --eval "$UP; $RIGHT" --settle 8000 --out $SCRATCH/37-4-webgpu.png`, then the same with `--url "http://localhost:2222/?shadows=max&occlusion=max&reflections=off#4"` and `--out $SCRATCH/37-4-webgl.png`; open both.
   - **Expect:** `console: 0 errors, 0 warnings` both times. The two
     cakes agree in colour, brightness, shadow and the darkness of the
     pores. Say in the Audit entry what still differs. The WebGL
     pictures are taken afresh, with that query, as Plan 36's were taken
     with reflections on; keep every `37-*-webgl.png`, which stays true
     while the GLSL and macOS's appearance do.
2. **Do:** the same pair, one run at a time, for `#1`, `#2` and
   `#artemis-offering` with `$UP; $RIGHT`; for `#banh-bo`, the whole
   cake with its least slice gone (`$UP` alone), whose sides show
   pores; and for `#bolo-formigueiro`, eaten to its last wedge (`$UP`,
   then four presses of the Right arrow), where a cut face looks at the
   camera.
   - **Expect:** the same agreement, but for a translucent topping,
     which WebGPU draws opaque, and `console: 0 errors, 0 warnings`
     every time. `#banh-bo`'s pores are as dark and warm in both, and
     `#bolo-formigueiro`'s cut face and the plate behind it are lit and
     shadowed alike.
3. **Do:** Agent QA 1's two commands for page `#3`, whose strawberry
   icing alone rims magenta, which Dark Mode's deep red barely shows,
   with
   `--eval "window.dispatchEvent(new KeyboardEvent('keydown', { key: 't' })); $UP; $RIGHT"`,
   whose one press of `t` moves the colour scheme from System to Light
   in the check's fresh profile, and with
   `--out $SCRATCH/37-3-light-webgpu.png` and `37-3-light-webgl.png`.
   - **Expect:** both pictures on a light page, the icing's rim of the
     same tint in both, and agreeing with each other as Agent QA 1's
     did, but for the jam, which WebGPU draws opaque. If Agent QA 1's
     pictures were already on a light page, because macOS is in its
     light appearance, also take Agent QA 1's pair with `t` pressed
     twice, which the cycle of System, Light, Dark makes Dark, and
     expect a dark page.
4. **Do:** Agent QA 1's first command without `--reduced-motion yes`,
   three times, one run at a time: with `--settle 5000` and
   `--out $SCRATCH/37-turn-1.png`, `--settle 12500` and
   `37-turn-2.png`, then `--settle 20000` and `37-turn-3.png`. The
   turntable turns 12 degrees a second, so each picture is about a
   quarter turn on from the last. Open all three.
   - **Expect:** `console: 0 errors, 0 warnings` every time, and the same
     cake, eaten to the same step, turned: the cut faces the camera in
     the first picture and is out of sight in the other two. In all
     three, a candle's shadow falls on the topping behind it and to its
     left, and the bright glint on the plate's near rim sits just right of
     the middle. In the second and the third, the plate is in shadow to
     the left of the cake and lit to its right. In the first, the eaten
     side faces left, so the plate there is lit.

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
- A jam, a glaze, a cherry or a dried orange slice you can see through in
  WebGL is opaque in WebGPU, so it is a little darker.
- A gold or copper plate shines very slightly brighter in WebGPU, and a
  cut face seen edge-on is very slightly darker, from the formula of
  Decision 3.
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
- **2026-12-26T01:00:38Z** — **ruled**: by the run's review stage.
  Decision 3 keeps Karis's formula after measuring it against r187's
  table: it is furthest out at grazing views, and no texture or copied
  table is worth a metal's 11 to 21 % brighter direct highlight.
  Decision 1 now fixes what was open: shadeAt() takes six arguments and
  returns its `ReflectedLight` alone, keeping the facing gate and the
  occlusion's fade; output.js holds the end of main() as
  outputColorOf(), so the march view and the mesh view share one copy;
  and emptyColorAt() takes the position too. Decisions 6 and 7 are
  worded to match the code.
- **2026-12-26T01:00:38Z** — **reviewed**: the narrowed review. The
  claims about Plans 34 to 36 and the GLSL hold, and the r187 chunks
  named hold all the port needs. Added app/styles/main.css to Step 1,
  for its comment on the page colours; the flame's tail to Step 2;
  `#banh-bo` and `#bolo-formigueiro` to Agent QA 2, since `#4` shows no
  sure pore or cut face; Agent QA 3 moved to `#3`, the one recipe that
  rims magenta; the 80-column check now exempts citation URLs; and the
  WebGL pictures are taken afresh. Still 9 criteria and 8 Manual QA
  steps.
- **2026-12-26T01:13:46Z** — **implemented**: stage 2 of the night's run, both
  steps. Added `app/src/webgpu/shading/brdf.js`, `surface.js` and
  `output.js`; changed `march/trace.js`, `march/shader.js` and the
  comment in `app/styles/main.css`; rebuilt `docs/`. `renderer.js` and
  `uniforms.js` needed nothing. The chunks' arguments that only unported
  features read are dropped, as is the irradiance of
  RE_IndirectSpecular_Physical(), which shadeAt() gives as 0. Every Agent
  QA block passes: seven pairs of pictures, each with `console: 0 errors,
  0 warnings`. A throwaway script set every ported function beside its
  GLSL: only syntax and the plan's own departures differ, and all 37
  shared constants are equal. Measured per pair, as the most any one
  patch's mean differs in a channel, out of 255, translucent parts aside:
  `#4` 0.9, red, icing's top; `#1` 0.3, shadowed plate; `#2` 0.8,
  shadowed plate; `#artemis-offering` 4.3 brighter, red, the gold rim;
  `#banh-bo` 0.4, top and plate; `#bolo-formigueiro` 1.4, the plate's
  rim; `#3` in Light Mode 5.2 darker, blue, the cut face seen almost
  edge-on. The corner agrees to 0.1 everywhere. The two largest are
  Decision 3's formula and nothing else: with r187's own table in its
  place, in a throwaway server, they fell to 0.1 and 0.3. What else
  differs: `#2`'s jam, up to 28 darker, and `#1`'s cherries, 5 darker,
  drawn opaque (Decision 5). Screenshots are `37-*.png` in the run's
  session scratchpad. Manual QA steps unchanged; "Looks wrong, but
  isn't" now names the cherry, the orange slice and the formula's traces.
- **2026-12-26T01:13:46Z** — **verified**: Agent checks 1 to 7 pass: every module
  parses, no long line but citation URLs in the changed files, files
  served on 2222 and 2223, vendored checksums match, two builds
  identical. No GLSL changed, so none was compiled. Beyond the plan, in
  headless Chrome: `#2` from the built `docs/` in a tall window, 500 by
  701 pixels, the narrowest Chrome gave when asked for 390 by 844; and
  five presses of `r` in one page with motion on. Both had a clean
  console. No other browser, device or frame rate was checked, and the
  lights holding still as the turntable turns was not seen.
- **2026-12-26T01:19:23Z** — **quality-checked**: round 1. Fixed: no code; the
  criterion on the lights' place, which only Manual QA 4 proved, gains
  Step 2's Agent QA 4. It passed: `37-turn-1.png` to `37-turn-3.png`, in
  the run's session scratchpad, show one cake about a quarter turn apart,
  each with `console: 0 errors, 0 warnings`; the candles' shadows fall
  back and to the left in all three, the rim's glint moves 19 pixels at
  most, and the plate left of the cake reads about 124 in red, out of
  255, against 144 to 188 on its right, in the second and the third.
  Deferred: cavityOcclusionAt() stays in `march/shader.js`, though it
  reads only the field and belongs in `march/trace.js`, for Plan 39 to
  move when it first needs it; Plan 40's Decision 5 gives shadeAt() an
  albedo, which it does not take, and Plan 41's Decision 3 sums light in
  a frame that outputColorOf() has already tone mapped and encoded, both
  for those plans to settle. Verified fine: every function and struct
  cited to an r187 chunk is in that chunk and says the same, read beside
  it, MIN_LIGHT_ROUGHNESS, the diffuse's energy conservation and
  computeSpecularOcclusion()'s dotNV included, and dfgApprox() is r160's;
  a second throwaway script found the repo's own ported functions and
  every shared constant equal to the GLSL's; `march/trace.js` and the
  field use no name the shading declares; no per-frame JavaScript or GPU
  resource changed. Step 1's Agent QA re-run; Step 2's Agent QA 1 to 3
  stand from the implementation, with no edit since, their seven pairs
  opened again. Agent checks 1 to 6 pass, and the build gave the same
  files. No mutation test: the plan adds no pure JavaScript.
