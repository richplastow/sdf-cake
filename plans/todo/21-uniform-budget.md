---
title: Uniform budget
description: Packs the fragment shader's per-slot uniform arrays and trims their slots to what recipes use, so it fits WebGL 2's guaranteed 224 vectors, and logs the count.
type: plan
---

## Context

- Delivers a fragment shader that fits WebGL 2's guaranteed 224 fragment
  uniform vectors (`MAX_FRAGMENT_UNIFORM_VECTORS`), with every cake looking
  as it does today, and a start-up console line that shows the count
  beside the device's limit, so no plan crosses it unseen.
- Why: a shader over a device's limit fails to link, and the page shows
  no cake. The M4's driver allows more, so every check so far has passed,
  but a phone that reports the minimum would fail today.
- Picked up from the uniform budget backlog item, raised 27 November
  2026 and recorded in [Plan 17](../done/17-wonky-cakes.md#context);
  [Plan 19](../done/19-plate-textures.md) and
  [Plan 20](../done/20-lighting.md) added to the count since.
- A count from the code (28 November 2026), not from a driver, with each
  array element one vector and a `mat3` three, as the
  [GLSL ES 3.00 packing rules](https://registry.khronos.org/OpenGL/specs/es/3.0/GLSL_ES_Specification_3.00.pdf#page=133)
  allot them: decorations 223, layers 122, topping, plate, bounds, camera
  and the rest 45, so about 390 before Three.js's light uniforms.
- Feeds [Plan 22](./22-frame-cost.md), which cuts the frame cost with the
  same look and relies on this plan's six layer slots.

## Decisions

1. **Six layer slots and sixteen decoration slots.** `LAYER_SLOTS` goes
   from 7 to 6 and `DECORATION_SLOTS` from 24 to 16 in
   `docs/src/cake/slots.js`. The most any recipe uses is 6 layers
   (`artemis-offering`) and 15 countable decorations (`5`), counted on 28
   November 2026 by running every recipe through resolveRecipe() and
   placeDecorations(). validateRecipe() already rejects a recipe over
   either limit, so no recipe changes and no cake looks different. The
   material ids stay as they are: the layers' 0 to 5 still sit below
   `MATERIAL_PLATE` 7.
2. **Three `vec4` arrays for the layers' twelve floats**, grouped by
   what reads them, with `layerColors`, `layerCrumbs`, `layerScorches`,
   `layerInclusionWeights` and `layerWonkies` unchanged. Eight vectors a
   slot instead of eighteen. `scorchSeed` is 0 in every material today,
   but it is a documented material field, so it keeps its lane rather
   than being removed.

   | Uniform | x | y | z | w |
   |---|---|---|---|---|
   | `layerShapes` | bottom (m) | height (m) | bottom radius (m) | top radius (m) |
   | `layerFinishes` | rounding (m) | roughness | translucency | hole fill |
   | `layerBakes` | crust | crust saturation | scorch seed | scorch clustering |

3. **Four vectors a decoration slot instead of nine.**
   - `decorationPlacements` (`vec4`): the centre's x, y and z in metres,
     then the scale. The y already less the embed, so
     `decorationEmbedsMeters` goes: writeDecorationUniforms() subtracts
     `item.embedMeters`, which stays fixed at the placed scale while
     `item.scale` animates, exactly as the shader subtracts it today.
   - `decorationTurns` (`vec4`): the rotation as a unit quaternion,
     replacing the `mat3` `decorationRotations`. Rotating by a quaternion
     takes two cross products and no trigonometry (see
     [Rotating vectors with quaternions](https://fgiesen.wordpress.com/2019/02/09/rotating-a-single-vector-using-a-quaternion/)),
     so the march pays no new `sin()` or `cos()`.
   - `decorationLooks` (`vec4`): the colour's r, g and b, then the
     roughness, replacing `decorationColors` and
     `decorationRoughnesses`.
   - `decorationKinds` (`vec2`): the kind id, then the flame, which today
     rides in `decorationOffsets.w`.
4. **A placed item's rotation is a quaternion.** rotationOf() in
   `docs/src/cake/place.js` returns the quaternion of the same
   `Ry × Rx × Rz`, as `[x, y, z, w]`, and every reader of
   `item.rotation` (cake-motion.js's copy and its rest value
   `[1, 0, 0, 0, 1, 0, 0, 0, 1]`) takes four numbers. The shader today
   reads `toPoint * decorationRotations[i]`, the inverse rotation, so it
   rotates by the quaternion's conjugate. A placed item, as the motion
   loop holds it (other fields unchanged):

   ```json
   {
     "kindId": 5,
     "xMeters": 0.042,
     "zMeters": -0.018,
     "embedMeters": 0.0021,
     "scale": 1,
     "flame": 1,
     "roughness": 0.5,
     "color": "#f2e6c9",
     "rotation": [0.0123, 0.7071, -0.0087, 0.7069]
   }
   ```

5. **The count, logged once at start-up.** A new pure module,
   `docs/src/raymarch/uniform-budget.js`, exports
   uniformVectorsOf(), which sums a list of `{ size, type }` as the
   packing rules allot them: a `mat2`, `mat3` or `mat4` element 2, 3 or
   4 vectors, a sampler none, anything else 1. `docs/src/main.js` calls
   `renderer.compile(scene, camera)` before the animation loop starts,
   reads the one program in `renderer.info.programs`, lists its active
   uniforms with `gl.getActiveUniform()`, and logs with `console.info()`
   `Fragment uniforms: <n> of <limit> vectors`, the limit being
   `renderer.capabilities.maxFragmentUniforms`; over the limit, it logs
   with `console.warn()` instead. Both checked against the r187 source on
   28 November 2026: `maxFragmentUniforms` at
   [WebGLCapabilities.js:145](https://github.com/mrdoob/three.js/blob/r187/src/renderers/webgl/WebGLCapabilities.js#L145),
   `program` on a WebGLProgram at
   [WebGLProgram.js:986](https://github.com/mrdoob/three.js/blob/r187/src/renderers/webgl/WebGLProgram.js#L986),
   `compile()` at
   [WebGLRenderer.js:1400](https://github.com/mrdoob/three.js/blob/r187/src/renderers/WebGLRenderer.js#L1400).
   The count covers both shaders' active uniforms and counts each lone
   scalar as a whole vector, so it errs high, never low. The GL type
   numbers are the WebGL 2 spec's, cited beside the table.
6. **No look change, so no performance step gates this plan.** Packing
   moves the same values into fewer, wider uniforms; the quaternion
   rotation costs a few multiplies where the `mat3` cost nine. Manual QA
   still records frame time, as a baseline for Plan 22.

## Steps

### Step 1: The uniform count at start-up

- Adds `docs/src/raymarch/uniform-budget.js`; changes `docs/src/main.js`
  (Decision 5). Run first, so the console shows the count before packing.
- It should sum the vectors of a list of active uniforms by the packing
  rules (Agent QA 1).
- It should log the count and the device's limit once on load, with
  `console.info()` under the limit and `console.warn()` over it (Manual
  QA 1).

**Agent QA**

1. Do: `node --input-type=module -e 'import { uniformVectorsOf } from "./docs/src/raymarch/uniform-budget.js"; console.log(uniformVectorsOf([{ size: 24, type: 0x8b5b }, { size: 7, type: 0x1406 }, { size: 1, type: 0x8b5e }, { size: 2, type: 0x8b5c }]));'`
   Expect: `87`
2. Do: `grep -c "maxFragmentUniforms" docs/src/main.js`
   Expect: `1`

### Step 2: Six layer slots and sixteen decoration slots

- Changes `docs/src/cake/slots.js` (Decision 1). Checks every literal
  that assumed 7 layers or 24 decorations, such as comments naming
  "slots 0 to 6", in `docs/src/sdf/` and `docs/src/cake/`.
- It should keep every recipe valid (Agent QA 1).
- It should leave every cake looking as it does on the live site
  (Manual QA 2 and 3).

**Agent QA**

1. Do: `node --input-type=module -e 'import { RECIPES } from "./docs/src/cake/recipes.js"; import { validateRecipe } from "./docs/src/cake/resolve.js"; console.log(RECIPES.flatMap((r) => validateRecipe(r)).length, RECIPES.length);'`
   Expect: `0 12` (validateRecipe() returns a list of problems, empty
   for every recipe before this step)
2. Do: `grep -rn "LAYER_SLOTS = \|DECORATION_SLOTS = " docs/src/cake/slots.js`
   Expect: `LAYER_SLOTS = 6` and `DECORATION_SLOTS = 16`

### Step 3: The layers' packed uniforms

- Changes `docs/src/sdf/layers.js` (declarations and reads),
  `docs/src/sdf/cake.js` (createCakeUniforms() and writeCakeUniforms(),
  and the reads in its field) and any other GLSL reader of the twelve
  arrays (Decision 2).
- It should declare `layerShapes`, `layerFinishes` and `layerBakes` and
  none of the twelve float arrays they replace (Agent QA 1).
- It should leave every layer, cut face, crust, scorch and wonky top as
  it was (Manual QA 2 and 4).

**Agent QA**

1. Do: `grep -rnE "layer(BottomRadii|Bottoms|CrustSaturations|Crusts|ScorchClusterings|ScorchSeeds|Heights|HoleFills|Roughnesses|Roundings|TopRadii|Translucencies)(Meters)?\b" docs/src`
   Expect: nothing
2. Do: `grep -c "uniform vec4 layer" docs/src/sdf/layers.js`
   Expect: `7` (shapes, finishes, bakes, crumbs, scorches, inclusion
   weights, wonkies)

### Step 4: The decorations' packed uniforms and quaternion turns

- Changes `docs/src/cake/place.js` (rotationOf()),
  `docs/src/motion/cake-motion.js` (the item's `rotation`),
  `docs/src/sdf/decorations.js` and `docs/src/sdf/cake.js`
  (Decisions 3 and 4). Before changing rotationOf(), save every placed
  item's nine-number rotation, for every recipe, to a file in the
  session scratchpad, for Agent QA 1.
- It should give each placed item the quaternion of the rotation it had
  (Agent QA 1).
- It should declare `decorationPlacements`, `decorationTurns`,
  `decorationLooks` and `decorationKinds`, and none of the arrays they
  replace (Agent QA 2).
- It should leave every decoration, candle flame, sprinkle and
  decoration drop as it was (Manual QA 2, 5 and 6).
- It should bring the logged count under 224 (Manual QA 1).

**Agent QA**

1. Do: a node script in the scratchpad that places every recipe again,
   rebuilds a column-major `mat3` from each item's quaternion, and prints
   the largest difference from the saved matrices.
   Expect: a number below `1e-6`
2. Do: `grep -rnE "decoration(Colors|EmbedsMeters|Offsets|Roughnesses|Rotations|Scales)\b" docs/src`
   Expect: nothing
3. Do: `grep -c "uniform .* decoration" docs/src/sdf/decorations.js`
   Expect: `5` (the four arrays and `decorationCount`)

## Done when

Every Agent QA block passes, the agent checks in CLAUDE.md pass, and the
console logs `Fragment uniforms: <n> of <limit> vectors` with `n` under
224, while all twelve cakes look as they do on the live site.

## Manual QA

Preconditions: from the repo root run `npx serve docs -p 2222`, open
`http://localhost:2222/#artemis-offering` in Chrome on the M4 MacBook
with the dev tools console open, and hard-reload. Keep the live site,
`https://richplastow.com/sdf-cake/`, open at the same hash in a second
window of the same size, to compare. Every step also expects no error,
warning or shader log in the console.

1. **Do:** Read the console after the reload.
   - **Expect:** One line, `Fragment uniforms: <n> of <limit> vectors`,
     with `n` under 224; note `n` and the limit in the Audit entry.
   - **Why:** Proves the packing landed and the count works.
2. **Do:** Visit each of the twelve cakes in turn in both windows,
   pressing Right through every beat of each, and compare.
   - **Expect:** The same cake, layers, toppings, decorations and plate in
     both windows at every beat.
3. **Do:** On `#artemis-offering`, look at the bottom and top layers
   closely.
   - **Expect:** All six layers present, the same colours and heights as
     the live site.
   - **Why:** The sixth layer is the last slot now.
4. **Do:** On `#4`, step to the cut, then zoom in on the cut face and
   the scorched top.
   - **Expect:** The crumb, crust and scorch as on the live site.
5. **Do:** On `#5`, step until every orange slice and almond has landed,
   then orbit round the cake.
   - **Expect:** Fifteen decorations, each at the same place, tilt and
     turn as on the live site; none missing.
   - **Why:** The sixteenth slot is the last; a wrong quaternion turns or
     mirrors an item.
6. **Do:** On `#artemis-offering`, watch the candles land and flicker.
   - **Expect:** Nine upright candles, flames flickering as on the live
     site.
7. **Do:** On `#bolo-formigueiro`, step until the sprinkles fall.
   - **Expect:** The sprinkles fall and settle as on the live site.
8. **Do:** Set `MAX_PIXEL_RATIO` in `docs/src/main.js` to `2`,
   hard-reload both windows at `#artemis-offering`, step until every
   candle is animating, and run
   [Plan 03's frame-time snippet](../done/03-frame-budget.md#manual-qa) in
   both. Restore the value to `1`.
   - **Expect:** Within about 10 % of the live site's figure; note both
     in the Audit entry, as Plan 22's baseline.
9. **Do:** Resize the window to a phone width in device mode
   (iPhone 12 Pro) and reload.
   - **Expect:** The cake fills the view as before; the console line as
     in step 1.

## Audit

- **2026-11-27** — **raised**: as a backlog item, from Plan 17's review,
  which counted about 384 vectors against WebGL 2's guaranteed 224.
- **2026-11-28T17:14:28Z** — **drafted**: picked up from the backlog as
  Plan 21; packs the layer and decoration arrays (8 and 4 vectors a slot),
  trims the slots to 6 and 16, rotates decorations by quaternion, and
  logs the count at start-up; the Lead Developer kept Artemis's six
  layers and chose sixteen decoration slots over nine.
