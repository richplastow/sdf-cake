/**
 * @fileoverview
 * Turns a recipe of named materials into the plain numbers the field's
 * uniforms take, and lists what is wrong with a recipe. Pure: nothing here
 * imports from `three`, so Node can run it.
 */

import { MATERIALS } from "./materials.js";
import { greatestDecorationHeightMeters, kindNamed } from "./place.js";
import { DECORATION_SLOTS, LAYER_SLOTS } from "./slots.js";
import {
  LAYER_BLEND_FADE_METERS,
  WONKY_LUMP_METERS,
  WONKY_OUTLINE,
  WONKY_RISE_METERS,
  WONKY_SHIFT_METERS,
  wonkyLayerOf,
  wonkyPhasesOf,
} from "./wonky.js";

// The margin by which each bounding cylinder passes its part's extent, in
// radius and at both ends: 2 mm, which covers the march's own slop and
// nothing else.
export const BOUND_MARGIN_METERS = 0.002;
// The multiplier on a sponge's shade where a recipe gives no
// `spongeShadeTint`: three linear (not sRGB) channels, r, g and b, of
// luminance about 1, so the shade turns a warm red, richer, not darker. A
// first guess, to tune by eye.
const DEFAULT_SPONGE_SHADE_TINT = [1.25, 0.92, 0.78];
const FULL_TURN_RADIANS = 2 * Math.PI;
// The kinds of inclusion, in the order of a layer's `inclusionWeights`, as
// a recipe layer's `inclusions` names their counts.
const INCLUSION_COUNT_KEYS = ["chocolateChips", "nuts", "raisins"];
// The same for a plate's `inclusions`, with the grit a stone plate is
// flecked with as the fourth.
const PLATE_INCLUSION_COUNT_KEYS = [...INCLUSION_COUNT_KEYS, "grit"];
// The drips' irregularity, which src/sdf/topping.js templates in: their
// phase warped by up to DRIP_WARP_RADIANS, DRIP_WARP_WAVES times round the
// cake, and their length swelling by up to DRIP_SWELL, unitless, of their
// amplitude, DRIP_SWELL_WAVES times round. Tuning values.
export const DRIP_SWELL = 0.4;
export const DRIP_SWELL_WAVES = 5;
export const DRIP_WARP_RADIANS = 0.4;
export const DRIP_WARP_WAVES = 3;
// The greatest drip term a recipe may hold, unitless: the slope of the
// drips' cut-off round the cake, as dripTermOf() gives it. src/sdf/topping.js
// steps by 1 / sqrt(1 + term^2) near the drips, so a steep term costs
// frame time there; 8 keeps that within reason.
const MAX_DRIP_TERM = 8;
// The greatest irregularity a layer may have, in metres: src/sdf/crumb.js
// raises the field's gradient to about 1.08 at it, which the march's
// IRREGULARITY_STEP_FACTOR, 0.9, keeps safe.
const MAX_IRREGULARITY_METERS = 0.002;
// The colour of a part a cake lacks, and of an unused layer slot: black, as
// an sRGB `#rrggbb` string.
const NO_PART_COLOR = "#000000";
// How far the coat's smoothing can push the skirt past the widest layer
// grown by the thickness, as a fraction of the thickness, unitless: the
// smooth minimum reads up to a quarter of its blend less, and
// src/sdf/topping.js sets that blend to the thickness.
export const SKIRT_BULGE_PER_THICKNESS = 0.25;
// The ids of a plate's textures, which a palette entry names by its
// `texture`, left out for plain: src/sdf/plate.js templates them into the
// shader, so the two never drift.
export const PLATE_TEXTURE_IDS = {
  plain: 0,
  stone: 1,
  earthenware: 2,
  wornMetal: 3,
};
// The least a cut leaves of the cake: one degree, so the most eaten cake is
// a sliver, never a sheet of zero width that a march could hit.
const SLIVER_RADIANS = Math.PI / 180;

// The greatest eaten angle, a full turn less the sliver, in radians.
export const EATEN_MAX_RADIANS = FULL_TURN_RADIANS - SLIVER_RADIANS;

/** #### Resolves a recipe to the plain numbers the field's uniforms take
 * - The layers always number `LAYER_SLOTS`. Each layer's `bottomMeters` is
 *   the sum of the heights beneath it; an unused slot is inert, at the
 *   stack's top with zero height, radii and rounding, coloured `#000000`
 *   with roughness 0, and with no crumb.
 * - Each layer's crumb: its material's `holeStrength`, 0 to 1, and
 *   `holeCellMeters`; its `inclusionCellMeters`, the cube root of its
 *   volume over its inclusions' total count, 0 for none; its
 *   `inclusionWeights`, the chips', nuts' and raisins' shares of that
 *   count, all 0 for none; and its `irregularityMeters`.
 * - Each layer's `rimMagenta`, 0 to 1, is its material's, defaulting to 0,
 *   and its `translucency`, 0 to 1, is its material's, defaulting to
 *   0, opaque, and its `holeFill` 1 where its material fills its holes
 *   with chocolate, else 0, and its `crust`, 0 to 1, how far its material
 *   browns near its outer surface, defaulting to 0, and its
 *   `crustSaturation`, 0 to 1, that crust colour's saturation, defaulting
 *   to 1, and its `scorch`, 0 to 1, how dark its scorch marks are,
 *   defaulting to 0, with its `scorchClustering`, 0 even to 1 gathered in
 *   the middle, defaulting to 1, `scorchCoverage`, unitless, defaulting
 *   to 0,
 *   `scorchScale`, defaulting to 1, `scorchSeed`, a whole number
 *   that picks another pattern, defaulting to 0, and `scorchVariety`, 0 to 1,
 *   defaulting to 0.
 * - Each layer's `rise`, -1 sags to 1 domes, and `soft`, true for a soft
 *   filling, are its material's, defaulting to 0 and false, and its
 *   `wonkyAngleRadians`, its dome's and soft shift's direction, comes from
 *   the cake's hash and its slot; an unused slot's are 0, false and 0.
 * - The cake's `spongeShadeTint`, three linear multipliers of luminance
 *   about 1 that colour its sponge layers' shade, is the recipe's, else
 *   `DEFAULT_SPONGE_SHADE_TINT`, copied.
 * - The cake's `wonky`, 0 to 1, is the recipe's, and its
 *   `wonkyPhasesRadians`, its outline's three phases, come from its hash,
 *   as src/cake/wonky.js draws them.
 * - The plate's `texture`, an id of `PLATE_TEXTURE_IDS`, is its
 *   material's, 0, plain, if it names none; so are its `accentColor`,
 *   `#000000` if none, and its `patinaCoverage`, `patinaSoftness` and
 *   `wear`, 0 if none. Its crumb resolves as a layer's does, from its
 *   material's `holeStrength` and `holeCellMeters`, its recipe's optional
 *   `inclusions`, counting a fourth kind, `grit`, and `irregularityMeters`,
 *   all 0 for none; its `inclusionCellMeters` takes its volume as a
 *   cylinder of its rim radius and thickness, and its `inclusionWeights`
 *   number four.
 * - The plate's `reflectionFadeMeters`, the distance in metres over which
 *   its reflection falls to 1/e, is its material's, 0, no reflection, if
 *   it gives none.
 * - A cake with no plate resolves to a plate of all zeros, coloured
 *   `#000000`, with `texture` 0.
 * - The cake's `biteShare` is 1 where the recipe's `biteDontSlice` is
 *   true, a bite in place of a slice, and 0 where it is false.
 * - The eaten angle is the least fraction of a full turn, in radians,
 *   clamped to `EATEN_MAX_RADIANS`.
 * - The bounds are two cylinders on the Y axis, `bounds.plate` and
 *   `bounds.stack`, each its `bottomMeters`, `radiusMeters` and
 *   `topMeters`, holding its part and grown by `BOUND_MARGIN_METERS`. The
 *   plate's spans its underside to its lip's top, of radius its rim plus
 *   half its thickness; the stack's spans the lowest layer's bottom to the
 *   stack's top, of radius the widest of the layers' two radii. A part a
 *   cake lacks has a cylinder of all zeros, with no margin.
 * - The topping's base is the highest top of any used layer, and its
 *   `radiusMeters`, the crown radius, is that layer's top radius. A `null`
 *   topping, or a cake with no layers, resolves to a topping of all zeros,
 *   coloured `#000000`.
 * - The stack's cylinder grows by its layers' greatest irregularity all
 *   round, and by the topping's thickness, and the most its smoothing can
 *   push the coat further out, in radius, and by the same plus its pile
 *   and its tallest decoration at the top, as writeCakeBounds() works
 *   them out, and by its wonkiness's reach, in radius and at the top.
 * - The topping's `reflectionFadeMeters`, in metres, is its material's,
 *   defaulting to 0, no reflection, as the plate's is; its `rimMagenta`, 0
 *   to 1, is its material's, defaulting to 0; its `translucency`, 0 to 1,
 *   is its recipe's, defaulting to 0, opaque; and its `invisible` is 1
 *   where the recipe's `isInvisible` hides it, else 0.
 * - Colours stay sRGB `#rrggbb` strings, as the palette gives them.
 * @param recipe A recipe, as src/cake/recipes.js holds them.
 * @returns The resolved cake: `plate`, `layers`, `topping`,
 *   `biteShare`, `eatenAngleRadians`, `bounds`, `spongeShadeTint`, `wonky`
 *   and `wonkyPhasesRadians`.
 */
export const resolveRecipe = (recipe) => {
  const plate = resolvePlate(recipe.plate);

  const layers = [];
  let stackTopMeters = 0;
  recipe.layers.forEach((layer, slot) => {
    const material = MATERIALS[layer.material];
    const counts = INCLUSION_COUNT_KEYS.map((key) => layer.inclusions[key]);
    const total = counts.reduce((sum, count) => sum + count, 0);
    layers.push({
      bottomMeters: stackTopMeters,
      heightMeters: layer.heightMeters,
      bottomRadiusMeters: layer.bottomRadiusMeters,
      topRadiusMeters: layer.topRadiusMeters,
      roundingMeters: layer.roundingMeters,
      color: material.color,
      roughness: material.roughness,
      crust: material.crust ?? 0,
      crustSaturation: material.crustSaturation ?? 1,
      scorch: material.scorch ?? 0,
      scorchClustering: material.scorchClustering ?? 1,
      scorchCoverage: material.scorchCoverage ?? 0,
      scorchScale: material.scorchScale ?? 1,
      scorchSeed: material.scorchSeed ?? 0,
      scorchVariety: material.scorchVariety ?? 0,
      holeFill: material.holeFill ? 1 : 0,
      holeStrength: material.holeStrength,
      holeCellMeters: material.holeCellMeters,
      inclusionCellMeters:
        total > 0 ? Math.cbrt(layerVolumeMeters3(layer) / total) : 0,
      inclusionWeights: counts.map((count) => (total > 0 ? count / total : 0)),
      irregularityMeters: layer.irregularityMeters,
      rimMagenta: material.rimMagenta ?? 0,
      translucency: material.translucency ?? 0,
      ...wonkyLayerOf(recipe, layer, slot),
    });
    stackTopMeters += layer.heightMeters;
  });
  while (layers.length < LAYER_SLOTS) {
    layers.push({
      bottomMeters: stackTopMeters,
      heightMeters: 0,
      bottomRadiusMeters: 0,
      topRadiusMeters: 0,
      roundingMeters: 0,
      color: NO_PART_COLOR,
      roughness: 0,
      crust: 0,
      crustSaturation: 1,
      scorch: 0,
      scorchClustering: 1,
      scorchCoverage: 0,
      scorchScale: 1,
      scorchSeed: 0,
      scorchVariety: 0,
      holeFill: 0,
      holeStrength: 0,
      holeCellMeters: 0,
      inclusionCellMeters: 0,
      inclusionWeights: [0, 0, 0],
      irregularityMeters: 0,
      rimMagenta: 0,
      translucency: 0,
      rise: 0,
      soft: false,
      wonkyAngleRadians: 0,
    });
  }

  // The crown is the used layer with the highest top.
  let crown = null;
  for (const layer of layers) {
    if (layer.heightMeters <= 0) continue;
    if (
      !crown ||
      layer.bottomMeters + layer.heightMeters >
        crown.bottomMeters + crown.heightMeters
    ) {
      crown = layer;
    }
  }

  const topping = resolveTopping(recipe.topping, crown);
  const bounds = { plate: {}, stack: {} };
  writeCakeBounds(
    bounds,
    greatestDecorationHeightMeters(recipe.decorations),
    layers,
    plate,
    topping,
    recipe.wonky,
  );

  return {
    plate,
    layers,
    topping,
    biteShare: recipe.biteDontSlice ? 1 : 0,
    eatenAngleRadians: eatenRadiansForFraction(recipe.eaten.minFraction),
    bounds,
    spongeShadeTint: [
      ...(recipe.spongeShadeTint ?? DEFAULT_SPONGE_SHADE_TINT),
    ],
    wonky: recipe.wonky,
    wonkyPhasesRadians: wonkyPhasesOf(recipe),
  };
};

/** #### Gives the eaten angle for a fraction of a full turn
 * @param fraction The fraction of a full turn eaten, 0 to 1.
 * @returns The eaten angle, in radians, clamped to `EATEN_MAX_RADIANS`.
 */
export const eatenRadiansForFraction = (fraction) =>
  Math.min(fraction * FULL_TURN_RADIANS, EATEN_MAX_RADIANS);

/** #### Lists what is wrong with a recipe, as sentences
 * - A recipe needs at least two parts, counting the plate, each layer, a
 *   topping whose coverage is above 0, and decorations whose counts total
 *   above 0.
 * - It holds at most `LAYER_SLOTS` layers, and each layer's rounding is at
 *   most the least of its radii and half its height, and its
 *   `irregularityMeters` lies within 0 and `MAX_IRREGULARITY_METERS`, as
 *   does the plate's, where it gives one.
 * - Its countable decorations, every kind but a scattered one, total at
 *   most `DECORATION_SLOTS`.
 * - Every material it names, the plate's, the topping's and each layer's,
 *   is in the palette.
 * - The topping's `translucency`, where given, lies within 0 and 1, and
 *   is 0 where its material reflects, with a `reflectionFadeMeters` above
 *   0: the shader refracts beneath a translucent part or reflects from a
 *   glossy one, never both.
 * - The topping's `dripWaves` is a whole number, and its drip term, half
 *   its `dripMeters` times its waves over the least radius a drip can end
 *   on, any layer's either radius less its rounding, is at most
 *   `MAX_DRIP_TERM`.
 * - `spongeShadeTint`, where given, is three numbers of 0 or more.
 * - `wonky` lies within 0 and 1.
 * - `biteDontSlice` is a boolean.
 * - `eaten.steps` is at least 1; `eaten.minFraction` is at most
 *   `eaten.maxFraction`, both within 0 and 1, and the two are equal when
 *   there is one step.
 * @param recipe A recipe, as src/cake/recipes.js holds them.
 * @returns The problems found, empty when the recipe is valid.
 */
export const validateRecipe = (recipe) => {
  const { decorations, eaten, layers, plate, topping } = recipe;
  const problems = [];

  const decorationCount = decorations.reduce(
    (total, decoration) => total + decoration.count,
    0,
  );
  const partCount =
    (plate ? 1 : 0) +
    layers.length +
    (topping && topping.coverage > 0 ? 1 : 0) +
    (decorationCount > 0 ? 1 : 0);
  if (partCount < 2) {
    problems.push(`It has ${partCount} part(s), and needs at least 2.`);
  }

  const countableTotal = decorations.reduce(
    (total, decoration) =>
      kindNamed(decoration.kind)?.isScattered
        ? total
        : total + decoration.count,
    0,
  );
  if (countableTotal > DECORATION_SLOTS) {
    problems.push(
      `It has ${countableTotal} countable decorations, and holds at most ` +
        `${DECORATION_SLOTS}.`,
    );
  }

  if (layers.length > LAYER_SLOTS) {
    problems.push(
      `It has ${layers.length} layers, and holds at most ${LAYER_SLOTS}.`,
    );
  }
  layers.forEach((layer, index) => {
    const greatestRoundingMeters = Math.min(
      layer.bottomRadiusMeters,
      layer.topRadiusMeters,
      0.5 * layer.heightMeters,
    );
    if (layer.roundingMeters > greatestRoundingMeters) {
      problems.push(
        `Layer ${index}'s rounding passes its least radius or half its ` +
          "height.",
      );
    }
    if (
      !(layer.irregularityMeters >= 0) ||
      layer.irregularityMeters > MAX_IRREGULARITY_METERS
    ) {
      problems.push(
        `Layer ${index}'s irregularity lies outside 0 to ` +
          `${MAX_IRREGULARITY_METERS} m.`,
      );
    }
  });

  const plateIrregularityMeters = plate?.irregularityMeters ?? 0;
  if (
    !(plateIrregularityMeters >= 0) ||
    plateIrregularityMeters > MAX_IRREGULARITY_METERS
  ) {
    problems.push(
      "The plate's irregularity lies outside 0 to " +
        `${MAX_IRREGULARITY_METERS} m.`,
    );
  }

  const materialNames = [
    ...(plate ? [plate.material] : []),
    ...layers.map((layer) => layer.material),
    ...(topping ? [topping.material] : []),
  ];
  for (const name of materialNames) {
    if (!Object.hasOwn(MATERIALS, name)) {
      problems.push(`The material "${name}" is not in the palette.`);
    }
  }

  if (topping) {
    if (!isFraction(topping.translucency ?? 0)) {
      problems.push("The topping's translucency lies outside 0 to 1.");
    }
    if (
      (topping.translucency ?? 0) > 0 &&
      (MATERIALS[topping.material]?.reflectionFadeMeters ?? 0) > 0
    ) {
      problems.push(
        "The topping is translucent, but its material reflects, and a " +
          "part does one or the other.",
      );
    }
    if (!Number.isInteger(topping.dripWaves)) {
      problems.push("The topping's drip waves are not a whole number.");
    }
    const leastRadiusMeters = Math.min(
      ...layers.flatMap((layer) => [
        layer.bottomRadiusMeters - layer.roundingMeters,
        layer.topRadiusMeters - layer.roundingMeters,
      ]),
    );
    // The skirt's share of the coverage scales the drips' reach, as
    // src/sdf/topping.js cuts it: 0 at half coverage, 1 at full.
    const skirtFraction = Math.max((topping.coverage - 0.5) / 0.5, 0);
    const dripTerm = dripTermOf(
      topping.dripMeters * skirtFraction,
      topping.dripWaves,
      leastRadiusMeters,
    );
    if (dripTerm > MAX_DRIP_TERM) {
      problems.push(
        `The topping's drip term, ${dripTerm.toFixed(2)}, passes ` +
          `${MAX_DRIP_TERM}.`,
      );
    }
  }

  if (
    recipe.spongeShadeTint !== undefined &&
    !(
      recipe.spongeShadeTint.length === 3 &&
      recipe.spongeShadeTint.every((channel) => channel >= 0)
    )
  ) {
    problems.push("Its spongeShadeTint is not three numbers of 0 or more.");
  }

  if (!isFraction(recipe.wonky)) {
    problems.push("Its wonky lies outside 0 to 1.");
  }

  if (typeof recipe.biteDontSlice !== "boolean") {
    problems.push("Its biteDontSlice is not a boolean.");
  }

  if (!(eaten.steps >= 1)) {
    problems.push("It is eaten in fewer than 1 step.");
  }
  if (eaten.minFraction > eaten.maxFraction) {
    problems.push("Its least eaten fraction passes its greatest.");
  }
  if (!isFraction(eaten.minFraction) || !isFraction(eaten.maxFraction)) {
    problems.push("An eaten fraction lies outside 0 to 1.");
  }
  if (eaten.steps === 1 && eaten.minFraction !== eaten.maxFraction) {
    problems.push("With 1 step, its eaten fractions must be equal.");
  }

  return problems;
};

/** #### Gives the slope of a topping's drip cut-off round the cake
 * - Half the amplitude times the waves, their warp's and their swell's
 *   added, over the radius, the most the cut-off's height can change per
 *   metre round it.
 * @param dripMeters The drips' reach, in metres: their amplitude times
 *   the skirt's share of the coverage.
 * @param dripWaves The drips round the cake.
 * @param radiusMeters The least radius a drip can end on, in metres.
 * @returns The slope, unitless.
 */
export const dripTermOf = (dripMeters, dripWaves, radiusMeters) =>
  (0.5 *
    dripMeters *
    (dripWaves +
      DRIP_WARP_RADIANS * DRIP_WARP_WAVES +
      DRIP_SWELL * DRIP_SWELL_WAVES)) /
  radiusMeters;

/** #### Works out a cake's two bounding cylinders, in place
 * - The plate's spans its underside to its lip's top, of radius its rim
 *   plus half its thickness, grown all round by its irregularity.
 * - The stack's spans the lowest bottom of its used layers, those taller
 *   than 0, to their highest top, of radius the widest of their two radii,
 *   grown all round by their greatest irregularity, then by the topping's
 *   thickness and the most its smoothing can push the coat further out,
 *   in radius, and by the same, its pile and its tallest decoration at
 *   the top.
 * - The stack's radius grows by the wonky outline's reach, `wonky ×
 *   WONKY_OUTLINE` of the widest radius, and the soft layers' shift,
 *   `wonky × WONKY_SHIFT_METERS`; its top by the most each used slot's
 *   top can rise, `wonky × (WONKY_RISE_METERS + WONKY_LUMP_METERS)`, times
 *   the used slots.
 * - A stack with no layer taller than 0 has no bound, whatever its
 *   topping, so it gets the same cylinder as a missing plate.
 * - Each grows by `BOUND_MARGIN_METERS`; a part a cake lacks has a
 *   cylinder of all zeros, with no margin.
 * - Reads lengths below 0, which a spring can pass through, as 0, so it
 *   serves the cake in motion as well as at rest, and allocates nothing,
 *   so it is safe on the per-frame path.
 * @param bounds The bounds to write, mutated: `plate` and `stack`, each
 *   its `bottomMeters`, `radiusMeters` and `topMeters`.
 * @param decorationHeightMeters The most any of the cake's decorations
 *   stands above the topping's surface, in metres, 0 for none.
 * @param layers The cake's layers, each its `bottomMeters`,
 *   `heightMeters`, `bottomRadiusMeters`, `topRadiusMeters` and
 *   `irregularityMeters`.
 * @param plate The cake's plate, its lengths in metres, its
 *   `irregularityMeters` among them.
 * @param topping The cake's topping, its lengths in metres.
 * @param wonky The cake's wonkiness, 0 to 1; read as 0 below 0.
 * @returns The bounds.
 */
export const writeCakeBounds = (
  bounds,
  decorationHeightMeters,
  layers,
  plate,
  topping,
  wonky,
) => {
  // The plate's stroked profile reaches half its thickness past the rim,
  // down to its underside, one thickness below the origin, and up to the
  // lip's top, at the sweep's height plus the lip's.
  // A displaced plate reaches up to its irregularity beyond that.
  const plateThicknessMeters = Math.max(plate.thicknessMeters, 0);
  const plateIrregularityMeters = Math.max(plate.irregularityMeters, 0);
  writeBoundingCylinder(
    bounds.plate,
    -plateThicknessMeters - plateIrregularityMeters,
    plate.rimRadiusMeters > 0
      ? plate.rimRadiusMeters +
          0.5 * plateThicknessMeters +
          plateIrregularityMeters
      : 0,
    Math.max(plate.sweepHeightMeters, 0) +
      Math.max(plate.lipHeightMeters, 0) +
      plateIrregularityMeters,
  );

  let stackBottomMeters = Infinity;
  let stackTopMeters = -Infinity;
  let widestRadiusMeters = 0;
  let irregularityMeters = 0;
  // Each slot counts towards the wonky top's growth faded in by its
  // height over LAYER_BLEND_FADE_METERS, as the shader fades its offset,
  // never as a whole slot: a hidden slot's height rings about 0 on its
  // spring, and a whole count would flip the bound with every crossing.
  let usedSlotShare = 0;
  for (let slot = 0; slot < layers.length; slot++) {
    const layer = layers[slot];
    if (layer.heightMeters <= 0) continue;
    usedSlotShare += Math.min(layer.heightMeters / LAYER_BLEND_FADE_METERS, 1);
    irregularityMeters = Math.max(
      irregularityMeters,
      layer.irregularityMeters,
    );
    stackBottomMeters = Math.min(stackBottomMeters, layer.bottomMeters);
    stackTopMeters = Math.max(
      stackTopMeters,
      layer.bottomMeters + layer.heightMeters,
    );
    widestRadiusMeters = Math.max(
      widestRadiusMeters,
      layer.bottomRadiusMeters,
      layer.topRadiusMeters,
    );
  }

  // The skirt and the full cap pass the widest layer by at most the
  // thickness and the smoothing's bulge, the pile rises above the cap's
  // top, itself raised by the bulge, and the decorations stand on both.
  const toppingThicknessMeters = Math.max(topping.thicknessMeters, 0);
  const bulgedThicknessMeters =
    (1 + SKIRT_BULGE_PER_THICKNESS) * toppingThicknessMeters;
  // The wonky outline and soft shift reach out, and each used slot's top
  // offset, faded in, can lift the top, as src/sdf/layers.js's bound
  // grows them.
  const wonkiness = Math.max(wonky, 0);
  const wonkyRadiusMeters =
    wonkiness * (WONKY_OUTLINE * widestRadiusMeters + WONKY_SHIFT_METERS);
  const wonkyTopMeters =
    wonkiness * (WONKY_RISE_METERS + WONKY_LUMP_METERS) * usedSlotShare;
  // A displaced layer reaches up to its irregularity beyond its cone. With
  // no layer taller than 0, the topping has nothing to coat, so the stack
  // takes a radius of 0 and the all-zero cylinder, never an infinite span.
  writeBoundingCylinder(
    bounds.stack,
    stackBottomMeters - irregularityMeters,
    stackBottomMeters === Infinity
      ? 0
      : widestRadiusMeters +
          irregularityMeters +
          bulgedThicknessMeters +
          wonkyRadiusMeters,
    stackTopMeters +
      irregularityMeters +
      wonkyTopMeters +
      bulgedThicknessMeters +
      Math.max(topping.pileMeters, 0) +
      Math.max(decorationHeightMeters, 0),
  );
  return bounds;
};

/** #### Writes the cylinder on the Y axis that bounds a part, in place
 * - Grows the part's extent by `BOUND_MARGIN_METERS` in radius and at both
 *   ends.
 * - A part of zero radius, which a cake lacks, gives a cylinder of all
 *   zeros, with no margin, which the shader treats as a miss.
 * - Allocates nothing.
 * @param cylinder The cylinder to write, mutated: `bottomMeters`,
 *   `radiusMeters` and `topMeters`.
 * @param bottomMeters The part's lowest height, in metres.
 * @param radiusMeters The part's greatest distance from the Y axis, in
 *   metres.
 * @param topMeters The part's greatest height, in metres.
 */
const writeBoundingCylinder = (
  cylinder,
  bottomMeters,
  radiusMeters,
  topMeters,
) => {
  if (radiusMeters <= 0) {
    cylinder.bottomMeters = 0;
    cylinder.radiusMeters = 0;
    cylinder.topMeters = 0;
    return;
  }
  cylinder.bottomMeters = bottomMeters - BOUND_MARGIN_METERS;
  cylinder.radiusMeters = radiusMeters + BOUND_MARGIN_METERS;
  cylinder.topMeters = topMeters + BOUND_MARGIN_METERS;
};

/** #### Gives a recipe layer's volume, as its cone's, unrounded
 * - A frustum of its height and two radii, in metres.
 * @returns The volume, in cubic metres.
 */
const layerVolumeMeters3 = ({
  bottomRadiusMeters,
  heightMeters,
  topRadiusMeters,
}) =>
  (Math.PI *
    heightMeters *
    (bottomRadiusMeters * bottomRadiusMeters +
      bottomRadiusMeters * topRadiusMeters +
      topRadiusMeters * topRadiusMeters)) /
  3;

/** Says whether a number lies within 0 and 1, both included. */
const isFraction = (value) => value >= 0 && value <= 1;

/** #### Resolves a recipe's plate, or its lack of one, to plain numbers
 * @param plate The recipe's plate, or `null` for none.
 * @returns The plate's lengths in metres, colour, roughness, metalness,
 *   reflection fade in metres, texture id, accent colour, patina and
 *   crumb, as resolveRecipe() sets out; all zeros, coloured `#000000`, for
 *   no plate.
 */
const resolvePlate = (plate) => {
  if (!plate) {
    return {
      baseRadiusMeters: 0,
      rimRadiusMeters: 0,
      sweepHeightMeters: 0,
      lipHeightMeters: 0,
      thicknessMeters: 0,
      color: NO_PART_COLOR,
      roughness: 0,
      metalness: 0,
      reflectionFadeMeters: 0,
      holeStrength: 0,
      holeCellMeters: 0,
      inclusionCellMeters: 0,
      inclusionWeights: [0, 0, 0, 0],
      irregularityMeters: 0,
      accentColor: NO_PART_COLOR,
      patinaCoverage: 0,
      patinaSoftness: 0,
      wear: 0,
      texture: PLATE_TEXTURE_IDS.plain,
    };
  }
  const material = MATERIALS[plate.material];
  const counts = PLATE_INCLUSION_COUNT_KEYS.map(
    (key) => plate.inclusions?.[key] ?? 0,
  );
  const total = counts.reduce((sum, count) => sum + count, 0);
  const volumeMeters3 =
    Math.PI * plate.rimRadiusMeters ** 2 * plate.thicknessMeters;
  return {
    baseRadiusMeters: plate.baseRadiusMeters,
    rimRadiusMeters: plate.rimRadiusMeters,
    sweepHeightMeters: plate.sweepHeightMeters,
    lipHeightMeters: plate.lipHeightMeters,
    thicknessMeters: plate.thicknessMeters,
    color: material.color,
    roughness: material.roughness,
    metalness: material.metalness,
    reflectionFadeMeters: material.reflectionFadeMeters ?? 0,
    holeStrength: material.holeStrength,
    holeCellMeters: material.holeCellMeters,
    inclusionCellMeters: total > 0 ? Math.cbrt(volumeMeters3 / total) : 0,
    inclusionWeights: counts.map((count) => (total > 0 ? count / total : 0)),
    irregularityMeters: plate.irregularityMeters ?? 0,
    accentColor: material.accentColor ?? NO_PART_COLOR,
    patinaCoverage: material.patinaCoverage ?? 0,
    patinaSoftness: material.patinaSoftness ?? 0,
    wear: material.wear ?? 0,
    texture: PLATE_TEXTURE_IDS[material.texture ?? "plain"],
  };
};

/** #### Resolves a recipe's topping, or its lack of one, to plain numbers
 * @param topping The recipe's topping, or `null` for none.
 * @param crown The resolved layer with the highest top, or `null` for a
 *   cake with no layers, which has nothing to coat.
 * @returns The topping's base and crown radius, its coverage, lengths in
 *   metres, wave count, colour, reflection fade in metres, rim magenta,
 *   roughness and translucency; all zeros, coloured `#000000`, for no
 *   topping.
 */
const resolveTopping = (topping, crown) => {
  if (!topping || !crown) {
    return {
      baseMeters: 0,
      radiusMeters: 0,
      coverage: 0,
      thicknessMeters: 0,
      roundingMeters: 0,
      pileMeters: 0,
      dripMeters: 0,
      dripWaves: 0,
      color: NO_PART_COLOR,
      reflectionFadeMeters: 0,
      rimMagenta: 0,
      roughness: 0,
      translucency: 0,
      invisible: 0,
    };
  }
  const material = MATERIALS[topping.material];
  return {
    baseMeters: crown.bottomMeters + crown.heightMeters,
    radiusMeters: crown.topRadiusMeters,
    coverage: topping.coverage,
    thicknessMeters: topping.thicknessMeters,
    roundingMeters: topping.roundingMeters,
    pileMeters: topping.pileMeters,
    dripMeters: topping.dripMeters,
    dripWaves: topping.dripWaves,
    color: material.color,
    reflectionFadeMeters: material.reflectionFadeMeters ?? 0,
    rimMagenta: material.rimMagenta ?? 0,
    roughness: material.roughness,
    translucency: topping.translucency ?? 0,
    invisible: topping.isInvisible ? 1 : 0,
  };
};
