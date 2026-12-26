/**
 * @fileoverview
 * The decorations' field, as WGSL. It mirrors src/sdf/decorations.js, name
 * for name and in its order, and every constant here that is not imported
 * has its twin there, under the same name. The mesh view needs a scattered
 * item and a sprinkle's colour on their own, so scatterItemOf(), with
 * scatterFlatRadius() and scatterReach(), and sprinkleColorOf() are parts of
 * functions there.
 */

import {
  boundingRadiusMeters,
  DECORATION_KINDS,
  kindNamed,
  SPRINKLE_PALETTE,
} from "../../cake/place.js";
import { DECORATION_SLOTS } from "../../cake/slots.js";
import { linearColorOf, toGlslFloat } from "../../sdf/decorations.js";

/** #### The WGSL of the decorations' field
 * - Mirrors src/sdf/decorations.js, name for name and in its order.
 * - Needs uniformsWgsl, primitivesWgsl, with its hashes, layersWgsl and
 *   toppingWgsl beside it.
 * - decorationsField() returns the distance in metres, negative inside an
 *   item, and its material id: a slot's, `MATERIAL_SLOT_FIRST` plus its
 *   index, 16 to 31, a sprinkle's 48, a flake's 49, a candle's wick's
 *   `MATERIAL_WICK_FIRST` plus its slot, 64 to 79, or its flame's
 *   `MATERIAL_FLAME_FIRST` plus its slot, 96 to 111. It leaves out the
 *   slot it is given, so a ray refracted into a translucent item can
 *   march to the part beneath.
 * - Each item stands on toppingSurfaceHeight() at its radius, less its
 *   embed, so it rides the topping as it moves, raised by its animated
 *   offset: a slot's own, or for a scattered item the shower's, at the
 *   item's own hashed cue, so the scatter falls and sinks as a shower. It
 *   rides the wonky top too: a slot's offset holds its top offset, placed
 *   by src/cake/place.js, and a scattered item adds its cell's,
 *   layerStackTopOffsetAt() at its centre.
 * - decorationAlbedoOf() and decorationRoughnessOf() map a decoration's
 *   material id to its surface; a sprinkle's colour is found again from
 *   the point, by its cell's hash.
 * - A candle carries a wick and a flame in its own frame, so they tilt
 *   with it. The flame, an emissive ellipsoid that lights nothing,
 *   flickers on its slot's own hashed timeline from `flameSeconds`, and
 *   flameRadianceAt() gives the light it emits.
 */
export const decorationsWgsl = /* wgsl */ `
  const DECORATION_SLOTS = ${DECORATION_SLOTS};
  // How far outside the decorations' slab a point must lie for them to be
  // skipped, in metres: ten times the march's surface epsilon, so the
  // slab's own faces never count as a hit.
  const DECORATION_SLAB_SKIP_METERS = 0.001;
  // How far below the topping's base the decorations' slab reaches, in
  // metres: past it, a sinking item is inside the cake and is not drawn.
  const DECORATION_SLAB_BELOW_METERS = 0.01;
  // The materials: a slot's id is MATERIAL_SLOT_FIRST plus its index, and
  // a candle's wick's and flame's are MATERIAL_WICK_FIRST and
  // MATERIAL_FLAME_FIRST plus its slot, above the inclusions' 50 to 52.
  const MATERIAL_FLAKE = 49.0;
  const MATERIAL_FLAME_FIRST = 96.0;
  const MATERIAL_SLOT_FIRST = 16.0;
  const MATERIAL_SPRINKLE = 48.0;
  const MATERIAL_WICK_FIRST = 64.0;
  const CANDLE_KIND = ${kindNamed("candle").id};
  // The candle's half height at scale 1, in metres, where its wick stands.
  const CANDLE_HALF_HEIGHT_METERS = ${toGlslFloat(
    halfHeightOf(kindNamed("candle")),
  )};
  // The wick: a black capped cylinder on the candle's top, in metres.
  const WICK_HEIGHT_METERS = 0.006;
  const WICK_RADIUS_METERS = 0.0005;
  const WICK_ROUGHNESS = 0.9;
  const WICK_COLOR = ${linearColorOf("#1a1410")};
  // The flame: an ellipsoid on the wick's top, its semi-axes in metres at
  // full flame, and the light it emits, linear, before tone mapping, from
  // its base's colour to its tip's. First guesses, to tune by eye.
  const FLAME_HALF_HEIGHT_METERS = 0.006;
  const FLAME_RADIANCE = 2.5;
  const FLAME_RADIUS_METERS = 0.0025;
  const FLAME_BASE_COLOR = ${linearColorOf("#fff3c4")};
  const FLAME_TIP_COLOR = ${linearColorOf("#ff8c1a")};
  // The flicker: a shimmer in height of FLICKER_AMPLITUDE, unitless, at
  // FLICKER_RATE_HERTZ, less a brief dip of GUTTER_DEPTH, unitless, about
  // every cycle at GUTTER_RATE_HERTZ, sharpened by GUTTER_SHARPNESS, a
  // power, and a sway of FLAME_SWAY_METERS. Each slot's rate varies by up
  // to FLICKER_RATE_VARY either way, unitless.
  const FLAME_SWAY_METERS = 0.0012;
  const FLICKER_AMPLITUDE = 0.12;
  const FLICKER_RATE_HERTZ = 9.0;
  const FLICKER_RATE_VARY = 0.15;
  const GUTTER_DEPTH = 0.35;
  const GUTTER_RATE_HERTZ = 1.3;
  const GUTTER_SHARPNESS = 8.0;
  // A shift of the cell indices, in cells, so they hash as unsigned
  // integers, never negative.
  const SCATTER_CELL_SHIFT = 1024.0;
  // How far a scattered item may sit from its cell's centre, as a fraction
  // of the cell along each axis, unitless.
  const SCATTER_JITTER = 0.4;
  // How far, in cells, any item in a cell outside the 3 x 3 checked lies
  // from the point, before its reach: the point lies in the block's
  // centre cell, so at least 1 cell inside the block, and an item at least
  // 0.5 - SCATTER_JITTER of a cell inside its own. The field is clamped to
  // it, so the 3 x 3 check never overestimates and needs no step factor.
  const SCATTER_UNCHECKED_CELLS = 1.5 - SCATTER_JITTER;
  // The same for a shadow ray's 2 x 2 checked, in cells: the point lies at
  // least half a cell inside the block. A shadow ray keeps this smaller
  // bound, as its share, h / (SHADOW_LIGHT_SIZE * t), reads the field as a
  // near miss, so a larger bound or longer steps would change a penumbra.
  const SCATTER_SHADOW_UNCHECKED_CELLS = 1.0 - SCATTER_JITTER;
  const SPRINKLE_COLOR_COUNT = ${SPRINKLE_PALETTE.length};
  const SPRINKLE_KIND = ${kindNamed("sprinkle").id};

  // The kinds' numbers, indexed by kind id, from src/cake/place.js; row 0
  // is no kind. Half heights and reaches, the radius of the bounding
  // sphere, are in metres at scale 1; embeds, translucencies and varies
  // unitless; tilts in radians.
  ${kindArray("DECORATION_EMBEDS", (kind) => kind.embed)}
  ${kindArray("DECORATION_HALF_HEIGHTS_METERS", halfHeightOf)}
  ${kindArray("DECORATION_REACHES_METERS", boundingRadiusMeters)}
  ${kindArray("DECORATION_ROUGHNESSES", (kind) => kind.roughness)}
  ${kindArray("DECORATION_TILTS_RADIANS", (kind) => kind.tiltRadians)}
  ${kindArray("DECORATION_TRANSLUCENCIES", (kind) => kind.translucency ?? 0)}
  ${kindArray("DECORATION_VARIES", (kind) => kind.vary)}
  // The sprinkles' colours, SPRINKLE_PALETTE in linear space.
  const SPRINKLE_COLORS = array<vec3f, ${SPRINKLE_PALETTE.length}>(
    ${SPRINKLE_PALETTE.map(linearColorOf).join(",\n    ")}
  );

  // The distance to a kind's item at scale 1, centred on the origin and
  // upright, its own axes the world's, in metres.
  fn decorationKindDistance(kind: i32, p: vec3f) -> f32 {
    ${DECORATION_KINDS.map(kindDistanceLine).join("\n    ")}
    return NO_SURFACE_METERS;
  }

  // A 2D vector turned by an angle, in radians, anticlockwise.
  fn turnVector(v: vec2f, angle: f32) -> vec2f {
    let c = cos(angle);
    let s = sin(angle);
    return vec2f(c * v.x - s * v.y, s * v.x + c * v.y);
  }

  // The radius of the cap's flat, in metres, within which every scattered
  // item lies.
  fn scatterFlatRadius() -> f32 {
    let capRadius = toppingCapRadius();
    return capRadius - toppingCapRounding(capRadius);
  }

  // The most a scattered item reaches from its centre, in metres.
  fn scatterReach() -> f32 {
    let kind = i32(cake.scatterKind + 0.5);
    return DECORATION_REACHES_METERS[kind] * cake.scatterScale *
      (1.0 + DECORATION_VARIES[kind]);
  }

  // A scattered item: its centre, in metres; its colour's draw, 0 to 1; its
  // scale, unitless, 0.0 where it is not drawn; and its turns, in radians.
  struct ScatterItem {
    center: vec3f,
    colorDraw: f32,
    scale: f32,
    tiltX: f32,
    tiltZ: f32,
    yaw: f32,
  }

  // The item of the grid's cell at id, the cell's whole numbers along x and
  // z. The grid's cells are scatterCellMeters square in x and z, each holding
  // one item jittered by up to SCATTER_JITTER of a cell. It takes
  // scatterFlatRadius() and scatterReach(), which a caller of many cells
  // works out once. An item is drawn only where it lies wholly within the
  // cap's flat, where toppingSurfaceHeight() is exact. Its rotation is the
  // yaw about Y after the tilts about X and then Z, as src/cake/place.js
  // builds a slot's. Each item draws its cue, 0 to 1, after its colour, and
  // moves in the shower from scatterShower.x - cue * scatterShower.y, its
  // own progress: dropping, it is not drawn before 0, then falls from the
  // reach, eased in; sinking, it sinks the reach below its rest, eased out,
  // shrinking to scale 0, when it is not drawn. stepItem() in
  // src/motion/cake-motion.js moves a slot's item by the same curves. Each
  // item stands on the wonky top, raised by layerStackTopOffsetAt() at its
  // centre. The GLSL works all this out in scatterNearest().
  fn scatterItemOf(flatRadius: f32, id: vec2f, reach: f32) -> ScatterItem {
    let notDrawn = ScatterItem(vec3f(0.0), 0.0, 0.0, 0.0, 0.0, 0.0);
    let kind = i32(cake.scatterKind + 0.5);
    let key = vec2u(id + SCATTER_CELL_SHIFT);
    var hash = lowbias32(key.x + lowbias32(key.y));
    let jitter = vec2f(unitOfHash(hash), unitOfHash(nextHash(hash)));
    let centre = (id + 0.5 + SCATTER_JITTER * (2.0 * jitter - 1.0)) *
      cake.scatterCellMeters;
    let radius = length(centre);
    if (radius + reach > flatRadius) { return notDrawn; }

    hash = nextHash(nextHash(hash));
    var scale = cake.scatterScale *
      (1.0 + DECORATION_VARIES[kind] * (2.0 * unitOfHash(hash) - 1.0));
    hash = nextHash(hash);
    let yaw = 2.0 * PI * unitOfHash(hash);
    hash = nextHash(hash);
    let tilt = DECORATION_TILTS_RADIANS[kind];
    let tiltX = tilt * (2.0 * unitOfHash(hash) - 1.0);
    hash = nextHash(hash);
    let tiltZ = tilt * (2.0 * unitOfHash(hash) - 1.0);
    hash = nextHash(hash);
    let cue = unitOfHash(nextHash(hash));

    var progress = cake.scatterShower.x - cue * cake.scatterShower.y;
    if (cake.scatterShower.z > 0.0 && progress < 0.0) { return notDrawn; }
    progress = clamp(progress, 0.0, 1.0);
    var offset = 0.0;
    if (cake.scatterShower.z > 0.0) {
      offset = cake.scatterShower.w * (1.0 - progress * progress);
    } else if (cake.scatterShower.z < 0.0) {
      let left = 1.0 - progress;
      offset = -cake.scatterShower.w * (1.0 - left * left);
      scale *= 1.0 - progress * progress;
      if (scale <= 0.0) { return notDrawn; }
    }

    let halfHeight = DECORATION_HALF_HEIGHTS_METERS[kind] * scale;
    let y = toppingSurfaceHeight(radius) +
      layerStackTopOffsetAt(centre) -
      DECORATION_EMBEDS[kind] * 2.0 * halfHeight + halfHeight + offset;
    return ScatterItem(
      vec3f(centre.x, y, centre.y),
      unitOfHash(hash),
      scale,
      tiltX,
      tiltZ,
      yaw
    );
  }

  // The nearest scattered item to p, after iq's domain repetition,
  // https://iquilezles.org/articles/sdfrepetition/: x its distance in
  // metres, y its colour's draw, 0 to 1. The cell p lies in and its nearest
  // neighbours on each axis are checked: for a ray from the camera the 3 x 3
  // block of cells centred on the point's own, for a shadow ray the 2 x 2
  // block nearest the point, four cells. scatterItemOf() gives each cell's
  // item, and the point is turned back by the item's yaw, then its tilts.
  fn scatterNearest(p: vec3f, isShadowRay: bool) -> vec2f {
    let kind = i32(cake.scatterKind + 0.5);
    let cell = cake.scatterCellMeters;
    let flatRadius = scatterFlatRadius();
    let reach = scatterReach();

    // Every item lies within the flat's radius of the axis, and every item
    // in an unchecked cell lies that bound of a cell away.
    let outside = length(p.xz) - flatRadius;
    let uncheckedCells = select(
      SCATTER_UNCHECKED_CELLS,
      SCATTER_SHADOW_UNCHECKED_CELLS,
      isShadowRay
    );
    let unchecked = uncheckedCells * cell - reach;
    if (outside >= unchecked) { return vec2f(outside, 0.0); }

    let inCells = p.xz / cell;
    let base = floor(inCells);
    let side = 2.0 * step(vec2f(0.5), inCells - base) - 1.0;
    var nearest = vec2f(unchecked, 0.0);
    for (var i = 0; i < 9; i++) {
      // A shadow ray stops after its 2 x 2 block.
      if (isShadowRay && i >= 4) { break; }
      let id = select(
        base + vec2f(f32(i % 3 - 1), f32(i / 3 - 1)),
        base + vec2f(f32(i & 1), f32(i >> 1)) * side,
        isShadowRay
      );
      let item = scatterItemOf(flatRadius, id, reach);
      if (item.scale <= 0.0) { continue; }
      var local = p - item.center;
      // WGSL assigns to no swizzle, so each turn rebuilds the point.
      let yawed = turnVector(local.xz, item.yaw);
      local = vec3f(yawed.x, local.y, yawed.y);
      local = vec3f(local.x, turnVector(local.yz, -item.tiltX));
      local = vec3f(turnVector(local.xy, -item.tiltZ), local.z);
      let d = decorationKindDistance(kind, local / item.scale) * item.scale;
      if (d < nearest.x) { nearest = vec2f(d, item.colorDraw); }
    }
    nearest.x = max(nearest.x, outside);
    return nearest;
  }

  // A point turned by the inverse of a quaternion, with two cross products
  // and no trigonometry, after Fabian Giesen's "Rotating a single vector
  // using a quaternion":
  // https://fgiesen.wordpress.com/2019/02/09/rotating-a-single-vector-using-a-quaternion/
  // The inverse of a unit quaternion is its conjugate, whose vector part is
  // the negated one.
  fn unturnPoint(v: vec3f, turn: vec4f) -> vec3f {
    let u = -turn.xyz;
    let t = 2.0 * cross(u, v);
    return v + turn.w * t + cross(u, t);
  }

  // A slot's item's centre, in metres, from its placement: on
  // toppingSurfaceHeight() at its radius, raised by its height offset,
  // which writeCakeUniforms() makes the animated offset, the wonky top
  // offset less the embed, and by half its height at its scale.
  fn decorationCenterOf(placement: vec4f, kind: i32) -> vec3f {
    let halfHeight = DECORATION_HALF_HEIGHTS_METERS[kind] * placement.w;
    return vec3f(
      placement.x,
      toppingSurfaceHeight(length(placement.xz)) + halfHeight + placement.y,
      placement.z
    );
  }

  // A candle's flame in its frame at scale 1: xyz its centre and w its
  // half height, both in metres; its radius is FLAME_RADIUS_METERS times
  // the flame, and its base stays on the wick's top. Its phase and rate
  // come from lowbias32() of the slot, so no two flicker together, and
  // every axis scales by the flame, 0 out to 1 lit.
  fn flameShapeOf(slot: i32, flame: f32) -> vec4f {
    let hash = lowbias32(u32(slot) + 1u);
    let phase = 2.0 * PI * unitOfHash(hash);
    let rate = 1.0 + FLICKER_RATE_VARY *
      (2.0 * unitOfHash(nextHash(hash)) - 1.0);
    let seconds = cake.flameSeconds * rate;
    let flicker = 2.0 * PI * FLICKER_RATE_HERTZ * seconds + phase;
    let gutter = 2.0 * PI * GUTTER_RATE_HERTZ * seconds + phase;
    let height = 1.0 + FLICKER_AMPLITUDE * sin(flicker) -
      GUTTER_DEPTH * pow(max(sin(gutter), 0.0), GUTTER_SHARPNESS);
    let halfHeight = FLAME_HALF_HEIGHT_METERS * height * flame;
    return vec4f(
      FLAME_SWAY_METERS * cos(flicker),
      CANDLE_HALF_HEIGHT_METERS + WICK_HEIGHT_METERS + halfHeight,
      FLAME_SWAY_METERS * cos(gutter),
      halfHeight
    );
  }

  // The nearest of a candle's wick and flame to p, in its frame at scale
  // 1: x the distance in metres and y the material id. A flame at 0 is
  // skipped and costs nothing.
  fn candleCrownDistance(p: vec3f, slot: i32, flame: f32) -> vec2f {
    let wickPoint = p -
      vec3f(0.0, CANDLE_HALF_HEIGHT_METERS + 0.5 * WICK_HEIGHT_METERS, 0.0);
    var nearest = vec2f(
      cappedCylinderDistance(
        wickPoint,
        0.5 * WICK_HEIGHT_METERS,
        WICK_RADIUS_METERS
      ),
      MATERIAL_WICK_FIRST + f32(slot)
    );
    if (flame <= 0.0) { return nearest; }
    let shape = flameShapeOf(slot, flame);
    let radius = FLAME_RADIUS_METERS * flame;
    let d = ellipsoidDistance(
      p - shape.xyz,
      vec3f(radius, shape.w, radius)
    );
    if (d < nearest.x) { nearest = vec2f(d, MATERIAL_FLAME_FIRST + f32(slot)); }
    return nearest;
  }

  // The light a flame emits at the point hit, linear, before tone mapping:
  // FLAME_RADIANCE times a mix from its base's colour to its tip's by the
  // point's height in it. It is not shaded and lights nothing.
  fn flameRadianceAt(materialId: f32, point: vec3f) -> vec3f {
    let slot = i32(materialId - MATERIAL_FLAME_FIRST + 0.5);
    let placement = cake.decorationPlacements[slot];
    let scale = placement.w;
    let center = decorationCenterOf(placement, CANDLE_KIND);
    // A flame is hit only at a scale and a flame above 0, and its half
    // height never falls below half its full one, so neither divides by 0.
    let local =
      unturnPoint(point - center, cake.decorationTurns[slot]) / scale;
    let shape = flameShapeOf(slot, cake.decorationKinds[slot].y);
    let height = clamp(
      (local.y - shape.y + shape.w) / (2.0 * shape.w),
      0.0,
      1.0
    );
    return FLAME_RADIANCE * mix(FLAME_BASE_COLOR, FLAME_TIP_COLOR, height);
  }

  // The field of the decorations: x is the distance in metres, negative
  // inside an item, and y its material id. They are evaluated only within
  // a slab from DECORATION_SLAB_BELOW_METERS below the topping's base up
  // to stackBoundTopMeters, and outside it the field is the distance to
  // the slab. Each slot is skipped where its bounding sphere, or first its
  // bounding cylinder, is no nearer than the nearest item so far, so the
  // field is that of every item evaluated. A slot's point is turned into
  // the item's frame by the inverse of its rotation, unturnPoint(), and its
  // scale, uniform, multiplies the distance back. The slot hiddenSlot
  // is left out; any number outside 0 to DECORATION_SLOTS - 1 hides none.
  // A shadow ray reads every flame as out, as a flame casts no shadow, and
  // evaluates the items outside the slab too: the soft shadow reads the
  // slab's distance as a near miss of a real caster, which shades lit
  // ground in contours wherever a shadow ray nears the slab's faces.
  fn decorationsField(p: vec3f, hiddenSlot: i32, isShadowRay: bool) -> vec2f {
    let slab = max(
      cake.toppingBaseMeters - DECORATION_SLAB_BELOW_METERS - p.y,
      p.y - cake.stackBoundTopMeters
    );
    if (!isShadowRay && slab > DECORATION_SLAB_SKIP_METERS) {
      return vec2f(slab, MATERIAL_SLOT_FIRST);
    }

    var nearest = vec2f(NO_SURFACE_METERS, MATERIAL_SLOT_FIRST);
    for (var i = 0; i < DECORATION_SLOTS; i++) {
      if (i >= cake.decorationCount) { break; }
      let placement = cake.decorationPlacements[i];
      let scale = placement.w;
      if (scale <= 0.0 || i == hiddenSlot) { continue; }
      let kinds = cake.decorationKinds[i];
      let kind = i32(kinds.x + 0.5);
      let reach = DECORATION_REACHES_METERS[kind] * scale;
      if (length(p.xz - placement.xz) - reach >= nearest.x) { continue; }

      let toPoint = p - decorationCenterOf(placement, kind);
      if (length(toPoint) - reach >= nearest.x) { continue; }
      let local = unturnPoint(toPoint, cake.decorationTurns[i]) / scale;
      var item = vec2f(
        decorationKindDistance(kind, local),
        MATERIAL_SLOT_FIRST + f32(i)
      );
      // A candle's wick and flame need its slot, for the flame and its
      // timeline, so they are drawn here rather than by its kind.
      if (kind == CANDLE_KIND) {
        let crown = candleCrownDistance(
          local,
          i,
          select(kinds.y, 0.0, isShadowRay)
        );
        if (crown.x < item.x) { item = crown; }
      }
      item.x *= scale;
      if (item.x < nearest.x) { nearest = item; }
    }

    if (cake.scatterKind > 0.5 && cake.scatterScale > 0.0) {
      let d = scatterNearest(p, isShadowRay).x;
      if (d < nearest.x) {
        let material = select(
          MATERIAL_FLAKE,
          MATERIAL_SPRINKLE,
          i32(cake.scatterKind + 0.5) == SPRINKLE_KIND
        );
        nearest = vec2f(d, material);
      }
    }
    return nearest;
  }

  // A sprinkle's colour, from its colour's draw, 0 to 1. The GLSL has it in
  // decorationAlbedoOf().
  fn sprinkleColorOf(colorDraw: f32) -> vec3f {
    let index = i32(colorDraw * f32(SPRINKLE_COLOR_COUNT));
    return SPRINKLE_COLORS[min(index, SPRINKLE_COLOR_COUNT - 1)];
  }

  // A decoration's albedo, from its material id and the point hit: a
  // flame's base colour, a wick's, a slot's colour, a sprinkle's by its
  // cell's hash, or the flakes'. A flame is only shaded beneath a
  // translucent part; fragmentMain() gives a direct hit flameRadianceAt().
  fn decorationAlbedoOf(materialId: f32, point: vec3f) -> vec3f {
    if (materialId > MATERIAL_FLAME_FIRST - 0.5) { return FLAME_BASE_COLOR; }
    if (materialId > MATERIAL_WICK_FIRST - 0.5) { return WICK_COLOR; }
    if (materialId < MATERIAL_SPRINKLE - 0.5) {
      let slot = i32(materialId - MATERIAL_SLOT_FIRST + 0.5);
      return cake.decorationLooks[slot].rgb;
    }
    if (materialId < MATERIAL_FLAKE - 0.5) {
      return sprinkleColorOf(scatterNearest(point, false).y);
    }
    return cake.scatterColor;
  }

  // A decoration's roughness, from its material id: a wick's, which a
  // flame shares, a slot's own, or the scattered kind's.
  fn decorationRoughnessOf(materialId: f32) -> f32 {
    if (materialId > MATERIAL_WICK_FIRST - 0.5) { return WICK_ROUGHNESS; }
    if (materialId < MATERIAL_SPRINKLE - 0.5) {
      let slot = i32(materialId - MATERIAL_SLOT_FIRST + 0.5);
      return cake.decorationLooks[slot].w;
    }
    return DECORATION_ROUGHNESSES[i32(cake.scatterKind + 0.5)];
  }
`;

/** #### Declares a WGSL const f32 array of one number per kind
 * - Indexed by kind id, so row 0, no kind, is 0.
 */
function kindArray(name, numberOf) {
  // Declared as a function so it is hoisted above the WGSL that calls it.
  const values = [0, ...DECORATION_KINDS.map(numberOf)].map(toGlslFloat);
  return (
    `const ${name} = array<f32, ${values.length}>(\n` +
    `    ${values.join(", ")}\n  );`
  );
}

/** Gives a kind's half height at scale 1, in metres. */
function halfHeightOf(kind) {
  return 0.5 * kind.sizeMeters[1];
}

/** Gives the WGSL line that returns a kind's distance at scale 1. */
function kindDistanceLine(kind) {
  const [x, y, z] = kind.sizeMeters.map((size) => toGlslFloat(0.5 * size));
  const [length, thickness] = kind.sizeMeters;
  // A capsule lies along x: its segment runs the length less its two caps.
  const segment = toGlslFloat(length - thickness);
  const halfSegment = toGlslFloat(0.5 * (length - thickness));
  const expressions = {
    box: `boxDistance(p, vec3f(${x}, ${y}, ${z}))`,
    capsule:
      `verticalCapsuleDistance(vec3f(p.y, p.x + ${halfSegment}, p.z), ` +
      `${segment}, ${y})`,
    cylinder: `cappedCylinderDistance(p, ${y}, ${x})`,
    ellipsoid: `ellipsoidDistance(p, vec3f(${x}, ${y}, ${z}))`,
    sphere: `sphereDistance(p, ${x})`,
  };
  const expression = expressions[kind.primitive];
  return `if (kind == ${kind.id}) { return ${expression}; }`;
}
