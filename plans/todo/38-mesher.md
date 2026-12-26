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
for `Number($MESH.remeshCount)`. `$ABOVE` is a mouse drag of 200 pixels
down the WebGPU canvas, which tilts the view as far over the cake as it
goes:

```js
((c) => { c.hasPointerCapture = () => true; ["pointerdown", "pointermove", "lostpointercapture"].forEach((type, i) => c.dispatchEvent(new PointerEvent(type, { pointerId: 1, isPrimary: true, pointerType: "mouse", button: 0, clientY: i ? 400 : 200 }))); })(document.querySelector("canvas.scene-webgpu"))
```

`$BELOW` is the same with `clientY: i ? 100 : 400`, a drag of 300 pixels
up, which tilts it as far under the plate. A browser captures no pointer
that has no button down, as a synthetic one has not, so the expression
answers for the capture that `app/src/input/drag.js` asks after.

## Decisions

1. **The mesh view is the WebGPU engine's default**; `view=march` in
   the query string draws the march view instead. `viewOfQuery()` in
   `app/src/scene/engine.js` reads it, and `data-view` says which draws.
2. **The field, a part at a time.** `app/src/webgpu/sdf/cake.js` gains
   two functions with no GLSL twin, and cakeFieldOf() is rebuilt from
   them so that it returns what it did:
   - `stackFieldOf(p, hidden, isShadowRay)`: everything cakeFieldOf()
     composes but the plate, the eaten cut included;
   - `cutDistanceOf(p)`: the distance eatenStackDistance() cuts with,
     the wedge's with its tear, blended with the bite's, negative
     inside the cut, and `NO_SURFACE_METERS` while nothing is eaten.

   The plate's part is the ported plateField() alone. cakeFieldOf()
   still counts the plate's distance in the walk of the layers, so that
   it skips the layers it did and the march view costs what it did.
3. **The faces and their grids**, columns by rows, at this plan's one
   density, which [Plan 42](42-mesh-detail.md) makes the `max` level.
   `columns` and `rows` count cells: a traced face has
   `columns × (rows + 1)` vertices, as its columns are angles that go the
   whole way round and the last shares its vertices with the first, a
   sheet has `(columns + 1) × (rows + 1)`, and every face has
   `columns × rows × 6` indices.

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
   - `side`: rows are heights from the plate's top, y = 0, to the top of
     the stack's bound; rays start on its bounding cylinder and point at
     the axis. The plate is not in the stack's part, so a deep plate or a
     tin cannot block them. A row below y = 0 would pass under the cake
     and leave a ring gap at its foot (measured 26 December 2026).
   - `plateTop`, `rim` and `under`: the same for the plate's bound, from
     above, from its side and from below. `plateTop` covers the plate
     under the cake too, which the depth buffer hides.
   - `cutA` and `cutB`: not traced. Columns are radii from 0 to the
     stack's bounding radius and rows are heights over its bound, on
     the two planes of the eaten wedge, which stand at plus and minus
     half of `cake.eatenAngleRadians` about the +X axis. Each vertex is
     moved off its plane by eatenTearAt() of its point, into the cake
     that is left, as the cut moves there. Its normal is that cake's
     outward one: the gradient of eatenTearAt() less the plane's unit
     normal out of the wedge, normalised. Drawn only while something is
     eaten.
4. **Tracing.** Each ray sphere-traces its part's smooth field, with
   `isShadowRay` true, scaled by marchStepFactor(), for at most
   `MESHER_MAX_STEPS`, 64, and lands where the distance falls under
   `MESHER_SURFACE_EPSILON_METERS`, 0.0002. Rays start
   `MESHER_MARGIN_METERS`, 0.005, outside the bound; an inward ray ends
   at the axis, and the others that margin past the far side of their
   bound. The normal is the gradient of the same smooth field, by a new
   smoothNormalAt() in `app/src/webgpu/march/trace.js`: normalAt()
   keeps the GLSL's tetrahedron but samples the detailed field.

   A ray that ends, or runs out of steps, without landing may still have
   grazed its face's outline. Take its first nearest approach: the least
   distance it reaches once under `MESHER_SNAP_METERS`, 0.001, before
   the distance rises again. Move that point onto the surface in
   `MESHER_SNAP_STEPS`, 3, steps, each back along smoothNormalAt() by
   the field's value there; it has landed if the field's size there is
   then under `MESHER_SNAP_EPSILON_METERS`, 0.0005. Any other such ray
   missed. Without this a face stops up to a cell short of its outline,
   leaving a ring gap about 1.1 millimetres wide where `plateTop` meets
   `rim` on the china plates; with it, no point of any recipe's plate is
   farther than 0.21 millimetres from the mesh (measured 26 December
   2026).
5. **The stack is traced uncut.** The mesher binds a copy of the `cake`
   buffer of its own, in which the two uniforms that only the cut reads,
   `eatenAngleRadians` and `biteShare`, are zero. So the top and the side
   are whole, and eating a slice meshes nothing. Only the tracing and the
   indices read that copy: the sheets' placing and the mesh view's
   fragment shader read the live `cake` buffer.
6. **Cells.** A second compute pass writes six indices a cell. On the
   stack's traced faces a cell is dropped, as six zeros, when a corner
   missed, or when two corners' landing depths differ by more than a
   cliff: `MESHER_CLIFF_METERS`, 0.015, on `side`, and
   `MESHER_TOP_CLIFF_METERS`, 0.01, on `top`. The other face meshes that
   cliff face-on, and the two overlap round the stack's edges, to which
   Decision 4 carries both. A landing's depth is its position's distance
   along its ray. A smaller step is bridged: a drip's lower edge, or
   custard pie's flared foot, where neighbouring rows of `side` land
   12.4 millimetres apart (measured 26 December 2026). `top` takes the
   lower limit because it needs no such bridge: at 0.015 it hung a
   curtain from the honey cake's upper bread to the lower one's edge,
   which hid the honey between them (seen 26 December 2026). On the plate's
   faces a cell is dropped only when a corner missed, so a tin's inner
   wall is kept. A sheet's cells are all kept.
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
   placed by a third compute entry point, which traces nothing, in any
   frame that traces the faces, as the sheets' grid spans the stack's
   bound, or in which a uniform of Decision 5 has changed; placing does
   not count.
9. **Drawing.** One render pass: first a full-screen triangle that
   writes emptyColorAt() and no depth, then every face, with a
   `depth24plus` depth buffer, `depthCompare: "less-equal"`, no culling,
   and four-sample antialiasing resolved to the canvas. A face whose
   part's bounding radius is 0, as on a page with no cake, is neither
   traced nor drawn. `data-triangle-count` is the count of the faces'
   triangles drawn, dropped ones included.
10. **The cut is made per pixel.** A pixel of `top` or `side` is
    discarded where `cutDistanceOf()` at its position is below 0: the
    slice has gone. A pixel of a sheet is discarded where
    `stackFieldOf(position, HIDE_NONE, true)` is more than
    `CUT_EDGE_EPSILON_METERS`, 0.0005: it lies outside the cake. The
    plate is no part of that test, or a sheet would draw a line on the
    plate beyond the cake. The cut's edges are therefore exact, and fall
    wherever the uniforms put them in that frame.
11. **The pixel, for now.** The fragment shader takes the material from
    `cakeFieldOf(position, HIDE_NONE, false)` at the pixel's
    interpolated position and the normal from the vertices, normalised.
    It calls shadeAt() with the direction to
    `frame.cameraWorldMatrix[3].xyz` and the key light's share and the
    occlusion both 1.0, and sums the light with totalOf(). A flame's
    material is not shaded: its light is flameRadianceAt(), as in the
    march view. outputColorOf() and emptyColorAt(), of
    `app/src/webgpu/shading/output.js`, take `ndc`, y up, and the
    fragment's `position.xy`, so both vertex stages pass `ndc` down.
12. **Clip space.** Three.js's projection matrix puts depth in -1 to 1;
    WebGPU wants 0 to 1. `frame.viewProjectionMatrix`, new in
    `FRAME_UNIFORM_TABLE`, is the camera's projection times its world
    inverse, with depth remapped as `z' = (z + w) / 2`, by a constant
    matrix applied in JavaScript. The camera's own matrices are not
    changed, as the WebGL renderer reads them.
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
query asks for (Agent QA 1 and 2).

**Agent QA**

1. **Do:** `node --input-type=module -e 'import { FACES } from "./app/src/webgpu/mesh/faces.js"; import { viewOfQuery } from "./app/src/scene/engine.js"; console.log(FACES.map((f) => f.name).join(" "), FACES.reduce((sum, f) => sum + f.columns * f.rows * 2, 0), viewOfQuery(""), viewOfQuery("?view=march"), viewOfQuery("?view=x"));'`
   - **Expect:** `top side plateTop rim under cutA cutB 319488 mesh march mesh`
2. **Do:** `node --input-type=module -e 'import { FACES, indexBytesOf, vertexBytesOf } from "./app/src/webgpu/mesh/faces.js"; for (const name of ["top", "cutA"]) { const face = FACES.find((f) => f.name === name); console.log(name, vertexBytesOf(face), indexBytesOf(face)); }'`
   - **Expect:** `top 1585152 1179648`, then `cutA 400416 294912`: 384 by
     129 vertices, then 129 by 97, of 32 bytes each.

### Step 3: The parts and the mesher

- Changes `app/src/webgpu/sdf/cake.js` (Decision 2) and
  `app/src/webgpu/march/trace.js`, which gains smoothNormalAt()
  (Decision 4).
- Adds `app/src/webgpu/mesh/mesher.js`: the compute shader, which
  pastes the field and holds one entry point that traces a face's rays
  (Decisions 3 to 5), one that writes its indices (Decision 6) and one
  that places a sheet (Decisions 3 and 8); their pipelines, with bind
  groups of their own, visible to the compute stage; and a function that
  meshes every face that is due.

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
  `app/src/webgpu/renderer.js`, which draws the view asked for, meshes
  when due and lets the vertex stage see the `frame` and `cake`
  bindings, visible to the fragment stage alone until now, and
  `app/src/main.js`, which passes the view and writes the `data-`
  attributes.

It should draw the mesh view by default in WebGPU and the march view
from `view=march`, with `data-view` saying which (Agent QA 1 and 2).

It should draw every page's cake with the outline the march view gives
it: the plate, each layer, the topping and its drips, whole or part
revealed, on a flat plate or in a deep dish (Agent QA 1, 2, 11 and 12,
Manual QA 2).

It should cut the eaten slice at every step of the eaten slider, with
flat, whole cut faces, no slit along the cut's edges and nothing of them
outside the cake (Agent QA 1, 3 and 9, Manual QA 3).

It should leave no crack where faces meet and no gap where the cake
stands on the plate, seen from above, from the side and from below the
plate (Agent QA 3 and 6, Manual QA 4).

It should mesh only when the cake's shape changes: not while it stands
still, not while the turntable turns or the view is dragged, not while
a slice is eaten, and every frame while a revealed layer eases in
(Agent QA 4, 5, 7, 9 and 10, Manual QA 5).

It should draw the empty ground alone on a page with no cake, as the
march view does (Agent QA 8).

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
4. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/?renderer=webgpu#pancake" --wait 28000 --eval "new Promise((done) => { const a = $COUNT; setTimeout(() => done($COUNT - a), 3000); })"`, pressing nothing, with the turntable turning. Autoplay reveals the pancake at about 10 seconds, and has eaten its last slice by 25.
   - **Expect:** `eval: 0`.
5. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --url "http://localhost:2222/?renderer=webgpu#4" --eval "new Promise((done) => { $UP; setTimeout(() => { const a = $COUNT; window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })); setTimeout(() => done($COUNT - a), 2500); }, 12000); })" --out $SCRATCH/38-4-eaten.png`; open it.
   - **Expect:** `eval: 0`, and a picture with one slice eaten. If the
     count is above 0 because the reveal is still easing in after 12
     seconds, raise that wait and say so in the Audit entry.
6. **Do:** Agent QA 1's first command with `--eval "$UP; $RIGHT; $ABOVE"`
   and `--out $SCRATCH/38-4-above.png`, then with
   `--eval "$UP; $RIGHT; $BELOW"` and `--out $SCRATCH/38-4-below.png`;
   open both.
   - **Expect:** the cake from straight above, then the plate's underside
     from straight below, with no gap, slit or ring where faces meet.
7. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/?renderer=webgpu#4" --eval "new Promise((done) => { const press = (key) => window.dispatchEvent(new KeyboardEvent('keydown', { key })); $UP; setTimeout(() => { for (let i = 0; i < 3; i++) press('ArrowDown'); setTimeout(() => { const a = $COUNT; press('ArrowUp'); setTimeout(() => done($COUNT - a), 1000); }, 6000); }, 8000); })"`,
   with motion, so that the top layer eases back in.
   - **Expect:** `eval:` a number above 5.
8. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/?renderer=webgpu" --eval "$MESH.triangleCount" --out $SCRATCH/38-welcome.png`; open it.
   - **Expect:** `eval: "0"`, the welcome page with no cake behind its
     dialog, and `console: 0 errors, 0 warnings`.
9. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --size 900x900 --url "http://localhost:2222/?renderer=webgpu#4" --eval "new Promise((done) => { $UP; for (let i = 0; i < 5; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })); setTimeout(() => { const a = $COUNT; $ABOVE; setTimeout(() => done($COUNT - a), 1500); }, 8000); })" --out $SCRATCH/38-4-last-slice.png`,
   with `$ABOVE`'s `clientY: i ? 400 : 200` replaced by
   `clientX: i ? 700 : 300, clientY: 300`, a drag to the right; open it.
   - **Expect:** `eval: 0`, as a drag meshes nothing, and the last slice,
     turned to show a cut face: whole, with nothing of it on the plate
     beyond the cake.
10. **Do:** `node --input-type=module -e 'import { CAKE_UNIFORM_TABLE, componentTypesOf, haveComponentsChanged, layoutOf } from "./app/src/webgpu/uniforms.js"; const layout = layoutOf(CAKE_UNIFORM_TABLE); const types = componentTypesOf(layout, ["wonky", "layerCount"]); const at = (name) => layout.entries.find((e) => e.name === name).offset / 4; const test = (name, isInt, value) => { const now = new Float32Array(layout.size / 4), last = new Float32Array(now.length); (isInt ? new Int32Array(now.buffer) : now)[at(name)] = value; return haveComponentsChanged(now, new Int32Array(now.buffer), last, new Int32Array(last.buffer), 0.00001, types); }; console.log(test("wonky", false, 0), test("wonky", false, 0.000005), test("wonky", false, -0.00002), test("layerCount", true, 1), test("biteShare", false, 1));'`
    - **Expect:** `false false true true false`: a float within the
      tolerance has not changed, one beyond it has, either way, an
      integer has by 1, and a uniform not asked for is not compared.
11. **Do:** Agent QA 1's pair with `--size 900x900` and `--eval "$UP"`,
    for `#pepionkh-honey-cake` and `#custard-pie`, one run at a time;
    open all four.
    - **Expect:** `console: 0 errors, 0 warnings` every time, and the
      same outline in both views. The honey is an unbroken band between
      the breads, and the copper dish's inner wall shows behind them; the
      pie's pastry foot is whole, down to the plate.
12. **Do:** the same pair for `#1`, with
    `--eval "$UP; for (let i = 0; i < 4; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))"`;
    open both.
    - **Expect:** `console: 0 errors, 0 warnings` both times, and two
      layers of sponge with cream between, closed on top, with the same
      outline in both views.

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
     are flat and whole, with no slit along their edges, nothing of them
     on the plate beyond the cake, and no flicker as the cut moves.
4. **Do:** Drag to look from directly above, from the side, and from
   below the plate; zoom in on the edges where surfaces meet, and on
   where the cake stands on the plate.
   - **Expect:** No gaps or slits. The plate has an underside.
5. **Do:** In the console run
   `document.querySelector("canvas.scene-webgpu").dataset.remeshCount`
   twice, a few seconds apart, while the cake turns; press the Left
   arrow and run it again; then press the Down arrow and run it again.
   - **Expect:** The same number three times, then a larger one: eating
     meshes nothing, and a part leaving does.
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
- A drip's lower edge is stepped to the grid, by about 2 millimetres,
  with a hair-thin sliver along a drip here and there.
- The inner wall of a plate's lip slopes a little where the march view's
  is upright, by about 1 millimetre.
- In the crease between two layers, such as the cheesecake's cream and
  its base, a broken line of pale specks, a pixel high: a cell bridges
  the crease and is lit as a wall.
- A faint band, a pixel or two high, under the edge of a thin layer that
  overhangs the one beneath, as on `#4` with its ganache just revealed;
  and smears on the icing beside a decoration.
- While decorations drop in or a layer eases, what lies under a part in
  mid-air is not meshed, and may show through for that moment.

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
- **2026-12-26T01:56:09Z** — **ruled**: by Stage 1 of the batch's run,
  the review, on points its frame raised. Faces stopped short of their
  outlines, so a ray that grazes its face is moved onto it (Decision 4),
  `side` starts at the plate's top (Decision 3), and the cliff is 15
  millimetres, not 10 (Decision 6). A sheet is tested against the stack's
  field, not the whole cake's, which drew a line on the plate
  (Decision 10). Measured with a JavaScript port of the field and of
  Decisions 3 to 6, without the candles and decorations.
- **2026-12-26T01:56:09Z** — **ruled**: by the same stage: the sheets are
  placed again after any tracing, not only when the cut changes
  (Decision 8), as their grid spans the stack's bound, and a layer easing
  in would otherwise leave the cut faces short.
- **2026-12-26T01:56:09Z** — **ruled**: by the same stage: a sheet's
  normal, which no Decision gave, is derived from the tear and the
  wedge's plane (Decision 3). Derived, not measured.
- **2026-12-26T01:56:09Z** — **reviewed**: by the same stage, for drift
  from Plans 34 to 37 and against Three.js r187, whose projection puts
  depth in -1 to 1 and whose camera updates its world inverse with its
  matrices. `frame.cameraPosition` is dropped, as
  `frame.cameraWorldMatrix[3].xyz` holds it. Added: what a cake with a
  zero bound draws, how a flame's pixel is lit, which buffer each entry
  point reads, and Agent QA 6 to 8. Now 10 criteria and 7 Manual QA
  steps.
- **2026-12-26T02:15:29Z** — **implemented**: steps 1 to 4. Added
  `app/src/webgpu/mesh/` (`faces.js`, `mesher.js`, `shader.js`,
  `pass.js`); changed `webgpu/sdf/cake.js`, `webgpu/march/trace.js`,
  `webgpu/uniforms.js`, `webgpu/renderer.js`, `scene/engine.js` and
  `main.js`; built `docs/`. Step 1 found no name that differs. Beyond the
  plan's names: firstSlotOf() and stackFieldFrom(), which cakeFieldOf()
  and stackFieldOf() share; smoothFieldOf(), a part's smooth field;
  `CUT_UNIFORMS`, componentTypesOf() and haveComponentsChanged() in
  `uniforms.js`; and `decorationLooks`, a colour and a roughness a slot,
  counted among the colours of Decision 8. The four march pictures match
  Plan 37's but for one pixel, by 1 of 255. Of the
  pixels covered in one view and clear in the other, the largest cluster
  is 9 on `#1`, 8 on `#2` and 8 on `#4` below its candles: antialiasing
  and the grid's steps. On `#artemis-offering` it is 40, at a candle, and
  on `#pancake`, at 900 by 900, 28, along the back edge of its top. Every Agent QA block
  passes. Corrected: `$ABOVE` and `$BELOW` moved nothing, as the browser
  captures no synthetic pointer; Agent QA 4 counted 3 at 12 seconds, as
  autoplay's reveal at 10 was still easing, and 0 at 28. Added: Agent
  QA 9, a drag and the last slice. Agent QA 7 counted 61 in a second.
  Pictures, in the session scratchpad: `38-*.png`. Manual QA unchanged.
- **2026-12-26T02:16:10Z** — **verified**: Agent checks 1 to 7 pass: 82
  modules and `rollup.config.js` parse, no long lines, every changed file
  served, the vendored checksums match, and two builds are identical.
  Headless Chrome ran every Agent QA page, one run at a time, the first
  with every grid at an eighth, with 0 errors and 0 warnings each time;
  and the built site from the welcome page to `#1`, with the canvas
  resized and the engine switched there and back, also clean. The GLSL is
  untouched, so ANGLE was not run. No other browser check was made: no
  phone, touch, frame rate, Safari, Firefox or Ecosia Browser.
- **2026-12-26T02:37:59Z** — **ruled**: by Stage 3 of the batch's run,
  the quality check: `top` takes a cliff of 10 millimetres and `side`
  keeps 15 (Decision 6). Stage 1 raised both for custard pie's foot, which only
  `side` meshes; on `top`, 15 bridged the drop from the honey cake's upper
  bread to its lower one, and hid the honey in patches. The curtain went
  at 10, and custard pie's picture did not change.
- **2026-12-26T02:37:59Z** — **quality-checked**: Fixed: the honey
  cake's hidden honey, as ruled above (`mesh/mesher.js`), and a redundant template
  string there. Added: step 2's Agent QA 2, for the buffers' sizes, and
  step 4's Agent QA 10 to 12, for the comparison of uniforms, the deep dish
  with the flared foot, and a part-revealed cake; six mutants of the pure
  functions are each caught. Criteria reworded to cite them, one to say
  “whole or part revealed, on a flat plate or in a deep dish”. Two looks
  added under “Looks wrong, but isn't”. Deferred: about 141 pale pixels
  in the crease of `#2` at 900 by 900, where cells of `side` bridge it,
  and a faint band on `#4` with its ganache just revealed, where `top`
  bridges a drop under 10 millimetres: Plan 39's relief should shade both
  on the field, and once Plan 40 takes the decorations out of the field
  `top` can take a lower cliff; candles are a little more ragged at 10
  than at 15. Verified fine: all twelve recipes drawn in both views,
  the honey cake from two sides and custard pie to its last slice; the
  underside's pale arc, a highlight the march view has too; colours
  outside shadow, within 1.4 of 255 over 17 patches, an 18th lying across
  a crease of the plate and so not counted; and, by reading alone, the
  per-frame path, which allocates only the objects WebGPU makes a new one
  of each frame, resizing, disposal and the start's failure. Every Agent
  QA line's mesh view ran again after the last edit, its march view
  standing from before, as no module of it changed; the built site's
  honey cake is the source's, pixel for pixel. Agent checks 1 to 7 pass, all
  with 0 errors and 0 warnings; ANGLE was not run, as the GLSL is
  untouched. Not checked: another browser, a phone, touch, frame rate.
- **2026-12-26T02:41:07Z** — **verified**: by the plan's orchestrator:
  the five recipes last drawn before the cliff was changed, `#3`, `#5`,
  `#sachertorte`, `#bolo-formigueiro` and `#banh-bo`, drawn again in the
  mesh view at 900 by 900. No pixel differs from its earlier picture by
  more than 24 of 255, with 0 errors and 0 warnings each time.
