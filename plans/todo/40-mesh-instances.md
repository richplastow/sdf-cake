---
title: The decorations as instances
description: Draws the mesh view's decorations, candles and scattered sprinkles as instanced meshes placed in the vertex shader, so a shower costs no meshing.
type: plan
---

## Context

The seventh plan of [batch 34](batch-34-webgpu-mesh-brief.md). It needs
[Plan 39](39-mesh-pixels.md), after which the cake's body looks right
but its decorations are lumps on the top face, and it feeds
[Plan 43](43-glb-download.md), which exports what this plan draws. A
decoration overhangs, so a ray from above cannot mesh it; and the
scatter moves every frame of a shower, which would mesh the whole cake
again each time. Drawing each as a small ready-made mesh, placed by the
vertex shader, fixes both.

It implements the brief's
[Decision 11](batch-34-webgpu-mesh-brief.md#decisions). The placement
rules it must reproduce are the comments of
`app/src/sdf/decorations.js`, above scatterNearest(),
decorationCenterOf(), unturnPoint(), flameShapeOf() and
candleCrownDistance().

Agent QA below writes `$SCRATCH`, `$UP` and `$RIGHT` as
[Plan 36](36-wgsl-field-whole.md#context) defines them, `$ENGINE` as
[Plan 39](39-mesh-pixels.md#context) does, and `$COUNT` for
`Number(document.querySelector("canvas.scene-webgpu").dataset.remeshCount)`.
`$STATE` is what an `--eval` of key presses ends with: whether the reveal
slider is at its top, the eaten slider's step, the engine and the view.
A clean console alone is no proof that the mesh view drew, since a failed
pipeline falls back to WebGL.

```js
((r, e) => [
  r.value === r.max,
  e.value,
  document.documentElement.dataset.engine,
  document.querySelector('canvas.scene-webgpu').dataset.view,
].join(' '))(
  document.querySelector('.reveal-slider'),
  document.querySelector('.eaten-slider'),
)
```

`$DIFF` is a throwaway script in `$SCRATCH`, reading PNGs with
`node:zlib`, that prints how many pixels of two pictures differ by more
than 32 of 255 in any channel, and boxes round them.

## Decisions

1. **`HIDE_DECORATIONS`.** A new value of `hidden` in
   `app/src/webgpu/sdf/cake.js`, 23, one past the last decoration
   slot's, leaves every decoration and the scatter out of
   stackFieldOf(), and so out of cakeFieldOf(). `hidden` is tested by
   equality, and 23 hides nothing as the field stands (checked 25
   December 2026), so the field gains the test. It takes the place of
   `HIDE_NONE` wherever the mesh view reads the field: in landingOf() in
   `mesh/mesher.js`, its snap and normals included, and in partFieldOf()
   and sheetCutMain() in `mesh/shader.js`. The march view keeps
   `HIDE_NONE`, so it still draws the decorations by marching.
2. **A mesh a kind.** For each of the nine kinds in `DECORATION_KINDS`,
   the mesher traces decorationKindDistance() once, when the renderer
   starts, on a latitude and longitude grid of `KIND_GRID_COLUMNS`, 48,
   by `KIND_GRID_ROWS`, 24, and for the four kinds the scatter draws a
   second, of `SCATTER_GRID_COLUMNS`, 12, by `SCATTER_GRID_ROWS`, 8: at
   the kinds' grid a full scatter would be 2.4 million triangles, drawn
   twice with the shadow map. The candle's wick, a capped cylinder of
   its own size, and the flame, a unit sphere, take a mesh of the kinds'
   grid each. None is meshed again.
   - A grid is laid in the kind's own space with its bounding box scaled
     to a cube, so a tall candle and a flat disc are sampled as evenly as
     a cherry. Column `c` is at longitude `π/4 + 2πc / columns`, and row
     `r` at latitude `π(r / rows − 1/2)`. A column then runs down each of
     a box's upright edges: the flake's coarse mesh lies 0.17 mm from its
     shape, and 0.68 mm with its first column at 0.
   - A vertex's ray starts on the kind's bounding box scaled by
     `KIND_RAY_START`, 1.01, and goes to the centre. It lands within
     `KIND_SURFACE_EPSILON_METERS`, 0.000005, and takes its normal from a
     tetrahedron of `KIND_NORMAL_EPSILON_METERS`, 0.00002. The mesher's
     own 0.05 mm and the march's 0.5 mm would fatten a flake 0.5 mm thick
     and blur its normals.
   - In a port, every ray lands within 25 steps, and shape and mesh lie
     at most 0.08 mm apart either way at 48 by 24, and 0.31 mm at 12 by
     8, the chocolate sprinkle's: 0.7 of a pixel on a phone's view of the
     whole cake (measured 26 December 2026).
3. **A slot's instance.** There is no instance buffer: a direct
   drawIndexed() may give any `firstInstance`, and
   [`instance_index`](https://www.w3.org/TR/WGSL/#instance-index-builtin-value)
   starts at it. Each slot below `cake.decorationCount` with a scale
   above 0 is one draw of its kind's mesh, of one instance, at
   `firstInstance` its slot; a candle adds one of the wick and, while its
   flame is above 0, one of the flame. The vertex shader places it from
   `cake.decorationPlacements`, `decorationTurns`, `decorationKinds` and
   `decorationLooks`, as the inverse of the transform the field applies
   to its point, so a drop or a sink animates with no meshing. A wick and
   a flame are placed in the candle's frame; the flame is scaled and
   swayed by flameShapeOf() and coloured by flameRadianceAt(), unlit. The
   draws are read from the uniforms' arrays each frame, allocating
   nothing.
4. **A scatter cell's instance.** The WGSL scatterNearest() is split:
   a new function, scatterItemOf(), gives a cell's item, its centre,
   yaw, tilts, scale (0 where the field would not draw it) and colour
   draw, and scatterNearest() calls it for the cells it checks, its
   hashes in their order, so the march view is unchanged. The mesh view
   makes one instanced draw of the kind's coarse mesh, `(2n)²` instances,
   instance `i` being the cell `(i % 2n, i / 2n) − n`.
   - `n` is scatterHalfCellsOf(uniforms), a pure function in
     `mesh/faces.js`: `min(ceil(flat / scatterCellMeters), 16)`, where
     `flat` is the cap's radius less its rounding, as toppingCapRadius()
     and toppingCapRounding() work them out, with the topping's
     `COVERAGE_TOP`, 0.5. It is 0 where `scatterKind` is 0, or
     `scatterScale`, the cell or `flat` is 0 or less.
   - The renderer writes it to `frame.scatterHalfCells`, a new `i32` of
     `FRAME_UNIFORM_TABLE`, so the draw and the vertex shader agree.
   - 16 cells each way are `SCATTER_MAX_INSTANCES`, 1024. A settled cake
     needs at most 400, at `#bolo-formigueiro`. In a walk from the sesame
     cake to a wider one, its old 5.2 mm cells meet the new radius: `n`
     reaches 20 for up to 0.22 seconds, while the seeds sink, and those
     past 84 mm from the axis are not drawn (measured 26 December 2026).
5. **Shading.** An instance's pixel is shaded with its material id, a
   slot's, a sprinkle's, a flake's (sesame seeds and chocolate sprinkles
   too) or a wick's.
   - shadeAt() takes no albedo: it works one out by cakeAlbedoOf(), which
     for a sprinkle reads scatterNearest(). Its body from there on moves
     to a new `shadeAlbedoAt(materialId, normal, point, toViewer,
     keyShare, cavityOcclusion, albedo, plateWear)`. shadeAt() keeps its
     signature, works out `plateWear` and the albedo as now, and calls
     it, so the march view and the cake's mesh call what they did.
   - The instance calls shadeAlbedoAt() with no plate wear and no
     occlusion, and picks its albedo itself:
     `cake.decorationLooks[slot].rgb`, `WICK_COLOR`,
     `SPRINKLE_COLORS[]` by the draw from its vertex shader, or
     `cake.scatterColor`. It never calls decorationAlbedoOf(), whose
     sprinkle branch reads scatterNearest().
   - A slot's pixel takes its normal from the gradient of
     decorationKindDistance(), by Decision 2's tetrahedron, at its
     position in the kind's space, turned with the instance, since rays
     cast at a centre give a disc or a candle's top a domed normal. A
     wick's and a scattered item's keep their vertices' normal.
   - It reads the shadow map by keyShareAt(), and does not add to
     `data-triangle-count`.
6. **The eaten cut clips.** A pixel of an instance that lies in the
   eaten wedge or the bite, where cutDistanceOf() is below 0, is
   discarded. A cut decoration shows a hollow edge, not a cut face.
7. **Showers cost no meshing.** `decorationCount`, `decorationKinds`,
   `decorationPlacements`, `decorationTurns`, `scatterCellMeters`,
   `scatterKind`, `scatterScale`, `scatterShower` and
   `stackBoundTopMeters`, which rises with every decoration that drops,
   join `NON_SHAPE_UNIFORMS`. partBound() in `mesh/mesher.js` then takes
   the stack's top from a WGSL function beside it, stackTopMeters(), so
   the `top` rays still start above the cake and the `side` rows and the
   sheets no longer stretch up to the candles. With the used layers those
   of height above 0:

   ```
   max(toppingBaseMeters, greatest layerShapes[slot].x + .y)
     + greatest layerCrumbs[slot].w
     + wonky × (WONKY_RISE_METERS + WONKY_LUMP_METERS)
       × sum of min(height / LAYER_BLEND_FADE_METERS, 1)
     + (1 + SKIRT_BULGE_PER_THICKNESS) × toppingThicknessMeters
     + toppingPileMeters + BOUND_MARGIN_METERS
   ```

   It is writeCakeBounds() with no decoration: through all 132 walks
   between two recipes the two agreed to 0.0001 mm, and it stayed 6.9 mm
   or more above the topping's base, thickness and pile together
   (measured 26 December 2026). `app/src/cake/resolve.js` exports
   `SKIRT_BULGE_PER_THICKNESS` and `BOUND_MARGIN_METERS` for it.
   `stackBoundTopMeters` is still written, and the shadow map's matrix
   and the march view still read it. A reveal step on `#4`,
   `#artemis-offering` or `#bolo-formigueiro` still meshes, as it draws
   their drips up and runs them down.
8. **A translucent decoration is opaque**, by the brief's Decision 12.
9. **Depth first, then colour**, as
   [Plan 39's Decision 8](39-mesh-pixels.md#decisions) has it for the
   meshes: the empty ground, every depth, then every colour. The
   instances' depth is drawn by a small fragment shader that discards, by
   Decisions 6 and 11, and returns nothing. Their colour is drawn by a
   shader with no discard, with `depthCompare: "equal"` and
   `depthWriteEnabled: false`, from the same vertex entry point, whose
   position is `@invariant`. The colour shader reads neither
   stackFieldOf(), cakeFieldOf() nor scatterNearest(). One shader that
   both discards and shades is the form Metal's compiler aborted on.
   - **The mesh view's pipelines are compiled in turn**, each awaited
     before the next is asked for, in `mesher.js`, `instances.js`,
     `shadow-map.js` and `pass.js`, and one after another in
     `renderer.js`. Metal's compiler has also aborted parsing its own
     options, in three crash reports, each with two compiles running in
     it, so the two are taken to collide; a report cannot prove it. The
     page falls back to WebGL when that happens. In
     turn, the mesh view's first frame comes 1.15 seconds after the page
     opens, with nothing cached (one run, 26 December 2026).
10. **Placement is apart from the vertex entry points**, so that
    [Plan 43](43-glb-download.md)'s compute pass can run it.
    `mesh/instances.js` exports `placementWgsl`, plain functions with no
    bindings or entry points of their own:
    `slotPlacementOf(kindNormal, kindPoint, slot)`,
    `wickPlacementOf(kindNormal, kindPoint, slot)`,
    `flamePlacementOf(kindPoint, slot)` and
    `cellPlacementOf(cell, kindNormal, kindPoint)`, each giving a point
    and unit normal in the world, a cell's also its scale and colour
    draw. The shadow map needs the point alone, from `slotPointOf()`,
    `wickPointOf()` and `itemPointOf()`, which the first, second and
    fourth call.
    - A slot's point is its kind's times the scale, turned by
      `unturnPoint(v, vec4f(-turn.xyz, turn.w))`, about
      decorationCenterOf().
    - A cell's is its kind's times the scale, turned by `tiltZ` in xy,
      then `tiltX` in yz, then `−yaw` in xz, all by turnVector(), about
      the item's centre: scatterNearest()'s turns undone in reverse.
11. **The field's slab is a discard too.** The field draws nothing of a
    decoration that lies more than `DECORATION_SLAB_BELOW_METERS`, 0.01,
    below the topping's base, so the instance's depth shader discards
    where `point.y` is below
    `cake.toppingBaseMeters − DECORATION_SLAB_BELOW_METERS`. A sinking
    item falls 2.5 times its height, a candle 125 mm, and so never shows
    beneath a thin cake or its plate. Above that line the cake's depth
    hides what is inside it, as the march view does.
12. **Small things cast no shadow.** Every instance but a flame is drawn
    into the shadow map, at group 0 alone. Sprinkles, flakes, sesame
    seeds and almonds cast little or no shadow, and that stays:
    keyShareAt()'s bias clears most of what stands under 2.5 mm, and the
    march view's shadow ray starts 1 mm up, so neither view shades
    anything beneath a scattered item. An almond's is nothing in the
    march view and about 9 pixels from the map (a port, 26 December
    2026). A smaller bias would risk Plan 39's stripes for no gain.
13. **The meshed cake floats by 0.05 mm at most.**
    `MESHER_SURFACE_EPSILON_METERS` goes from 0.0002 to 0.00005. A ray
    stops a little short of the surface, by 0.11 to 0.14 mm on average on
    the wonkier recipes, and a flake or a sesame seed stands only about
    0.5 mm proud, so the top hid much of each; it now stops 0.03 mm
    short. A ray cast straight down takes at most 11 of its 64 steps, two
    more than before. On `#pepionkh-honey-cake` the seeds cover 480
    pixels, where they covered 400; the march view's cover 862. The rest
    of that gap is not the mesher's: the march stops up to 0.1 mm early,
    and so draws a seed 18% too large, the coarse mesh is 5% too small,
    and the mesh view's edges are antialiased (a port and pictures, 26
    December 2026). `RELIEF_START_METERS` stays at 0.0003.

## Steps

### Step 1: Check the names

Reads `app/src/webgpu/` as Plans 36 to 39 left it, and compares the
names this plan uses with the code: the decorations' functions and
uniforms, stackFieldOf(), cutDistanceOf(), shadeAt(), keyShareAt(),
partBound() and landingOf(), `NON_SHAPE_UNIFORMS`,
`FRAME_UNIFORM_TABLE`, the colour and shadow pipelines and
drawMeshes(). Where a name differs, the code's is used, and the
difference goes in the `implemented` Audit entry.

_(no observable behaviour)_

### Step 2: The field without decorations, a cell's item and the albedo

- Changes `app/src/webgpu/sdf/cake.js` (Decision 1),
  `app/src/webgpu/sdf/decorations.js` (Decision 4) and
  `app/src/webgpu/shading/surface.js` (Decision 5).

It should leave the march view's picture unchanged (Agent QA 1).

**Agent QA**

1. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --size 900x900 --url "http://localhost:2222/?renderer=webgpu&view=march#4" --eval "$UP; $STATE" --settle 8000 --out $SCRATCH/40-4-march.png`, once before this step's change, to `40-4-march-before.png`, and once after, to `40-4-march.png`; run `$DIFF` on the two.
   - **Expect:** `eval: "true 0 webgpu march"` and
     `console: 0 errors, 0 warnings` both times, and 0 pixels differ.

### Step 3: The instances

- Adds `app/src/webgpu/mesh/instances.js` (Decisions 2 to 6 and 9 to
  12).
- Changes `app/src/webgpu/mesh/faces.js` (Decision 4), `mesher.js`,
  `shader.js`, `pass.js` and `shadow-map.js`,
  `app/src/webgpu/uniforms.js` (Decisions 4 and 7),
  `app/src/webgpu/renderer.js` and `app/src/cake/resolve.js`
  (Decision 7). `shadow-map.js` is handed the instances and imports
  nothing new, so Node can still run it.

It should mesh the cake with no decoration in it: no lump on its top, no
hole at a candle's foot (Agent QA 1 and 4, Manual QA 2).

It should stand each decoration where the march view stands it, whole,
with its overhangs and sides (Agent QA 1 and 4, Manual QA 2).

It should give each candle a wick and a flame that glows and flickers,
and stands still under reduced motion (Agent QA 1, Manual QA 3 and 6).

It should scatter the sprinkles or flakes in the places and colours the
march view gives them, over every cell of the topping's flat (Agent QA 1,
4 and 6, Manual QA 2).

It should drop and sink a decoration, and shower the scatter, as the
reveal slider adds and removes them (Agent QA 7, Manual QA 4).

It should mesh nothing during a shower or a drop on a cake with no drips
(Agent QA 2).

It should cut the decorations and the scatter away with the eaten
slice (Agent QA 3, Manual QA 5).

It should cast the shadows of the candles, cherries, orange slices and
disc on the topping, and shade a decoration that stands in another's
shadow (Agent QA 1 and 4, Manual QA 2).

It should compile and run with no error or warning, on pages `#1`,
`#2`, `#4` and `#custard-pie` (Agent QA 1, 4 and 5).

**Agent QA**

1. **Do:** step 2's command with
   `--url "http://localhost:2222/?renderer=webgpu#4"` and
   `--out $SCRATCH/40-4-mesh.png`; open it beside
   `$SCRATCH/40-4-march.png`, and run `$DIFF` on the two.
   - **Expect:** `eval: "true 0 webgpu mesh"` and
     `console: 0 errors, 0 warnings`. Every candle, flame and sprinkle of
     the march view stands in the same place in the mesh view, in the
     same colour, and each candle casts the same shadow. No box `$DIFF`
     prints holds a decoration that only one view has.
2. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/?renderer=webgpu#1" --eval "new Promise((done) => { const press = (key) => window.dispatchEvent(new KeyboardEvent('keydown', { key })); const stop = () => document.querySelector('.reveal-slider').value; $UP; setTimeout(() => { const top = stop(); const a = $COUNT; press('ArrowDown'); const down = stop(); setTimeout(() => { press('ArrowUp'); setTimeout(() => done([top - down, top - stop(), $COUNT - a, $ENGINE].join(' ')), 2500); }, 2500); }, 9000); })"`,
   without `--reduced-motion`, under which the cherries and flakes jump
   to their places and nothing showers.
   - **Expect:** `eval: "1 0 0 webgpu mesh"`: one stop down, back to the
     top, nothing meshed. The code before this plan gives
     `1 0 90 webgpu mesh` (run 26 December 2026).
3. **Do:** Agent QA 1's command with `--eval "$UP; $RIGHT; $STATE"` and
   `--out $SCRATCH/40-4-eaten.png`; open it.
   - **Expect:** `eval: "true 3 webgpu mesh"`, and no decoration or
     sprinkle hangs in the air over the eaten slice.
4. **Do:** Agent QA 1's command for `#1`, `#5`, `#pepionkh-honey-cake`,
   `#sachertorte` and `#bolo-formigueiro`, each with
   `?renderer=webgpu&view=march` and then `?renderer=webgpu`, to
   `40-<id>-march.png` and `40-<id>-mesh.png`, one run at a time; open
   each pair and run `$DIFF` on it.
   - **Expect:** `eval: "true 0 webgpu march"` or
     `"true 0 webgpu mesh"`, as the run asks, and
     `console: 0 errors, 0 warnings` every time. In both views of each
     pair, the same cherries and flakes (`#1`), almonds and orange slices
     (`#5`), sesame seeds, chocolate disc and chocolate sprinkles, in the
     same places and colours.
5. **Do:** Agent QA 1's command for `#artemis-offering`, `#custard-pie`
   and `#2`, one run at a time; open each.
   - **Expect:** `eval: "true 0 webgpu mesh"` and
     `console: 0 errors, 0 warnings` every time: nine whole candles with
     flakes, one cherry, and no decoration on `#2`.
6. **Do:** `node --input-type=module -e 'import { scatterHalfCellsOf } from "./app/src/webgpu/mesh/faces.js"; const u = (value) => ({ value }); const cake = (kind, scale, cell, coverage, radius, thickness, rounding) => ({ scatterKind: u(kind), scatterScale: u(scale), scatterCellMeters: u(cell), toppingCoverage: u(coverage), toppingRadiusMeters: u(radius), toppingThicknessMeters: u(thickness), toppingRoundingMeters: u(rounding) }); console.log([cake(9, 1, 0.01023, 1, 0.096, 0.004, 0.002), cake(7, 1, 0.00524, 1, 0.1, 0.004, 0.002), cake(0, 1, 0.01, 1, 0.1, 0.004, 0.002), cake(5, 1, 0, 1, 0.1, 0.004, 0.002), cake(5, 0, 0.01, 1, 0.1, 0.004, 0.002), cake(5, 1, 0.01, 0, 0.1, 0.004, 0.002), cake(5, 1, 0.01, 0.25, 0.119, 0.004, 0.002), cake(5, 1, 0.0195, 1, 0.096, 0.004, 0.01)].map(scatterHalfCellsOf).join());'`
   - **Expect:** `10,16,0,0,0,0,6,6`. The third has a cell but no kind;
     the last two prove a part-grown cap, its thickness and its rounding.
7. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --size 900x900 --url "http://localhost:2222/?renderer=webgpu#sachertorte" --eval "new Promise((done) => { $UP; const back = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true })); setTimeout(() => { back(); setTimeout(() => { const at = location.hash; back(); setTimeout(() => done([at, location.hash, $STATE].join(' ')), 200); }, 5500); }, 8000); })" --settle 300 --out $SCRATCH/40-walk.png`,
   without `--reduced-motion`; open it. It walks from the disc to the
   candles, then part of the way to the sesame seeds.
   - **Expect:**
     `eval: "#artemis-offering #pepionkh-honey-cake true 0 webgpu mesh"`
     and `console: 0 errors, 0 warnings`. The candles sink into a cake
     that is changing shape, and none hangs in the air or shows beneath
     it.

## Done when

Every Agent QA block passes, CLAUDE.md's Agent checks 1 to 7 pass, and
the mesh view's decorations match the march view's.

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
   - **Expect:** The same candles and sprinkles, in the same places and
     colours. Each candle casts a small shadow; the sprinkles cast none,
     in either.
3. **Do:** In the mesh tab, zoom in on a candle.
   - **Expect:** A whole candle with a wick and a glowing, flickering
     flame.
4. **Do:** Press the Down arrow once, wait, then the Up arrow once.
   - **Expect:** The candles and sprinkles sink away, then drop back in,
     smoothly. The chocolate's drips draw up and run down again each
     time.
5. **Do:** Press the Right arrow five times, slowly, to the end of the
   eaten slider. A sixth press would turn the page.
   - **Expect:** The decorations over each eaten slice go with it.
     Nothing hangs in the air.
6. **Do:** Turn on reduced motion in macOS's Accessibility settings,
   reload, and look at the flames; then turn it off again.
   - **Expect:** The flames and the cake stand still.
7. **Do:** Visit `http://localhost:2222/?renderer=webgpu#1` and
   `http://localhost:2222/?renderer=webgpu#custard-pie`, and let each
   show its whole cake.
   - **Expect:** Whole decorations, but for a cherry on `#1` that the
     slice cuts, which is hollow. A clean console.
8. **Do:** In the dev tools' device toolbar choose a phone, and reload
   `http://localhost:2222/?renderer=webgpu#4`.
   - **Expect:** The decorated cake draws, fitted to the view.

**Looks wrong, but isn't**

- A decoration the slice cuts through is hollow at the cut.
- A see-through decoration, such as a jelly, is opaque.
- Sprinkles, flakes, sesame seeds and almonds cast no shadow to speak of
  once they lie on the cake. As they fall, each casts a small one.
- Flakes and sesame seeds look a little smaller than in the march view,
  which draws everything up to 0.1 mm too fat. The mesh view's are nearer
  their true size.
- A faint dark fleck, a few pixels across, may show on the lower lip of a
  topping, such as the glaze of `#2`, where a ray of the mesher grazed it.
- Walking on from the sesame cake, a few seeds at the rim of the growing
  cake go missing for a moment as they sink.

## Audit

- **2026-12-25T22:27:02Z** — **drafted**: the instances, from the
  brief's Decision 11. The agent proposed every local Decision and
  constant, and inferred the criteria.
- **2026-12-25T23:30:36Z** — **ruled**: The Lead Developer ruled, in the
  batch's review: HIDE_DECORATIONS is 23, with a test added to the
  field, since hidden is tested by equality; a scattered kind takes a 12
  by 8 mesh, not the kinds' 48 by 24, which would be 920,000 triangles,
  as put to them with the mesher's design.
- **2026-12-25T23:30:36Z** — **reviewed**: in the batch's review,
  against the GLSL. Fixed: a kind is traced in its own space scaled to a
  cube, and a slot's pixel takes its normal from
  decorationKindDistance(); 1,024 scatter instances, where about 440 are
  needed; stackBoundTopMeters joins NON_SHAPE_UNIFORMS, since every drop
  moves it; instances are not counted as triangles. Still 9 criteria and
  8 Manual QA steps.
- **2026-12-26T04:17:10Z** — **ruled**: by the batch's stage 1 review: a
  kind's columns start at 45 degrees, not 0, since a flake's coarse mesh
  lay 0.68 mm (1.5 pixels on a phone) from its box, and lies 0.17 mm at
  45; and a kind is traced with its own surface and normal epsilons,
  since the mesher's 0.2 mm would fatten a 0.5 mm flake.
- **2026-12-26T04:17:10Z** — **ruled**: by the batch's stage 1 review:
  there is no instance buffer, a slot's draw giving its slot as
  firstInstance; and the scatter's instance count is one pure function
  of the uniforms, written into the frame's values, so the draw and the
  vertex shader cannot disagree. It is capped at 16 cells each way: in a
  walk from the sesame cake, rim seeds are missed for up to 0.22
  seconds, which is accepted.
- **2026-12-26T04:17:10Z** — **ruled**: by the batch's stage 1 review:
  shadeAt() keeps its signature and hands its body to shadeAlbedoAt(),
  which the instances call with their own albedo; their depth is drawn
  with a discard and their colour without one, as the cake's is; and
  placement is plain WGSL functions for Plan 43.
- **2026-12-26T04:17:10Z** — **ruled**: by the batch's stage 1 review:
  the mesher's stack top is writeCakeBounds() with no decoration, worked
  from the uniforms in WGSL, not a new uniform, which the march view's
  table check would refuse.
- **2026-12-26T04:17:10Z** — **ruled**: by the batch's stage 1 review:
  an instance is also discarded where the field's slab would hide it, 10
  mm below the topping's base; and sprinkles, flakes, sesame seeds and
  almonds cast little or no shadow, as in the march view, so the
  criteria and QA no longer ask for one.
- **2026-12-26T04:17:10Z** — **reviewed**: unattended, narrowed to
  drift, APIs and derived geometry. drawIndexed()'s firstInstance,
  instance_index and @invariant were read in the WebGPU and WGSL
  specifications; meshes, placement, counts, bounds and shadows were
  ported to Node. Fixed: the HIDE_NONE sites are named; the triangles a
  full scatter would cost at the kinds' grid are 2.4 million; the widest
  settled scatter is 400; every browser check reads the engine and the
  state; Agent QA 2 runs on #1 without reduced motion, since #4's drips
  mesh on a reveal step. Now 10 criteria and 8 Manual QA steps.
- **2026-12-26T04:37:41Z** — **ruled**: by the batch's stage 2
  implementation: the mesh view's pipelines are compiled in turn, not side
  by side. The first run with the decorations in the shadow map fell back
  to WebGL: Metal's compiler aborted parsing its own options 52 ms after it
  launched, with two compiles running in it, as two of the night's earlier
  reports show too. The shadow map's vertex shaders were also cut to a
  point alone. All 15 runs of the mesh view since have compiled.
- **2026-12-26T04:37:41Z** — **implemented**: steps 1 to 3. Every name was
  as the plan has it. Added mesh/instances.js; changed the eleven modules
  the steps name, and docs/ by the build. Also, with no line in the plan:
  the mesh's colour shader lost its flame branch, which nothing can reach
  now, and sprinkleColorOf(), scatterFlatRadius() and scatterReach() are
  functions of their own. Agent QA: step 2's 1, no pixel differs by more
  than 4 of 255; step 3's 1 to 6 all as expected, 2 reading 1 0 0. What
  differs from the march view: a cut decoration is hollow, and flakes and
  sesame seeds look a little smaller, as the meshed top stands up to 0.2 mm
  high. No criterion or Agent QA line changed. Manual QA's steps are
  unchanged; its "Looks wrong, but isn't" gained the smaller flakes and the
  falling scatter's shadows.
- **2026-12-26T04:37:41Z** — **verified**: Agent checks 1 to 7 pass:
  84 modules parse; no long line but one URL; every changed file is served; the
  vendored checksums match; two builds agree. Run in headless Chrome on
  this Mac alone, app/ at 900 by 900 and docs/ at 500 by 900, with a clean
  console. No agent checked frame rate, touch, another browser or a phone.
- **2026-12-26T04:53:34Z** — **ruled**: by the batch's stage 3 quality check,
  as the orchestrator asked: Decision 13, MESHER_SURFACE_EPSILON_METERS from
  0.0002 to 0.00005, so that the meshed top hides less of the flakes and
  seeds. The top was only part of the cause, as Decision 13 now says. The
  nine pictures drawn again show no new hole, curtain or stripe, and
  custard pie's jagged lower edge is gone; the glaze's lip on #2 has one
  more faint fleck, of 26 pixels. To undo it, put the constant back.
- **2026-12-26T04:53:34Z** — **quality-checked**: Fixed: placementWgsl's and
  shapesWgsl's comments left out that they need decorationsWgsl itself, so
  a shader pasted from them would not compile (mesh/instances.js); the
  comments on Metal's option parsing claimed more than three crash reports
  show (mesh/pass.js, Decision 9); comments quoting 0.2 mm
  (mesh/shader.js, mesh/instances.js); two helpers' arguments put in A-Z
  order. Agent QA 6 caught neither a dropped rounding nor thickness, nor a
  cell with no kind: it changed one case and gained two. Agent QA 7, a
  walk, is new; Manual QA 7 names the hollow cherry; "Looks wrong, but
  isn't" was corrected. Deferred: a cut face for a sliced decoration, which
  Decision 6 rules out; the scatter's guard on a flat of 0 or less, which
  is redundant but matches Decision 4. Verified fine: no slot with a scale
  above 0 holds kind 0; draw() allocates nothing; depth and colour share an
  invariant position; the buffers go with device.destroy(); placementWgsl,
  pasted into a compute shader with the modules it names, passes WGSL's
  validation with 0 messages (no pipeline was made of it) and reads nothing
  of `frame`; views from above and the side;
  #artemis-offering eaten; two walks; every Agent QA block, 17 runs of the
  mesh view and one of the march view, each with a clean console, and no
  new crash report. Agent checks 1 to 7 pass, docs/ drawing the same picture
  as app/. After those pictures of the mesh view, but for docs/ and Agent QA
  2, one comment changed. Kept in the session scratchpad: 40-1-mesh,
  40-4-eaten, 40-4-march, 40-4-mesh, 40-5-above, 40-artemis-eaten,
  40-pepionkh-honey-cake-march, 40-pepionkh-honey-cake-mesh and 40-walk,
  each a .png. No agent checked frame rate, touch, another browser or a
  phone.
