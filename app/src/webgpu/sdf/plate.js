/**
 * @fileoverview
 * The plate's field, as WGSL, and the tuning values of its textures. It
 * mirrors src/sdf/plate.js, name for name and in its order, and every
 * constant here that is not imported has its twin there, under the same
 * name.
 */

import { PLATE_TEXTURE_IDS } from "../../cake/resolve.js";
import { linearColorOf, toGlslFloat } from "../../sdf/decorations.js";

// The stone's mottle: the noise's cell edge, in metres, and how far it moves
// the albedo's luminance either way, as a fraction of it, unitless.
// The earthenware's mottle is broader and softer: a coarse octave of noise,
// cell edge EARTHENWARE_MOTTLE_CELL_METERS, blended by
// EARTHENWARE_MOTTLE_DETAIL_WEIGHT, unitless, with a finer one, read on
// swizzled axes at a cell ratio that is no power of 2, so neither lattice
// shows. The blend sits mostly midway, so only its upper part reaches the
// accent: the albedo stays its colour until the blend passes
// EARTHENWARE_MOTTLE_LOW, in noise units, 0 to 1, and is wholly the accent
// by EARTHENWARE_MOTTLE_HIGH, so the colour covers most of the plate and the
// accent shows in patches. The earthenware's grit speckles are an sRGB
// `#rrggbb` warm grey, EARTHENWARE_SPECKLE_COLOR, not the grit's own. First
// guesses to tune by eye.
const EARTHENWARE_MOTTLE_CELL_METERS = 0.075;
const EARTHENWARE_MOTTLE_DETAIL_CELL_METERS = 0.031;
const EARTHENWARE_MOTTLE_DETAIL_WEIGHT = 0.35;
const EARTHENWARE_MOTTLE_HIGH = 0.85;
const EARTHENWARE_MOTTLE_LOW = 0.5;
const EARTHENWARE_SPECKLE_COLOR = "#8c8379";
const STONE_MOTTLE = 0.12;
const STONE_MOTTLE_CELL_METERS = 0.015;

// How wear gathers, for scratches and dents alike: a second noise, of cells
// of the edge each gives, in metres, lifts the chance a cell holds a mark
// from its sparse to its clumped value, 0 to 1, as it rises from a low to a
// high value, in noise units, and a mark fades in over CLUMP_FADE of the
// chance, unitless, so it never cuts off mid-way. A plate's wear, 0 to 1,
// packed in `plateTexture`, moves each value marked WORN from the lightly
// worn gold's, at 0, to the copper's, at 1: more marks, in smaller clumps.
const CLUMP_FADE = 0.25;
const CLUMP_NOISE_HIGH = 0.65;
const CLUMP_NOISE_LOW = 0.4;

// The worn metal's patina: the noise's cell edge, in metres, and how much
// rougher it is, unitless. Its coverage and softness are the material's.
// Beside its patches it has wisps, faint and indistinct everywhere: a
// second noise, of cells of PATINA_WISP_CELL_METERS, in metres, read on axes
// stretched by PATINA_WISP_STRETCH, unitless, so its cells run long one way,
// ramped from PATINA_WISP_LOW to PATINA_WISP_HIGH, in noise units, and mixed
// in by up to PATINA_WISP_STRENGTH, unitless, times the plate's wear, so the
// gold, with no wear, has none.
// The scratches, each a curved stroke from a jittered cell of
// SCRATCH_CELL_METERS, in metres, gather in clumps, each the work of one
// uneven, twisting swipe: a smooth noise, of cells of the clump's edge, gives
// the strokes around a point their shared direction, SCRATCH_FLOW_RADIANS
// plus or minus SCRATCH_SWIPE_RADIANS, in radians, and shared bend, plus or
// minus SCRATCH_BEND_SWIPE of a stroke's half-length, unitless; each stroke
// then departs from them by up to SCRATCH_STROKE_SPREAD_RADIANS and
// SCRATCH_BEND_STROKE, as well as in its own offset, the share of its cell
// its middle may wander, unitless, its half-length, in metres, its taper, and
// the chance of a wedge, 0 to 1, a stroke wide at one end that tapers to a
// point, as a razor scraped sideways leaves, and how many times wider it is,
// unitless. A stroke's half-width at its middle is in metres, its roughness
// is 0 to 1, and its depth at its middle is in metres. The scratches'
// clumps are of SCRATCH_CLUMP_CELL_METERS, in metres, so a few lie over a
// plate, sparse chance SCRATCH_CHANCE_SPARSE where there is no clump. A
// cell holds SCRATCH_STROKES_PER_CELL strokes on the gold and
// SCRATCH_STROKES_PER_CELL_WORN on the copper, whole numbers, so the gold's
// clumps, cut tighter by its higher SCRATCH_CLUMP_NOISE_LOW, pack the same
// strokes closer.
// The dents, each a potato-shaped dome from a jittered cell of
// DENT_CELL_METERS, in metres: the share of the cell its middle may wander,
// unitless, its radius and depth at its middle, in metres, the least depth
// of a dent as a share of the greatest, and how far two and three lobes warp
// its outline, as shares of its radius, unitless. The least width or
// distance a division may take, in metres. First guesses to tune by eye.
const DENT_CELL_METERS = 0.02;
const DENT_CELL_WORN_METERS = 0.014;
const DENT_CHANCE_CLUMPED = 0.85;
const DENT_CHANCE_CLUMPED_WORN = 1;
const DENT_CHANCE_SPARSE = 0.08;
const DENT_CHANCE_SPARSE_WORN = 0.14;
const DENT_CLUMP_CELL_METERS = 0.06;
const DENT_CLUMP_CELL_WORN_METERS = 0.03;
const DENT_DEPTH_METERS = 0.0004;
const DENT_DEPTH_MIN_SHARE = 0.3;
const DENT_JITTER = 0.7;
const DENT_RADIUS_MAX_METERS = 0.009;
const DENT_RADIUS_MIN_METERS = 0.003;
const DENT_WARP_THREE_LOBES = 0.15;
const DENT_WARP_TWO_LOBES = 0.25;
const MIN_DISTANCE_METERS = 0.00001;
const PATINA_CELL_METERS = 0.02;
const PATINA_ROUGHNESS = 0.2;
const PATINA_WISP_CELL_METERS = 0.025;
const PATINA_WISP_HIGH = 0.75;
const PATINA_WISP_LOW = 0.35;
const PATINA_WISP_STRENGTH = 0.35;
const PATINA_WISP_STRETCH = [0.3, 1, 1.7];
const SCRATCH_BEND_STROKE = 0.1;
const SCRATCH_BEND_SWIPE = 0.3;
const SCRATCH_CELL_METERS = 0.0165;
const SCRATCH_CHANCE_CLUMPED = 1;
const SCRATCH_CHANCE_SPARSE = 0.03;
const SCRATCH_CHANCE_SPARSE_WORN = 0.1;
const SCRATCH_CLUMP_CELL_METERS = 0.07;
const SCRATCH_CLUMP_CELL_WORN_METERS = 0.03;
const SCRATCH_CLUMP_NOISE_HIGH = 0.7;
const SCRATCH_CLUMP_NOISE_LOW = 0.6;
const SCRATCH_CLUMP_NOISE_LOW_WORN = 0.4;
const SCRATCH_DEPTH_METERS = 0.00005;
const SCRATCH_FLOW_RADIANS = 0.6;
const SCRATCH_HALF_LENGTH_MAX_METERS = 0.017;
const SCRATCH_HALF_LENGTH_MIN_METERS = 0.006;
const SCRATCH_HALF_WIDTH_METERS = 0.0004;
const SCRATCH_JITTER = 0.6;
const SCRATCH_ROUGHNESS = 0.7;
const SCRATCH_STROKE_SPREAD_RADIANS = 0.12;
const SCRATCH_STROKES_PER_CELL = 2;
const SCRATCH_STROKES_PER_CELL_WORN = 1;
const SCRATCH_SWIPE_OFFSET_METERS = 1.7;
const SCRATCH_SWIPE_RADIANS = 1.2;
const SCRATCH_WEDGE_CHANCE = 0.12;
const SCRATCH_WEDGE_WIDEN = 2.5;
// The worn metal's sponge, bent into the normal only, so the silhouette
// stays smooth and the march pays nothing: pits where valueNoise(), of the
// plate's hole cell, passes SPONGE_PIT_NOISE_LOW, in noise units, 0 to 1,
// deepest at 1, SPONGE_DEPTH_METERS deep, in metres, times the plate's hole
// strength, 0 to 1.
const SPONGE_DEPTH_METERS = 0.002;
const SPONGE_PIT_NOISE_LOW = 0.6;

/** #### The WGSL of the plate's field
 * - Mirrors src/sdf/plate.js, name for name and in its order.
 * - Needs uniformsWgsl, primitivesWgsl and crumbWgsl beside it.
 * - A plate whose rim radius is 0 is skipped, as for a cake with none.
 * - The plate is a profile of three 2D segments, from the axis to the base
 *   radius along y = −thickness ÷ 2, up the sweep to the rim radius, then
 *   straight up the lip, stroked by half the thickness and revolved about
 *   the Y axis: iq's sdSegment, opRevolution and opRound, exact. Its top
 *   surface's centre is the origin, its edges are rounded by half its
 *   thickness, and it has no rounding of its own.
 * - Displaced by its irregularity and cut by its holes, as a layer is, its
 *   `plateCrumb` packing the hole strength, hole cell, inclusion cell and
 *   irregularity, the last three in metres; a shadow ray reads it without
 *   its holes.
 * - `plateTexture` packs how the plate shows: its id, plain, stone,
 *   earthenware or worn metal, a worn metal's patina coverage and
 *   softness, and its wear, 0 to 1. The stone and the earthenware share
 *   one path: mottle, grit speckles and the field's pits and unevenness;
 *   the earthenware mottles from its colour to `plateAccentColor`, its
 *   beige, with warm grey speckles. plateAlbedoAt() and
 *   plateRoughnessAt() give its surface at a point hit, and
 *   plateHeightAt() the height of its bumps, in metres, 0 where it has
 *   none, for the caller to bend the normal by.
 * - The worn metal's scratches and dents are read in surface coordinates,
 *   as plateSurfaceAt() gives them: the plate's profile unrolled flat, so
 *   they run on across the rim's inner and outer surfaces, not down them in
 *   streaks. A scratch is a curved stroke, deepest and widest at its
 *   middle, tapering to its ends, from a jittered cell; the strokes of a
 *   clump share a direction and a bend, as one twisting swipe made them,
 *   each departing from them a little; a few are wedges, wide at one end,
 *   tapering to the other, as a razor scraped sideways leaves. A dent is a
 *   potato-shaped dome, varying in radius and depth, from a jittered cell.
 *   Both gather in clumps, where a second noise is high, and overlap there.
 *   The worn metal's wear, which differs by material, sets how many marks
 *   there are and how small their clumps, and adds faint patina wisps.
 *   Each reads a 3 by 3 neighbourhood of cells, as a long stroke or a wide
 *   dent reaches no further than the next cell.
 * - plateWearAt() gives a worn metal's patina, scratch and bump height at
 *   a point in one read, for the caller to hand to plateAlbedoAt() and
 *   plateRoughnessAt() and to bend the normal from, so a pixel works each
 *   noise out once. plateHeightAt() still gives the height at any point,
 *   for the bump's neighbouring reads.
 * - plateBoundDistance() is a cheap lower bound on the plate's distance,
 *   so the cake's field can skip the plate where it cannot be the nearest
 *   part.
 * - plateField() returns the distance in metres, negative inside the plate,
 *   and its material id, `MATERIAL_PLATE`. It takes the point, and the
 *   point in the plane of revolution, q, its distance from the Y axis and
 *   its height, in metres.
 */
export const plateWgsl = /* wgsl */ `
  // The plate's material id: the first after the layers' slots, 0 to 5.
  const MATERIAL_PLATE = 7.0;

  // The textures' ids, from src/cake/resolve.js.
  const PLATE_TEXTURE_EARTHENWARE =
    ${toGlslFloat(PLATE_TEXTURE_IDS.earthenware)};
  const PLATE_TEXTURE_STONE = ${toGlslFloat(PLATE_TEXTURE_IDS.stone)};
  const PLATE_TEXTURE_WORN_METAL =
    ${toGlslFloat(PLATE_TEXTURE_IDS.wornMetal)};

  const EARTHENWARE_MOTTLE_CELL_METERS =
    ${toGlslFloat(EARTHENWARE_MOTTLE_CELL_METERS)};
  const EARTHENWARE_MOTTLE_DETAIL_CELL_METERS =
    ${toGlslFloat(EARTHENWARE_MOTTLE_DETAIL_CELL_METERS)};
  const EARTHENWARE_MOTTLE_DETAIL_WEIGHT =
    ${toGlslFloat(EARTHENWARE_MOTTLE_DETAIL_WEIGHT)};
  const EARTHENWARE_MOTTLE_HIGH =
    ${toGlslFloat(EARTHENWARE_MOTTLE_HIGH)};
  const EARTHENWARE_MOTTLE_LOW = ${toGlslFloat(EARTHENWARE_MOTTLE_LOW)};
  const STONE_MOTTLE = ${toGlslFloat(STONE_MOTTLE)};
  const STONE_MOTTLE_CELL_METERS =
    ${toGlslFloat(STONE_MOTTLE_CELL_METERS)};

  const CLUMP_FADE = ${toGlslFloat(CLUMP_FADE)};
  const CLUMP_NOISE_HIGH = ${toGlslFloat(CLUMP_NOISE_HIGH)};
  const CLUMP_NOISE_LOW = ${toGlslFloat(CLUMP_NOISE_LOW)};

  const EARTHENWARE_SPECKLE_COLOR =
    ${linearColorOf(EARTHENWARE_SPECKLE_COLOR)};

  const DENT_CELL_METERS = ${toGlslFloat(DENT_CELL_METERS)};
  const DENT_CELL_WORN_METERS =
    ${toGlslFloat(DENT_CELL_WORN_METERS)};
  const DENT_CHANCE_CLUMPED = ${toGlslFloat(DENT_CHANCE_CLUMPED)};
  const DENT_CHANCE_CLUMPED_WORN =
    ${toGlslFloat(DENT_CHANCE_CLUMPED_WORN)};
  const DENT_CHANCE_SPARSE = ${toGlslFloat(DENT_CHANCE_SPARSE)};
  const DENT_CHANCE_SPARSE_WORN =
    ${toGlslFloat(DENT_CHANCE_SPARSE_WORN)};
  const DENT_CLUMP_CELL_METERS =
    ${toGlslFloat(DENT_CLUMP_CELL_METERS)};
  const DENT_CLUMP_CELL_WORN_METERS =
    ${toGlslFloat(DENT_CLUMP_CELL_WORN_METERS)};
  const DENT_DEPTH_METERS = ${toGlslFloat(DENT_DEPTH_METERS)};
  const DENT_DEPTH_MIN_SHARE = ${toGlslFloat(DENT_DEPTH_MIN_SHARE)};
  const DENT_JITTER = ${toGlslFloat(DENT_JITTER)};
  const DENT_RADIUS_MAX_METERS =
    ${toGlslFloat(DENT_RADIUS_MAX_METERS)};
  const DENT_RADIUS_MIN_METERS =
    ${toGlslFloat(DENT_RADIUS_MIN_METERS)};
  const DENT_WARP_THREE_LOBES =
    ${toGlslFloat(DENT_WARP_THREE_LOBES)};
  const DENT_WARP_TWO_LOBES = ${toGlslFloat(DENT_WARP_TWO_LOBES)};
  const MIN_DISTANCE_METERS = ${toGlslFloat(MIN_DISTANCE_METERS)};
  const PATINA_CELL_METERS = ${toGlslFloat(PATINA_CELL_METERS)};
  const PATINA_ROUGHNESS = ${toGlslFloat(PATINA_ROUGHNESS)};
  const PATINA_WISP_CELL_METERS =
    ${toGlslFloat(PATINA_WISP_CELL_METERS)};
  const PATINA_WISP_HIGH = ${toGlslFloat(PATINA_WISP_HIGH)};
  const PATINA_WISP_LOW = ${toGlslFloat(PATINA_WISP_LOW)};
  const PATINA_WISP_STRENGTH = ${toGlslFloat(PATINA_WISP_STRENGTH)};
  const PATINA_WISP_STRETCH =
    vec3f(${PATINA_WISP_STRETCH.map(toGlslFloat).join(", ")});
  const SCRATCH_BEND_STROKE = ${toGlslFloat(SCRATCH_BEND_STROKE)};
  const SCRATCH_BEND_SWIPE = ${toGlslFloat(SCRATCH_BEND_SWIPE)};
  const SCRATCH_CELL_METERS = ${toGlslFloat(SCRATCH_CELL_METERS)};
  const SCRATCH_CHANCE_CLUMPED =
    ${toGlslFloat(SCRATCH_CHANCE_CLUMPED)};
  const SCRATCH_CHANCE_SPARSE = ${toGlslFloat(SCRATCH_CHANCE_SPARSE)};
  const SCRATCH_CHANCE_SPARSE_WORN =
    ${toGlslFloat(SCRATCH_CHANCE_SPARSE_WORN)};
  const SCRATCH_CLUMP_CELL_METERS =
    ${toGlslFloat(SCRATCH_CLUMP_CELL_METERS)};
  const SCRATCH_CLUMP_CELL_WORN_METERS =
    ${toGlslFloat(SCRATCH_CLUMP_CELL_WORN_METERS)};
  const SCRATCH_CLUMP_NOISE_HIGH =
    ${toGlslFloat(SCRATCH_CLUMP_NOISE_HIGH)};
  const SCRATCH_CLUMP_NOISE_LOW =
    ${toGlslFloat(SCRATCH_CLUMP_NOISE_LOW)};
  const SCRATCH_CLUMP_NOISE_LOW_WORN =
    ${toGlslFloat(SCRATCH_CLUMP_NOISE_LOW_WORN)};
  const SCRATCH_DEPTH_METERS = ${toGlslFloat(SCRATCH_DEPTH_METERS)};
  const SCRATCH_FLOW_RADIANS = ${toGlslFloat(SCRATCH_FLOW_RADIANS)};
  const SCRATCH_HALF_LENGTH_MAX_METERS =
    ${toGlslFloat(SCRATCH_HALF_LENGTH_MAX_METERS)};
  const SCRATCH_HALF_LENGTH_MIN_METERS =
    ${toGlslFloat(SCRATCH_HALF_LENGTH_MIN_METERS)};
  const SCRATCH_HALF_WIDTH_METERS =
    ${toGlslFloat(SCRATCH_HALF_WIDTH_METERS)};
  const SCRATCH_JITTER = ${toGlslFloat(SCRATCH_JITTER)};
  const SCRATCH_ROUGHNESS = ${toGlslFloat(SCRATCH_ROUGHNESS)};
  const SCRATCH_STROKE_SPREAD_RADIANS =
    ${toGlslFloat(SCRATCH_STROKE_SPREAD_RADIANS)};
  const SCRATCH_STROKES_PER_CELL =
    ${toGlslFloat(SCRATCH_STROKES_PER_CELL)};
  const SCRATCH_STROKES_PER_CELL_WORN =
    ${toGlslFloat(SCRATCH_STROKES_PER_CELL_WORN)};
  // Every cell of the 3 by 3, once per stroke a cell may hold.
  const SCRATCH_STROKE_READS = 18;
  const SCRATCH_SWIPE_OFFSET_METERS =
    ${toGlslFloat(SCRATCH_SWIPE_OFFSET_METERS)};
  const SCRATCH_SWIPE_RADIANS =
    ${toGlslFloat(SCRATCH_SWIPE_RADIANS)};
  const SCRATCH_WEDGE_CHANCE = ${toGlslFloat(SCRATCH_WEDGE_CHANCE)};
  const SCRATCH_WEDGE_WIDEN = ${toGlslFloat(SCRATCH_WEDGE_WIDEN)};
  const SPONGE_DEPTH_METERS = ${toGlslFloat(SPONGE_DEPTH_METERS)};
  const SPONGE_PIT_NOISE_LOW = ${toGlslFloat(SPONGE_PIT_NOISE_LOW)};

  // Whether the plate wears the texture of the id given.
  fn isPlateTexture(id: f32) -> bool {
    return abs(cake.plateTexture.x - id) < 0.5;
  }

  // Whether the plate's texture is the stone's or the earthenware's, which
  // share the mottle and the grit speckles.
  fn isPlateStoneLike() -> bool {
    return isPlateTexture(PLATE_TEXTURE_STONE) ||
      isPlateTexture(PLATE_TEXTURE_EARTHENWARE);
  }

  // Whether the plate's texture has bumps, which bend the normal at a hit.
  fn plateHasBump() -> bool {
    return isPlateTexture(PLATE_TEXTURE_WORN_METAL);
  }

  // The distance from q to the segment between a and b, and, in y, how far
  // along it the closest point lies, both in metres.
  fn segmentDistanceAlong(q: vec2f, a: vec2f, b: vec2f) -> vec2f {
    let qa = q - a;
    let ba = b - a;
    let h = clamp(
      dot(qa, ba) / max(dot(ba, ba), MIN_DIVISOR_METERS_SQUARED),
      0.0,
      1.0
    );
    return vec2f(length(qa - ba * h), h * length(ba));
  }

  // The plate's surface at p, unrolled flat, in metres: the plate's profile
  // from the axis, its floor, up its sweep and lip, measured along itself,
  // as the distance from the origin, in the direction of p round the Y
  // axis. On the floor it is p's own x and z. Where the surface climbs, it
  // goes on outwards instead of straight up, so a pattern read in it runs
  // on over the rim with no seam and no vertical streaks. The inner and
  // outer surfaces of the rim share it.
  fn plateSurfaceAt(p: vec3f) -> vec2f {
    let radius = length(p.xz);
    let q = vec2f(radius, p.y);
    let halfThickness = 0.5 * cake.plateThicknessMeters;
    let center = vec2f(0.0, -halfThickness);
    let base = vec2f(cake.plateBaseRadiusMeters, -halfThickness);
    let rim = vec2f(
      cake.plateRimRadiusMeters,
      cake.plateSweepHeightMeters - halfThickness
    );
    let lip =
      vec2f(cake.plateRimRadiusMeters, rim.y + cake.plateLipHeightMeters);
    let sweepStart = cake.plateBaseRadiusMeters;
    let lipStart = sweepStart + length(rim - base);
    var hit = segmentDistanceAlong(q, center, base);
    let sweepHit = segmentDistanceAlong(q, base, rim);
    if (sweepHit.x < hit.x) {
      hit = vec2f(sweepHit.x, sweepStart + sweepHit.y);
    }
    let lipHit = segmentDistanceAlong(q, rim, lip);
    if (lipHit.x < hit.x) { hit = vec2f(lipHit.x, lipStart + lipHit.y); }
    return p.xz * (hit.y / max(radius, MIN_DISTANCE_METERS));
  }

  // The patina's share of the surface at p, 0 bare to 1 full: the greater
  // of its patches and its wisps. The patches are noise passing 1 - the
  // plate's coverage, over the plate's softness either way. The wisps are a
  // stretched, finer noise, ramped from PATINA_WISP_LOW to
  // PATINA_WISP_HIGH, at up to PATINA_WISP_STRENGTH of the plate's wear.
  fn patinaAt(p: vec3f) -> f32 {
    let threshold = 1.0 - cake.plateTexture.y;
    let patches = smoothstep(
      threshold - cake.plateTexture.z,
      threshold + cake.plateTexture.z,
      valueNoise(p, PATINA_CELL_METERS)
    );
    let wisps = cake.plateTexture.w * PATINA_WISP_STRENGTH * smoothstep(
      PATINA_WISP_LOW,
      PATINA_WISP_HIGH,
      valueNoise(p * PATINA_WISP_STRETCH, PATINA_WISP_CELL_METERS)
    );
    return max(patches, wisps);
  }

  // How readily wear shows at a point on the unrolled surface, as a chance
  // from the sparse to the clumped value given: a smooth noise of cells of
  // the edge given, in metres, which the offset, in metres, puts out of
  // step with another's, rising from the low to the high value given, in
  // noise units.
  fn wearChanceAt(
    surface: vec2f,
    cellMeters: f32,
    offsetMeters: f32,
    lowNoise: f32,
    highNoise: f32,
    sparseChance: f32,
    clumpedChance: f32
  ) -> f32 {
    let noise = valueNoise(
      vec3f(surface.x, offsetMeters, surface.y),
      cellMeters
    );
    return mix(sparseChance, clumpedChance, smoothstep(
      lowNoise,
      highNoise,
      noise
    ));
  }

  // The worn metal's scratch at a point on the unrolled surface, 0 to 1 at
  // the middle of a stroke: each jittered cell of the 3 by 3 around it may
  // hold one, where its hash passes the clumped chance, fading in over
  // CLUMP_FADE. A clump is one swipe: a smooth noise, in cells of the
  // clump's edge, gives every stroke near a point the same direction and
  // bend, which each stroke then perturbs a little. A stroke bends, and is
  // deepest and widest at its middle, tapering to its ends; a wedge is wide
  // at its start, tapering to a point. Strokes overlap by the greatest. The
  // plate's wear gives the clump its size, its reach and its sparse chance.
  fn scratchAt(surface: vec2f) -> f32 {
    let wear = cake.plateTexture.w;
    let clumpMeters = mix(
      SCRATCH_CLUMP_CELL_METERS,
      SCRATCH_CLUMP_CELL_WORN_METERS,
      wear
    );
    let cell = floor(surface / SCRATCH_CELL_METERS);
    let chance = wearChanceAt(
      surface,
      clumpMeters,
      0.5,
      mix(SCRATCH_CLUMP_NOISE_LOW, SCRATCH_CLUMP_NOISE_LOW_WORN, wear),
      SCRATCH_CLUMP_NOISE_HIGH,
      mix(SCRATCH_CHANCE_SPARSE, SCRATCH_CHANCE_SPARSE_WORN, wear),
      SCRATCH_CHANCE_CLUMPED
    );
    let swipe = 2.0 * valueNoise(
      vec3f(surface.x, SCRATCH_SWIPE_OFFSET_METERS, surface.y),
      clumpMeters
    ) - 1.0;
    let strokesPerCell = mix(
      SCRATCH_STROKES_PER_CELL,
      SCRATCH_STROKES_PER_CELL_WORN,
      wear
    );
    var scratch = 0.0;
    for (var i = 0; i < SCRATCH_STROKE_READS; i++) {
      let stroke = i / 9;
      if (f32(stroke) >= strokesPerCell) { break; }
      let cellIndex = i % 9;
      let neighbour =
        cell + vec2f(f32(cellIndex % 3 - 1), f32(cellIndex / 3 - 1));
      // Seed each stroke of a cell apart; the first keeps the seed 2, and
      // later ones skip the dents' 3.
      var hash = cellHash(
        vec3f(neighbour.x, 2.0 + 2.0 * f32(stroke), neighbour.y)
      );
      let strength = clamp(
        (chance - unitOfHash(hash)) / CLUMP_FADE,
        0.0,
        1.0
      );
      if (strength <= 0.0) { continue; }
      hash = nextHash(hash);
      let jitterX = unitOfHash(hash);
      hash = nextHash(hash);
      let jitterY = unitOfHash(hash);
      hash = nextHash(hash);
      let angle = SCRATCH_FLOW_RADIANS +
        SCRATCH_SWIPE_RADIANS * swipe +
        SCRATCH_STROKE_SPREAD_RADIANS * (2.0 * unitOfHash(hash) - 1.0);
      hash = nextHash(hash);
      let halfLength = mix(
        SCRATCH_HALF_LENGTH_MIN_METERS,
        SCRATCH_HALF_LENGTH_MAX_METERS,
        unitOfHash(hash)
      );
      hash = nextHash(hash);
      let bend = SCRATCH_BEND_SWIPE * swipe +
        SCRATCH_BEND_STROKE * (2.0 * unitOfHash(hash) - 1.0);
      hash = nextHash(hash);
      let isWedge = unitOfHash(hash) < SCRATCH_WEDGE_CHANCE;
      let centre = (
        neighbour + 0.5 + SCRATCH_JITTER * (vec2f(jitterX, jitterY) - 0.5)
      ) * SCRATCH_CELL_METERS;
      let along = vec2f(cos(angle), sin(angle));
      let offset = surface - centre;
      let t = dot(offset, along) / halfLength;
      if (abs(t) >= 1.0) { continue; }
      let sideways = dot(offset, vec2f(-along.y, along.x)) -
        bend * halfLength * t * t;
      let taper = select(1.0 - t * t, 0.5 * (1.0 - t), isWedge);
      let halfWidth = SCRATCH_HALF_WIDTH_METERS * taper *
        select(1.0, SCRATCH_WEDGE_WIDEN, isWedge);
      let groove = 1.0 - smoothstep(
        0.0,
        1.0,
        abs(sideways) / max(halfWidth, MIN_DISTANCE_METERS)
      );
      scratch = max(scratch, strength * taper * groove);
    }
    return scratch;
  }

  // The worn metal's dent at a point on the unrolled surface, 0 to 1 at the
  // middle of a dent of the greatest depth: each jittered cell of the 3 by
  // 3 around it may hold one, as for a scratch, of a hashed radius and
  // depth, falling off as a squared parabola of its distance over its
  // radius, which two and three lobes of hashed phase warp into a potato
  // shape. Dents overlap by adding. The plate's wear gives the cell, the
  // clump and the chances their values, from the gold's to the copper's.
  fn dentAt(surface: vec2f) -> f32 {
    let wear = cake.plateTexture.w;
    let cellMeters = mix(DENT_CELL_METERS, DENT_CELL_WORN_METERS, wear);
    let cell = floor(surface / cellMeters);
    let chance = wearChanceAt(
      surface,
      mix(DENT_CLUMP_CELL_METERS, DENT_CLUMP_CELL_WORN_METERS, wear),
      0.9,
      CLUMP_NOISE_LOW,
      CLUMP_NOISE_HIGH,
      mix(DENT_CHANCE_SPARSE, DENT_CHANCE_SPARSE_WORN, wear),
      mix(DENT_CHANCE_CLUMPED, DENT_CHANCE_CLUMPED_WORN, wear)
    );
    var dent = 0.0;
    for (var i = 0; i < 9; i++) {
      let neighbour = cell + vec2f(f32(i % 3 - 1), f32(i / 3 - 1));
      var hash = cellHash(vec3f(neighbour.x, 3.0, neighbour.y));
      let strength = clamp(
        (chance - unitOfHash(hash)) / CLUMP_FADE,
        0.0,
        1.0
      );
      if (strength <= 0.0) { continue; }
      hash = nextHash(hash);
      let jitterX = unitOfHash(hash);
      hash = nextHash(hash);
      let jitterY = unitOfHash(hash);
      hash = nextHash(hash);
      let radius = mix(
        DENT_RADIUS_MIN_METERS,
        DENT_RADIUS_MAX_METERS,
        unitOfHash(hash)
      );
      let centre = (
        neighbour + 0.5 + DENT_JITTER * (vec2f(jitterX, jitterY) - 0.5)
      ) * cellMeters;
      let offset = surface - centre;
      let fromCentre = length(offset);
      let warp = DENT_WARP_TWO_LOBES + DENT_WARP_THREE_LOBES;
      if (fromCentre >= radius * (1.0 + warp)) { continue; }
      hash = nextHash(hash);
      let depth = mix(DENT_DEPTH_MIN_SHARE, 1.0, unitOfHash(hash));
      hash = nextHash(hash);
      let phaseTwo = 2.0 * PI * unitOfHash(hash);
      hash = nextHash(hash);
      let phaseThree = 2.0 * PI * unitOfHash(hash);
      var angle = 0.0;
      if (fromCentre > MIN_DISTANCE_METERS) {
        angle = atan2(offset.y, offset.x);
      }
      let potato = 1.0 +
        DENT_WARP_TWO_LOBES * cos(2.0 * angle + phaseTwo) +
        DENT_WARP_THREE_LOBES * cos(3.0 * angle + phaseThree);
      let reach = fromCentre / (radius * potato);
      let dome = max(1.0 - reach * reach, 0.0);
      dent += strength * depth * dome * dome;
    }
    return dent;
  }

  // The height of the worn metal's bumps at p, in metres, down: its dents,
  // its scratches and its sponge pits. It takes the scratch strength at p
  // and the plate's surface there, which the caller has already read.
  fn plateHeightFrom(p: vec3f, scratch: f32, surface: vec2f) -> f32 {
    var pit = 0.0;
    if (cake.plateCrumb.x > 0.0) {
      pit = smoothstep(
        SPONGE_PIT_NOISE_LOW,
        1.0,
        valueNoise(p, cake.plateCrumb.y)
      );
    }
    return -DENT_DEPTH_METERS * dentAt(surface) -
      SCRATCH_DEPTH_METERS * scratch -
      SPONGE_DEPTH_METERS * cake.plateCrumb.x * pit;
  }

  // The worn metal's wear at the point hit, worked out once for the
  // pixel: x the patina's share, 0 to 1, y the scratch strength, 0 to 1,
  // and z the bump's height, in metres, as plateHeightAt() gives it. Only
  // for a worn metal: the caller gives every other pixel vec3f(0.0).
  fn plateWearAt(p: vec3f) -> vec3f {
    let surface = plateSurfaceAt(p);
    let scratch = scratchAt(surface);
    return vec3f(patinaAt(p), scratch, plateHeightFrom(p, scratch, surface));
  }

  // The plate's albedo at the point hit, in linear space: its colour,
  // varied by its texture. The stone's mottle moves its luminance; the
  // earthenware's mixes it towards its accent colour. Grit speckles take
  // their own colour on the stone, and EARTHENWARE_SPECKLE_COLOR on the
  // earthenware. A worn metal's patina comes from plateWear, as
  // plateWearAt() gives it.
  fn plateAlbedoAt(p: vec3f, plateWear: vec3f) -> vec3f {
    if (isPlateStoneLike()) {
      let speckle =
        inclusionAt(p, cake.plateCrumb.z, cake.plateInclusionWeights);
      if (speckle > 0.0) {
        return select(
          inclusionAlbedoOf(speckle),
          EARTHENWARE_SPECKLE_COLOR,
          isPlateTexture(PLATE_TEXTURE_EARTHENWARE)
        );
      }
      if (isPlateTexture(PLATE_TEXTURE_EARTHENWARE)) {
        let blend = mix(
          valueNoise(p, EARTHENWARE_MOTTLE_CELL_METERS),
          valueNoise(p.zyx, EARTHENWARE_MOTTLE_DETAIL_CELL_METERS),
          EARTHENWARE_MOTTLE_DETAIL_WEIGHT
        );
        return mix(
          cake.plateColor,
          cake.plateAccentColor,
          smoothstep(EARTHENWARE_MOTTLE_LOW, EARTHENWARE_MOTTLE_HIGH, blend)
        );
      }
      let mottle = valueNoise(p, STONE_MOTTLE_CELL_METERS);
      return cake.plateColor * (1.0 + STONE_MOTTLE * (2.0 * mottle - 1.0));
    }
    if (isPlateTexture(PLATE_TEXTURE_WORN_METAL)) {
      return mix(cake.plateColor, cake.plateAccentColor, plateWear.x);
    }
    return cake.plateColor;
  }

  // The plate's roughness at the point hit, varied by its texture. A worn
  // metal's patina and scratches come from plateWear, as plateWearAt()
  // gives it.
  fn plateRoughnessAt(p: vec3f, plateWear: vec3f) -> f32 {
    if (isPlateStoneLike()) {
      let speckle =
        inclusionAt(p, cake.plateCrumb.z, cake.plateInclusionWeights);
      // Not a select(), which would read the inclusion of no speckle too.
      if (speckle > 0.0) { return inclusionRoughnessOf(speckle); }
      return cake.plateRoughness;
    }
    if (isPlateTexture(PLATE_TEXTURE_WORN_METAL)) {
      let worn = cake.plateRoughness + PATINA_ROUGHNESS * plateWear.x;
      return mix(worn, SCRATCH_ROUGHNESS, plateWear.y);
    }
    return cake.plateRoughness;
  }

  // The height of the plate's bumps at p, in metres, 0 where its texture
  // has none: the worn metal's scratches, dents and sponge pits, down.
  // Only the caller's finite differences read it, so a constant offset is
  // free.
  fn plateHeightAt(p: vec3f) -> f32 {
    if (isPlateTexture(PLATE_TEXTURE_WORN_METAL)) {
      let surface = plateSurfaceAt(p);
      return plateHeightFrom(p, scratchAt(surface), surface);
    }
    return 0.0;
  }

  // A lower bound on the distance to the plate, in metres: the greatest of
  // the distances beyond its stroked profile's extent, out past the rim,
  // below the underside at -thickness and above the lip's top at sweep +
  // lip, less its irregularity's amplitude. The plate lies wholly inside
  // all three, the displacement reaches the amplitude beyond it at most,
  // and the holes only raise the distance, so the bound never exceeds the
  // plate's own distance, inside it or out.
  fn plateBoundDistance(q: vec2f) -> f32 {
    if (cake.plateRimRadiusMeters <= 0.0) { return NO_SURFACE_METERS; }
    return max(
      max(
        q.x - (cake.plateRimRadiusMeters + 0.5 * cake.plateThicknessMeters),
        -cake.plateThicknessMeters - q.y
      ),
      q.y - (cake.plateSweepHeightMeters + cake.plateLipHeightMeters)
    ) - cake.plateCrumb.w;
  }

  // The field of the plate at p, with q its point in the plane of
  // revolution: x is the distance in metres, negative inside it, and y its
  // material id. The stroked profile is displaced by the plate's
  // irregularity, as irregularityAt() gives it, which raises the gradient
  // by up to the amplitude times IRREGULARITY_WAVES_PER_METER, so the
  // march steps by IRREGULARITY_STEP_FACTOR while it has one, and cut by
  // its fractal holes, unskinned, where the plate has any, is not worn
  // metal, whose sponge is shading only, and the ray is not a shadow ray,
  // which treats it as solid.
  fn plateField(p: vec3f, q: vec2f, isShadowRay: bool) -> vec2f {
    if (cake.plateRimRadiusMeters <= 0.0) {
      return vec2f(NO_SURFACE_METERS, MATERIAL_PLATE);
    }
    let halfThickness = 0.5 * cake.plateThicknessMeters;
    // The profile's four corners, as distance from the axis and height.
    let center = vec2f(0.0, -halfThickness);
    let base = vec2f(cake.plateBaseRadiusMeters, -halfThickness);
    let rim = vec2f(
      cake.plateRimRadiusMeters,
      cake.plateSweepHeightMeters - halfThickness
    );
    let lip =
      vec2f(cake.plateRimRadiusMeters, rim.y + cake.plateLipHeightMeters);
    let profile = min(
      min(segmentDistance(q, center, base), segmentDistance(q, base, rim)),
      segmentDistance(q, rim, lip)
    );
    let plain = profile - halfThickness + irregularityAt(p, cake.plateCrumb.w);
    // The worn metal's sponge is in its bump, plateHeightAt(), not here.
    if (isShadowRay || isPlateTexture(PLATE_TEXTURE_WORN_METAL)) {
      return vec2f(plain, MATERIAL_PLATE);
    }
    return vec2f(
      holesDistance(p, cake.plateCrumb.y, plain, cake.plateCrumb.x),
      MATERIAL_PLATE
    );
  }
`;
