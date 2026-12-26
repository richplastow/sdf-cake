---
title: The glaze shell
description: Draws a translucent topping in the mesh view as a blended shell over the cake beneath, dimmed by its thickness.
type: plan
---

## Context

The eighth plan of [batch 34](batch-34-webgpu-mesh-brief.md). It needs
[Plan 39](39-mesh-pixels.md), whose mesh view draws every topping
opaque, and builds on [Plan 40](40-mesh-instances.md), which took the
decorations out of the field. In the WebGL renderer a topping with a
`translucency`, such as the cheesecake's glaze on page `#2`, the only
recipe that has one, shows the cake beneath by a refracted march, which a
mesh cannot do. This plan gives the mesh view the cheap part of that
look: the cake beneath seen through a tinted, shiny layer.

It implements the brief's
[Decision 12](batch-34-webgpu-mesh-brief.md#decisions). The GLSL it
draws its numbers from is throughTranslucent() in
`app/src/raymarch/fragment.js`, which absorbs by the
[Beer–Lambert law](https://en.wikipedia.org/wiki/Beer%E2%80%93Lambert_law)
and weights by Schlick's Fresnel term.

Agent QA below writes `$SCRATCH`, `$UP` and `$RIGHT` as
[Plan 36](36-wgsl-field-whole.md#context) defines them, `$STATE` as
[Plan 40](40-mesh-instances.md#context) does, `$ABOVE` and `$SIDE`, drags
of the canvas, as [Plan 39](39-mesh-pixels.md#context) does, and
`$TRIANGLES` for
`Number(document.querySelector("canvas.scene-webgpu").dataset.triangleCount)`.
A failed pipeline falls back to WebGL with a clean console, so every
`--eval` ends with `$STATE`, which names the engine and the view.

## Decisions

1. **One test of "translucent".** The topping is glazed while
   `cake.toppingTranslucency` is above `GLAZE_MIN_TRANSLUCENCY`, 0.001:
   the spring that carries it to 0 never quite arrives. Below that nothing
   changes: the topping stays in the opaque mesh, and no shell is traced
   or drawn. isGlazed(uniforms) in `mesh/faces.js`, pure, compares both
   numbers through `Math.fround()`, so that it agrees with the mesher's
   WGSL, which compares f32s. The mesher traces again whenever the answer
   differs from the one it last traced with, however small the change, and
   records it on each mesh, as `isGlazed`, which the pass reads. So no
   frame draws the topping twice or not at all. Crossing the threshold
   moves no channel by more than 0.05 of 255 (measured in a port).
2. **Two more faces: the shell.** `FACES` gains `topGlaze` and
   `sideGlaze`, with `isGlaze: true` and the grids of `top` and `side`,
   after the others. They are traced and drawn only while glazed, and
   `data-triangle-count` then counts their 172,032 triangles. Their
   buffers, about 4.8 MB, are made in every cake, as the others are.
   - While glazed, `top` and `side` are traced with the topping hidden.
     This adds `HIDE_TOPPING_AND_DECORATIONS`, 24, one past
     `HIDE_DECORATIONS`, to `sdf/cake.js`, with two edits to
     stackFieldFrom(), which 24 would otherwise pass wrongly: the topping
     is drawn only where `hidden` is also not 24, and the decorations
     only where `hidden < HIDE_DECORATIONS`, in place of `!=`.
   - The shell's faces are traced with the topping shown, hidden
     `HIDE_DECORATIONS`, by a compute entry point of their own,
     `glazeMain`. landingOf() takes `hidden` as an argument, for its rays,
     its snap and its normals; `traceMain` passes it 23 or 24.
   - A shell vertex whose field material is the topping's stores as its
     spare number the topping's thickness in metres; any other stores 0.
     A shell cell is kept where `top` or `side` would keep it and at
     least one corner's spare is above 0. The one exception: a cell of
     `topGlaze` whose corners lie more than `MESHER_GLAZE_TOP_CLIFF_METERS`,
     2 mm, apart is dropped where isSeenFromSide() finds no vertex farther
     out standing higher, as `sideGlaze` meshes that slope too. Kept, it
     hung just in front of the side and drew a dark tick on a drip's edge.
   - The thickness is how far a march from the vertex along its inward
     normal travels, over the smooth field with `hidden` 24, stepping by
     marchStepFactor() times the distance, until it is within
     `MESHER_SURFACE_EPSILON_METERS`: at most `GLAZE_THICKNESS_STEPS`, 8,
     and at most the cap, `toppingThicknessMeters` plus
     `toppingPileMeters`, which a march that never lands takes. A vertex
     on the topping stores at least that epsilon. In a port of recipe
     `2`'s field its median is 1.5 mm on the drips and the rim, and it
     reaches 4.5 mm on the pile.
   - No depth bias: the shell stands less than 1 mm off the cake beneath
     over 0.02% of its area.
   - While a transition meshes every frame and the cake is glazed, the
     top and side are traced twice. No performance step is planned: a
     still cake traces nothing, and the lever for a slow phone is
     [Plan 42](42-mesh-detail.md)'s Detail.
3. **The cut faces keep the topping.** The sheets are drawn as they are
   now, their band of glaze opaque, by `sheetCutMain` and
   `stackFragmentMain`, unchanged. A ray that enters WebGL's glaze from a
   cut face travels far through it, so it looks much the same, and the
   shell, which covers only the top and the side, leaves no hole there.
4. **Drawing.** After the colours of the faces and the instances, the
   shell's depth is drawn alone, then its colour, as Metal's compiler
   needs: a shader discards or shades, never both.
   - `glazeCutMain` discards where cutDistanceOf() is below 0, or where
     the material of stackFieldOf(), smooth, with `HIDE_DECORATIONS`, is
     not the topping's, so a drip's edge is the field's, not the grid's.
     `depthCompare: "less"`, depth written, no colour.
   - `glazeFragmentMain` discards nothing and reads no field.
     `depthCompare: "equal"`, no depth written, premultiplied blending:
     `one` and `one-minus-src-alpha`, for colour and alpha.
   - The top and side shells overlap round the stack's edge, and where
     their depths tie in a sample both would pass `equal`, which speckles
     the glaze. So the pass's depth format is `depth24plus-stencil8`, and
     the pipeline draws only where the stencil is still 0, and then raises
     it: each sample is blended once.
   - Both use `glazeVertexMain`, with an `@invariant` position, which
     also passes on the spare number.
   - `mesh/glaze.js` holds these as `glazeWgsl`, pasted into the mesh
     view's shader as `instancesWgsl` is; `mesh/pass.js` makes the
     pipelines.
5. **The cake beneath.** While glazed, `top` and `side` are shaded by a
   new entry point, `beneathFragmentMain`, which is `stackFragmentMain`
   with `HIDE_TOPPING_AND_DECORATIONS`: surfaceOf() and partFieldOf()
   take `hidden`, or their march from the mesh would find the topping
   round it. Each colour entry point passes a constant, never a value
   worked out in the shader.
6. **The blend: one number for what the frame holds.** The frame holds
   colours already tone mapped and encoded, and the GLSL's sum is in
   linear light, so the shell writes a colour and one alpha that give that
   sum where what lies beneath is as it estimates.
   - `glazeFragmentMain` shades its own point and normal once, by
     shadeAlbedoAt(), as `MATERIAL_TOPPING`, with `cake.toppingColor`, the
     shadow map's keyShareAt() and no occlusion. `S` is its specular in
     full plus its diffuse times `1 - tr`, where `tr` is the translucency.
   - `B0`, its estimate of the light from beneath, is its own diffuse
     divided by the topping's colour, floored at
     `GLAZE_MIN_TRANSMITTANCE`, times the colour of the topmost layer: the
     highest slot below `layerCount` whose height is above 0.
   - `tau = tr * (1 - F) * T`, channel by channel. `F` is
     `F_Schlick(vec3f(GLAZE_F0), 1.0, cosV).x`, with `cosV` the saturated
     dot of the normal and the way to the viewer. `T` is the topping's
     colour, floored at `GLAZE_MIN_TRANSMITTANCE`, raised to
     `(1 - tr) * thickness / (max(toppingThicknessMeters,
     SURFACE_EPSILON_METERS) * cosT)`. `thickness` is the spare number,
     no less than `toppingThicknessMeters`, so a drip's edge does not
     pale where it meets a corner that stores 0. `cosT`, the refracted
     ray's cosine to the inward normal,
     `sqrt(1 - (1 - cosV²) / GLAZE_IOR²)`, is never below 0.67: the path
     is as long as the GLSL's, though nothing is bent.
   - `E()` is outputColorOf()'s chain without its dithering: the
     vignette, NeutralToneMapping() and sRGBTransferOETF(). With
     `full = E(S + tau * B0)`, `own = E(S)` and
     `base = max(E(B0), vec3f(1.0 / 255.0))`, `k` is the lesser of the
     mean of `(full - own) / base` and the least channel of
     `full / base`, clamped to 0 to 1. The second keeps the colour from
     going below 0, which the target would clamp.
   - It writes `rgb = max(dithering(full - k * base), 0)` and
     `alpha = max(1 - k, rgb.r, rgb.g, rgb.b)`, so the premultiplied
     canvas never holds a colour above its alpha.
   - `GLAZE_IOR`, 1.35, `GLAZE_F0` and `GLAZE_MIN_TRANSMITTANCE`, 0.001,
     are written again in WGSL under the GLSL's names, by the brief's
     [Decision 7](batch-34-webgpu-mesh-brief.md#decisions).
   - Measured in a port beside throughTranslucent(), over thicknesses of
     0 to 4.5 mm and shadowed to sunlit light: exact where what lies
     beneath is as estimated, and within 33 of 255 over a pore or another
     layer. A blend of the two encoded colours is out by up to 70.
7. **Dimmed, never bent.** By the brief's Decision 12, what lies beneath
   is neither refracted nor recoloured: the frame's own colour is only
   dimmed, by `k`. The shell's own colour does carry the GLSL's three
   channels, through `tau`. One number there would turn the berry glaze
   tan: on the flat, from the page's view, WebGL shows about
   `(131, 38, 56)`, a `tau` of one number gives `(100, 79, 69)`, and this
   gives `(131, 38, 56)`. To undo, give `full` the mean of `T`'s channels.
8. **No shadow from the shell.** It is left out of the shadow map, as the
   GLSL marches the shadow beneath with the topping hidden. The plate's
   shadow is then the opaque mesh's, smaller by the coat's thickness.
9. **Pipelines.** Four are new, each compiled in turn after the mesh
   view's others: `glazeMain` after the mesher's three, then
   `beneathFragmentMain`, `glazeCutMain` and, last, `glazeFragmentMain`.

## Steps

### Step 1: Take the baselines

Before any file changes, runs Agent QA 2's command with `41-4-before.png`
for its `--out`, and checks the names above against
`app/src/webgpu/`. A name that differs is taken from the code and noted in
the `implemented` Audit entry.

_(no observable behaviour)_

### Step 2: The shell

- Adds `app/src/webgpu/mesh/glaze.js`, `glazeWgsl` (Decisions 4 and 6).
- Changes `mesh/faces.js` (Decisions 1 and 2), `mesh/mesher.js`
  (Decisions 1 and 2), `sdf/cake.js` (Decision 2), `mesh/shader.js`
  (Decisions 4 and 5), `mesh/pass.js` (Decisions 4, 5 and 9) and
  `mesh/shadow-map.js`, where pipelinesOfMeshes() takes `glaze` and
  drawMeshes() skips a mesh whose pipeline is `null` (Decisions 4 and 8),
  all under `app/src/webgpu/`.
- Runs `npm run build`.

It should show the cake beneath a translucent topping, dimmer where the
topping is thicker, in Dark Mode and in Light Mode (Agent QA 1 and 7,
Manual QA 2).

It should keep the topping's shine and its own colour over what shows
through (Agent QA 1, Manual QA 2).

It should fill the glaze's band on each cut face, with no gap into the
shell (Agent QA 1, Manual QA 2).

It should leave a cake with an opaque topping exactly as it was, with
no more triangles (Agent QA 2).

It should fade between the two as a transition changes the
translucency, and as the reveal slider takes the topping away and brings
it back, with no pop (Agent QA 3, 4 and 6, Manual QA 3 and 4).

It should compile and run with no error or warning, on pages `#2` and
`#4` (Agent QA 1 and 2).

**Agent QA**

1. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --size 900x900 --url "http://localhost:2222/?renderer=webgpu#2" --eval "new Promise((done) => { $UP; setTimeout(() => done([$TRIANGLES, $STATE].join(' ')), 8000); })" --out $SCRATCH/41-2-whole.png`; then the same with `$UP; $RIGHT` for `$UP` and `--out $SCRATCH/41-2-mesh.png`; then `--url "http://localhost:2222/?shadows=max&occlusion=max&reflections=off#2" --eval "$UP; $RIGHT; $STATE" --settle 8000 --out $SCRATCH/41-2-webgl.png`. Open all three.
   - **Expect:** `console: 0 errors, 0 warnings` each time, and in turn
     `eval: "442368 true 0 webgpu mesh"`, `"491520 true 3 webgpu mesh"`
     and `"true 3 webgl "`. The glaze reads as the same berry red in both
     renderers, darkest over the pile in the middle, under a shine, with
     no brown or tan, no pale fringe and no dark tick along a drip's edge,
     and no gap on a cut face. A guide for the eye, from WebGL's picture at these pixels:
     `(250,390)` `(135,25,44)`, `(280,350)` `(132,22,41)`, `(380,310)`
     `(91,0,8)`, `(300,430)` `(139,43,56)`; the opaque mesh view shows
     about `(105,1,19)` at all four.
2. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --url "http://localhost:2222/?renderer=webgpu#4" --eval "new Promise((done) => { $UP; setTimeout(() => done([$TRIANGLES, $STATE].join(' ')), 8000); })" --out $SCRATCH/41-4-after.png`; open it and `41-4-before.png`.
   - **Expect:** `eval: "319488 true 0 webgpu mesh"`, the count taken
     before this plan; the same picture; and `console: 0 errors, 0
     warnings`.
3. **Do:** `node --input-type=module -e "import * as f from './app/src/webgpu/mesh/faces.js'; const at = (value) => f.isGlazed({ toppingTranslucency: { value } }); console.log([0, 0.001, 0.00100000001, 0.00100000006, 0.0010001, 0.7].map(at).join(' '), '|', f.FACES.filter((face) => face.isGlaze).map((face) => [face.name, face.made, face.part, f.triangleCountOf(face)].join(', ')).join('; '))"`
   - **Expect:**
     `false false false false true true | topGlaze, rays down, stack, 98304; sideGlaze, rays inward, stack, 73728`
4. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --size 900x900 --url "http://localhost:2222/?renderer=webgpu#2" --eval "new Promise((done) => { $UP; setTimeout(() => { location.hash = '#4'; setTimeout(() => done($STATE), 250); }, 8000); })" --out $SCRATCH/41-walk-mid.png`, with no reduced motion, which would skip the transition; then the same with `--eval "new Promise((done) => { $UP; setTimeout(() => { const before = $TRIANGLES; location.hash = '#4'; setTimeout(() => done([before, $TRIANGLES, $STATE].join(' ')), 6000); }, 8000); })"` and `--out $SCRATCH/41-walk-end.png`. Open both.
   - **Expect:** `eval: "false 0 webgpu mesh"`, then
     `"442368 319488 false 0 webgpu mesh"`: the shell is gone once the
     walk settles. Part-way, the topping is not drawn twice, and has no
     hole outside the groove round its raised middle, where a few pale
     specks show. That raised ring and the thin straight line are the
     field's own shape: `&view=march` draws both. `console: 0 errors, 0
     warnings` both times.
5. **Do:** Agent QA 1's second command with
   `--eval "$UP; $RIGHT; $ABOVE; $STATE" --settle 8000` and
   `--out $SCRATCH/41-2-above.png`, then with `$SIDE` in `$ABOVE`'s place
   and `--out $SCRATCH/41-2-side.png`. Open both.
   - **Expect:** `eval: "true 3 webgpu mesh"` and `console: 0 errors, 0
     warnings` each time. No speckle or doubled band on the glaze round
     the rim, no gap at the foot of a drip, and the edge against the plate
     and the page as WebGL's from the same drag.
6. **Do:** Agent QA 4's first command with `location.hash = '#4'` replaced
   by `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))`,
   300 for its 250, and `--out $SCRATCH/41-reveal-mid.png`; then Agent QA
   1's first command with `--eval "new Promise((done) => { const press = (key) => window.dispatchEvent(new KeyboardEvent('keydown', { key })); $UP; setTimeout(() => { press('ArrowDown'); setTimeout(() => { press('ArrowUp'); setTimeout(() => done($STATE), 6000); }, 6000); }, 8000); })"`
   and `--out $SCRATCH/41-reveal-back.png`. Open both.
   - **Expect:** `eval: "false 0 webgpu mesh"`, with the glaze shrunk to a
     small round patch on a whole cream top; then `"true 0 webgpu mesh"`,
     the same picture as `41-2-whole.png`, pixel for pixel. `console: 0
     errors, 0 warnings` both times.
7. **Do:** Agent QA 1's second and third commands with
   `$UP; $RIGHT; window.dispatchEvent(new KeyboardEvent('keydown', { key: 't' })); $STATE`
   for `--eval`, `--settle 8000`, and `--out $SCRATCH/41-2-light.png` and
   `$SCRATCH/41-2-light-webgl.png`. Open both.
   - **Expect:** `eval: "true 3 webgpu mesh"`, then `"true 3 webgl "`. In
     both the glaze is a paler, browner red, near `(180,100,93)` at
     `(250,390)`, with no bright lip along its far rim. `console: 0
     errors, 0 warnings` both times.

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
2. **Do:** Press the Right arrow three times. Look at the glaze from above,
   from the side and into the eaten wedge, then press `r` a few times.
   - **Expect:** In WebGPU the cheesecake shows through the glaze: a
     lighter red where the coat is thin, darkest over the pile, with a
     shine on top, and the glaze solid on each cut face. It reads as the
     same glazed cheesecake as WebGL's, and looks good to eat.
3. **Do:** Press the next-page button, bottom right, watch the cake change,
   then press the previous-page button.
   - **Expect:** The glaze leaves and returns smoothly, with no flash or
     pop, and no hole but the brief gap listed below.
4. **Do:** Press the Down arrow until the topping has gone, then the Up
   arrow to bring it back, slowly.
   - **Expect:** The glaze leaves and returns smoothly, with no flash or
     pop.
5. **Do:** Open `http://localhost:2222/?renderer=webgpu#4`.
   - **Expect:** The birthday cake's opaque topping looks as it did
     before this plan.
6. **Do:** In the dev tools' device toolbar choose a phone, and reload
   `http://localhost:2222/?renderer=webgpu#2`.
   - **Expect:** The glazed cheesecake draws, fitted to the view, with
     a clean console.

**Looks wrong, but isn't**

- What shows through the glaze is not shifted or magnified, as it is in
  WebGL.
- A see-through layer, such as jam, is still opaque.
- The far edge of the glaze, where it stands a few pixels clear of the
  cake beneath, lets a little of what is behind show: a faint pale lip in
  Light Mode, up to 42 of 255 lighter.
- The plate's shadow is a hair smaller than the glaze.
- The drip's edge is a little ragged.
- A dotted pale line, a pixel wide, runs down the cut face where the glaze
  meets the cream. The cream's top is cut pixel by pixel, so its edge stands
  up to half a pixel in front of the cut face.
- A faint dashed grey line runs down the corner below it, where the side
  meets the cut face. It shows with an opaque topping too.
- As page `#2` turns into page `#4`, a gap opens for a few frames round the
  raised middle of the topping, and shows the cream and the plate. It opens
  with an opaque topping too: the mesher bridges no cliff that deep.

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
- **2026-12-26T05:12:10Z** — **ruled**: by stage 1, the review, on the tint,
  where the drafted Decision 4, the brief's Decision 12 and its Decision 16
  (the look is the gate) met: the frame's colour is still only dimmed by one
  number, but the shell's own colour carries the GLSL's three channels.
  Ported figures on the flat glaze: WebGL (131, 38, 56), one-number tau
  (100, 79, 69), this (131, 38, 56). Undo: the mean of T in full (Decision
  7).
- **2026-12-26T05:12:10Z** — **ruled**: by stage 1: the path through the
  glaze divides by the refracted ray's cosine, as throughTranslucent()'s
  march does, not by the viewer's floored at GLAZE_MIN_COSINE, which goes.
  With the viewer's, the port's flat glaze from the page's view was (113,
  10, 33) against WebGL's (131, 38, 56), short of the earlier ruling that
  the blend follows the GLSL's formula. Nothing is bent. Undo: cosT =
  max(cosV, 0.2).
- **2026-12-26T05:12:10Z** — **ruled**: by stage 1, settling points the
  orchestrator raised: the blend is solved from the encoded colours with an
  estimate of the light beneath (Decision 6); glazed is a translucency above
  0.001 (Decision 1); the depth is drawn before the colour (Decision 4); the
  cut faces keep the topping, opaque (Decision 3); the shell is two faces of
  its own, with a beneath colour entry point (Decisions 2 and 5), casts no
  shadow (Decision 8) and takes no depth bias.
- **2026-12-26T05:12:38Z** — **reviewed**: stage 1 of the unattended run.
  Drift: Plan 40 landed, so the HIDE_TOPPING fallback went; glaze.js holds
  WGSL only, as buffers, pipelines and draws live in faces.js, mesher.js and
  pass.js; the two 24-wrong tests of stackFieldFrom() are named. F_Schlick
  checked against r187. Ported and measured: the blend, the thickness march
  and the depth order; the Node check mutation-tested; five headless runs of
  the unchanged code gave the baseline counts and tried the new --eval
  lines, no new compiler report. Criteria: one added (cut faces), one
  re-proved; Agent QA 1 rewritten, 3 and 4 added; Manual QA 3 added, others
  reworded. Now 6 criteria and 6 Manual QA steps.
- **2026-12-26T05:26:38Z** — **ruled**: by stage 2, the implementation:
  Decision 4's claim that the overlapping shells blend once did not hold
  with the depth test alone. Where their depths tied in a sample both passed
  `equal`, and the glaze speckled round the rim. The mesh pass's depth
  format is now `depth24plus-stencil8`, and the glaze's colour pipeline
  draws each sample once. The speckles went in the next run. Undo: in
  mesh/pass.js, `depth24plus` again, and no ONCE_STENCIL or stencil
  attachment fields.
- **2026-12-26T05:26:38Z** — **implemented**: Steps 1 and 2. New
  mesh/glaze.js; changed mesh/faces.js, mesher.js, shader.js, pass.js,
  shadow-map.js and sdf/cake.js, and rebuilt docs/webgpu.js. The plan's
  names matched the code. Agent QA 1 to 4 pass: 442368 and 491520 triangles
  glazed; at its four points the mesh view is within 2 of 255 of WebGL,
  alone and as a mean over 13 by 13 pixels; page #4's picture differs from
  the one before in no pixel; the walk ends at 319488. Agent QA 5 added, and
  passes: the view from above matches WebGL's, rim and cut edge included.
  What differs: the drip's edge is a little ragged, with two small darker
  ticks, about 6 by 12 pixels at 900 wide (41-2-mesh.png). A fixed thickness
  left them, so they do not come from the march; fainter marks sit at the
  same places in the opaque picture from before this plan. Manual QA: one
  line added to Looks wrong, but isn't; its steps unchanged and not run. No
  compiler report. One run fell back to WebGL, on a JavaScript syntax error
  of this stage's (a backtick in a WGSL string), fixed before the next; no
  WGSL was compiled in it.
- **2026-12-26T05:26:38Z** — **verified**: Agent checks 1 to 7 pass: every
  module parses; no changed file passes 80 columns; the served files answer
  200 on 2222 and the built ones on 2223; vendored checksums match; two
  builds give the same main.js, shaders.js and webgpu.js; headless Chrome
  shows no console error or warning, the built page at a 500 by 900 window
  included, its narrowest. No one has checked a phone, touch, frame rate,
  Safari, Firefox, the Ecosia Browser, Light Mode, or the reveal slider
  taking the topping away.
- **2026-12-26T05:45:52Z** — **ruled**: by stage 3, the quality check, on a point
  the orchestrator raised: Decision 2 kept every shell cell that `top` would
  keep, and two dark ticks showed on the drips' edge. With `topGlaze` left
  out they went, so its steep cells, hung from the rim to a drip's shoulder
  just in front of `sideGlaze`, drew them. Those cells are now dropped where
  the side sees them. A plain 2 mm cliff, tried first, tore a hole in the
  groove of the walk from `#2` to `#4`. Undo: MESHER_GLAZE_TOP_CLIFF_METERS
  at 1.0.
- **2026-12-26T05:45:52Z** — **quality-checked**: Fixed: the ticks, as ruled
  above (mesh/mesher.js; pixels more than 24 of 255 from WebGL's over the
  sliced cake fall from 1453 to 1294); encode() no longer hides the imported
  isGlazed(); GLAZE_THICKNESS_STEPS is a WGSL constant like its neighbours;
  doc comments of mesh/shader.js and sdf/cake.js. Deferred: a dotted pale
  line on the cut where glaze meets cream, new with this plan: the beneath
  top is cut once a pixel and stands up to half a pixel proud of the cut
  face, and a cure needs one more entry point and pipeline for that face
  alone; the dashed grey corner line below it and the gap in the walk's
  groove, both older, as a run with the shell switched off draws them; two
  small pale specks more in that groove for a few frames, the price of the
  ticks' cure; a shell traced and drawn as nothing while the reveal slider
  hides a glazed topping. Verified fine: the threshold crossed each way and
  a coverage of 0, by reading update() and draw(); the raised ring and the
  line on the walk are the field's, as `&view=march` draws them; resources,
  resize and the per-frame path, which allocates nothing; no Three.js API is
  used; Light Mode, within 11 of 255 of WebGL at four points, with no pale
  lip; the reveal slider down and up again gives the whole cake's picture,
  pixel for pixel. Agent QA: 1 and 4 reworded, 6 and 7 added; two criteria
  name them; Manual QA 3's Expect and the looks-wrong list reworded. Agent QA
  1 to 7 pass after the last edit; page `#4` differs in no pixel from
  41-4-before.png, now deleted. Kept: 41-2-whole, 41-2-mesh, 41-2-webgl,
  41-2-above, 41-2-side, 41-2-light, 41-4-after, 41-walk-mid and
  41-reveal-mid (.png). Agent checks 1 to 7 pass; no new compiler report. No
  one has checked a phone, touch, frame rate or another browser.
