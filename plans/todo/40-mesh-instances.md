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
[Plan 36](36-wgsl-field-whole.md#context) defines them, and `$COUNT`
for
`Number(document.querySelector("canvas.scene-webgpu").dataset.remeshCount)`.

## Decisions

1. **`HIDE_DECORATIONS`.** A new value of `hidden` in
   `app/src/webgpu/sdf/cake.js`, 23, one past the last decoration
   slot's, leaves every decoration and the scatter out of
   stackFieldOf(), and so out of cakeFieldOf(). `hidden` is tested by
   equality, and 23 hides nothing as the field stands (checked 25
   December 2026), so the field gains the test. The mesher and the mesh
   view's pixels use it; the march view keeps `HIDE_NONE`, so it still
   draws them by marching.
2. **A mesh a kind.** For each of the nine kinds in `DECORATION_KINDS`,
   the mesher traces decorationKindDistance() once, when the renderer
   starts, from a latitude and longitude grid of `KIND_GRID_COLUMNS`,
   48, by `KIND_GRID_ROWS`, 24. Its rays are cast in the kind's own
   space with its bounding box scaled to a cube, and point at the
   centre, so a tall candle and a flat disc are sampled as evenly as a
   cherry. The kinds the scatter draws take a second, coarse mesh of
   `SCATTER_GRID_COLUMNS`, 12, by `SCATTER_GRID_ROWS`, 8: at the kinds'
   grid a full scatter would be 920,000 triangles, drawn twice with the
   shadow map. The candle's wick is one more mesh of the kinds' grid,
   and the flame a unit sphere of it. None is meshed again.
3. **A slot's instance.** One instance a slot in use, up to
   `cake.decorationCount`. The vertex shader places it from
   `cake.decorationPlacements`, `decorationTurns`, `decorationKinds` and
   `decorationLooks`, as the inverse of the transform the field applies
   to its point, so a drop or a sink animates with no meshing. A
   candle's wick and flame are instances in the candle's frame; the
   flame is scaled and swayed by flameShapeOf() and coloured by
   flameRadianceAt(), unlit.
4. **A scatter cell's instance.** The WGSL scatterNearest() is split:
   a new function, scatterItemOf(), gives a cell's item, its centre,
   turn, scale, colour draw and shower progress, and scatterNearest()
   calls it for the cells it checks, so the march view is unchanged.
   The mesh view draws one instance a cell of the square of cells that
   covers the topping's flat, up to `SCATTER_MAX_INSTANCES`, 1024: the
   widest flat of the tour takes about 440 (checked 25 December 2026).
   A cell whose item the field would not draw gets scale 0.
5. **Shading.** An instance's pixel is shaded by shadeAt() with its
   material id, a slot's, a sprinkle's, a flake's or a wick's, and the
   albedo decorationAlbedoOf() gives; a sprinkle's colour draw comes
   from its vertex shader, not from a second hash of the point. A
   slot's pixel takes its normal from the gradient of
   decorationKindDistance() at its position in the kind's space, turned
   with the instance, since rays cast at a centre give a disc or a
   candle's top a domed normal; a scattered item keeps its vertices'
   normal. An instance reads the shadow map and is drawn into it, and
   does not add to `data-triangle-count`.
6. **The eaten cut clips.** A pixel of an instance that lies in the
   eaten wedge or the bite is discarded, by the same distance the field
   cuts with. A cut decoration shows a hollow edge, not a cut face.
7. **Showers cost no meshing.** The decorations' uniforms,
   `scatterShower` and `stackBoundTopMeters`, which rises with every
   decoration that drops, join `NON_SHAPE_UNIFORMS`. The mesher then
   takes the stack's top from the layers' and the topping's own
   heights, so the `top` rays still start above the cake and the
   `side` rows no longer stretch up to the candles.
8. **A translucent decoration is opaque**, by the brief's Decision 12.

## Steps

### Step 1: Check the names

Reads `app/src/webgpu/` as Plans 36 to 39 left it, and compares the
names this plan uses with the code: the decorations' functions and
uniforms, stackFieldOf(), cutDistanceOf(), the mesher's entry points,
`NON_SHAPE_UNIFORMS`, the shadow map's pipeline, and the uniforms that
give the stack's height without its decorations. Where a name differs,
the code's is used, and the
difference goes in the `implemented` Audit entry.

_(no observable behaviour)_

### Step 2: The field without decorations, and a cell's item

- Changes `app/src/webgpu/sdf/cake.js` (Decision 1) and
  `app/src/webgpu/sdf/decorations.js` (Decision 4).

It should leave the march view's picture unchanged (Agent QA 1).

**Agent QA**

1. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --url "http://localhost:2222/?renderer=webgpu&view=march#4" --eval "$UP" --settle 8000 --out $SCRATCH/40-4-march.png`, once before this step's change and once after, to `40-4-march-before.png` and `40-4-march.png`; open both.
   - **Expect:** `console: 0 errors, 0 warnings`, and every sprinkle
     and decoration in the same place and colour in both.

### Step 3: The instances

- Adds `app/src/webgpu/mesh/instances.js` (Decisions 2 to 6).
- Changes `app/src/webgpu/mesh/mesher.js`, `shader.js`, `pass.js` and
  `shadow-map.js`, `app/src/webgpu/uniforms.js` (Decision 7) and
  `app/src/webgpu/renderer.js`.

It should stand each decoration where the march view stands it, whole,
with its overhangs and sides (Agent QA 1, Manual QA 2).

It should give each candle a wick and a flame that glows and flickers,
and stands still under reduced motion (Agent QA 1, Manual QA 3).

It should scatter the sprinkles or flakes in the places and colours the
march view gives them (Agent QA 1, Manual QA 2).

It should drop and sink a decoration, and shower the scatter, as the
reveal slider adds and removes them (Manual QA 4).

It should mesh nothing during a shower or a drop (Agent QA 2).

It should cut the decorations and the scatter away with the eaten
slice (Agent QA 3, Manual QA 5).

It should cast each decoration's shadow on the topping, and shade a
decoration that stands in another's shadow (Agent QA 1, Manual QA 2).

It should compile and run with no error or warning, on pages `#1`,
`#2`, `#4` and `#custard-pie` (Agent QA 1 and 4).

**Agent QA**

1. **Do:** step 2's command with
   `--url "http://localhost:2222/?renderer=webgpu#4"` and
   `--out $SCRATCH/40-4-mesh.png`; open it beside
   `$SCRATCH/40-4-march.png`.
   - **Expect:** `console: 0 errors, 0 warnings`. Every decoration,
     candle, flame and sprinkle of the march view stands in the same
     place in the mesh view, in the same colour, with a shadow.
2. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --url "http://localhost:2222/?renderer=webgpu#4" --eval "new Promise((done) => { $UP; setTimeout(() => { const a = $COUNT; window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' })); setTimeout(() => done($COUNT - a), 2500); }, 9000); })"`
   - **Expect:** `eval: 0`, where the Down arrow's step from the top
     stop removes only decorations or scatter. If on this page it
     removes a layer or the topping, use a page and a stop whose step
     is the scatter's, and say which in the Audit entry.
3. **Do:** Agent QA 1's command with `--eval "$UP; $RIGHT"` and
   `--out $SCRATCH/40-4-eaten.png`; open it.
   - **Expect:** no decoration or sprinkle hangs in the air over the
     eaten slice.
4. **Do:** Agent QA 1's command for `#1`, `#2` and `#custard-pie`, one
   run at a time.
   - **Expect:** `console: 0 errors, 0 warnings` every time.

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
   - **Expect:** The same decorations and sprinkles, in the same places
     and colours, each casting a small shadow.
3. **Do:** In the mesh tab, zoom in on a candle.
   - **Expect:** A whole candle with a wick and a glowing, flickering
     flame.
4. **Do:** Press the Down arrow once, wait, then the Up arrow once.
   - **Expect:** The sprinkles or decorations sink away, then drop back
     in, smoothly.
5. **Do:** Press the Right arrow five times, slowly.
   - **Expect:** The decorations over each eaten slice go with it.
     Nothing hangs in the air.
6. **Do:** Turn on reduced motion in macOS's Accessibility settings,
   reload, and look at the flames; then turn it off again.
   - **Expect:** The flames and the cake stand still.
7. **Do:** Visit `http://localhost:2222/?renderer=webgpu#1` and
   `http://localhost:2222/?renderer=webgpu#custard-pie`, and let each
   show its whole cake.
   - **Expect:** Whole decorations, a clean console.
8. **Do:** In the dev tools' device toolbar choose a phone, and reload
   `http://localhost:2222/?renderer=webgpu#4`.
   - **Expect:** The decorated cake draws, fitted to the view.

**Looks wrong, but isn't**

- A decoration the slice cuts through is hollow at the cut.
- A see-through decoration, such as a jelly, is opaque.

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
