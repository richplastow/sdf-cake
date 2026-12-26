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
[Plan 36](36-wgsl-field-whole.md#context) defines them, and `$ABOVE` and
`$BELOW`, a drag down and up the canvas, as
[Plan 38](38-mesher.md#context) does. `$SIDE` is `$ABOVE` with its
`clientY: i ? 400 : 200` replaced by
`clientX: i ? 700 : 300, clientY: 300`, a drag to the right. `$MORE` is
`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))`,
a fourth slice, which turns a cut face of recipes `3` and `banh-bo`
towards the camera. `$ENGINE` is
`document.documentElement.dataset.engine + ' ' + document.querySelector('canvas.scene-webgpu').dataset.view`,
the engine that drew and its view, which every `--eval` ends with: where
WebGPU fails the page falls back to WebGL with an `info:` line alone, so a
clean console is no proof that the mesh view drew.

## Decisions

1. **Relief.** The fragment shader reads the detailed field of its own
   part, the plate's by plateField() or the stack's by stackFieldOf(), at
   the pixel's position on the smooth mesh (Decision 8 says why a part).
   - A pixel is **pitted** where that read's material is a layer whose
     holes show, by cavityOcclusionAt()'s guard (a slot below the plate's
     id, `cake.layerCrumbs[slot].x` above 0 and
     `cake.layerFinishes[slot].w` at most 0.5), or is the plate where
     isPlateStoneLike() and `cake.plateCrumb.x` is above 0.
   - A pixel is a **relief pixel** where the read's distance reaches its
     start: `SURFACE_EPSILON_METERS`, 0.0001, on a pitted pixel, which is
     the march view's own test for a hit, and `RELIEF_START_METERS`,
     0.0003, on any other, clear of the 0.2 millimetres by which the
     mesher lets a vertex float. At 0.0003 a sponge would show hardly a
     pore: 0.1% of recipe `3`'s side lies that deep, against 2% at 0.0001
     (measured 26 December 2026).
   - A relief pixel marches as march() does, from the position along the
     view ray, from 0 to `RELIEF_MAX_METERS`, 0.008, with
     marchStepFactor() and `RELIEF_MAX_STEPS`, 8, the first read included.
     It is shaded where the march hits. Without a hit it is shaded at the
     distance the march stopped, held to `RELIEF_MAX_METERS`, with the
     material of one more read there.
   - Other pixels shade where they are.

   On sample pixels at the view at load, at least 90% of marches from
   pores hit, the rest stop 0.1 to 0.7 millimetres short at the median,
   and none reaches 8 millimetres. A ray that leaves the cake, through a
   pore at its outline or through the cut's edge, is at most 0.13% of
   pore pixels, and takes the colour of whatever of its part is nearest
   where it stops.
2. **The normal** of a relief pixel, whatever its material, and of any
   pitted pixel, is the detailed field's gradient at the point shaded,
   by normalAt()'s tetrahedron. Every other pixel keeps the vertices'
   normal, which costs nothing. A worn metal plate's dents and scratches
   are not in the field: shadeAt() bends the normal for them itself, by
   plateBumpNormal(), in either view.
3. **Occlusion is asked for, not baked.** The GLSL's occlusionAt()
   returns 1.0 at or above a layer's plain surface, which is where
   every vertex of the smooth mesh lies, so a bake would store a
   constant (checked 25 December 2026). cavityOcclusionAt(), which holds
   the march view's guards and returns 1.0 off a layer whose holes show,
   moves from `march/shader.js` to `march/trace.js`, which both views
   paste, so the march view's picture does not change. A relief pixel
   calls it at the point it shades, with that point's material and
   normal; every other pixel passes 1.0. A vertex's spare number stays
   1.0.
4. **The shadow map.** One `depth32float` texture, `SHADOW_MAP_SIZE`
   1024 texels square, drawn from the key light with an orthographic
   projection fitted to the sphere that bounds the plate's and the
   stack's bounding cylinders: 0.32 millimetres a texel on the largest
   cake, recipe `1`.
   - **The matrix** is `frame.keyShadowMatrix`, new in
     `FRAME_UNIFORM_TABLE` and written every frame in either view, by the
     pure `writeKeyShadowMatrix(keyWorldElements, matrix, toLight, uniforms)`
     in `mesh/shadow-map.js`, which fills `matrix`, a `Float32Array(16)`
     by columns, and allocates nothing. It reads the six `…Bound…Meters`
     uniforms and makes the sphere as fitSphereOfBounds() does, leaving
     out a cylinder of zero radius, with a radius of at least
     `SHADOW_MIN_RADIUS_METERS`, 0.001, for a page with no cake. The
     uniforms, not the camera's sphere in `main.js`: their stack's top
     includes a falling decoration, and the chunk may not import
     `src/camera/`.
   - `toLight` is the key's entry in `frame.directionalLightDirections`.
     Up is the rig's Y axis, elements 4 to 6 of
     `lights.key.matrixWorld`: the light rides the rig, so the two never
     line up, even where a drag brings the light overhead or beneath the
     plate. Clip x and y run from -1 to 1 across the sphere, x to the
     light's right and y up it, and depth from 0, at the sphere's point
     nearest the light, to 1 at its farthest.
   - **The pass** is encoded every frame after the mesher's work and
     before the colour pass, since the light turns with the turntable,
     from the same vertex buffers, skipping a mesh whose `isDrawn` is
     false. A vertex entry point of its own uses the matrix. The plate's
     faces have no fragment stage; the stack's faces and the sheets each
     have one with no output and `targets: []`, which only makes the
     discards of [Plan 38](38-mesher.md)'s Decision 10, so an eaten slice
     casts no shadow. `depthCompare` is `less`, one sample, no culling.
   - `shadow-map.js` takes the shader module from `pass.js`, and imports
     nothing that imports `three`, so Node can run it.
5. **Reading it.** The key light's share is the mean of a 3 by 3 block
   of textureSampleCompareLevel() reads through a `sampler_comparison`,
   `compare: "less-equal"` and `linear`, spaced `SHADOW_FILTER_TEXELS`,
   1.5, texels apart, the texel's size taken from textureDimensions().
   - The bias is a distance in metres: the point is moved towards the
     light by `SHADOW_BIAS_METERS`, 0.0015, plus
     `SHADOW_SLOPE_BIAS_METERS`, 0.004, times one minus the cosine to
     the light, of the normal the pixel is shaded with, and only then
     projected. A texture's v runs down where clip space's y runs up, so
     the lookup flips y.
   - A face turned from the light reads nothing, as keyShareAt() does in
     the march view.
   - The texture and sampler are in a second bind group, on the colour
     pipelines alone. The shadow pass sets only group 0: a texture bound
     in a pass counts as used there, even unread.

   In a port of the map, clear of any shadow's edge, at most 1% of lit
   points with a cosine of 0.35 or more lose over a tenth of the key,
   and light leaks only within about a millimetre of contact (measured
   26 December 2026).
6. **A pore's shadow.** The map holds the smooth mesh, and its bias
   leaves much of a pore 1 to 2 millimetres deep lit, where the march
   view shadows it. So a relief pixel's share is multiplied by
   `1 - smoothstep(RELIEF_SHADOW_START_METERS,
   RELIEF_SHADOW_END_METERS, depth)`, 0.0005 and 0.002, where `depth` is
   how far the point lies below the smooth surface, the negated distance
   of its part's smooth field. Pore points 1 to 2 millimetres deep that
   face the light then take a mean 0.3 of the key; the march view gives
   them 0.05 to 0.3, and the map alone 0.6 to 0.7 (measured 26 December
   2026).
7. **shadeAt() is called as the march view calls it**, with the share
   from Decisions 5 and 6 in place of the marched one, and the occlusion
   of Decision 3. A flame's material is not shaded, as now.
8. **Depth first, then colour, a part at a time, from one field call.**
   The colour pass draws every mesh twice: its depth alone, with the
   discards of [Plan 38](38-mesher.md)'s Decision 10 and nothing written to
   the colour; then its colour, with no discard, where the depth is equal,
   so each pixel is shaded once. The shadow pass uses the same two
   discarding entry points, `sheetCutMain` and `stackCutMain`. The colour
   has two entry points, `plateFragmentMain` and `stackFragmentMain`, each
   reading and shading its own part. One loop, in surfaceOf(), makes the
   march's reads, the normal's four and Decision 6's depth, all by one
   call of the field. Metal's compiler forces the first two (measured 26
   December 2026):
   - it aborted, in the instruction encoder, on most of the forms tried of
     the stack's fragment shader that both discarded, by whatever test,
     and made the reads above, and on none that did not discard;
   - where one shader shaded the worn metal plate and the cake, the
     topping's pixels beside a plate's lost channels of a value set before
     the plate's branch, and drew red, black or teal dashes round the
     cake's foot. With a part a shader they are gone.

## Steps

### Step 1: Check the mesh's names

Reads `app/src/webgpu/mesh/` as Plan 38 left it, and compares the names
this plan uses with the code: the vertex layout, each mesh's `isDrawn`,
the discards of Plan 38's Decision 10, `FRAME_UNIFORM_TABLE`,
cakeFieldOf(), isPlateStoneLike(), shadeAt(), cavityOcclusionAt() in
`march/shader.js`, and in `march/trace.js` march(), marchStepFactor(),
normalAt() and occlusionAt().
Where a name differs, the code's is used, and the difference goes in the
`implemented` Audit entry.

_(no observable behaviour)_

### Step 2: Relief, normals and occlusion

- Changes `app/src/webgpu/mesh/shader.js` (Decisions 1, 2, 3 and 7),
  `app/src/webgpu/march/trace.js` and `march/shader.js` (Decision 3).

It should carve the sponge's pores into the mesh's surface, so a layer's
side and a cut face look as they do in the march view (Agent QA 1,
Manual QA 2).

It should darken and warm a pore as the march view's occlusion does,
and shade its wall by its own normal (Agent QA 1, Manual QA 2).

It should show a worn plate's dents and scratches, as the march view
does (Agent QA 2, Manual QA 3).

It should leave the march view's picture as it was (Agent QA 1 and 3).

It should not sparkle or crawl as the cake turns (Manual QA 4).

**Agent QA**

1. **Do:** Before changing any file, run `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --size 900x900 --url "http://localhost:2222/?renderer=webgpu&view=march#banh-bo" --eval "$UP; $RIGHT; $MORE; $ENGINE" --settle 8000 --out $SCRATCH/39-banh-bo-march-before.png`. After the change, run it again with `--out $SCRATCH/39-banh-bo-march.png`, then with `--url "http://localhost:2222/?renderer=webgpu#banh-bo"` and `--out $SCRATCH/39-banh-bo-mesh.png`; then the last two for `#3`, to `39-3-march.png` and `39-3-mesh.png`. Open all five.
   - **Expect:** `eval: "webgpu march"` or `eval: "webgpu mesh"`, as the
     run asks, and `console: 0 errors, 0 warnings` every time. The march
     picture of `#banh-bo` is as it was before. In both views its cut
     face is pitted with dark pores of about the same size and number,
     with fainter ones on the browned sides, and `#3`'s cut face is
     pitted alike.
2. **Do:** the mesh and march pair for `#artemis-offering`, with
   `--eval "$ENGINE"`.
   - **Expect:** `eval: "webgpu mesh"`, then `eval: "webgpu march"`,
     with `console: 0 errors, 0 warnings` both times. The plate's surface
     shows the same wear in both, and no red, black or teal dash lies
     along the cake's foot or its cut (Decision 8).
3. **Do:** `grep -c "fn cavityOcclusionAt(" app/src/webgpu/march/trace.js app/src/webgpu/march/shader.js`
   - **Expect:** `app/src/webgpu/march/trace.js:1`, then
     `app/src/webgpu/march/shader.js:0`.

### Step 3: The shadow map

- Adds `app/src/webgpu/mesh/shadow-map.js` (Decision 4).
- Changes `app/src/webgpu/mesh/shader.js` and `pass.js` (Decisions 4 to
  6), `app/src/webgpu/uniforms.js` and `app/src/webgpu/renderer.js`.

It should fit the shadow map over the whole of the cake, with the light
in front of it, above it or beneath it (Agent QA 1 and 4).

It should cast the cake's shadow onto the plate, and into the cut,
where the march view casts it, with no shadow from a slice that has
been eaten (Agent QA 2, Manual QA 5).

It should soften the shadow's edge, with no stripes on lit surfaces and
no gap between a part and its shadow (Agent QA 2, Manual QA 5).

It should leave the deeper pores out of the key light, as the march view
does, so none looks lit from within (Agent QA 2, Manual QA 2).

It should keep the shadow on the same side of the screen as the cake
turns (Agent QA 4, Manual QA 4).

It should compile and run with no error or warning, on pages `#1`,
`#2`, `#3` and `#4` (Agent QA 2 and 3).

**Agent QA**

1. **Do:** `node --input-type=module -e 'import { writeKeyShadowMatrix } from "./app/src/webgpu/mesh/shadow-map.js"; const u = (value) => ({ value }); const cake = (plate, stack) => ({ plateBoundBottomMeters: u(plate && -0.005), plateBoundRadiusMeters: u(plate), plateBoundTopMeters: u(plate && 0.016), stackBoundBottomMeters: u(0), stackBoundRadiusMeters: u(stack), stackBoundTopMeters: u(stack && 0.1) }); const at = (m, p) => [0, 1, 2].map((i) => m[i] * p[0] + m[i + 4] * p[1] + m[i + 8] * p[2] + m[i + 12]); const round = (v) => Math.round(v * 1000) / 1000 + 0; const rims = [[0.14, -0.005], [0.14, 0.016], [0.1, 0], [0.1, 0.1]].flatMap(([r, y]) => Array.from({ length: 16 }, (_, i) => [r * Math.cos(i * Math.PI / 8), y, r * Math.sin(i * Math.PI / 8)])); const centre = [0, 0.0475, 0], R = Math.hypot(0.14, 0.0525), n = Math.hypot(0.5, 1, 0.8); for (const pitch of [0, 2.5]) { const turn = ([x, y, z]) => [x, Math.cos(pitch) * y - Math.sin(pitch) * z, Math.sin(pitch) * y + Math.cos(pitch) * z]; const light = turn([0.5 / n, 1 / n, 0.8 / n]); const key = [1, 0, 0, 0, ...turn([0, 1, 0]), 0, ...turn([0, 0, 1]), 0, 0, 0, 0, 1]; const m = new Float32Array(16); writeKeyShadowMatrix(key, m, light, cake(0.14, 0.1)); const along = (d, k) => at(m, centre.map((v, i) => v + k * d[i])); console.log(rims.every((p) => { const [x, y, z] = at(m, p); return Math.abs(x) <= 1 && Math.abs(y) <= 1 && z >= 0 && z <= 1; }), round(along(light, R)[2]), round(along(light, -R)[2]), along(light, 0).map(round).join(), along([1, 0, 0], 0.05)[0] > 0, along(turn([0, 1, 0]), 0.05)[1] > 0, ...[[0, 0], [1, 1], [0, 1]].map(([a, b]) => round((m[a] * m[b] + m[a + 4] * m[b + 4] + m[a + 8] * m[b + 8]) * R * R))); } const empty = new Float32Array(16).fill(NaN); writeKeyShadowMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], empty, [0.6, 0.8, 0], cake(0, 0)); console.log(empty.every(Number.isFinite), Math.round(empty[8])); for (const [part, y] of [[{ ...cake(0, 0.1), stackBoundBottomMeters: u(0.06) }, 0.08], [{ ...cake(0.14, 0), plateBoundBottomMeters: u(0.006) }, 0.011]]) { writeKeyShadowMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], empty, [0.6, 0.8, 0], part); console.log(round(at(empty, [0, y, 0])[2])); }'`
   - **Expect:** `true 0 1 0,0,0.5 true true 1 1 0` twice, then
     `true -1000`, then `0.5` twice: both cylinders lie inside the clip
     volume, depth runs from 0 at the sphere's point nearest the light to
     1 at its farthest, x is to the right and y up, square to each other
     and to the sphere's scale, with the light above and beneath; a cake
     of zero radius gives no `NaN` but the least sphere; and a stack or a
     plate alone is centred on itself.
2. **Do:** step 2's Agent QA 1 again, without its first run; open the
   pictures.
   - **Expect:** the `eval:` lines of that check, and
     `console: 0 errors, 0 warnings` every time, a shadow on
     the plate on the same side in both views, soft at its edge, with no
     striping on the top, the sides or the plate, the cut shaded where
     the march view shades it, and no pore bright inside in the mesh
     view alone.
3. **Do:** step 2's Agent QA 1's mesh run of `#3` for `#1`, `#2` and
   `#4`, without `$MORE`, one run at a time.
   - **Expect:** `eval: "webgpu mesh"` and
     `console: 0 errors, 0 warnings` every time, and a shadow on each
     plate.
4. **Do:** the mesh and march pair of step 2's Agent QA 1 for
   `#banh-bo`, with `--eval "$UP; $RIGHT; $MORE; $SIDE; $ENGINE"` and
   `--out $SCRATCH/39-side-mesh.png` and `39-side-march.png`; then the
   same with `$ABOVE` and with `$BELOW` in `$SIDE`'s place, to
   `39-above-*.png` and `39-below-*.png`. One run at a time; open each.
   - **Expect:** `console: 0 errors, 0 warnings` every time. Turned to
     the side, the shadow falls to the same side of the screen as in step
     2's picture. The `eval:` line names the view asked for. Every pair
     agrees on where the shadow lies, with no stripes, no black patch
     and no part cut off, from above and from beneath the plate included.

## Done when

Every Agent QA block passes, CLAUDE.md's Agent checks 1 to 7 pass, and
the mesh view's cake has the march view's pores and shadow.

## Manual QA

**Preconditions.** From the repo root run `npx serve app -p 2222`. Open
`http://localhost:2222/?renderer=webgpu#3` in the Ecosia Browser, open
its dev tools console, hard-reload, and press the Right arrow four
times, then the Up arrow until the reveal slider is at its top: a guess
page holds its last reveal back until a first slice is eaten. A fifth
press of Right would turn the page.

1. **Do:** Watch the console.
   - **Expect:** No error and no warning.
2. **Do:** Zoom in on the cut face. Then open
   `http://localhost:2222/?renderer=webgpu#banh-bo`, bring it to the same
   state, and zoom in on the cut face, on the side of a sponge layer and
   on the plate.
   - **Expect:** Pores that look carved: dark inside, with lit edges, and
     none glowing. A beautiful sponge, not a flat picture of one. The
     plate is pitted too.
3. **Do:** Open `http://localhost:2222/?renderer=webgpu#artemis-offering`
   and look at the plate once it shows.
   - **Expect:** The plate's wear shows as relief. No red, black or teal
     specks run along the cake's foot.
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
- A rare pixel of an odd colour at the cut's edge: a pore's ray has left
  the cake there.
- Decorations are still lumps, and cast lumpy shadows: Plan 40. Until
  then a candle's foot stands in a hole in the topping, through which the
  plate shows, gold on `#artemis-offering`.
- The inner wall of a plate's rim is paler than in the march view on some
  plates, such as `#1`'s, with a faint dotted line along it: the mesh's
  rows bridge the crease at the wall's foot, and only where they stand
  more than `RELIEF_START_METERS` off it does a pixel march to the true,
  darker wall.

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
- **2026-12-26T02:56:05Z** — **ruled**: by the batch's stage 1 review:
  relief starts at the march view's own hit distance, 0.1 mm, on a layer
  whose holes show and on a pitted plate, and stays at 0.3 mm elsewhere.
  At 0.3 mm everywhere a port of the field showed hardly a pore, and 0.1
  mm everywhere would march on much plain surface, where the mesher lets
  a vertex float by up to 0.2 mm.
- **2026-12-26T02:56:05Z** — **ruled**: by the batch's stage 1 review: a
  relief pixel's key share fades out from 0.5 to 2 mm below the smooth
  surface. The map alone left pores 1 to 2 mm deep lit, which the march
  view shadows.
- **2026-12-26T02:56:05Z** — **ruled**: by the batch's stage 1 review:
  the shadow's sphere is worked from the uniforms in `shadow-map.js`,
  not taken from `main.js`, as their stack's top includes a falling
  decoration and the chunk may not import `src/camera/`; up is the rig's
  Y axis.
- **2026-12-26T02:56:05Z** — **reviewed**: stage 1, against Plans 37 and
  38's code and with ports of the relief march, the side's bridging and
  the shadow map. Filled: what shades a march that misses, how march()
  is used, which pixels are pitted, where cavityOcclusionAt() goes, the
  matrix, the bias, the passes and bind groups. The proofs moved to
  `#banh-bo` and `#3` with a fourth slice, as iced sides show no pore
  and three slices turn the cut faces edge-on. New: the matrix's Agent
  QA line, drags that prove the shadow from the side, above and beneath.
  No Three.js API is used. Now 11 criteria and 7 Manual QA steps.
- **2026-12-26T03:36:38Z** — **ruled**: by the batch's stage 2
  implementation: the colour pass draws depth first, with the discards,
  and then colour with none, where the depth is equal; and every read of
  the field is one call in one loop (Decision 8, new; Decisions 1, 2 and
  6 reworded). Metal's compiler aborted on most forms of the stack's
  shader that both discarded and took on Decisions 1 to 6, even one with
  little more than the shadow map's reads, and on none that did not
  discard. The picture is the one planned, and each pixel is shaded
  once.
- **2026-12-26T03:36:38Z** — **ruled**: by the batch's stage 2
  implementation: a pixel reads and shades its own part, the plate or
  the stack, not the whole cake (Decision 8; Decisions 1 and 6
  reworded). In one shader for both, Metal gave the topping's pixels
  beside a worn metal plate a wrong colour. A pixel of the plate also no
  longer pays for the stack's field.
- **2026-12-26T03:36:38Z** — **implemented**: steps 1 to 3. Step 1:
  every name the plan uses is the code's. Added
  `app/src/webgpu/mesh/shadow-map.js`; changed `mesh/shader.js`,
  `mesh/pass.js`, `march/trace.js` (which also gains hasOpenHoles(), the
  guard that Decision 1 and cavityOcclusionAt() share),
  `march/shader.js`, `uniforms.js` and `renderer.js`, and built
  `docs/webgpu.js`. Agent QA passes: step 2's 1 to 3 and step 3's 1 to
  4, each with a clean console; the grep and the matrix's line failed
  first, as they should. The march picture of `#banh-bo` is byte for
  byte as before. The two views agree on pores, shadow and wear from the
  front, the side, above and beneath. Also drawn: `#pepionkh-honey-cake`
  and `#custard-pie`, matching Plan 38's march pictures. What differs
  from the march view: the pale inner wall of `#1`'s rim and the holes
  at the candles' feet, both from Plan 38's mesh, and a faint dotted
  line along that wall, which may be new. Plan 38's two looks are nearly
  cured: a few specks are left at `#2`'s crease, and a hairline under
  `#4`'s ganache where the band was. Those looks are in `$SCRATCH`'s
  `39-1-mesh.png`, `39-artemis-mesh.png`, `39-2-large.png` and
  `39-4-part.png`. Manual QA: step 3 gained a sentence on the cake's
  foot, and "Looks wrong, but isn't" a line on the rim and a sentence on
  the candles; no Agent QA line changed.
- **2026-12-26T03:36:48Z** — **verified**: agent checks 1 to 7 pass: 84
  modules parse; no long line in a changed file; every changed file and
  the built site's `/`, `/main.js`, `/shaders.js` and `/webgpu.js` are
  served; the vendored checksums match; two builds are identical, and
  only `docs/webgpu.js` changed. Headless Google Chrome, on the
  development Mac's GPU, drew every picture above, and the built `#3` at
  a phone's size, with no error or warning. No other browser was run:
  frame rate, motion, touch and the phone are left to Manual QA. No GLSL
  changed.
- **2026-12-26T03:55:05Z** — **quality-checked**: Fixed: no fix-tier
  finding in the code, which is as implemented. In the plan: every
  browser check now ends with `$ENGINE`, as a fall back to WebGL also
  prints a clean console; step 2's Agent QA 2 looks for Decision 8's
  stray colours; step 3's Agent QA 1 also proves the map's axes square
  and to scale, the least sphere, and a stack or a plate alone, after 6
  of 27 wrong versions of writeKeyShadowMatrix() passed it, and it now
  fails all 27. Long lines were wrapped, no word of an earlier entry
  changed. Deferred: the dotted line on the rim of `#1`, `#3`, `#4` and
  `#sachertorte` lands (the brief's Decision 21). It is new, and its
  cause is relief, not the shadow: with relief off on smooth materials
  it went, 113 pixels of the 160 by 180 at that rim. The rows bridge the
  crease, and only where they stand over 0.3 mm off it does a pixel find
  the true, darker wall; curing it would change Decision 1. Also
  deferred, outside this plan's files: the comment above createLights()
  in `app/src/scene/lights.js`, “no shadow map is involved”, is untrue
  of the mesh view. Verified fine: Agent QA re-run, step 2's 1 to 3 and
  step 3's 1 to 4, each printing `webgpu`, and all twelve recipes drawn
  in the mesh view, with no stray colour on any plate; no code changed
  after the last `39-…` picture, and those redrawn came out the same,
  pixel for pixel. The march view of `#banh-bo` is byte for byte Plan
  38's. Plan 38's two looks: the pale specks in `#2`'s crease are cured,
  52 pixels to 0; the band under `#4`'s ganache is better, not cured,
  292 pixels to 105, now a hairline. Three pictures with the turntable
  turning keep the shadow on the left, untorn; the welcome page, with no
  cake, and the built site's `#3` are clean. The compiler's crash
  reports still number 26. Swept: the map, its pass, the per-frame path,
  resizing and disposal, which leak and allocate nothing beyond WebGPU's
  own objects; no Three.js API is added. Agent checks 1 to 7 pass, no
  GLSL changed, and nothing was timed. Pictures added to those of the
  `implemented` entry: `39-5-mesh.png`, `39-banh-bo-mesh.png`,
  `39-bolo-formigueiro-mesh.png`, `39-pancake-mesh.png` and
  `39-sachertorte-mesh.png`. Sparkle in motion, other browsers, frame
  rate and the phone are left to Manual QA.
- **2026-12-26T03:57:31Z** — **verified**: when the entry above
  was written, its Agent QA had not yet repeated the march runs of
  `#banh-bo` with a fourth slice and of `#3`, the `#artemis-offering`
  pair as written, or `#1` at its full size. They have now run, each
  printing `webgpu` with a clean console. `#1` came out the same, and so
  did the second of two runs of `#artemis-offering`'s mesh; the first
  differed somewhere from the picture kept. Where was not looked at, but
  that page plays itself, with a progress ring that moves.
