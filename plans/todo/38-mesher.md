---
title: The mesher
description: Adds a compute shader that turns the cake's field into triangles, face by face, and a mesh view that draws them with sharp, antialiased outlines and cuts the eaten slice per pixel.
type: plan
---

## Context

The fifth plan of [batch 34](batch-34-webgpu-mesh-brief.md), and the
first of the mesh. It needs [Plan 37](37-wgsl-shading.md), which
finished the WGSL field and its shading, and feeds
[Plan 39](39-mesh-pixels.md), which gives the mesh's pixels their pores
and shadows. The march view costs hundreds of field evaluations a pixel;
a mesh costs them once per vertex, and only when the cake changes, which
is what a phone needs (the brief's Context).

It implements the brief's
[Decisions 9, 14 and 19](batch-34-webgpu-mesh-brief.md#decisions), and
uses its definitions of face, part, sheet, smooth field and mesh view.
It rests on
[compute pipelines](https://www.w3.org/TR/webgpu/#compute-pipeline) and
storage buffers, which every WebGPU device offers.

Agent QA below writes `$SCRATCH`, `$UP` and `$RIGHT` as
[Plan 36](36-wgsl-field-whole.md#context) defines them, `$MESH` for
`document.querySelector('canvas.scene-webgpu').dataset`, and `$COUNT`
for `Number($MESH.remeshCount)`.

## Decisions

1. **The mesh view is the WebGPU engine's default**; `view=march` in
   the query string draws the march view instead. `viewOfQuery()` in
   `app/src/scene/engine.js` reads it, and `data-view` says which draws.
2. **The field, a part at a time.** `app/src/webgpu/sdf/cake.js` gains
   two functions with no GLSL twin, and cakeFieldOf() is rebuilt from
   them so that it returns what it did:
   - `stackFieldOf(p, hidden, isShadowRay)`: everything cakeFieldOf()
     composes but the plate;
   - `cutDistanceOf(p)`: the distance eatenStackDistance() cuts with,
     the wedge's with its tear, blended with the bite's, negative
     inside the cut.

   The plate's part is the ported plateField() alone.
3. **The faces and their grids**, columns by rows, at this plan's one
   density, which [Plan 42](42-mesh-detail.md) makes the `max` level.
   Angles go the whole way round; a column that wraps shares its
   vertices with the first.

   ```json
   [
     { "name": "top", "part": "stack", "columns": 384, "rows": 128, "made": "rays down" },
     { "name": "side", "part": "stack", "columns": 384, "rows": 96, "made": "rays inward" },
     { "name": "plateTop", "part": "plate", "columns": 384, "rows": 96, "made": "rays down" },
     { "name": "rim", "part": "plate", "columns": 384, "rows": 16, "made": "rays inward" },
     { "name": "under", "part": "plate", "columns": 192, "rows": 32, "made": "rays up" },
     { "name": "cutA", "part": "stack", "columns": 128, "rows": 96, "made": "sheet" },
     { "name": "cutB", "part": "stack", "columns": 128, "rows": 96, "made": "sheet" }
   ]
   ```

   - `top`: columns are angles, rows are radii from 0 to the stack's
     bounding radius; rays start above the stack's bound and point down.
   - `side`: rows are heights over the stack's bound; rays start on its
     bounding cylinder and point at the axis. The plate is not in the
     stack's part, so a deep plate or a tin cannot block them.
   - `plateTop`, `rim` and `under`: the same for the plate's bound, from
     above, from its side and from below. `plateTop` covers the plate
     under the cake too, which the depth buffer hides.
   - `cutA` and `cutB`: not traced. Columns are radii from 0 to the
     stack's bounding radius and rows are heights over its bound, on
     the two planes of the eaten wedge, which stand at plus and minus
     half of `cake.eatenAngleRadians` about the +X axis. Each vertex is
     moved off its plane by the tear, as eatenTearAt() moves the cut.
     Drawn only while something is eaten.
4. **Tracing.** Each ray sphere-traces its part's smooth field, with
   `isShadowRay` true, scaled by marchStepFactor(), for at most
   `MESHER_MAX_STEPS`, 64, and lands where the distance falls under
   `MESHER_SURFACE_EPSILON_METERS`, 0.0002. A ray that leaves the
   bounds missed. Rays start `MESHER_MARGIN_METERS`, 0.005, outside the
   bound. The normal is the gradient of the same smooth field, by a new
   smoothNormalAt() in `app/src/webgpu/march/trace.js`: normalAt()
   keeps the GLSL's tetrahedron but samples the detailed field.
5. **The stack is traced uncut.** The mesher binds a copy of the `cake`
   buffer of its own, in which the uniforms that only the cut reads,
   `eatenAngleRadians` and `biteShare` among them, are zero. So the top
   and the side are whole, and eating a slice meshes nothing.
6. **Cells.** A second compute pass writes six indices a cell. On the
   stack's traced faces a cell is dropped, as six zeros, when a corner
   missed, or when two corners' landings differ by more than
   `MESHER_CLIFF_METERS`, 0.01, along their rays: the other face meshes
   that cliff face-on, and the two overlap round the stack's edges,
   which are rounded by 4 millimetres or more (checked 25 December
   2026). A smaller step, such as a drip's lower edge, is bridged. On
   the plate's faces a cell is dropped only when a corner missed, so a
   tin's inner wall is kept. A sheet's cells are all kept.
7. **Buffers.** One vertex buffer and one index buffer a face, sized
   for its grid, with the usages `STORAGE` and `VERTEX`, or `STORAGE`
   and `INDEX`. A vertex is the brief's 32 bytes, its spare number 1.0.
8. **When to mesh.** The renderer keeps the mesher's copy of the `cake`
   buffer as last meshed, and traces again in any frame where a float
   differs from it by more than `REMESH_TOLERANCE`, 0.00001, or an
   integer differs at all: the springs that ease a slider in never come
   to rest exactly (measured 25 December 2026: they still move after 8
   seconds). `NON_SHAPE_UNIFORMS`, a list in
   `app/src/webgpu/uniforms.js`, names the entries left out: it starts
   with `flameSeconds`, every colour, and the uniforms Decision 5
   zeroes. Each tracing adds one to `data-remesh-count`. The sheets are
   placed again, by a third compute entry point that traces nothing, in
   any frame where a uniform of Decision 5 has changed; that does not
   count.
9. **Drawing.** One render pass: first a full-screen triangle that
   writes emptyColorAt(), then every face, with a `depth24plus` depth
   buffer, `depthCompare: "less-equal"`, no culling, and four-sample
   antialiasing resolved to the canvas. `data-triangle-count` is the
   count of the faces' triangles drawn, dropped ones included.
10. **The cut is made per pixel.** A pixel of `top` or `side` is
    discarded where `cutDistanceOf()` at its position is below 0: the
    slice has gone. A pixel of a sheet is discarded where the smooth
    field, `cakeFieldOf(position, HIDE_NONE, true)`, is more than
    `CUT_EDGE_EPSILON_METERS`, 0.0005, away: it lies outside the cake.
    The cut's edges are therefore exact, and fall wherever the uniforms
    put them in that frame.
11. **The pixel, for now.** The fragment shader takes the material from
    `cakeFieldOf(position, HIDE_NONE, false)` at the pixel's
    interpolated position, the normal from the vertices, and calls
    shadeAt() with the key light's share and the occlusion both 1.0,
    then the output stage of `app/src/webgpu/shading/output.js`.
12. **Clip space.** Three.js's projection matrix puts depth in -1 to 1;
    WebGPU wants 0 to 1. `frame.viewProjectionMatrix`, new in
    `FRAME_UNIFORM_TABLE` with `frame.cameraPosition`, is the camera's
    projection times its world inverse, with depth remapped as
    `z' = (z + w) / 2`, by a constant matrix applied in JavaScript. The
    camera's own matrices are not changed, as the WebGL renderer reads
    them.
13. **No face for the bite's wall.** A bitten cake's top and side are
    cut by Decision 10, but nothing draws the wall of the bite. No
    recipe bites (the brief's Decision 9).
14. **No measurement here.** [Plan 39](39-mesh-pixels.md)'s Manual QA
    takes the batch's first, once the mesh's pixels cost what they
    will.

## Steps

### Step 1: Check the port's names

Reads `app/src/webgpu/` as Plans 34 to 37 left it, and compares every
name this plan and the brief's
[Shared names](batch-34-webgpu-mesh-brief.md#shared-names) use with the
code: cakeFieldOf(), plateField(), eatenStackDistance(), eatenTearAt(),
`HIDE_NONE`, marchStepFactor(), normalAt(), shadeAt(), emptyColorAt(),
the `cake.` and `frame.` members, and the uniforms that only the cut
reads. Where a name differs, the code's is used, and the difference
goes in this plan's `implemented` Audit entry.

_(no observable behaviour)_

### Step 2: The faces [P]

- Adds `app/src/webgpu/mesh/faces.js`, pure: `FACES` (Decision 3), and
  for a face its vertex count, its index count and the byte sizes of
  its buffers.
- Changes `app/src/scene/engine.js`: `VIEWS` and `viewOfQuery()`
  (Decision 1).

It should size each face's buffers from its grid, and name the view a
query asks for (Agent QA 1).

**Agent QA**

1. **Do:** `node --input-type=module -e 'import { FACES } from "./app/src/webgpu/mesh/faces.js"; import { viewOfQuery } from "./app/src/scene/engine.js"; console.log(FACES.map((f) => f.name).join(" "), FACES.reduce((sum, f) => sum + f.columns * f.rows * 2, 0), viewOfQuery(""), viewOfQuery("?view=march"), viewOfQuery("?view=x"));'`
   - **Expect:** `top side plateTop rim under cutA cutB 319488 mesh march mesh`

### Step 3: The parts and the mesher

- Changes `app/src/webgpu/sdf/cake.js` (Decision 2) and
  `app/src/webgpu/march/trace.js`, which gains smoothNormalAt()
  (Decision 4).
- Adds `app/src/webgpu/mesh/mesher.js`: the compute shader, which
  pastes the field and holds one entry point that traces a face's rays
  (Decisions 3 to 5), one that writes its indices (Decision 6) and one
  that places a sheet (Decisions 3 and 8); their pipelines; and a
  function that meshes every face that is due.

_(no observable behaviour until step 4 draws it)_

**Agent QA**

1. **Do:** `node --check app/src/webgpu/mesh/mesher.js && grep -c "@compute" app/src/webgpu/mesh/mesher.js`
   - **Expect:** `3`
2. **Do:** `grep -c "fn stackFieldOf(\|fn cutDistanceOf(" app/src/webgpu/sdf/cake.js; grep -c "fn smoothNormalAt(" app/src/webgpu/march/trace.js`
   - **Expect:** `2`, then `1`.

### Step 4: The mesh view

- Adds `app/src/webgpu/mesh/shader.js` and `pass.js` (Decisions 9
  to 11).
- Changes `app/src/webgpu/uniforms.js` (Decisions 8 and 12),
  `app/src/webgpu/renderer.js`, which draws the view asked for and
  meshes when due, and `app/src/main.js`, which passes the view and
  writes the `data-` attributes.

It should draw the mesh view by default in WebGPU and the march view
from `view=march`, with `data-view` saying which (Agent QA 1 and 2).

It should draw every page's cake with the outline the march view gives
it: the plate, each layer, the topping and its drips (Agent QA 1 and 2,
Manual QA 2).

It should cut the eaten slice at every step of the eaten slider, with
flat, whole cut faces and no slit along the cut's edges (Agent QA 1
and 3, Manual QA 3).

It should leave no crack where faces meet and no gap where the cake
stands on the plate, seen from above, from the side and from below the
plate (Agent QA 3, Manual QA 4).

It should mesh only when the cake's shape changes: not while it stands
still, not while the turntable turns or the view is dragged, not while
a slice is eaten, and every frame while a revealed layer eases in
(Agent QA 4 and 5, Manual QA 5).

It should antialias the outline: no stair-steps on the plate's rim or
the cake's edge, where WebGL has them (Manual QA 6).

It should compile and run with no error or warning, validation errors
included, on pages `#1`, `#2`, `#4` and `#artemis-offering` (Agent QA 1
and 2).

It should keep both views shaded alike, apart from the shadow and the
pores, which the mesh view lacks until Plan 39, and should leave the
march view's picture as Plan 37 left it (Agent QA 1, Manual QA 2).

**Agent QA**

1. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --url "http://localhost:2222/?renderer=webgpu#4" --eval "$UP; $RIGHT; $MESH.view" --settle 8000 --out $SCRATCH/38-4-mesh.png`, then the same with `--url "http://localhost:2222/?renderer=webgpu&view=march#4"` and `--out $SCRATCH/38-4-march.png`; open both.
   - **Expect:** `eval: "mesh"` then `eval: "march"`, and
     `console: 0 errors, 0 warnings` both times. The two pictures share
     an outline: the same plate, layers, topping, drips and cut. The
     mesh's decorations are bumps on the top, and it has no shadow.
2. **Do:** the same pair for `#1`, `#2` and `#artemis-offering`, one
   run at a time.
   - **Expect:** the same agreement, and
     `console: 0 errors, 0 warnings` every time.
3. **Do:** Agent QA 1's first command with `--size 900x900` and
   `--out $SCRATCH/38-4-large.png`; open it.
   - **Expect:** no gap, slit or missing patch where the top meets the
     side, along either edge of the cut, or where the cake stands on
     the plate.
4. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/?renderer=webgpu#pancake" --wait 12000 --eval "new Promise((done) => { const a = $COUNT; setTimeout(() => done($COUNT - a), 3000); })"`, pressing nothing, with the turntable turning. If the page's autoplay is still moving a slider after 12 seconds, raise `--wait` until it has paused.
   - **Expect:** `eval: 0`.
5. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --url "http://localhost:2222/?renderer=webgpu#4" --eval "new Promise((done) => { $UP; setTimeout(() => { const a = $COUNT; window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })); setTimeout(() => done($COUNT - a), 2500); }, 12000); })" --out $SCRATCH/38-4-eaten.png`; open it.
   - **Expect:** `eval: 0`, and a picture with one slice eaten. If the
     count is above 0 because the reveal is still easing in after 12
     seconds, raise that wait and say so in the Audit entry.

## Done when

Every Agent QA block passes, CLAUDE.md's Agent checks 1 to 7 pass, and
WebGPU draws every cake as a mesh whose outline matches the march
view's.

## Manual QA

**Preconditions.** From the repo root run `npx serve app -p 2222`. Open
`http://localhost:2222/?renderer=webgpu#4` in the Ecosia Browser, open
its dev tools console, hard-reload, and press the Right arrow once, the
Up arrow until the reveal slider is at its top, then the Left arrow
once: a guess page holds its last reveal back until a first slice is
eaten.

1. **Do:** Watch the console.
   - **Expect:** No error and no warning.
2. **Do:** Open `http://localhost:2222/?renderer=webgpu&view=march#4`
   in a second tab, bring it to the same state, and switch between the
   tabs.
   - **Expect:** The same cake with the same outline. The mesh has no
     shadow and smooth sponge; the march view has both.
3. **Do:** In the mesh tab, press the Right arrow slowly until the
   slider reaches its end.
   - **Expect:** A slice leaves at each press, smoothly. The cut faces
     are flat and whole, with no slit along their edges and no flicker
     as the cut moves.
4. **Do:** Drag to look from directly above, from the side, and from
   below the plate; zoom in on the edges where surfaces meet, and on
   where the cake stands on the plate.
   - **Expect:** No gaps or slits. The plate has an underside.
5. **Do:** In the console run
   `document.querySelector("canvas.scene-webgpu").dataset.remeshCount`
   twice, a few seconds apart, while the cake turns; press the Left
   arrow and run it again; then press the Down arrow and run it again.
   - **Expect:** The same number three times, then a larger one: eating
     meshes nothing, and a layer leaving does.
6. **Do:** Press `r` a few times, looking at the plate's rim.
   - **Expect:** The rim is smooth in WebGPU and stepped in WebGL.
7. **Do:** In the dev tools' device toolbar choose a phone, and reload
   `http://localhost:2222/?renderer=webgpu#2`.
   - **Expect:** The cheesecake draws, fitted to the view.

**Looks wrong, but isn't**

- Decorations, candles and sprinkles are lumps on the top face, with
  parts missing, and a candle has no flame: Plan 40 draws them properly.
- No shadows and no pores: Plan 39.
- A translucent glaze is opaque: Plan 41.
- The cut's edge across the top and down the side is stepped, as
  WebGL's is: it is cut per pixel, which antialiasing does not smooth.

## Audit

- **2026-12-25T22:27:02Z** — **drafted**: the mesher, from the brief's
  Decisions 9, 14 and 19. The agent proposed every local Decision, the
  grid sizes and the constants, all first guesses, and inferred the
  criteria.
- **2026-12-25T23:30:36Z** — **ruled**: The Lead Developer ruled, in the
  batch's review: the mesher traces the plate and the uncut stack apart,
  the cut is made per pixel with sheets for its faces, and no face draws
  a bite's wall, in place of rays cast at the whole cake, which the GLSL
  showed would leave slits along the cut and a ring gap at the cake's
  foot. The agent proposed the rest of the rewrite: stackFieldOf() and
  cutDistanceOf(), the plateTop face, the sheets' placing by a compute
  pass, the mesher's own copy of the uniforms with the cut zeroed, and
  the epsilons.
- **2026-12-25T23:30:36Z** — **reviewed**: in the batch's review,
  against the GLSL. Rewritten to the ruling above, and fixed: normalAt()
  samples the detailed field, so the mesher gets smoothNormalAt();
  meshing is triggered by a change over a tolerance, since the springs
  never rest; a cliff is a fixed 10 millimetres; Agent QA 5 proves that
  eating meshes nothing. Still 9 criteria and 7 Manual QA steps.
