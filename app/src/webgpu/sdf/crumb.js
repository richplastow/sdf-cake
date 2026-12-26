/**
 * @fileoverview
 * The crumb of a layer, as WGSL: its fractal holes, the inclusions coloured
 * into its cut faces, and the irregularity of its surface. It mirrors
 * src/sdf/crumb.js, name for name and in its order, and every constant here
 * that is not imported has its twin there, under the same name.
 */

import { INCLUSION_KINDS } from "../../sdf/crumb.js";
import { linearColorOf, toGlslFloat } from "../../sdf/decorations.js";

// The chocolate that fills a layer's holes, where its material's
// `holeFill` asks for it: an sRGB `#rrggbb` colour and a roughness, 0 to 1.
const HOLE_FILL_COLOR = "#3b2314";
const HOLE_FILL_ROUGHNESS = 0.35;

// The crust a baked layer browns to near its outer surface, where its
// material's `crust` asks for it: an sRGB `#rrggbb` colour, and the depth
// in metres over which it fades to the layer's own colour.
const CRUST_COLOR = "#7a4a22";
const CRUST_DEPTH_METERS = 0.0025;
// The scorch marks a layer's material may ask for with its `scorch`: sRGB
// `#rrggbb` colours, the plain one and the muted brown and grey a varied
// scorch ranges between; the noise's cell edge, in metres, for large,
// blurry patches, before the material's scale; and the noise's threshold,
// unitless, at the rim and at the centre, lower in the middle so the
// patches cluster there within SCORCH_CENTRE_METERS of the axis, and its
// softness. Each layer's slot, plus its material's scorch seed, shifts the
// noise by SCORCH_SLOT_SHIFT_CELLS, in cells of the noise, so stacked layers
// scorch differently, and a change of scale zooms the pattern about the
// cake's axis instead of sliding it. Tuning values.
const SCORCH_CELL_METERS = 0.03;
const SCORCH_CENTRE_METERS = 0.07;
const SCORCH_COLOR = "#1c120b";
const SCORCH_VARIED_BROWN = "#3b2a1f";
const SCORCH_VARIED_GREY = "#58554f";
const SCORCH_SLOT_SHIFT_CELLS = 37; // whole cells, per slot or seed step
const SCORCH_SOFTNESS = 0.35;
const SCORCH_THRESHOLD_CENTRE = 0.25;
const SCORCH_THRESHOLD_RIM = 0.95;
// How dark a layer already darker than CRUST_COLOR browns to, as a factor
// on its own linear colour, unitless: a chocolate sponge's crust darkens
// rather than lightens it.
const DARK_CRUST_FACTOR = 0.55;
// The filter, an sRGB `#rrggbb` colour, that a holed layer's crumb is
// seen through at the fully occluded floor of a hole: it absorbs the blue
// and green most, so the crumb turns a warmer, browner shade of itself.
// Tuning value.
const HOLE_WARM_COLOR = "#e8b48c";

// The greatest semi-axis of any inclusion kind, in metres.
const INCLUSION_REACH_METERS = Math.max(
  ...INCLUSION_KINDS.flatMap((kind) => kind.semiAxesMeters),
);

/** #### The WGSL of the crumb
 * - Needs primitivesWgsl beside it, with its hashes. Reads no uniform: its
 *   callers pass a layer's values.
 * - holesDistance() cuts a layer's fractal holes from its distance, and
 *   skinnedHolesDistance() cuts them beneath a skin that lets only the
 *   larger through, narrower; warmedCrumbAlbedo() warms the crumb deep in
 *   a hole.
 * - inclusionAt() gives the material id of the inclusion at a point inside
 *   a layer, or on a stone plate, 50 to 53, or 0 where it lies in none;
 *   inclusionAlbedoOf() and inclusionRoughnessOf() map that id to its
 *   surface.
 * - irregularityAt() gives the displacement of a layer's distance.
 */
export const crumbWgsl = /* wgsl */ `
  // How far outside the plain layer, in metres, the holes are still cut:
  // beyond it they cannot reach the surface, and the plain distance, never
  // more than the holed one, is returned instead, as the research
  // measured.
  const CRUMB_CLIP_METERS = 0.01;
  // A shift of the cell indices, in cells, so they hash as unsigned
  // integers, never negative: past the cake's reach in the finest cells.
  const CRUMB_CELL_SHIFT = 4096.0;
  // The octaves of holes, each half the size of the last and turned.
  const HOLE_OCTAVES = 2;
  // The smooth maximum the holes are cut with, as a fraction of their
  // octave's cell, unitless.
  const HOLE_SMOOTH_FRACTION = 0.2;
  // Turns a point into the next octave's cells, twice as fine and rotated:
  // iq's matrix, https://iquilezles.org/articles/fbmsdf/, twice a rotation.
  const HOLE_OCTAVE_TURN = mat3x3f(
    0.00, 1.60, 1.20,
    -1.60, 0.72, -0.96,
    -1.20, -0.96, 1.28
  );
  // Turns the first octave's cells, so no face of the cake, upright or
  // level, slices them along a row or a column of corners: half of
  // HOLE_OCTAVE_TURN, a pure rotation, which keeps the distance exact.
  const HOLE_BASE_TURN = 0.5 * HOLE_OCTAVE_TURN;
  // The most a hole's centre moves from its corner along each axis, in
  // cells, either way. With the greatest radius, half a cell, it stays
  // under one cell, so a sphere from a corner outside the eight checked
  // lies at least a quarter cell from the point.
  const HOLE_JITTER_CELLS = 0.25;
  // The jitter's three fields of bits, one an axis, in the corner's next
  // hash: each field's width in bits, and its greatest value.
  const HOLE_JITTER_FIELD_BITS = 10u;
  const HOLE_JITTER_FIELD_MASK = (1u << HOLE_JITTER_FIELD_BITS) - 1u;
  // How deep the skin over a layer's holes is, in metres, and how far the
  // holes that open through it shrink, as a fraction of their octave's
  // greatest radius, unitless: the smaller holes stay shut beneath it and
  // the larger open narrower, so an outer surface shows a lesser crumb
  // than a cut face, about a third as many openings as measured in a port
  // of the field. Tuning values.
  const HOLE_SKIN_METERS = 0.0015;
  const HOLE_SKIN_ERODE = 0.3;
  // The filter that warms the crumb deep in a hole, in linear space.
  const HOLE_WARM_COLOR = ${linearColorOf(HOLE_WARM_COLOR)};
  // The least inclusion cell, in metres: twice the greatest semi-axis, so
  // every item reaching the point lies in one of the eight cells checked.
  const INCLUSION_LEAST_CELL_METERS = ${toGlslFloat(
    2 * INCLUSION_REACH_METERS,
  )};
  const MATERIAL_INCLUSION_FIRST = ${toGlslFloat(
    INCLUSION_KINDS[0].materialId,
  )};
  // The kinds' colours in linear space, roughnesses and semi-axes in
  // metres, in INCLUSION_KINDS's order: chips, nuts, raisins, grit.
  const INCLUSION_COLORS = array<vec3f, 4>(
    ${INCLUSION_KINDS.map((kind) => linearColorOf(kind.color)).join(",\n    ")}
  );
  const INCLUSION_ROUGHNESSES = array<f32, 4>(
    ${INCLUSION_KINDS.map((kind) => toGlslFloat(kind.roughness)).join(", ")}
  );
  const INCLUSION_SEMI_AXES_METERS = array<vec3f, 4>(
    ${INCLUSION_KINDS.map(semiAxesOf).join(",\n    ")}
  );
  // The colour, in linear space, and roughness of the chocolate that fills
  // a layer's holes where its material asks for it.
  const HOLE_FILL_COLOR = ${linearColorOf(HOLE_FILL_COLOR)};
  const HOLE_FILL_ROUGHNESS = ${toGlslFloat(HOLE_FILL_ROUGHNESS)};
  // The crust's colour, in linear space, and the depth it fades over, in
  // metres.
  const CRUST_COLOR = ${linearColorOf(CRUST_COLOR)};
  const CRUST_DEPTH_METERS = ${toGlslFloat(CRUST_DEPTH_METERS)};
  const DARK_CRUST_FACTOR = ${toGlslFloat(DARK_CRUST_FACTOR)};
  const SCORCH_CELL_METERS = ${toGlslFloat(SCORCH_CELL_METERS)};
  const SCORCH_CENTRE_METERS = ${toGlslFloat(SCORCH_CENTRE_METERS)};
  const SCORCH_COLOR = ${linearColorOf(SCORCH_COLOR)};
  const SCORCH_VARIED_BROWN = ${linearColorOf(SCORCH_VARIED_BROWN)};
  const SCORCH_VARIED_GREY = ${linearColorOf(SCORCH_VARIED_GREY)};
  const SCORCH_SLOT_SHIFT_CELLS = ${toGlslFloat(
    SCORCH_SLOT_SHIFT_CELLS,
  )};
  const SCORCH_SOFTNESS = ${toGlslFloat(SCORCH_SOFTNESS)};
  const SCORCH_THRESHOLD_CENTRE = ${toGlslFloat(
    SCORCH_THRESHOLD_CENTRE,
  )};
  const SCORCH_THRESHOLD_RIM = ${toGlslFloat(SCORCH_THRESHOLD_RIM)};
  // Rec. 709's luminance weights, for linear sRGB.
  const LUMINANCE_WEIGHTS = vec3f(0.2126, 0.7152, 0.0722);
  // The irregularity's angular frequency along each axis, in radians per
  // metre: a lump about 8 cm across.
  const IRREGULARITY_WAVES_PER_METER = 40.0;

  // The hash of a cell, by its indices.
  fn cellHash(cell: vec3f) -> u32 {
    let key = vec3u(cell + CRUMB_CELL_SHIFT);
    return lowbias32(key.x + lowbias32(key.y + lowbias32(key.z)));
  }

  // The distance, in cells, to the nearest of eight spheres by the corners
  // of the cell holding x, x in cells, each of a radius by its corner's
  // hash under half a cell, times the strength, and its centre moved from
  // its corner by up to HOLE_JITTER_CELLS along each axis by the fields of
  // the next hash: iq's sdBase, https://iquilezles.org/articles/fbmsdf/,
  // with jittered centres. Exact inside every hole and within a quarter
  // cell of one, where the surface lies; deeper in the crumb it may read
  // the holes too far, which only lowers the field inside the solid.
  fn holeSpheresDistance(x: vec3f, strength: f32) -> f32 {
    let cell = floor(x);
    let f = x - cell;
    var d = NO_SURFACE_METERS;
    for (var i = 0; i < 8; i++) {
      let corner = vec3f(f32(i & 1), f32((i >> 1) & 1), f32(i >> 2));
      let hash = cellHash(cell + corner);
      let radius = 0.5 * strength * unitOfHash(hash);
      let bits = nextHash(hash);
      let fields = vec3u(
        bits,
        bits >> HOLE_JITTER_FIELD_BITS,
        bits >> (2u * HOLE_JITTER_FIELD_BITS)
      ) & vec3u(HOLE_JITTER_FIELD_MASK);
      let jitter = HOLE_JITTER_CELLS *
        (2.0 * vec3f(fields) / f32(HOLE_JITTER_FIELD_MASK) - 1.0);
      d = min(d, length(f - corner - jitter) - radius);
    }
    return d;
  }

  // A layer's distance at p, in metres, with its fractal holes cut from
  // it: x bare, and y beneath its skin. HOLE_OCTAVES octaves of
  // holeSpheresDistance(), from cells of the hole cell's edge, in metres,
  // turned first by HOLE_BASE_TURN, each subtracted by a smooth maximum of
  // HOLE_SMOOTH_FRACTION of its cell, iq's fbm SDF,
  // https://iquilezles.org/articles/fbmsdf/. A strength of 0, 0 to 1, or
  // a cell of 0 cuts nothing. The cut only raises the distance, so it
  // keeps the layer's bound, and needs no step factor, as the research
  // measured. The skin is the layer's outer shell, HOLE_SKIN_METERS deep,
  // cut by the same holes shrunk by HOLE_SKIN_ERODE, and united with the
  // holed layer: a shrunk sphere's distance is still a bound, and so is a
  // union of two, so no step factor changes; a port of the field measured
  // its gradient at 1.00 near the surface.
  fn holedDistances(
    p: vec3f,
    cellMeters: f32,
    layer: f32,
    strength: f32
  ) -> vec2f {
    if (strength <= 0.0 || cellMeters <= 0.0) { return vec2f(layer); }
    if (layer >= CRUMB_CLIP_METERS) { return vec2f(layer); }
    var x = HOLE_BASE_TURN * (p / cellMeters);
    var scale = cellMeters;
    var holed = layer;
    var skin = max(layer, -layer - HOLE_SKIN_METERS);
    for (var octave = 0; octave < HOLE_OCTAVES; octave++) {
      let holes = scale * holeSpheresDistance(x, strength);
      let blend = HOLE_SMOOTH_FRACTION * scale;
      holed = smoothMaxDistance(holed, -holes, blend);
      skin = smoothMaxDistance(
        skin,
        -holes - HOLE_SKIN_ERODE * 0.5 * strength * scale,
        blend
      );
      x = HOLE_OCTAVE_TURN * x;
      scale *= 0.5;
    }
    return vec2f(holed, min(holed, skin));
  }

  // A layer's distance at p, in metres, with its fractal holes cut from
  // it, as holedDistances() cuts them.
  fn holesDistance(
    p: vec3f,
    cellMeters: f32,
    layer: f32,
    strength: f32
  ) -> f32 {
    return holedDistances(p, cellMeters, layer, strength).x;
  }

  // A layer's distance at p, in metres, with its fractal holes cut from
  // it beneath its skin, as holedDistances() cuts them: a cut face shows
  // every hole, an outer surface only the larger, narrower.
  fn skinnedHolesDistance(
    p: vec3f,
    cellMeters: f32,
    layer: f32,
    strength: f32
  ) -> f32 {
    return holedDistances(p, cellMeters, layer, strength).y;
  }

  // A holed layer's albedo, warmed by how deep in a hole the point lies,
  // 0 on the open crumb to 1 at a fully occluded floor: filtered by
  // HOLE_WARM_COLOR to that power, so the crumb turns a warmer, browner
  // shade of itself, as light that reaches deep into a hole has bounced
  // off the crumb, and been absorbed by it, more often.
  fn warmedCrumbAlbedo(albedo: vec3f, depth: f32) -> vec3f {
    return albedo * pow(HOLE_WARM_COLOR, vec3f(depth));
  }

  // The material id of the inclusion holding p, or 0.0 where p lies in
  // none. The items sit one a cell, anywhere in a jittered grid of cells
  // of the edge given, in metres, each an ellipsoid of a kind drawn by its
  // hash against the weights, the shares of chips, nuts, raisins and grit,
  // and turned by its hash. Only the cell holding p and its nearest neighbour
  // on each axis are checked, iq's eight-cell trick,
  // https://iquilezles.org/articles/sdfrepetition/: an item in any other
  // cell lies at least half a cell away. A cell under
  // INCLUSION_LEAST_CELL_METERS holds none.
  fn inclusionAt(p: vec3f, cellMeters: f32, weights: vec4f) -> f32 {
    if (cellMeters < INCLUSION_LEAST_CELL_METERS) { return 0.0; }
    let inCells = p / cellMeters;
    let base = floor(inCells);
    let side = 2.0 * step(vec3f(0.5), inCells - base) - 1.0;
    for (var i = 0; i < 8; i++) {
      let cell =
        base + vec3f(f32(i & 1), f32((i >> 1) & 1), f32(i >> 2)) * side;
      var hash = cellHash(cell);
      let pick = unitOfHash(hash);
      let upToChips = weights.x;
      let upToNuts = upToChips + weights.y;
      let upToRaisins = upToNuts + weights.z;
      if (pick >= upToRaisins + weights.w) { continue; }
      let kind = select(
        select(select(3, 2, pick < upToRaisins), 1, pick < upToNuts),
        0,
        pick < upToChips
      );
      hash = nextHash(hash);
      var jitter = vec3f(unitOfHash(hash), 0.0, 0.0);
      hash = nextHash(hash);
      jitter.y = unitOfHash(hash);
      hash = nextHash(hash);
      jitter.z = unitOfHash(hash);
      var local = p - (cell + jitter) * cellMeters;
      hash = nextHash(hash);
      let yaw = 2.0 * PI * unitOfHash(hash);
      hash = nextHash(hash);
      let pitch = PI * unitOfHash(hash);
      let yawed =
        mat2x2f(cos(yaw), sin(yaw), -sin(yaw), cos(yaw)) * local.xz;
      local = vec3f(yawed.x, local.y, yawed.y);
      let pitched =
        mat2x2f(cos(pitch), sin(pitch), -sin(pitch), cos(pitch)) * local.xy;
      local = vec3f(pitched, local.z);
      if (length(local / INCLUSION_SEMI_AXES_METERS[kind]) < 1.0) {
        return MATERIAL_INCLUSION_FIRST + f32(kind);
      }
    }
    return 0.0;
  }

  // An inclusion's albedo and roughness, from its material id.
  fn inclusionAlbedoOf(materialId: f32) -> vec3f {
    return INCLUSION_COLORS[i32(materialId - MATERIAL_INCLUSION_FIRST + 0.5)];
  }
  fn inclusionRoughnessOf(materialId: f32) -> f32 {
    return INCLUSION_ROUGHNESSES[
      i32(materialId - MATERIAL_INCLUSION_FIRST + 0.5)
    ];
  }

  // Smooth value noise at x, 0 to 1, with x in cells, so one unit of x
  // crosses one cell: each corner's hash blended by smoothstep, iq's value
  // noise, https://iquilezles.org/articles/morenoise/, in 3D so sides mark
  // as tops do.
  fn valueNoiseInCells(x: vec3f) -> f32 {
    let cell = floor(x);
    let f = x - cell;
    let u = f * f * (3.0 - 2.0 * f);
    var corners: array<f32, 8>;
    for (var i = 0; i < 8; i++) {
      let corner = vec3f(f32(i & 1), f32((i >> 1) & 1), f32(i >> 2));
      corners[i] = unitOfHash(cellHash(cell + corner));
    }
    return mix(
      mix(
        mix(corners[0], corners[1], u.x),
        mix(corners[2], corners[3], u.x),
        u.y
      ),
      mix(
        mix(corners[4], corners[5], u.x),
        mix(corners[6], corners[7], u.x),
        u.y
      ),
      u.z
    );
  }

  // Smooth value noise at p, in metres, 0 to 1, of cells the edge given,
  // in metres.
  fn valueNoise(p: vec3f, cellMeters: f32) -> f32 {
    return valueNoiseInCells(p / cellMeters);
  }

  // A layer's scorch colour at p, 0 to 1 deep, as its alpha, and its
  // colour: two octaves of valueNoiseInCells(), shifted by the slot and the
  // seed, a whole number, by SCORCH_SLOT_SHIFT_CELLS cells each, so a
  // change of scale zooms the pattern about the axis, against a threshold
  // that falls towards the axis as far as the clustering, 0 even to 1 full,
  // takes it, and by the coverage, so soft patches gather in the middle or
  // spread evenly. The scorch packs its strength, unitless, its scale of
  // SCORCH_CELL_METERS, its variety, 0 plain to 1 ranging between muted
  // brown and grey, and its coverage, unitless.
  fn scorchAt(
    p: vec3f,
    slot: i32,
    scorch: vec4f,
    seed: f32,
    clustering: f32
  ) -> vec4f {
    let cell = SCORCH_CELL_METERS * scorch.y;
    let shifted = p / cell +
      (f32(slot) + seed) * SCORCH_SLOT_SHIFT_CELLS;
    let noise = 0.65 * valueNoiseInCells(shifted) +
      0.35 * valueNoiseInCells(2.0 * shifted);
    let centre = clustering * (1.0 - smoothstep(
      0.0,
      SCORCH_CENTRE_METERS,
      length(p.xz)
    ));
    let threshold = mix(
      SCORCH_THRESHOLD_RIM,
      SCORCH_THRESHOLD_CENTRE,
      centre
    ) - scorch.w;
    let depth = scorch.x *
      smoothstep(threshold, threshold + SCORCH_SOFTNESS, noise);
    let varied = mix(
      SCORCH_VARIED_BROWN,
      SCORCH_VARIED_GREY,
      valueNoiseInCells(shifted.zxy / 0.7)
    );
    return vec4f(mix(SCORCH_COLOR, varied, scorch.z), depth);
  }

  // The displacement of a layer's distance at p, in metres, up to the
  // amplitude, in metres, either way: iq's product of sines, his
  // displacement example, https://iquilezles.org/articles/distfunctions/.
  // It raises the field's gradient by up to the amplitude times
  // IRREGULARITY_WAVES_PER_METER, so it breaks the bound, and the march
  // steps by IRREGULARITY_STEP_FACTOR while any layer has an amplitude.
  fn irregularityAt(p: vec3f, amplitudeMeters: f32) -> f32 {
    let waves = sin(IRREGULARITY_WAVES_PER_METER * p);
    return amplitudeMeters * waves.x * waves.y * waves.z;
  }
`;

/** Gives a kind's semi-axes as a WGSL vector, in metres. */
function semiAxesOf(kind) {
  // Declared as a function so it is hoisted above the WGSL that calls it.
  return `vec3(${kind.semiAxesMeters.map(toGlslFloat).join(", ")})`;
}
