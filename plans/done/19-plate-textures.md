---
title: Plate textures
description: Makes the earthenware, stone and ancient metal plates read as their materials, with pits and speckles, scratches, dents and patina, in the shading and the stone-like plates' field.
type: plan
---

## Context

- Delivers three plate textures: the pancake's stone with mottled colour,
  pits, speckles and an uneven slab; the Bánh Bò's earthenware, the same
  stone path in brown and beige; and the honey cake's copper and the
  Artemis offering's gold as ancient metal, dented, scratched and worn
  to a patina.
- Today each plate is one colour and one roughness from the palette
  (`docs/src/cake/materials.js`) over the exact profile of
  [Plan 02](./02-plate-and-layers.md) in `docs/src/sdf/plate.js`.
- Builds on [Plan 08](./08-crumb.md), whose holes, inclusions and
  irregularity the stone reuses, and on [Plan 14](./14-better-sponge.md),
  whose jittered octave keeps the stone's pits off a lattice; feeds
  [Plan 20](../todo/20-lighting.md), whose sheen reads over the wear.
- The noise is Plan 08's valueNoise(), after iq's
  [value noise](https://iquilezles.org/articles/morenoise/); the bumps
  bend the normal as Blinn's
  [Simulation of Wrinkled Surfaces](https://dl.acm.org/doi/10.1145/965139.507101)
  does, by a height function's finite differences.
- The fragment shader already declares about 385 uniform vectors in the
  repo's chunks, counting one per array element and a `mat3` as three,
  and about 405 with Three.js's own, past WebGL 2's guaranteed
  `MAX_FRAGMENT_UNIFORM_VECTORS` of 224, which the M4's driver exceeds;
  this plan adds 4. The
  [uniform budget backlog item](../todo/backlog/20261127-uniform-budget.md) holds
  the fix.

## Decisions

1. **A texture per plate material.** The palette gains `texture`:
   `"stone"` on `stone`, `"earthenware"` on a new `earthenware` material,
   `"wornMetal"` on `brushedCopper` and `brushedGold`; absent means plain.
   A `plateTexture` vec4 uniform, the scalar of that name widened with no
   new vector, carries the id in x, 0 plain, 1 stone, 2 earthenware, 3 worn
   metal, and the worn metal's `patinaCoverage` and `patinaSoftness` in y
   and z, and its `wear`, 0 to 1, in w; all copied at retarget, never sprung, and only where
   the target plate has a rim, as a vanishing layer keeps its own weights.
   The ids come from one table in `docs/src/cake/resolve.js`, templated
   into the GLSL, so the two never drift. The patterns are anchored to the
   plate's own space, so the two metal plates share theirs.
2. **Shading only, but for the stone-like plates' pits.** The metal's
   wear and sponge, and the stone's and the earthenware's colour, change the albedo, the roughness and the normal at
   the hit: a plateBumpNormal() reads a texture's height function three
   times more at the hit, by forward differences of
   `PLATE_BUMP_EPSILON_METERS` 0.0001, and tilts the normal by its
   gradient, so the march costs the same and the silhouette stays the
   exact profile. shadeAt() applies it to a plate hit's normal, so a plate
   seen through a translucent layer is bumped too. The stone's and the
   earthenware's pits and unevenness are in the field, as a layer's holes
   and irregularity are, so they show on the slab's edge and in its
   normal.
3. **Earthenware**, replacing the wood, which is removed: its grain and
   ring functions, `WOOD_*` constants, texture id and `wood` palette
   entry, as no recipe but the Bánh Bò's named it. The Bánh Bò's plate
   takes the stone's path in `docs/src/sdf/plate.js`, mottle, pits in the
   field, grit speckles and irregularity, so the stone and the earthenware
   share one code path, `isPlateStoneLike()`, and differ only in the
   mottle's colours. The route to a second colour is the plate's
   `accentColor`: the uniform that carried the metals' patina colour,
   renamed `plateAccentColor` since it now serves two textures, resolved
   as `accentColor` (`#000000` if none), copied at retarget, never sprung.
   The pancake's stone keeps its luminance mottle and its output. The
   `earthenware` material is colour `#9d8372`, the wood's, roughness 0.9,
   the stone's hole strength and cell, `accentColor` `#d4c2a0`, a beige.
   Its albedo is `mix(color, accentColor, smoothstep(EARTHENWARE_MOTTLE_LOW
   0.5, EARTHENWARE_MOTTLE_HIGH 0.85, blend))`, the blend being
   valueNoise() at `EARTHENWARE_MOTTLE_CELL_METERS` 0.075 (five times the
   stone's cell) mixed by `EARTHENWARE_MOTTLE_DETAIL_WEIGHT` 0.35 with
   valueNoise() on swizzled axes at
   `EARTHENWARE_MOTTLE_DETAIL_CELL_METERS` 0.031, so the mottle is broad,
   soft and off any visible lattice (the Lead Developer’s ruling of 28
   November, round 2’s QA), and, as the blend sits mostly midway, only its
   upper part reaches the beige, so the brown covers most of the plate and
   the beige shows in patches (round 3’s QA). A grit speckle on it takes
   a warm grey, `EARTHENWARE_SPECKLE_COLOR` `#8c8379` in
   `docs/src/sdf/plate.js`, a constant, not a palette field, which would
   need a uniform; the pancake’s stone keeps the grit’s own colour. The Bánh Bò's plate names the earthenware
   with `irregularityMeters` 0.0005 and `inclusions: { grit: 260 }`, which
   with its volume gives the pancake's inclusion cell of about 13.5 mm.
4. **Stone and earthenware.** The recipe's plate gains a layer's `irregularityMeters`
   and `inclusions`, and the material's `holeStrength` and
   `holeCellMeters` count: for the pancake's plate, 0.0005 m, 0.25 and
   0.003 m, with `inclusions: { grit: 400 }`, and the Bánh Bò's the same with grit
   260; a plate that names none
   resolves to no crumb. A fourth inclusion kind, `grit`, `#7d6c5e` (greyish brown),
   roughness 0.7, semi-axes 2, 1 and 1.5 mm, joins `INCLUSION_KINDS`,
   and inclusionAt() takes four weights: a layer's stay three, the shader
   padding a fourth 0, and the kind drawn for a layer is as before. The
   plate's `inclusionCellMeters` is the cube root of its volume over its
   count, the volume taken as a cylinder of its rim radius and thickness.
   The plate's field cuts the holes, unskinned, within `CRUMB_CLIP_METERS`
   of the profile, and displaces it by its irregularity, as a layer's
   does; as a layer's does, a shadow ray reads it without its holes.
   plateBoundDistance() subtracts the amplitude, writeCakeBounds() grows
   the plate's cylinder by it, and the march takes `IRREGULARITY_STEP_FACTOR`
   while the plate's amplitude is above 0, as for a layer's. A
   `plateCrumb` vec4, as `layerCrumbs` packs a slot's, and a
   `plateInclusionWeights` vec4 carry them. The hole cell, inclusion cell
   and irregularity spring on the length spring, as a layer's do, but the
   hole strength springs on the colour spring, as a layer's does, and the
   weights are copied, never sprung. The albedo is mottled by valueNoise()
   at `STONE_MOTTLE_CELL_METERS` 0.015 by `STONE_MOTTLE` 0.12 of its
   luminance, and takes the grit's colour and roughness where
   inclusionAt() finds a speckle at the surface, with no inset, where a
   layer's inclusions show only on a cut face. The two worn metals take a
   faint sponge in the shading only (round 5’s QA: the field holes cost
   frame time, and their smooth blend left the same dimples at any
   strength above 0): plateField() skips the holes on worn metal, and
   plateHeightAt() subtracts pits where valueNoise() at `holeCellMeters`
   0.001 (`METAL_HOLE_CELL_METERS`) passes `SPONGE_PIT_NOISE_LOW` 0.6,
   `SPONGE_DEPTH_METERS` 0.002 deep times `holeStrength`, 0.05 on the
   copper (`COPPER_HOLE_STRENGTH`) and 0.03 on the gold
   (`GOLD_HOLE_STRENGTH`), both tuned by the Lead Developer by eye, so the silhouette stays smooth and the march
   pays nothing. The resolved plate's new
   fields, for the pancake's plate; a plate with no texture or patina has
   `texture` 0, `accentColor` `#000000` and `patinaCoverage`,
   `patinaSoftness` and `wear` 0:

   ```json
   {
     "holeStrength": 0.25,
     "holeCellMeters": 0.003,
     "inclusionCellMeters": 0.0135,
     "inclusionWeights": [0, 0, 0, 1],
     "irregularityMeters": 0.0005,
     "accentColor": "#000000",
     "patinaCoverage": 0,
     "patinaSoftness": 0,
     "wear": 0,
     "texture": 1
   }
   ```

5. **Worn metal**, first guesses. The patina is where valueNoise() at
   `PATINA_CELL_METERS` 0.02 passes `1 − coverage`, over `softness` either
   way, mixing the albedo to the material's `accentColor`, `#3f7a6a` on the
   copper and `#8a7a4e` on the gold, and raising the roughness by
   `PATINA_ROUGHNESS` 0.2. Coverage and softness are per material, in the
   palette as `patinaCoverage` and `patinaSoftness`, packed into
   `plateTexture`: the copper wears a hint, 0.17 and 0.06, about 3 % of the
   plate; the gold 0.25 and 0.15, about half its former 22 % and with a
   blurrier edge, as the Lead Developer ruled (a simulation of the noise
   gave the 22 %, 3 % and 11 %). Round 3’s QA asked the copper for a lot of
   very wispy, indistinct patina over the whole plate beside those patches:
   a second, finer noise, valueNoise() of cells of
   `PATINA_WISP_CELL_METERS` 0.025 on axes stretched by
   `PATINA_WISP_STRETCH` 0.3, 1 and 1.7, so its cells run long, ramped from
   `PATINA_WISP_LOW` 0.35 to `PATINA_WISP_HIGH` 0.75 and mixed in at up to
   `PATINA_WISP_STRENGTH` 0.35 times the plate’s wear; patinaAt() takes the
   greater of the patches and the wisps. **Wear**, a palette field of the
   worn metals, 0 to 1, packed in `plateTexture`’s w, is `GOLD_WEAR` 0 and
   `COPPER_WEAR` 1: the gold’s patina and dents stay as the Lead Developer
   accepted them, so the wisps and the copper’s extra marks scale with
   wear. The scratches and dents are read in
   surface coordinates, `plateSurfaceAt()`: the plate's profile unrolled
   flat, a point's distance along the profile (floor, sweep, lip) taken
   along its direction round the Y axis, so on the floor it is the point's
   own x and z, and up the rim it goes on outwards instead of straight up,
   with no seam and no vertical streaks; the rim's inner and outer
   surfaces share it. This was chosen over a blend of projections by the
   normal, which needs three reads of each pattern and the normal in
   plateHeightAt(), and over polar coordinates, which seam and pinch at the
   axis. Each pattern reads a 3 by 3 neighbourhood of jittered cells, and
   gathers in clumps: a noise lifts a cell’s chance from sparse to clumped
   as it rises between a low and a high value, and a mark fades in over
   `CLUMP_FADE` 0.25 of the chance, so none cuts off mid-way. Scratches
   (round 3’s QA) are fewer, tighter clumps of more strokes: clump noise
   of `SCRATCH_CLUMP_CELL_METERS` 0.07 (copper
   `SCRATCH_CLUMP_CELL_WORN_METERS` 0.03, the dish being 0.048 m across its
   rim), between `SCRATCH_CLUMP_NOISE_LOW` 0.6 (worn 0.4) and
   `SCRATCH_CLUMP_NOISE_HIGH` 0.7, sparse chance `SCRATCH_CHANCE_SPARSE`
   0.03 (worn 0.1), clumped `SCRATCH_CHANCE_CLUMPED` 1, which with the
   gold’s clump cell gives about two or three clumps over its plate. Each
   clump is one uneven, twisting swipe: a smooth noise of the clump’s cell,
   offset by `SCRATCH_SWIPE_OFFSET_METERS` 1.7, gives every stroke near a
   point a shared direction, `SCRATCH_FLOW_RADIANS` 0.6 plus or minus
   `SCRATCH_SWIPE_RADIANS` 1.2, and a shared bend, plus or minus
   `SCRATCH_BEND_SWIPE` 0.3 of the half-length; each stroke departs from
   them by up to `SCRATCH_STROKE_SPREAD_RADIANS` 0.12 and
   `SCRATCH_BEND_STROKE` 0.1, so strokes are related, not identical, and
   its offset, half-length and taper are its own. A stroke is from a cell
   of `SCRATCH_CELL_METERS` 0.0165, its middle jittered by up to 0.3 of a
   cell either way, of half-length 6 to 17 mm, bent by a parabola, with a
   half-width of `SCRATCH_HALF_WIDTH_METERS` 0.0004 and a depth of
   `SCRATCH_DEPTH_METERS` 0.00005 at its middle, both tapering to nothing
   at its ends, raising the roughness to `SCRATCH_ROUGHNESS` 0.7 along
   it; overlapping strokes take the greater. The cell, half-length and
   bend keep a stroke within the 3 by 3 cells’ reach (about 1.1 half-lengths
   from its middle against 1.2 cells). A stroke has `SCRATCH_WEDGE_CHANCE`
   0.12 of being a wedge, a stroke 2.5 times wider (`SCRATCH_WEDGE_WIDEN`)
   at its start, tapering linearly to a point at its end. A dent is a dome
   from a cell of `DENT_CELL_METERS` 0.02 (copper
   `DENT_CELL_WORN_METERS` 0.014), its middle jittered by up to 0.35 of a
   cell either way, of radius 3 to 9 mm and depth 0.3 to 1 of
   `DENT_DEPTH_METERS` 0.0004, falling off as a squared parabola of its
   distance over its radius, which a two-lobed and a three-lobed cosine of
   its angle, of hashed phases and `DENT_WARP_TWO_LOBES` 0.25 and
   `DENT_WARP_THREE_LOBES` 0.15 of the radius, warp into a potato; dents
   overlap by adding. Their clumps are of `DENT_CLUMP_CELL_METERS` 0.06
   (worn 0.03), between noise 0.4 and 0.65, the chance from sparse 0.08
   (`DENT_CHANCE_SPARSE`, worn 0.14) to clumped 0.85
   (`DENT_CHANCE_CLUMPED`, worn 1). Each is a bump read by
   plateBumpNormal(). Every “worn” value is mixed in by the plate’s wear,
   so the gold keeps its dents as accepted and the copper has more, in
   smaller clumps.
6. **Performance** is measured once, by
   [Plan 03's frame-time snippet](./03-frame-budget.md#manual-qa)
   on `#pancake`, whose plate's holes are in the field, at a device
   pixel ratio of 2 against the live site; the metal's wear
   adds hit-only work: about nine cell hashes a mark pattern, a noise read
   and three segment projections, five times a hit, and the scratches’
   swipe one more noise read; the metals’ sponge adds march work, for the
   metal plates only, within `CRUMB_CLIP_METERS` 0.01 of the plate’s
   profile: two octaves of eight hole spheres a step there.

## Steps

### Step 1: Earthenware

- `docs/src/cake/materials.js`: the `earthenware` material, with
  `texture`; `wood` removed. `docs/src/cake/recipes.js`: the Bánh Bò's
  plate names it, with `irregularityMeters` and `inclusions`.
- `docs/src/sdf/plate.js`: the stone path shared by the earthenware, its
  mottle mixing to `plateAccentColor`; the wood's functions and constants
  removed, by Decision 3.
- `docs/src/sdf/cake.js`: the `plateTexture` vec4 and `plateAccentColor`
  uniforms; cakeAlbedoOf() and cakeRoughnessOf() read the texture for a
  plate hit.
- `docs/src/raymarch/fragment.js`: plateBumpNormal(), applied inside
  shadeAt() to a plate hit's normal, so the beneath hit of
  throughTranslucent() is bumped too; the shadow march keeps the
  geometric normal.
- `docs/src/cake/resolve.js`: the one table of texture ids, the plate's
  `texture` and `accentColor` resolved, and 0 for a cake with no plate;
  `docs/src/motion/cake-motion.js`: copied at retarget, where the target
  plate has a rim, and into `values.plate` at creation.
- It should show a brown earthenware plate under the Bánh Bò, with beige
  patches, mottled, pitted, speckled with warm grey and faintly uneven,
  like the pancake's stone in brown, with no wood grain left (Manual
  QA 1).
- It should leave the china and paper plates plain (Manual QA 5).

**Agent QA**

- Do: `node --input-type=module -e 'import { RECIPES } from "./docs/src/cake/recipes.js"; import { resolveRecipe } from "./docs/src/cake/resolve.js"; console.log(RECIPES.map((r) => resolveRecipe(r).plate.texture).join(","));'`
- Expect: `0,0,0,0,0,0,0,0,0,0,2,0` after this step alone, and
  `0,0,0,0,0,1,3,3,0,0,2,0` once Steps 2 and 3 are in.
- Do: `grep -rniE "wood|WOOD_" docs/src`
- Expect: no output.

### Step 2: Stone

- `docs/src/sdf/crumb.js`: the `grit` kind; inclusionAt() takes four
  weights.
- `docs/src/cake/recipes.js`: the pancake's plate's `irregularityMeters`
  and `inclusions`; `docs/src/cake/materials.js`: `stone`'s holes and
  `texture`, and `earthenware`'s.
- `docs/src/cake/resolve.js`: the plate's crumb resolved as Decision 4
  sets out, with four weights, and validated, its irregularity within 0
  and `MAX_IRREGULARITY_METERS` as a layer's is; writeCakeBounds() grows
  the plate's cylinder by it; `docs/src/motion/cake-motion.js`: its hole
  cell, inclusion cell and irregularity on the length spring, its hole
  strength on the colour spring, its weights copied into a fresh array in
  `values.plate`, not the resolved plate's, and at retarget.
- `docs/src/sdf/plate.js`: plateField() takes the point and whether the
  ray is a shadow ray, cuts the holes, unless it is, and displaces the
  profile; plateBoundDistance() subtracts the amplitude; the mottle and
  speckles in the plate's albedo and roughness.
- `docs/src/sdf/cake.js`: the `plateCrumb` and `plateInclusionWeights`
  uniforms, and cakeFieldOf()'s two plateField() calls.
- `docs/src/raymarch/fragment.js`: march() takes `IRREGULARITY_STEP_FACTOR`
  for the plate's amplitude too. No read away from the march takes the
  plate's field: occlusionAt() reads a layer alone, so it is left as is.
- It should show a mottled grey slab, pitted, speckled and faintly
  uneven at its edge, under the pancake, at a desktop and a phone-sized viewport
  (Manual QA 2, 9).
- It should keep every layer's inclusions as they were (Manual QA 6).
- It should cost within about 25 % of the live site's frame time on
  `#pancake` (Manual QA 7).
- It should grow with the slab, its texture arriving with it and
  flickering nowhere (Manual QA 8).

**Agent QA**

- Do: `node --input-type=module -e 'import { RECIPES } from "./docs/src/cake/recipes.js"; import { resolveRecipe } from "./docs/src/cake/resolve.js"; const p = resolveRecipe(RECIPES.find((r) => r.id === "pancake")).plate; console.log(p.holeStrength, p.holeCellMeters, p.inclusionWeights.join(","), p.irregularityMeters, p.inclusionCellMeters > 0);'`
- Expect: `0.25 0.003 0,0,0,1 0.0005 true`.
- Do: `awk '/^    name: "/ { n++; print n, $2 }' docs/src/sdf/crumb.js`
- Expect: four lines, `1 "chocolateChip",`, `2 "nut",`, `3 "raisin",` and
  `4 "grit",`. Node cannot import crumb.js, which imports `three`.

### Step 3: Worn metal

- `docs/src/cake/materials.js`: `texture`, `accentColor`, `patinaCoverage`,
  `patinaSoftness`, `wear`, `holeStrength` and `holeCellMeters` on
  `brushedCopper` and `brushedGold`.
- `docs/src/sdf/plate.js`: plateSurfaceAt(), scratchAt(), dentAt(),
  patinaAt() and the albedo, roughness and height, by Decision 5;
  `docs/src/sdf/cake.js`: the `plateAccentColor` uniform, and
  `plateTexture`'s y, z and w; `docs/src/cake/resolve.js`: the plate's
  `accentColor`, `patinaCoverage`, `patinaSoftness` and `wear`;
  `docs/src/motion/cake-motion.js`: copied at retarget, the colour as
  channels, with the texture id.
- It should show scratches, dents and patina on the copper dish and the
  gold plate: scratches in a few tight clumps, each of related strokes that
  share a general direction and bend, as one twisting swipe made them,
  overlapping, deeper and wider in the middle, tapering to their ends, with
  a few wedge-shaped razor marks; dents that clump, vary in radius and
  depth, sit off any grid, and are irregular, not round, more of them, and
  closer, on the copper (Manual QA 3, 4).
- It should show a faint porosity over both metals, from a subtle sponge in
  the shading, the silhouette smooth (Manual QA 3, 4).
- It should continue them over the rim's inner and outer surfaces with no
  vertical streaks (Manual QA 3, 4).
- It should show a few strong patches of verdigris on the copper, with
  very faint, wispy, indistinct patina over the rest of the dish, and on
  the gold about half its former patina, with a softer edge and no wisps
  (Manual QA 3, 4).

**Agent QA**

- Do: `for f in docs/src/sdf/plate.js docs/src/sdf/crumb.js docs/src/sdf/cake.js docs/src/raymarch/fragment.js docs/src/cake/resolve.js docs/src/cake/materials.js docs/src/cake/recipes.js docs/src/motion/cake-motion.js; do node --check "$f"; done`
- Expect: no output.
- Do: Step 1's id line again, then
  `node --input-type=module -e 'import { RECIPES } from "./docs/src/cake/recipes.js"; import { resolveRecipe } from "./docs/src/cake/resolve.js"; const plates = RECIPES.map((r) => resolveRecipe(r).plate); console.log(plates.map((p) => p.accentColor).join(",")); console.log(plates.map((p) => p.patinaCoverage + "/" + p.patinaSoftness).join(","));'`
- Expect: `0,0,0,0,0,1,3,3,0,0,2,0`, then
  `#000000,#000000,#000000,#000000,#000000,#000000,#3f7a6a,#8a7a4e,#000000,#000000,#d4c2a0,#000000`,
  then `0/0,0/0,0/0,0/0,0/0,0/0,0.17/0.06,0.25/0.15,0/0,0/0,0/0,0/0`.
- Do: the same script, printing `p.wear + "/" + p.holeStrength` for each
  plate.
- Expect: `0/0,0/0,0/0,0/0,0/0,0/0.25,1/0.05,0/0.03,0/0,0/0,0/0.25,0/0`.
- Do: the CLAUDE.md [agent checks](../../CLAUDE.md#agent-checks) 2 to 4.
- Expect: as each states.

## Done when

Every Agent QA block passes, the CLAUDE.md agent checks pass, and the
earthenware, stone, copper and gold plates read as their materials.

## Manual QA

Preconditions: from the repo root run `npx serve docs -p 2222`, open
`http://localhost:2222/#banh-bo` in Chrome on the M4 MacBook with the
dev tools console open, and hard-reload. Keep the live site,
`https://richplastow.com/sdf-cake/`, in a second window of the same size.
Every step also expects no error, warning or shader log in the console.

1. **Do:** Look at the plate, then zoom in on its rim.
   - **Expect:** A brown earthenware plate, mostly brown, with soft
     patches of beige, small pits and warm grey grit speckles (not the
     pancake's pale ones), its edge faintly uneven, like the pancake's stone
     in brown; no wood grain or rings.
2. **Do:** Reload at `#pancake`, press Up until the pancake shows, and
   look at the slab from above and at its edge, zooming in, as the pits
   are under a millimetre across and the grit sparse.
   - **Expect:** A mottled grey stone with small pits and pale speckles,
     its top flat, its edge faintly uneven and pitted; the pancake sits
     on it with no gap.
3. **Do:** Reload at `#pepionkh-honey-cake` and zoom in on the copper
   dish's floor and lip.
   - **Expect:** A few strong patches of green patina, with very faint,
     wispy, indistinct green over the whole dish; more scratches and more
     dents than before, in tight clumps, the scratches of each clump
     bending the same general way, as one twisting swipe made them, related
     but not identical, overlapping sometimes, deeper and wider in the
     middle, tapering to their ends, with a few wedge-shaped razor marks;
     dents that vary in radius and depth, are irregular rather than round
     and sit off any grid; a faint porosity of tiny pits; on the lip,
     inside and out, the marks carry on naturally, with no straight
     vertical streaks; the metal still shines between them.
4. **Do:** Reload at `#artemis-offering` and look at the gold plate's
   floor, sweep and rim.
   - **Expect:** As step 3, but with a dull brownish patina, about half as
     much as before, softer edged, and no wisps; the scratches in two or
     three clumps over the plate, each clump of more strokes bending the
     same general way; the dents as in round 2, with no visible grid; the
     same faint porosity.
5. **Do:** Reload at `#1` and `#custard-pie` in turn.
   - **Expect:** The china and paper plates as on the live site.
6. **Do:** Reload at `#5`, press Up until it is whole and Right once,
   which widens the slice, as `biteDontSlice` is off on every recipe.
   - **Expect:** Raisins and nuts on the cut face as on the live site.
7. **Do:** On `#pancake`, set `MAX_PIXEL_RATIO` in `docs/src/main.js` to
   `2`, hard-reload, double-click to reset the view, and run Plan 03's
   snippet in both windows; restore the value to `1`.
   - **Expect:** Within about 25 % of the live site's figure; note both
     in the Audit entry. Then repeat on `#artemis-offering`, with every
     candle animating, against the 37 ms a frame that round 1's code
     gave there, and note the figure again, as the metals’ sponge and the
     scratches’ swipe add work.
8. **Do:** On `#pancake`, press Left from the first step to walk back to
   `#fun-facts`, then click "Tell me more!" to return.
   - **Expect:** The stone's texture arrives with the slab; no pattern
     flickers as it grows.
9. **Do:** Repeat step 2 at a phone-sized viewport in the dev tools'
   device mode, in the light colour scheme.
   - **Expect:** As step 2.

## Refinements after manual QA

The plan as first drafted and built (one review, one implementation, one
quality check, all unattended) passed its Agent QA, but five rounds of the
Lead Developer’s manual QA in the browser, on 27 and 28 November 2026,
reshaped its looks. The Decisions above already hold the result; this
section records what changed and why, so a later plan or agent does not
undo a ruling by mistake. Every number below is tuned by eye, not derived:
change it in the browser, not on paper.

1. **Wood became earthenware.** The Bánh Bò’s wood (grain rings and
   ridges, Decision 3 as first drafted) “looked pretty bad”, though its
   colour was right. It was replaced by an `earthenware` palette material
   on the stone’s shared path, `isPlateStoneLike()`: the wood’s brown
   `#9d8372` mottled towards a beige accent `#d4c2a0`, with the stone’s
   pits, unevenness and grit. The wood’s code, constants, texture id and
   palette entry were removed whole. Texture ids were renumbered: plain 0,
   stone 1, earthenware 2, worn metal 3.
2. **The earthenware’s mottle is broad, soft and mostly brown.** The
   stone’s one octave of noise read as contrasty and visibly on a grid.
   The earthenware now blends two octaves of valueNoise(), at 0.075 m
   (five times the stone’s cell) and 0.031 m on swizzled axes, so neither
   lattice shows and many patches fall midway; the ramp to beige runs from
   0.5 to 0.85, so the plate is mainly brown with beige patches. Its
   speckles are warm grey, `EARTHENWARE_SPECKLE_COLOR` `#8c8379`.
3. **The stone’s top stays flat.** irregularityAt() is a product of sines,
   zero on the plane y = 0, the plate’s top, so the pancake’s slab is
   uneven only at its edge and underside. The Lead Developer accepted it:
   it also keeps the pancake seated with no gap. Its grit became a greyish
   brown, `#7d6c5e`, in place of the first pale `#d9d4c7`; only plates draw
   grit.
4. **Scratches and dents read in the plate’s unrolled surface.** Projected
   straight down y, they stretched into vertical streaks on the rim.
   plateSurfaceAt() now gives each point its distance along the profile
   (floor, sweep, lip) in its direction round the axis, so both patterns
   carry over the inner and outer rim with no seam. The lip’s rounded top,
   about 6 mm, still streaks radially, as the distance is constant across
   it; it was not judged worth fixing.
5. **Scratches are swipes; dents are clumped potatoes.** First-cut
   scratches were randomly placed, dead straight and even; dents were
   round, one size and, on the gold, on a visible grid. Both now come from
   jittered cells of a 3 by 3 neighbourhood, gathered into clumps by a
   noise. A clump of scratches is one uneven, twisting swipe: a smooth
   noise gives it a shared direction and bend, and each stroke varies
   both a little, as well as its offset, length and taper (deeper and
   wider in the middle). About 12 % are wedges, wide at one end, like a
   razor scraped sideways: the Lead Developer liked the accidental wedges
   of the first cut, and these keep that look on purpose. On the gold, a
   cell holds two strokes (`SCRATCH_STROKES_PER_CELL`) and a higher clump
   threshold (`SCRATCH_CLUMP_NOISE_LOW` 0.6) keeps two or three tight
   clumps. Dents vary in radius and depth and warp by two- and three-lobe
   cosines into potato shapes. Every stroke and dent stays within the 3 by
   3 reach, so none is cut off at a cell edge.
6. **Each metal has its own wear and patina.** A palette `wear` value,
   copper 1 and gold 0, packed into `plateTexture.w`, gives the copper
   denser, closer dents and scratches and faint, wispy patina over the
   whole dish beside a few strong patches (copper coverage 0.17). The
   gold’s brownish patina is about half its first area (coverage 0.25),
   with softer edges (softness 0.15). Patina coverage and softness are
   palette values, packed into `plateTexture` too, so the rulings added no
   uniform vector.
7. **The metals’ sponge is in the shading, not the field.** A faint
   porosity was first cut into the metals’ field as the stone’s holes are.
   It cost frame time on `#artemis-offering`, the most demanding cake, and
   any strength above 0 looked the same, because holedDistances()’s smooth
   blend dimples round every hole centre whatever the strength. plateField()
   now skips holes on worn metal, and plateHeightAt() subtracts noise pits,
   `SPONGE_DEPTH_METERS` 0.002 times the material’s `holeStrength`, so the
   silhouette stays smooth and the march pays nothing. The Lead Developer
   tuned `COPPER_HOLE_STRENGTH` 0.05, `GOLD_HOLE_STRENGTH` 0.03 and
   `METAL_HOLE_CELL_METERS` 0.001 by hand in
   `docs/src/cake/materials.js`.

**Frame time.** The Artemis offering ran at about 37 ms a frame with
every candle animating after the first cut, which the Lead Developer
judged “pretty good”, and stayed acceptable through the refinements. The
fragment shader’s uniforms were already past WebGL 2’s guaranteed 224
vectors before this plan (see the
[uniform budget backlog item](../todo/backlog/20261127-uniform-budget.md)); the
refinements added none.

## Audit

- **2026-11-26T18:15:00Z** — **drafted**: split from the visual
  refinements brief, after Plan 18. Proposed by the agent: shading-only
  textures but for the stone's pits, every constant and colour, the
  `grit` inclusion kind, the plate's crumb as a layer's, and the two
  metal plates sharing one pattern.
- **2026-11-27T17:51:20Z** — **reviewed**: no Major finding. A port of the stone plate's field (displaced by 0.5 mm, holes cut, bound less the amplitude) kept its bound, its gradient at 1.02 under the march's 0.9 step, and rays at the rim and top; the uniform count noted in Context. Minor fixes: Step 1 and 3 [P] removed; plateBumpNormal() moved into shadeAt(); plateField() takes the point and a shadow flag, and the march's step factor, writeCakeBounds() and cake-motion's springs, per kind, joined Step 2; plate volume, grit's semi-axes and roughness, the patina's copy and the resolved JSON's fields written; the wood's ring unit renamed to radians; the INCLUSION_KINDS Agent QA replaced as Node cannot import crumb.js; a patina Agent QA line added; Step 2 gained criteria for Manual QA 7, 8 and 9; Manual QA 6 and 8 reworded.
- **2026-11-27T18:00:05Z** — **implemented**: Steps 1 to 3 built in one pass, in `docs/src/cake/materials.js`, `recipes.js`, `resolve.js`, `docs/src/motion/cake-motion.js`, `docs/src/sdf/crumb.js`, `plate.js`, `cake.js` and `docs/src/raymarch/fragment.js`. Agent QA: the id line printed only commas before the work (the expected failure) and prints `0,0,0,0,0,2,3,3,0,0,1,0` now; the pancake line prints `0.25 0.003 0,0,0,1 0.0005 true`; the INCLUSION_KINDS awk prints the four names; the patina line prints the expected colours. Manual QA changed: step 1's "edge stays smooth" now says the silhouette does, as the ridges are shading only; step 2 says to zoom in, the pits being under a millimetre. Named additions with no plan line: `WOOD_GRAIN_WARP_RADIANS` 1, the plan's `+ grain` as a constant; `PATINA_SOFTNESS` 0.08 and `SCRATCH_LINE_WIDTH` 0.03. Readings: dints are dents (negative height); `DINT_RADIUS_METERS` is a radius; a plate recipe names its grit as `inclusions.grit`, and its irregularity is validated within 0 and `MAX_IRREGULARITY_METERS` as a layer's is.
- **2026-11-27T18:00:05Z** — **verified**: agent checks pass: 8 changed modules parse, no line over 80 columns, `/` and every changed file served 200 (a server started for the check, stopped after), vendored checksums match the README; the field's shader strings render with no `undefined` or `NaN` (through a stubbed `three`), and the motion and uniform writer carry the plate's crumb, texture and patina across a retarget in Node; no GLSL compiler on the machine and no browser run, so the shader is uncompiled.
- **2026-11-27T18:03:45Z** — **quality-checked**: Fixed: none (no fix-tier finding; no file edited); Deferred: (1) irregularityAt() is a product of sines of p, zero at y = 0, so the stone's top, the plate's origin plane, is displaced by about nothing and stays flat, while its edge and underside show the 0.5 mm unevenness, and Manual QA 2's "top faintly uneven" will not hold: shifting p.y in plateField() by a named quarter wavelength would show it, at the risk of the 0.5 mm gap under the pancake's flat bottom; for the Lead Developer to tune by eye; (2) pits under 1 mm against NORMAL_EPSILON_METERS 0.0005, which may smooth them in the normal; (3) grit speckles cover about 0.5 % of the surface; (4) scratch cells' edge discontinuities; (5) a hidden plate keeps its irregularity, hole cell and inclusion cell, as maskResolvedCake() masks lengths only for the rim, sweep, lip and base, as layers' do, so march() steps by 0.9 while the plate is hidden, bounded and as a layer's; Verified fine: GLSL read as a compiler would, plate.js, crumb.js inclusionAt(), cake.js, fragment.js plateBumpNormal() and shadeAt(): declarations before use, vec4 and vec3 types, no reserved words, constants with decimal points, plateField() arguments as holesDistance() takes them; layers' inclusion pick bit-identical (weights.w 0 makes the sums and the skip test the old ones, kind 3 unreachable); march() step factor, plateBoundDistance() less the amplitude, writeCakeBounds() grown by it, shadow ray without holes; per-frame path (writeCakeUniforms(), retargetParts()) allocates nothing, the Float32Array(4) vec4 upload checked against r187 WebGLUniforms.js; no new resource to dispose, resize untouched; validation and bounds in Node (irregularity -1, 1 and NaN rejected, 0.0005 accepted); Agent QA Step 1, 2 and 3 lines and the agent checks 1 to 4 pass; no GLSL compiler on the machine and no browser run, so the shader is still uncompiled.
- **2026-11-28T10:37:19Z** — **ruled**: the Lead Developer's manual QA, round 1: the stone plate accepted as it is, flat top included; plain plates, the layers' inclusions and frame time passed. (1) The Bánh Bò's wood replaced by an earthenware, brown and beige, on the stone's path, the wood texture removed; Decisions 1, 3, 4 and Step 1, Manual QA 1 rewritten. (2) Worn metal's scratches and dents reworked, clumped, directed, curved, tapered, varied, jittered, warped and read in surface coordinates over the rim; Decision 5, Step 3, Manual QA 3 and 4 rewritten. (3) Copper patina cut to a hint, and (4) gold patina halved and softened, as per-material palette values; Decisions 1 and 5, Step 3, Manual QA 3 and 4.
- **2026-11-28T10:37:48Z** — **implemented**: the rulings built in `docs/src/sdf/plate.js`, `docs/src/cake/materials.js`, `recipes.js`, `resolve.js`, `docs/src/motion/cake-motion.js` and `docs/src/sdf/cake.js`; `fragment.js` unchanged. (1) The `earthenware` material (`#9d8372`, beige `#d4c2a0`), texture id 2 (stone now 1, so the id line prints `0,0,0,0,0,1,3,3,0,0,2,0`), the Bánh Bò's plate on it with irregularity 0.0005 and grit 260; the wood's functions, constants, id and palette entry removed (no other recipe used it). The route to a second colour: the metals' patina colour uniform renamed `plateAccentColor` (resolved `accentColor`), the stone's path shared through `isPlateStoneLike()`, the pancake's output unchanged. (2) plateSurfaceAt() unrolls the profile, so scratchAt() and dentAt() read surface coordinates: clumped by a noise, 3 by 3 jittered cells, shared flow direction with spread, curved, tapering strokes, 12 % wedges, dents of varied radius and depth with two- and three-lobe potato warps. (3, 4) `patinaCoverage` and `patinaSoftness` per palette entry (copper 0.17 and 0.06, about 3 %; gold 0.25 and 0.15, about 11 % against 22 % before, from a Node simulation of the noise), packed into `plateTexture` as a vec4, no new uniform vector. Agent QA: the id, accent, patina, pancake and INCLUSION_KINDS lines print as expected; the new wood grep found only plate.js's header comment, now fixed, and prints nothing. Manual QA: 1, 3 and 4 rewritten; 2 reworded to say the top is flat and the edge uneven, as the Lead Developer accepted it (a drift from the earlier wording, not a change to the stone). The old wedge marks' cause was inferred from the code, not seen: a stroke is made wide at one end explicitly now, so the look may differ.
- **2026-11-28T10:37:48Z** — **verified**: agent checks pass: 8 changed modules parse, no line over 80 columns bar the favicon, `/` and every changed file served 200 by the Lead Developer's server already on port 2222 (process 74044, started 10:02:13 on 28 November, left running), vendored checksums match the README; the plate chunk renders with no `undefined` or `NaN` through a stubbed `three`; no GLSL compiler on the machine and no browser run, so the new GLSL is uncompiled.
- **2026-11-28T10:41:10Z** — **quality-checked**: Fixed: none (no fix-tier finding; the rulings' code edited nowhere); one QA line edited: Manual QA 7 gained a repeat on `#artemis-offering` against the 37 ms baseline, as the metals' wear now costs more per hit than round 1; Deferred: (1) the lip's rounded top, where s is constant over about 6 mm on the thin plates, maps every point there to one ring, so the pattern streaks radially across it, only that narrow band; (2) shading cost: plateHeightAt() runs four times a plate hit, each with plateSurfaceAt(), two wear-noise reads (about 16 hashes) and up to 18 cell hashes, so about 140 hash chains a hit, plus about 26 in roughness: cheap to cut by sharing the wear chance across the four bump samples, if Manual QA 7 shows a cost; (3) every new tuning constant, the wedge look and the patina area are unjudged, to tune by eye; Verified fine: GLSL read as a compiler would, plate.js new code: declaration order (segmentDistanceAlong() before plateSurfaceAt(), wearChanceAt() before scratchAt() and dentAt(), nextHash, cellHash, unitOfHash and valueNoise from the earlier chunks), uint chains, `continue` in both for loops, int `%` and `/` on the neighbour index, every constant a decimal float through toGlslFloat(), no name colliding with another chunk's constant or function or with a reserved word, no local shadowing a function it later calls; every plateTexture read uses .x, .y or .z; reach: a scratch's furthest point from its centre is about 0.0227 m (half-length 0.022, bend 0.0044 and wedge width 0.001 sideways) against 0.024 m to the nearest centre two cells away, so no stroke is cut at a cell edge, and a dent's 0.0126 m against 0.023 m; degenerate segments (the copper dish's zero-length sweep gives h 0 and length 0, so s stays at the base radius; r near 0 is guarded by MIN_DISTANCE_METERS; smoothstep edges are never equal, as the patina softness is 0.06 or 0.15 wherever patinaAt() runs); the cell hash's negative indices, which the 4096 shift covers for a plate of 0.13 m; per-frame path: writeCakeUniforms() and retargetParts() allocate nothing (the accent colour channels written in place, the weights copied by index), plateTexture a Float32Array(4) as plateCrumb is; the wood, `patinaColor` and `WOOD_` grep finds nothing in docs outside vendor/; Agent QA Step 1 ids `0,0,0,0,0,1,3,3,0,0,2,0`, accent colours, patina `0.17/0.06,0.25/0.15`, Step 2 pancake `0.25 0.003 0,0,0,1 0.0005 true` and INCLUSION_KINDS names, and the agent checks 1 to 4 (the server on 2222, pid 74044, the Lead Developer's, left running) all pass; no GLSL compiler on the machine and no browser run, so the shader is still uncompiled.
- **2026-11-28T10:49:20Z** — **ruled**: the Lead Developer’s round 2 QA of Manual QA 1: the earthenware’s mottle was too contrasty and showed its grid; made blurrier, with more midway patches, and its scale raised five-fold (two octaves of valueNoise() at 0.075 m and 0.031 m on swizzled axes, ramp widened to 0.15 to 0.85), in `docs/src/sdf/plate.js` by the orchestrator. The pancake’s stone is unchanged; browser not run.
- **2026-11-28T11:06:59Z** — **ruled**: the Lead Developer’s round 3 QA, "much better", refinements only. (1) The Bánh Bò’s earthenware primarily brown with beige patches, kept soft, its speckles warm grey, the stone’s unchanged; Decisions 3 and 4, Step 1, Manual QA 1. (2) The copper dish: a lot of very wispy, faint patina over the whole plate beside its strong patches, more scratches and dents clumped closer, a subtle sponge; Decisions 1, 4, 5 and 6, Step 3, Manual QA 3, 7. (3) The gold plate: scratches in 2 or 3 clumps of more strokes, each clump one twisting swipe of related strokes, the same swipe structure on the copper, and the same subtle sponge; Decisions 2, 4, 5 and 6, Step 3, Manual QA 4, 7. The orchestrator read "sponge" as the repo’s crumb holes through the metals’ `holeStrength` and `holeCellMeters`.
- **2026-11-28T11:07:13Z** — **implemented**: the round 3 rulings built in `docs/src/sdf/plate.js`, `docs/src/cake/materials.js`, `resolve.js`, `docs/src/motion/cake-motion.js` and `docs/src/sdf/cake.js`; `fragment.js`, `crumb.js` and `recipes.js` unchanged. (1) Earthenware ramp 0.5 to 0.85, speckles `EARTHENWARE_SPECKLE_COLOR` `#8c8379`, a constant in plate.js (no uniform needed). (2) A palette `wear` (gold 0, copper 1), resolved and packed in `plateTexture`’s spare w lane, so no new uniform vector; it scales the copper’s patina wisps (a second, stretched noise, max of it and the patches) and mixes in the copper’s worn clump cells, thresholds, chances and dent cell. (3) Scratches: a smooth noise per clump gives a shared direction and bend, each stroke perturbing both; cell 0.0165, half-length 6 to 17 mm so strokes stay within the 3 by 3 reach; fewer, tighter clumps (the dish’s own clump cell 0.03, being 0.048 m across). (4) `brushedCopper` and `brushedGold` take `holeStrength` 0.1 and `holeCellMeters` 0.003; plateField(), plateBoundDistance(), the march’s step factor and the shadow ray read it as for the stone, so no change there (irregularity 0, step factor 1, as a layer with holes). Agent QA: ids `0,0,0,0,0,1,3,3,0,0,2,0`, accents, patina and pancake lines unchanged; the new wear and hole line prints `0/0,0/0,0/0,0/0,0/0,0/0.25,1/0.1,0/0.1,0/0,0/0,0/0.25,0/0`; the wood grep prints nothing. Manual QA changed: 1, 3, 4 and 7. Every tuning number is a first guess: the wisp strength 0.35, the speckle colour, the clump sizes and the swipe’s spread are unjudged, and the swipe’s direction and bend share one noise, so a clump that turns also bends. A scratch cell and half-length shrank (0.02 to 0.0165, 22 to 17 mm) to fit more strokes in the same 3 by 3 reads.
- **2026-11-28T11:07:14Z** — **verified**: agent checks pass: 8 changed modules parse, no line over 80 columns, `/` and the changed files served 200 by the Lead Developer’s server on port 2222 (process 74044, started 10:02:13 on 28 November, left running), vendored checksums match the README; the plate chunk renders with no `undefined` or `NaN` through a stubbed `three`; the new GLSL read as a compiler would, and no GLSL compiler on the machine and no browser run, so it is uncompiled.
- **2026-11-28T11:18:59Z** — **ruled**: the Lead Developer’s round 4 QA, applied by the orchestrator. Bánh Bò passed. Pancake: the grit is brown, `#7a5f48` (only plates draw grit, and the earthenware overrides its colour). Artemis offering: sponge `GOLD_HOLE_STRENGTH` 0.025, a quarter of 0.1; tighter scratch clumps of the same strokes, by `SCRATCH_STROKES_PER_CELL` 2 on the gold (copper 1, unchanged, its first stroke on the same seed) and `SCRATCH_CLUMP_NOISE_LOW` raised from 0.5 to 0.6 on the gold. Honey cake: sponge `COPPER_HOLE_STRENGTH` 0.05, half of 0.1. Agent QA’s wear and hole line now prints `0/0,0/0,0/0,0/0,0/0,0/0.25,1/0.05,0/0.025,0/0,0/0,0/0.25,0/0`. Browser not run.
- **2026-11-28T11:40:01Z** — **ruled**: the Lead Developer’s round 5 QA, applied by the orchestrator. Pancake grit greyer, `#7d6c5e`. The metals’ sponge moves from field holes to the bump: plateField() skips holes on worn metal, and plateHeightAt() subtracts noise pits, `SPONGE_DEPTH_METERS` 0.002 times the hole strength, past `SPONGE_PIT_NOISE_LOW` 0.6. Cause of “0.000001 looks like 0.025”: holedDistances()’s smooth max dimples every sphere centre whatever the strength, so only 0 turned it off. Browser not run.
- **2026-11-28T11:53:00Z** — **done**: the Lead Developer’s manual QA passed after five rounds of rulings, summarised under [Refinements after manual QA](#refinements-after-manual-qa); moved to `plans/done/`.
