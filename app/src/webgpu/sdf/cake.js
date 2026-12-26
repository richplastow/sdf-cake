import {
  WONKY_TEAR_METERS,
  WONKY_TEAR_RADIANS_PER_METER,
} from "../../cake/wonky.js";
import { toGlslFloat } from "../../sdf/decorations.js";

/** #### The WGSL of the cake's field
 * - Mirrors src/sdf/cake.js, name for name and in its order, but for the
 *   parts the mesher needs on their own, which the GLSL has no twin of:
 *   cutDistanceOf(), and stackFieldOf() with the two functions it shares
 *   with cakeFieldOf(), firstSlotOf() and stackFieldFrom().
 * - Needs uniformsWgsl, primitivesWgsl, crumbWgsl, plateWgsl, layersWgsl,
 *   toppingWgsl and decorationsWgsl beside it.
 * - cakeFieldOf() returns the distance in metres, negative inside the
 *   cake, and the id of the material at the nearest surface: a layer's
 *   slot, 0 to 5, the plate's 7, the topping's 8 or a decoration's, 16
 *   and up, which the other functions map to the surface's albedo,
 *   roughness and metalness. A layer's albedo and roughness are an
 *   inclusion's, ids 50 to 53, where the point hit lies in one; so is a
 *   stone plate's, where its grit speckles the surface. It leaves out what
 *   is hidden, nothing for `HIDE_NONE`, or the topping, a translucent layer,
 *   a translucent decoration, or every decoration with or without the
 *   topping, as `HIDE_*` and a slot name them. For a shadow ray, it reads the
 *   layers and the plate without their holes, the candles without their
 *   flames and the decorations without their slab's shortcut.
 * - The eaten cut is a wedge about +X, or, as `biteShare` goes from 0 to 1,
 *   a squashed elliptical bite out of the rim there, which biteDistance()
 *   gives; a share between the two mixes their cuts.
 */
export const cakeWgsl = /* wgsl */ `
  // The bite's least half width, in metres, so a zero rim radius, which
  // the plate alone and a page with no cake give, never divides by zero.
  const BITE_FLOOR_METERS = 0.0001;
  // The bite's half width along x over its half width along z, unitless.
  const BITE_SQUASH = 0.6;
  const DECORATION_METALNESS = 0.0; // no decoration is a metal
  // What cakeFieldOf() hides: nothing, or the topping alone. A slot, 0 to
  // LAYER_SLOTS - 1, hides that layer and the topping. HIDE_DECORATION_FIRST
  // plus a decoration's slot hides that decoration alone, and
  // HIDE_DECORATIONS, one past the last of those, every decoration and the
  // scatter, which the mesh view draws as meshes of their own.
  // HIDE_TOPPING_AND_DECORATIONS, one past that, hides the topping too: the
  // cake as it lies beneath the mesh view's glaze shell.
  const HIDE_NONE = -1;
  const HIDE_TOPPING = LAYER_SLOTS;
  const HIDE_DECORATION_FIRST = LAYER_SLOTS + 1;
  const HIDE_DECORATIONS = HIDE_DECORATION_FIRST + DECORATION_SLOTS;
  const HIDE_TOPPING_AND_DECORATIONS = HIDE_DECORATIONS + 1;
  // How far inside its plain layer a point must lie to show an inclusion,
  // in metres, as a distance: deeper than the layer's own surface, so only
  // a cut face shows them, never the outer surface.
  const INCLUSION_INSET_METERS = -0.001;
  const LAYER_METALNESS = 0.0; // no layer is a metal
  const TOPPING_METALNESS = 0.0; // no topping is a metal
  // The torn slice, from src/cake/wonky.js: how far its cut wanders, in
  // metres per unit of wonky, and the tear's frequency, in radians per
  // metre.
  const WONKY_TEAR_METERS = ${toGlslFloat(WONKY_TEAR_METERS)};
  const WONKY_TEAR_RADIANS_PER_METER = ${toGlslFloat(
    WONKY_TEAR_RADIANS_PER_METER,
  )};

  // The material id of the inclusion at a point of the slot's layer, or
  // 0.0 for none: inclusionAt()'s, where the layer has inclusions and the
  // point lies deeper than INCLUSION_INSET_METERS inside its plain layer,
  // the wonky layer the march hit, in its frame.
  fn layerInclusionAt(point: vec3f, slot: i32) -> f32 {
    let cellMeters = cake.layerCrumbs[slot].z;
    if (cellMeters <= 0.0) { return 0.0; }
    // The GLSL calls it "frame", which would hide the uniform variable here.
    let slotFrame = layerFrameAt(point, slot);
    if (layerPlainDistance(point, slotFrame, slot) >= INCLUSION_INSET_METERS) {
      return 0.0;
    }
    return inclusionAt(
      point,
      cellMeters,
      vec4f(cake.layerInclusionWeights[slot].xyz, 0.0)
    );
  }

  // How far outside the holed layer, in metres, a point must lie to be in
  // a filled hole: clear of the smooth maximum's slight lift beside each
  // hole on the outer surface.
  const HOLE_FILL_DEPTH_METERS = 0.0002;

  // Whether a point of the slot's layer lies in one of its holes, where
  // the layer's holes are filled: outside the holed layer, on its outer
  // surface or on a cut face alike.
  fn layerHoleFilledAt(point: vec3f, slot: i32) -> bool {
    if (cake.layerFinishes[slot].w <= 0.5) { return false; }
    let crumb = cake.layerCrumbs[slot];
    let plain = layerPlainDistance(point, layerFrameAt(point, slot), slot);
    let holed = holesDistance(point, crumb.y, plain, crumb.x);
    return holed > HOLE_FILL_DEPTH_METERS;
  }

  // The slot's colour at a point of its layer, browned towards
  // CRUST_COLOR by its crust within CRUST_DEPTH_METERS of its outer
  // surface, so a cut face shows the crust as a rim. A layer already
  // darker than CRUST_COLOR browns to DARK_CRUST_FACTOR of its own colour
  // instead. Either is desaturated towards its own grey by the slot's
  // crust saturation. Its scorch then darkens it in patches towards
  // its scorch colour, on the outer surface alone.
  fn layerCrustedColorAt(point: vec3f, slot: i32) -> vec3f {
    let crust = cake.layerBakes[slot].x;
    let scorch = cake.layerScorches[slot];
    if (crust <= 0.0 && scorch.x <= 0.0) {
      return cake.layerColors[slot].rgb;
    }
    let depth =
      -layerPlainDistance(point, layerFrameAt(point, slot), slot);
    let outer = 1.0 - smoothstep(0.0, CRUST_DEPTH_METERS, depth);
    var color = cake.layerColors[slot].rgb;
    var crustColor = select(
      CRUST_COLOR,
      DARK_CRUST_FACTOR * color,
      dot(color, LUMINANCE_WEIGHTS) < dot(CRUST_COLOR, LUMINANCE_WEIGHTS)
    );
    crustColor = mix(
      vec3f(dot(crustColor, LUMINANCE_WEIGHTS)),
      crustColor,
      cake.layerBakes[slot].y
    );
    color = mix(color, crustColor, crust * outer);
    // Scorch marks, on the outer surface alone.
    if (scorch.x > 0.0) {
      let mark = scorchAt(
        point,
        slot,
        scorch,
        cake.layerBakes[slot].z,
        cake.layerBakes[slot].w
      );
      color = mix(color, mark.rgb, mark.a * outer);
    }
    return color;
  }

  // The albedo of a material id at the point hit, which an inclusion's
  // and a sprinkle's colour need. A worn metal plate's plateWear comes
  // from plateWearAt(), and is vec3f(0.0) for any other pixel.
  fn cakeAlbedoOf(
    materialId: f32,
    plateWear: vec3f,
    point: vec3f
  ) -> vec3f {
    if (materialId < MATERIAL_PLATE - 0.5) {
      let slot = i32(materialId + 0.5);
      let inclusion = layerInclusionAt(point, slot);
      if (inclusion > 0.0) { return inclusionAlbedoOf(inclusion); }
      if (layerHoleFilledAt(point, slot)) { return HOLE_FILL_COLOR; }
      return layerCrustedColorAt(point, slot);
    }
    if (materialId < MATERIAL_TOPPING - 0.5) {
      return plateAlbedoAt(point, plateWear);
    }
    if (materialId < MATERIAL_TOPPING + 0.5) { return cake.toppingColor; }
    return decorationAlbedoOf(materialId, point);
  }

  // How far the torn cut stands out of the eaten slice at p, in metres:
  // wonky x WONKY_TEAR_METERS x sin(k y) sin(k r), r the distance from the
  // axis, iq's product of sines, his displacement example,
  // https://iquilezles.org/articles/distfunctions/. It breaks the bound by
  // WONKY_TEAR_GRADIENT per unit of wonky, which the march's step factor
  // covers.
  fn eatenTearAt(p: vec3f) -> f32 {
    return cake.wonky * WONKY_TEAR_METERS *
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
  fn biteDistance(xz: vec2f) -> f32 {
    let a = max(cake.wonkyRadiusMeters * cake.eatenAngleRadians / PI,
      BITE_FLOOR_METERS);
    let b = BITE_SQUASH * a;
    let across = (xz - vec2f(cake.wonkyRadiusMeters, 0.0)) / vec2f(b, a);
    return (length(across) - 1.0) * b;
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
  fn eatenStackDistance(p: vec3f, stack: f32) -> f32 {
    return subtractDistance(cutDistanceOf(p), stack);
  }

  // The distance eatenStackDistance() cuts the stack with, in metres,
  // negative inside the cut: NO_SURFACE_METERS while nothing is eaten.
  fn cutDistanceOf(p: vec3f) -> f32 {
    if (cake.eatenAngleRadians <= 0.0) { return NO_SURFACE_METERS; }
    let halfAngle = 0.5 * cake.eatenAngleRadians;
    var wedgeCut: f32;
    if (halfAngle <= PI_HALF) {
      wedgeCut = wedgeDistance(p.xz, halfAngle);
    } else {
      wedgeCut = -wedgeDistance(vec2f(-p.x, p.z), PI - halfAngle);
    }
    return mix(wedgeCut, biteDistance(p.xz), cake.biteShare) - eatenTearAt(p);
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
  // their frames, as layers.js sets out, and the topping takes q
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
  // what is left. A hidden decoration is left out alone, and so are all of
  // them, with the scatter, for HIDE_DECORATIONS, and the topping as well
  // for HIDE_TOPPING_AND_DECORATIONS. A shadow ray reads the layers without
  // their holes and the candles without their flames, as no light passes
  // through crumb and a flame casts no shadow, and the decorations without
  // their slab's shortcut, as decorationsField() says.
  fn cakeFieldOf(p: vec3f, hidden: i32, isShadowRay: bool) -> vec2f {
    let q = vec2f(length(p.xz), p.y);
    let plateBound = plateBoundDistance(q);
    let firstSlot = firstSlotOf(hidden, plateBound, q);
    var plate = vec2f(NO_SURFACE_METERS, MATERIAL_PLATE);
    if (firstSlot < 0) { plate = plateField(p, q, isShadowRay); }
    // The GLSL calls it "cake", which would hide the uniform variable here.
    let whole = stackFieldFrom(p, q, firstSlot, hidden, isShadowRay, plate.x);
    if (firstSlot >= 0 && plateBound < whole.x) {
      plate = plateField(p, q, isShadowRay);
    }
    if (plate.x < whole.x) { return plate; }
    return whole;
  }

  // The field at p, as cakeFieldOf() gives it, of everything but the plate:
  // the layers, the topping and the decorations, with the slice cut from
  // them.
  fn stackFieldOf(p: vec3f, hidden: i32, isShadowRay: bool) -> vec2f {
    let q = vec2f(length(p.xz), p.y);
    return stackFieldFrom(
      p,
      q,
      firstSlotOf(hidden, NO_SURFACE_METERS, q),
      hidden,
      isShadowRay,
      NO_SURFACE_METERS
    );
  }

  // The part whose bound is least at q, a point in the plane of revolution:
  // a layer's slot, or -1 where none is nearer than the plate's bound.
  fn firstSlotOf(hidden: i32, plateBound: f32, q: vec2f) -> i32 {
    var leastBound = plateBound;
    var firstSlot = -1;
    for (var slot = 0; slot < LAYER_SLOTS; slot++) {
      if (slot >= cake.layerCount) { break; }
      if (cake.layerShapes[slot].y <= 0.0 || slot == hidden) { continue; }
      let bound = layerBoundDistance(q, slot);
      if (bound < leastBound) {
        leastBound = bound;
        firstSlot = slot;
      }
    }
    return firstSlot;
  }

  // The field at p, and q in the plane of revolution, of everything but the
  // plate. It walks the layers from the slot firstSlotOf() gave, and skips
  // those the plate's distance, in metres, rules out: NO_SURFACE_METERS
  // where the plate is not wanted, or was not evaluated first.
  fn stackFieldFrom(
    p: vec3f,
    q: vec2f,
    firstSlot: i32,
    hidden: i32,
    isShadowRay: bool,
    plateMeters: f32
  ) -> vec2f {
    let outline = wonkyOutlineAt(p);
    let lumps = wonkyLumpsAt(p.xz);
    var levels: array<f32, LAYER_LEVELS>;
    levels[0] = 0.0;
    for (var slot = 0; slot < LAYER_SLOTS; slot++) {
      levels[slot + 1] = levels[slot] + layerTopOffsetAt(p.xz, lumps, slot);
    }

    // The stack: x and y the nearest layer's distance and slot, z the
    // smoothed stack's distance. The first slot seeds only x and y:
    // layersField() folds its distance into z at its own place in the
    // slot order.
    var stack = vec3f(NO_SURFACE_METERS, 0.0, NO_SURFACE_METERS);
    var first = NO_SURFACE_METERS;
    if (firstSlot >= 0) {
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
      stack = vec3f(first, f32(firstSlot), stack.z);
    }
    stack = layersField(
      p,
      q,
      outline,
      levels,
      toppingSkirtBlend(),
      min(plateMeters + cake.toppingThicknessMeters, stack.x),
      firstSlot,
      first,
      hidden,
      isShadowRay,
      stack
    );
    var whole = stack.xy;
    if (
      (hidden == HIDE_NONE || hidden >= HIDE_DECORATION_FIRST) &&
      hidden != HIDE_TOPPING_AND_DECORATIONS
    ) {
      let topping = toppingField(
        p,
        vec2f(q.x - outline, q.y - levels[LAYER_SLOTS]),
        stack.z,
        levels[LAYER_SLOTS]
      );
      if (topping.x < whole.x) { whole = topping; }
    }
    if (hidden < HIDE_DECORATIONS) {
      let decorations = decorationsField(
        p,
        hidden - HIDE_DECORATION_FIRST,
        isShadowRay
      );
      if (decorations.x < whole.x) { whole = decorations; }
    }
    whole.x = eatenStackDistance(p, whole.x);
    return whole;
  }

  // A layer, the topping and a decoration are never metals; the plate may
  // be.
  fn cakeMetalnessOf(materialId: f32) -> f32 {
    if (materialId < MATERIAL_PLATE - 0.5) { return LAYER_METALNESS; }
    if (materialId < MATERIAL_TOPPING - 0.5) { return cake.plateMetalness; }
    if (materialId < MATERIAL_TOPPING + 0.5) { return TOPPING_METALNESS; }
    return DECORATION_METALNESS;
  }

  // How far a material id's back-light and sheen tint is filtered to
  // magenta, 0 to 1: a layer's and the topping's, from the fourth number of
  // its inclusion weights and from its own uniform; the plate and a
  // decoration have none.
  fn cakeRimMagentaOf(materialId: f32) -> f32 {
    if (materialId < MATERIAL_PLATE - 0.5) {
      return cake.layerInclusionWeights[i32(materialId + 0.5)].w;
    }
    if (abs(materialId - MATERIAL_TOPPING) < 0.5) {
      return cake.toppingRimMagenta;
    }
    return 0.0;
  }

  // The roughness of a material id at the point hit, which an
  // inclusion's needs, with a worn metal plate's plateWear as
  // cakeAlbedoOf() takes it.
  fn cakeRoughnessOf(
    materialId: f32,
    plateWear: vec3f,
    point: vec3f
  ) -> f32 {
    if (materialId < MATERIAL_PLATE - 0.5) {
      let slot = i32(materialId + 0.5);
      let inclusion = layerInclusionAt(point, slot);
      if (inclusion > 0.0) { return inclusionRoughnessOf(inclusion); }
      if (layerHoleFilledAt(point, slot)) { return HOLE_FILL_ROUGHNESS; }
      return cake.layerFinishes[slot].y;
    }
    if (materialId < MATERIAL_TOPPING - 0.5) {
      return plateRoughnessAt(point, plateWear);
    }
    if (materialId < MATERIAL_TOPPING + 0.5) { return cake.toppingRoughness; }
    return decorationRoughnessOf(materialId);
  }
`;
