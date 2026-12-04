/**
 * @fileoverview
 * The cake's signed distance field, a plate under a stack of layers, its
 * topping and its decorations, with the eaten slice cut from all but the
 * plate, as a GLSL chunk, the
 * uniforms it reads, and the writer that copies a resolved cake into them.
 */

import { Color, SRGBColorSpace } from "three";
import {
  DECORATION_SLOTS,
  LAYER_SLOTS,
  layerCountOf,
} from "../cake/slots.js";
import {
  WONKY_TEAR_METERS,
  WONKY_TEAR_RADIANS_PER_METER,
  wonkyRadiusOf,
} from "../cake/wonky.js";
import { crumbChunk } from "./crumb.js";
import { decorationsChunk, toGlslFloat } from "./decorations.js";
import { layersChunk } from "./layers.js";
import { plateChunk } from "./plate.js";
import { toppingChunk } from "./topping.js";

// A scratch Color that converts a decoration's sRGB colour to the linear
// channels its look uniform holds, so the per-frame write allocates nothing.
const scratchColor = new Color();

/** #### The GLSL chunk of the cake's field
 * - Needs the primitives chunk, src/sdf/primitives.js, and Three.js's
 *   `common` chunk, for `PI` and `PI_HALF`, pasted before it. It pastes the
 *   crumb's, the plate's, the layers', the topping's and the decorations'
 *   chunks itself.
 * - Reads the uniforms createCakeUniforms() declares, so a change to any
 *   of them reshapes or recolours the cake with no new shader.
 * - cakeFieldOf() returns the distance in metres, negative inside the
 *   cake, and the id of the material at the nearest surface: a layer's
 *   slot, 0 to 5, the plate's 7, the topping's 8 or a decoration's, 16
 *   and up, which the other functions map to the surface's albedo,
 *   roughness and metalness. A layer's albedo and roughness are an
 *   inclusion's, ids 50 to 53, where the point hit lies in one; so is a
 *   stone plate's, where its grit speckles the surface. It leaves out what
 *   is hidden, nothing for `HIDE_NONE`, or the topping, a translucent layer
 *   or a translucent decoration, as `HIDE_*` and a slot name them, so a
 *   ray refracted into a translucent part can march to the part beneath;
 *   the other decorations are always drawn, so one embedded in a
 *   translucent topping shows through it. For a shadow ray, it reads the
 *   layers and the plate without their holes, the candles without their
 *   flames and the decorations without their slab's shortcut.
 * - The cake's `wonky` shapes its layers, as src/sdf/layers.js sets out,
 *   lays the topping over the wonky top, and tears the eaten cut by
 *   eatenTearAt(); the plate stays round, though its irregularity and
 *   holes displace and pit it, and the decorations keep p.
 * - The eaten cut is a wedge about +X, or, as the cake's `biteShare` goes
 *   from 0 to 1, a squashed elliptical bite out of the rim there, which
 *   biteDistance() gives; a share between the two mixes their cuts.
 */
export const cakeChunk = /* glsl */ `
  ${crumbChunk}
  ${plateChunk}
  ${layersChunk}
  ${toppingChunk}

  uniform float biteShare;
  uniform float eatenAngleRadians;
  // The two cylinders on the Y axis that bound the cake, the plate's and
  // the stack's, from bottom to top, in metres. A cylinder of zero radius
  // holds nothing, as the plate's does for a cake with none.
  uniform float plateBoundBottomMeters;
  uniform float plateBoundRadiusMeters;
  uniform float plateBoundTopMeters;
  uniform float stackBoundBottomMeters;
  uniform float stackBoundRadiusMeters;
  uniform float stackBoundTopMeters;
  // The multiplier, in linear space, that the shading puts on a sponge
  // layer's hemisphere irradiance, which fills its shade. Its luminance is
  // about 1, so a shaded sponge turns richer in colour, not darker.
  uniform vec3 spongeShadeTint;

  ${decorationsChunk}

  // The bite's least half width, in metres, so a zero rim radius, which
  // the plate alone and a page with no cake give, never divides by zero.
  const float BITE_FLOOR_METERS = 0.0001;
  // The bite's half width along x over its half width along z, unitless.
  const float BITE_SQUASH = 0.6;
  const float DECORATION_METALNESS = 0.0; // no decoration is a metal
  // What cakeFieldOf() hides: nothing, or the topping alone. A slot, 0 to
  // LAYER_SLOTS - 1, hides that layer and the topping. HIDE_DECORATION_FIRST
  // plus a decoration's slot hides that decoration alone.
  const int HIDE_NONE = -1;
  const int HIDE_TOPPING = LAYER_SLOTS;
  const int HIDE_DECORATION_FIRST = LAYER_SLOTS + 1;
  // How far inside its plain layer a point must lie to show an inclusion,
  // in metres, as a distance: deeper than the layer's own surface, so only
  // a cut face shows them, never the outer surface.
  const float INCLUSION_INSET_METERS = -0.001;
  const float LAYER_METALNESS = 0.0; // no layer is a metal
  const float TOPPING_METALNESS = 0.0; // no topping is a metal
  // The torn slice, from src/cake/wonky.js: how far its cut wanders, in
  // metres per unit of wonky, and the tear's frequency, in radians per
  // metre.
  const float WONKY_TEAR_METERS = ${toGlslFloat(WONKY_TEAR_METERS)};
  const float WONKY_TEAR_RADIANS_PER_METER = ${toGlslFloat(
    WONKY_TEAR_RADIANS_PER_METER,
  )};

  // The material id of the inclusion at a point of the slot's layer, or
  // 0.0 for none: inclusionAt()'s, where the layer has inclusions and the
  // point lies deeper than INCLUSION_INSET_METERS inside its plain layer,
  // the wonky layer the march hit, in its frame.
  float layerInclusionAt(vec3 point, int slot) {
    float cellMeters = layerCrumbs[slot].z;
    if (cellMeters <= 0.0) return 0.0;
    vec4 frame = layerFrameAt(point, slot);
    if (layerPlainDistance(point, frame, slot) >= INCLUSION_INSET_METERS) {
      return 0.0;
    }
    return inclusionAt(
      point,
      cellMeters,
      vec4(layerInclusionWeights[slot].xyz, 0.0)
    );
  }

  // How far outside the holed layer, in metres, a point must lie to be in
  // a filled hole: clear of the smooth maximum's slight lift beside each
  // hole on the outer surface.
  const float HOLE_FILL_DEPTH_METERS = 0.0002;

  // Whether a point of the slot's layer lies in one of its holes, where
  // the layer's holes are filled: outside the holed layer, on its outer
  // surface or on a cut face alike.
  bool layerHoleFilledAt(vec3 point, int slot) {
    if (layerFinishes[slot].w <= 0.5) return false;
    vec4 crumb = layerCrumbs[slot];
    float plain = layerPlainDistance(point, layerFrameAt(point, slot), slot);
    float holed = holesDistance(point, crumb.y, plain, crumb.x);
    return holed > HOLE_FILL_DEPTH_METERS;
  }

  // The slot's colour at a point of its layer, browned towards
  // CRUST_COLOR by its crust within CRUST_DEPTH_METERS of its outer
  // surface, so a cut face shows the crust as a rim. A layer already
  // darker than CRUST_COLOR browns to DARK_CRUST_FACTOR of its own colour
  // instead. Either is desaturated towards its own grey by the slot's
  // crust saturation. Its scorch then darkens it in patches towards
  // its scorch colour, on the outer surface alone.
  vec3 layerCrustedColorAt(vec3 point, int slot) {
    float crust = layerBakes[slot].x;
    vec4 scorch = layerScorches[slot];
    if (crust <= 0.0 && scorch.x <= 0.0) {
      return layerColors[slot];
    }
    float depth =
      -layerPlainDistance(point, layerFrameAt(point, slot), slot);
    float outer = 1.0 - smoothstep(0.0, CRUST_DEPTH_METERS, depth);
    vec3 color = layerColors[slot];
    vec3 crustColor = dot(color, LUMINANCE_WEIGHTS) <
        dot(CRUST_COLOR, LUMINANCE_WEIGHTS)
      ? DARK_CRUST_FACTOR * color
      : CRUST_COLOR;
    crustColor = mix(
      vec3(dot(crustColor, LUMINANCE_WEIGHTS)),
      crustColor,
      layerBakes[slot].y
    );
    color = mix(color, crustColor, crust * outer);
    // Scorch marks, on the outer surface alone.
    if (scorch.x > 0.0) {
      vec4 mark = scorchAt(
        point,
        slot,
        scorch,
        layerBakes[slot].z,
        layerBakes[slot].w
      );
      color = mix(color, mark.rgb, mark.a * outer);
    }
    return color;
  }

  // The albedo of a material id at the point hit, which an inclusion's
  // and a sprinkle's colour need. A worn metal plate's plateWear comes
  // from plateWearAt(), and is vec3(0.0) for any other pixel.
  vec3 cakeAlbedoOf(
    float materialId,
    vec3 plateWear,
    vec3 point
  ) {
    if (materialId < MATERIAL_PLATE - 0.5) {
      int slot = int(materialId + 0.5);
      float inclusion = layerInclusionAt(point, slot);
      if (inclusion > 0.0) return inclusionAlbedoOf(inclusion);
      if (layerHoleFilledAt(point, slot)) return HOLE_FILL_COLOR;
      return layerCrustedColorAt(point, slot);
    }
    if (materialId < MATERIAL_TOPPING - 0.5) {
      return plateAlbedoAt(point, plateWear);
    }
    if (materialId < MATERIAL_TOPPING + 0.5) return toppingColor;
    return decorationAlbedoOf(materialId, point);
  }

  // How far the torn cut stands out of the eaten slice at p, in metres:
  // wonky x WONKY_TEAR_METERS x sin(k y) sin(k r), r the distance from the
  // axis, iq's product of sines, his displacement example,
  // https://iquilezles.org/articles/distfunctions/. It breaks the bound by
  // WONKY_TEAR_GRADIENT per unit of wonky, which the march's step factor
  // covers.
  float eatenTearAt(vec3 p) {
    return wonky * WONKY_TEAR_METERS *
      sin(WONKY_TEAR_RADIANS_PER_METER * p.y) *
      sin(WONKY_TEAR_RADIANS_PER_METER * length(p.xz));
  }

  // The bite's distance at xz, in metres, negative inside: an ellipse
  // about the Y axis centred on the rim at (r0, 0), with half width a =
  // r0 x angle / PI along z, so it grows with the eaten angle as the wedge
  // does, and b = BITE_SQUASH x a along x. It is iq's ellipse by domain
  // scaling, https://iquilezles.org/articles/distfunctions2d/: the circle's
  // distance in the scaled domain times the scale. That scale is not
  // uniform, but b is the lesser of the two, so the gradient never passes
  // 1, the distance only underestimates, and no step factor is needed.
  float biteDistance(vec2 xz) {
    float a = max(wonkyRadiusMeters * eatenAngleRadians / PI,
      BITE_FLOOR_METERS);
    float b = BITE_SQUASH * a;
    return (length((xz - vec2(wonkyRadiusMeters, 0.0)) / vec2(b, a)) - 1.0) *
      b;
  }

  // The stack's distance with the eaten cut taken from it. The cut's
  // distance is negative inside it. Up to half a turn the wedge's is a
  // wedge about +X. Past it, it is the complementary wedge about -X, which
  // wedgeDistance() gives with p.x negated, negated, so the stack is
  // intersected with it, as iq's opIntersection, a bound; both forms agree
  // at half a turn. biteShare mixes that with biteDistance(), a convex mix
  // of two fields that never overestimate, so a walk between a sliced and a
  // bitten cake morphs the cut. The tear, eatenTearAt(), is subtracted from
  // the mix once, so the torn faces never jump. An angle of 0 cuts nothing
  // and is skipped, as its wedge would be the half-plane z = 0 on the +X
  // side, which bends the normals along it.
  float eatenStackDistance(vec3 p, float stack) {
    if (eatenAngleRadians <= 0.0) return stack;
    float halfAngle = 0.5 * eatenAngleRadians;
    float wedgeCut = halfAngle <= PI_HALF
      ? wedgeDistance(p.xz, halfAngle)
      : -wedgeDistance(vec2(-p.x, p.z), PI - halfAngle);
    float cut = mix(wedgeCut, biteDistance(p.xz), biteShare) - eatenTearAt(p);
    return subtractDistance(cut, stack);
  }

  // The field at p: x is the distance to the cake in metres, negative
  // inside it, and y the id of the material at its nearest surface. The
  // slice is cut from the stack and the topping together, never from the
  // plate.
  //
  // Every part is a solid of revolution about the Y axis, so the parts take
  // p in their plane of revolution, q: iq's opRevolution, with o = 0,
  // https://iquilezles.org/articles/distfunctions/. The wonky shapes are
  // worked out once per sample: the outline's shift of the radius and
  // every slot's top offset, added up the stack as levels, the offsets of
  // each slot's bottom and of the stack's top. The layers read them in
  // their frames, as src/sdf/layers.js sets out, and the topping takes q
  // outlined and lowered by the stack's top offset, so its cap, floor,
  // pile, drips and carve ride the wonky top. The plate keeps the round q,
  // so it stays round, and the bounds read it, grown to hold the wonky
  // layers.
  //
  // The part whose bound is least is evaluated first, then the layers in
  // slot order, each skipped where its bound is no nearer than the nearest
  // distance so far, then the plate, unless it went first, skipped where
  // its bound is no nearer than the cut stack's distance. A part whose
  // bound is no nearer cannot be nearer, so the field's value is that of
  // every part evaluated, and needs no step factor. The plate's gate reads
  // the stack's distance after the cut, never before it: the cut only
  // raises the stack's distance, so a point in the cut, inside an uncut
  // layer, would skip the plate beneath it.
  //
  // The topping's coat is the smoothed stack's distance less the
  // thickness, so the walk counts the plate's distance as the thickness
  // farther than it is, and skips a layer only where its bound lies the
  // skirt's blend beyond that or beyond the nearest layer: a skipped layer
  // then either lies too far to change the smoothed stack, or lies so far
  // beyond the plate, less the quarter blend the smoothing can take off,
  // that the plate stays the nearer part whatever the coat does. Then the
  // topping and the decorations are unioned with the stack before the cut,
  // so the cut passes through all three and the plate's gate reads them.
  // With the topping or a layer hidden, the topping is left out, and a
  // hidden slot is left out of the stack too, as a translucent part covers
  // what is left. A hidden decoration is left out alone. A shadow ray
  // reads the layers without their holes and the candles without their
  // flames, as no light passes through crumb and a flame casts no shadow,
  // and the decorations without their slab's shortcut, as
  // decorationsField() says.
  vec2 cakeFieldOf(vec3 p, int hidden, bool isShadowRay) {
    vec2 q = vec2(length(p.xz), p.y);
    float outline = wonkyOutlineAt(p);
    float lumps = wonkyLumpsAt(p.xz);
    float levels[LAYER_LEVELS];
    levels[0] = 0.0;
    for (int slot = 0; slot < LAYER_SLOTS; slot++) {
      levels[slot + 1] = levels[slot] + layerTopOffsetAt(p.xz, lumps, slot);
    }

    // The part whose bound is least: a layer's slot, or -1 for the plate.
    float plateBound = plateBoundDistance(q);
    float leastBound = plateBound;
    int firstSlot = -1;
    for (int slot = 0; slot < LAYER_SLOTS; slot++) {
      if (slot >= layerCount) break;
      if (layerShapes[slot].y <= 0.0 || slot == hidden) continue;
      float bound = layerBoundDistance(q, slot);
      if (bound < leastBound) {
        leastBound = bound;
        firstSlot = slot;
      }
    }

    // The stack: x and y the nearest layer's distance and slot, z the
    // smoothed stack's distance. The first slot seeds only x and y:
    // layersField() folds its distance into z at its own place in the
    // slot order.
    vec2 plate = vec2(NO_SURFACE_METERS, MATERIAL_PLATE);
    vec3 stack = vec3(NO_SURFACE_METERS, 0.0, NO_SURFACE_METERS);
    float first = NO_SURFACE_METERS;
    if (firstSlot < 0) {
      plate = plateField(p, q, isShadowRay);
    } else {
      first = layerDistance(
        p,
        layerFrameOf(
          p,
          firstSlot,
          outline,
          levels[firstSlot],
          levels[firstSlot + 1]
        ),
        firstSlot,
        isShadowRay
      );
      stack.xy = vec2(first, float(firstSlot));
    }
    stack = layersField(
      p,
      q,
      outline,
      levels,
      toppingSkirtBlend(),
      min(plate.x + toppingThicknessMeters, stack.x),
      firstSlot,
      first,
      hidden,
      isShadowRay,
      stack
    );
    vec2 cake = stack.xy;
    if (hidden == HIDE_NONE || hidden >= HIDE_DECORATION_FIRST) {
      vec2 topping = toppingField(
        p,
        vec2(q.x - outline, q.y - levels[LAYER_SLOTS]),
        stack.z,
        levels[LAYER_SLOTS]
      );
      if (topping.x < cake.x) cake = topping;
    }
    vec2 decorations = decorationsField(
      p,
      hidden - HIDE_DECORATION_FIRST,
      isShadowRay
    );
    if (decorations.x < cake.x) cake = decorations;
    cake.x = eatenStackDistance(p, cake.x);
    if (firstSlot >= 0 && plateBound < cake.x) {
      plate = plateField(p, q, isShadowRay);
    }
    return plate.x < cake.x ? plate : cake;
  }

  // A layer, the topping and a decoration are never metals; the plate may
  // be.
  float cakeMetalnessOf(float materialId) {
    if (materialId < MATERIAL_PLATE - 0.5) return LAYER_METALNESS;
    if (materialId < MATERIAL_TOPPING - 0.5) return plateMetalness;
    if (materialId < MATERIAL_TOPPING + 0.5) return TOPPING_METALNESS;
    return DECORATION_METALNESS;
  }

  // How far a material id's back-light and sheen tint is filtered to
  // magenta, 0 to 1: a layer's and the topping's, from the fourth number of
  // its inclusion weights and from its own uniform; the plate and a
  // decoration have none.
  float cakeRimMagentaOf(float materialId) {
    if (materialId < MATERIAL_PLATE - 0.5) {
      return layerInclusionWeights[int(materialId + 0.5)].w;
    }
    if (abs(materialId - MATERIAL_TOPPING) < 0.5) return toppingRimMagenta;
    return 0.0;
  }

  // The roughness of a material id at the point hit, which an
  // inclusion's needs, with a worn metal plate's plateWear as
  // cakeAlbedoOf() takes it.
  float cakeRoughnessOf(
    float materialId,
    vec3 plateWear,
    vec3 point
  ) {
    if (materialId < MATERIAL_PLATE - 0.5) {
      int slot = int(materialId + 0.5);
      float inclusion = layerInclusionAt(point, slot);
      if (inclusion > 0.0) return inclusionRoughnessOf(inclusion);
      if (layerHoleFilledAt(point, slot)) return HOLE_FILL_ROUGHNESS;
      return layerFinishes[slot].y;
    }
    if (materialId < MATERIAL_TOPPING - 0.5) {
      return plateRoughnessAt(point, plateWear);
    }
    if (materialId < MATERIAL_TOPPING + 0.5) return toppingRoughness;
    return decorationRoughnessOf(materialId);
  }
`;

/** #### Creates the cake's uniforms, empty until a cake is written in
 * - Each is a parameter the field reads: lengths in metres, angles in
 *   radians, and colours as Color, which Three.js uploads in linear space.
 * - The layers' numbers are Float32Arrays and their colours an array of
 *   Color, `LAYER_SLOTS` entries each, made once and written in place.
 * - Every value starts at zero, which draws nothing, as both bounding
 *   cylinders' radii are 0: writeCakeUniforms() fills them.
 * @returns The uniforms, keyed by the names the chunks declare.
 */
export const createCakeUniforms = () => ({
  biteShare: { value: 0 },
  decorationCount: { value: 0 },
  // Two numbers a slot: its kind id, then its flame, 0 out to 1 lit.
  decorationKinds: { value: new Float32Array(2 * DECORATION_SLOTS) },
  // Four numbers a slot: its colour's linear r, g and b, then its
  // roughness.
  decorationLooks: { value: new Float32Array(4 * DECORATION_SLOTS) },
  // Four numbers a slot: x, the offset in height less the embed and z, in
  // metres, then its scale.
  decorationPlacements: { value: new Float32Array(4 * DECORATION_SLOTS) },
  // Four numbers a slot: its rotation as a unit quaternion, x, y, z, w.
  decorationTurns: { value: new Float32Array(4 * DECORATION_SLOTS) },
  eatenAngleRadians: { value: 0 },
  // The flames' flicker clock, in seconds, which src/main.js advances.
  flameSeconds: { value: 0 },
  // Four numbers a slot: its crust, 0 to 1, the crust's saturation, 0 to 1,
  // its scorch seed and its scorch clustering, 0 to 1.
  layerBakes: { value: new Float32Array(4 * LAYER_SLOTS) },
  layerColors: {
    value: Array.from({ length: LAYER_SLOTS }, () => new Color()),
  },
  // One more than the highest slot of height above 0, which
  // writeCakeUniforms() works out each frame.
  layerCount: { value: 0 },
  // Four numbers a slot: its hole strength, its hole cell, its inclusion
  // cell and its irregularity, the last three in metres.
  layerCrumbs: { value: new Float32Array(4 * LAYER_SLOTS) },
  // Four numbers a slot: its rounding, in metres, its roughness, its
  // translucency, 0 to 1, and its hole fill, above 0.5 for filled holes.
  layerFinishes: { value: new Float32Array(4 * LAYER_SLOTS) },
  // Four numbers a slot: its shares of chips, nuts and raisins, and its rim
  // magenta, 0 to 1. A fourth number rides a vec4, as a vec3 array takes a
  // whole vector a slot anyway, so the rim magenta costs no uniform vector.
  layerInclusionWeights: { value: new Float32Array(4 * LAYER_SLOTS) },
  layerScorches: { value: new Float32Array(4 * LAYER_SLOTS) },
  // Four numbers a slot: its bottom, its height, its bottom radius and its
  // top radius, all in metres.
  layerShapes: { value: new Float32Array(4 * LAYER_SLOTS) },
  // Four numbers a slot: its rise, its softness, 0 to 1, and its
  // direction's cosine and sine.
  layerWonkies: { value: new Float32Array(4 * LAYER_SLOTS) },
  // The plate's second colour: an earthenware's beige, a worn metal's
  // patina.
  plateAccentColor: { value: new Color() },
  plateBaseRadiusMeters: { value: 0 },
  plateBoundBottomMeters: { value: 0 },
  plateBoundRadiusMeters: { value: 0 },
  plateBoundTopMeters: { value: 0 },
  plateColor: { value: new Color() },
  // Four numbers: the plate's hole strength, its hole cell, its inclusion
  // cell and its irregularity, the last three in metres.
  plateCrumb: { value: new Float32Array(4) },
  // Four numbers: its shares of chips, nuts, raisins and grit.
  plateInclusionWeights: { value: new Float32Array(4) },
  plateLipHeightMeters: { value: 0 },
  plateMetalness: { value: 0 },
  plateReflectionFadeMeters: { value: 0 },
  plateRimRadiusMeters: { value: 0 },
  plateRoughness: { value: 0 },
  plateSweepHeightMeters: { value: 0 },
  // Four numbers: the plate's texture id, from src/cake/resolve.js, 0 plain,
  // 1 stone, 2 earthenware, 3 worn metal, its patina's coverage, 0 to 1,
  // and softness, in noise units, and the worn metal's wear, 0 to 1.
  plateTexture: { value: new Float32Array(4) },
  plateThicknessMeters: { value: 0 },
  scatterCellMeters: { value: 0 },
  scatterColor: { value: new Color() },
  scatterKind: { value: 0 },
  scatterScale: { value: 0 },
  scatterShower: { value: new Float32Array(4) },
  stackBoundBottomMeters: { value: 0 },
  stackBoundRadiusMeters: { value: 0 },
  stackBoundTopMeters: { value: 0 },
  toppingBaseMeters: { value: 0 },
  toppingColor: { value: new Color() },
  toppingCoverage: { value: 0 },
  toppingDripMeters: { value: 0 },
  toppingDripWaves: { value: 0 },
  toppingPileMeters: { value: 0 },
  toppingRadiusMeters: { value: 0 },
  toppingReflectionFadeMeters: { value: 0 },
  toppingRimMagenta: { value: 0 },
  toppingRoughness: { value: 0 },
  toppingRoundingMeters: { value: 0 },
  toppingThicknessMeters: { value: 0 },
  toppingTranslucency: { value: 0 },
  toppingInvisible: { value: 0 },
  // Three linear multipliers, r, g and b, of luminance about 1.
  spongeShadeTint: { value: new Float32Array(3) },
  wonky: { value: 0 },
  wonkyPhasesRadians: { value: new Float32Array(3) },
  wonkyRadiusMeters: { value: 0 },
});

/** #### Copies a cake's values into the cake's uniforms, in place
 * - Writes into the arrays and Color objects the uniforms already hold, so
 *   it must be given the material's own `uniforms`: UniformsUtils.merge()
 *   cloned each Color when the material was made, and the object
 *   createCakeUniforms() returned is no longer read.
 * - Each colour is set by Color.setRGB() from its sRGB channels, which
 *   Three.js converts into its linear working colour space in place.
 * - Writes every decoration slot, an empty one at scale 0, and raises the
 *   march's copy of the stack's top, `stackBoundTopMeters`, by the
 *   greatest current drop offset above rest, so the bound never clips a
 *   falling item; the camera's fit reads `values.bounds`, without it.
 * - Derives `wonkyRadiusMeters` from the sprung layers, by wonkyRadiusOf()
 *   in src/cake/wonky.js, so it springs with them.
 * - Derives `layerCount` from the sprung layers, by layerCountOf() in
 *   src/cake/slots.js, so a growing layer is counted from its first frame.
 * - Clamps, since an underdamped spring can pass through 0: every length
 *   at 0 and below, so a layer's bottom never sinks into the plate, the
 *   coverage, the wonkiness, the bite's share and each layer's softness
 *   within 0 and 1, each layer's hole strength and translucency within 0
 *   and 1, and each layer's rounding at the least of its radii and half
 *   its height, the plate's hole strength within 0 and 1, and each
 *   channel of the sponge shade tint at 0 and above.
 * - Allocates nothing, so it is safe on the per-frame path.
 * @param uniforms The material's uniforms, as createCakeUniforms() made
 *   them and UniformsUtils.merge() copied them.
 * @param values The cake's values, as src/motion/cake-motion.js keeps
 *   them: the resolved cake's shape, with each colour as sRGB channels
 *   `r`, `g` and `b`, from 0 to 1, and its decorations.
 */
export const writeCakeUniforms = (uniforms, values) => {
  const { bounds, decorations, layers, plate, topping } = values;

  uniforms.biteShare.value = Math.min(Math.max(values.biteShare, 0), 1);
  uniforms.eatenAngleRadians.value = values.eatenAngleRadians;
  uniforms.wonky.value = Math.min(Math.max(values.wonky, 0), 1);
  for (let index = 0; index < 3; index++) {
    uniforms.spongeShadeTint.value[index] = Math.max(
      values.spongeShadeTint[index],
      0,
    );
    uniforms.wonkyPhasesRadians.value[index] =
      values.wonkyPhasesRadians[index];
  }
  uniforms.wonkyRadiusMeters.value = wonkyRadiusOf(layers);
  uniforms.layerCount.value = layerCountOf(layers);

  const bakes = uniforms.layerBakes.value;
  const crumbs = uniforms.layerCrumbs.value;
  const finishes = uniforms.layerFinishes.value;
  const scorches = uniforms.layerScorches.value;
  const shapes = uniforms.layerShapes.value;
  const weights = uniforms.layerInclusionWeights.value;
  const wonkies = uniforms.layerWonkies.value;
  for (let slot = 0; slot < LAYER_SLOTS; slot++) {
    const layer = layers[slot];
    const bottomRadiusMeters = Math.max(layer.bottomRadiusMeters, 0);
    const heightMeters = Math.max(layer.heightMeters, 0);
    const topRadiusMeters = Math.max(layer.topRadiusMeters, 0);
    const greatestRoundingMeters = Math.min(
      bottomRadiusMeters,
      topRadiusMeters,
      0.5 * heightMeters,
    );
    shapes[4 * slot] = Math.max(layer.bottomMeters, 0);
    shapes[4 * slot + 1] = heightMeters;
    shapes[4 * slot + 2] = bottomRadiusMeters;
    shapes[4 * slot + 3] = topRadiusMeters;
    finishes[4 * slot] = Math.min(
      Math.max(layer.roundingMeters, 0),
      greatestRoundingMeters,
    );
    finishes[4 * slot + 1] = layer.roughness;
    finishes[4 * slot + 2] = Math.min(Math.max(layer.translucency, 0), 1);
    finishes[4 * slot + 3] = layer.holeFill;
    bakes[4 * slot] = Math.min(Math.max(layer.crust, 0), 1);
    bakes[4 * slot + 1] = Math.min(Math.max(layer.crustSaturation, 0), 1);
    bakes[4 * slot + 2] = Math.round(layer.scorchSeed);
    bakes[4 * slot + 3] = Math.min(Math.max(layer.scorchClustering, 0), 1);
    setColor(uniforms.layerColors.value[slot], layer.color);
    crumbs[4 * slot] = Math.min(Math.max(layer.holeStrength, 0), 1);
    crumbs[4 * slot + 1] = Math.max(layer.holeCellMeters, 0);
    crumbs[4 * slot + 2] = Math.max(layer.inclusionCellMeters, 0);
    crumbs[4 * slot + 3] = Math.max(layer.irregularityMeters, 0);
    scorches[4 * slot] = Math.min(Math.max(layer.scorch, 0), 1);
    scorches[4 * slot + 1] = Math.max(layer.scorchScale, 0.01);
    scorches[4 * slot + 2] = Math.min(Math.max(layer.scorchVariety, 0), 1);
    scorches[4 * slot + 3] = layer.scorchCoverage;
    for (let index = 0; index < 3; index++) {
      weights[4 * slot + index] = layer.inclusionWeights[index];
    }
    weights[4 * slot + 3] = Math.min(Math.max(layer.rimMagenta, 0), 1);
    wonkies[4 * slot] = layer.rise;
    wonkies[4 * slot + 1] = Math.min(Math.max(layer.soft, 0), 1);
    wonkies[4 * slot + 2] = layer.wonkyCosine;
    wonkies[4 * slot + 3] = layer.wonkySine;
  }

  setColor(uniforms.plateAccentColor.value, plate.accentColor);
  uniforms.plateBaseRadiusMeters.value = Math.max(plate.baseRadiusMeters, 0);
  setColor(uniforms.plateColor.value, plate.color);
  const plateCrumb = uniforms.plateCrumb.value;
  plateCrumb[0] = Math.min(Math.max(plate.holeStrength, 0), 1);
  plateCrumb[1] = Math.max(plate.holeCellMeters, 0);
  plateCrumb[2] = Math.max(plate.inclusionCellMeters, 0);
  plateCrumb[3] = Math.max(plate.irregularityMeters, 0);
  const plateWeights = uniforms.plateInclusionWeights.value;
  for (let index = 0; index < plateWeights.length; index++) {
    plateWeights[index] = plate.inclusionWeights[index];
  }
  uniforms.plateLipHeightMeters.value = Math.max(plate.lipHeightMeters, 0);
  uniforms.plateMetalness.value = plate.metalness;
  uniforms.plateReflectionFadeMeters.value = Math.max(
    plate.reflectionFadeMeters,
    0,
  );
  uniforms.plateRimRadiusMeters.value = Math.max(plate.rimRadiusMeters, 0);
  uniforms.plateRoughness.value = plate.roughness;
  uniforms.plateSweepHeightMeters.value = Math.max(
    plate.sweepHeightMeters,
    0,
  );
  const plateTexture = uniforms.plateTexture.value;
  plateTexture[0] = plate.texture;
  plateTexture[1] = Math.min(Math.max(plate.patinaCoverage, 0), 1);
  plateTexture[2] = Math.max(plate.patinaSoftness, 0);
  plateTexture[3] = Math.min(Math.max(plate.wear, 0), 1);
  uniforms.plateThicknessMeters.value = Math.max(plate.thicknessMeters, 0);

  uniforms.toppingBaseMeters.value = Math.max(topping.baseMeters, 0);
  setColor(uniforms.toppingColor.value, topping.color);
  uniforms.toppingCoverage.value = Math.min(Math.max(topping.coverage, 0), 1);
  uniforms.toppingDripMeters.value = Math.max(topping.dripMeters, 0);
  uniforms.toppingDripWaves.value = topping.dripWaves;
  uniforms.toppingPileMeters.value = Math.max(topping.pileMeters, 0);
  uniforms.toppingRadiusMeters.value = Math.max(topping.radiusMeters, 0);
  uniforms.toppingReflectionFadeMeters.value = Math.max(
    topping.reflectionFadeMeters,
    0,
  );
  uniforms.toppingRimMagenta.value = Math.min(
    Math.max(topping.rimMagenta, 0),
    1,
  );
  uniforms.toppingRoughness.value = topping.roughness;
  uniforms.toppingRoundingMeters.value = Math.max(topping.roundingMeters, 0);
  uniforms.toppingThicknessMeters.value = Math.max(
    topping.thicknessMeters,
    0,
  );
  uniforms.toppingTranslucency.value = topping.translucency;
  uniforms.toppingInvisible.value = topping.invisible;

  uniforms.plateBoundBottomMeters.value = bounds.plate.bottomMeters;
  uniforms.plateBoundRadiusMeters.value = bounds.plate.radiusMeters;
  uniforms.plateBoundTopMeters.value = bounds.plate.topMeters;
  uniforms.stackBoundBottomMeters.value = bounds.stack.bottomMeters;
  uniforms.stackBoundRadiusMeters.value = bounds.stack.radiusMeters;
  uniforms.stackBoundTopMeters.value =
    bounds.stack.radiusMeters > 0
      ? bounds.stack.topMeters + decorations.liftMeters
      : 0;

  writeDecorationUniforms(uniforms, decorations);
};

/** #### Copies the decorations' values into their uniforms, in place
 * - Each slot's placement holds its x, its animated height offset raised by
 *   its wonky top offset and lowered by its embed, so decorationCenterOf()
 *   seats it on the wonky top, its z and its scale, the hash's times the
 *   animation's, clamped at 0. Its kinds hold its kind id and its flame,
 *   0 out to 1 lit; its looks its linear colour and roughness; its turns
 *   its rotation, a quaternion.
 * - The scatter's shower packs its clock, spread, phase and reach in
 *   metres, which the shader applies to each scattered item at its cue.
 * - Allocates nothing.
 */
const writeDecorationUniforms = (uniforms, decorations) => {
  const { items, scatter } = decorations;
  const kinds = uniforms.decorationKinds.value;
  const looks = uniforms.decorationLooks.value;
  const placements = uniforms.decorationPlacements.value;
  const turns = uniforms.decorationTurns.value;
  for (let slot = 0; slot < DECORATION_SLOTS; slot++) {
    const item = items[slot];
    kinds[2 * slot] = item.kindId;
    kinds[2 * slot + 1] = item.flame;
    // The shader wants linear channels, as a Color holds them.
    setColor(scratchColor, item.color);
    looks[4 * slot] = scratchColor.r;
    looks[4 * slot + 1] = scratchColor.g;
    looks[4 * slot + 2] = scratchColor.b;
    looks[4 * slot + 3] = item.roughness;
    placements[4 * slot] = item.xMeters;
    placements[4 * slot + 1] =
      item.offsetMeters + item.topOffsetMeters - item.embedMeters;
    placements[4 * slot + 2] = item.zMeters;
    placements[4 * slot + 3] = Math.max(item.scale, 0);
    for (let index = 0; index < 4; index++) {
      turns[4 * slot + index] = item.rotation[index];
    }
  }
  uniforms.decorationCount.value = decorations.count;

  uniforms.scatterCellMeters.value = scatter.cellMeters;
  setColor(uniforms.scatterColor.value, scatter.color);
  uniforms.scatterKind.value = scatter.kindId;
  uniforms.scatterScale.value = Math.max(scatter.scale, 0);
  const shower = uniforms.scatterShower.value;
  shower[0] = scatter.showerClock;
  shower[1] = scatter.showerSpread;
  shower[2] = scatter.showerPhase;
  shower[3] = scatter.showerReachMeters;
};

/** Sets a Color from sRGB channels, from 0 to 1, without allocating. */
const setColor = (color, { r, g, b }) => {
  color.setRGB(r, g, b, SRGBColorSpace);
};
