/** #### The WGSL of the cake's field, so far its stack and its topping
 * - Mirrors src/sdf/cake.js, name for name and in its order. The plate, the
 *   decorations and the eaten cut are still to come.
 * - Needs uniformsWgsl, primitivesWgsl, crumbWgsl, layersWgsl and
 *   toppingWgsl beside it.
 * - cakeFieldOf() returns the distance in metres, negative inside the
 *   cake, and the id of the material at the nearest surface: a layer's
 *   slot, 0 to 5, or the topping's, 8. It leaves out what is hidden,
 *   nothing for `HIDE_NONE`, or the topping, a layer or a decoration, as
 *   `HIDE_*` and a slot name them. For a shadow ray, it reads the layers
 *   without their holes.
 */
export const cakeWgsl = /* wgsl */ `
  // What cakeFieldOf() hides: nothing, or the topping alone. A slot, 0 to
  // LAYER_SLOTS - 1, hides that layer and the topping. HIDE_DECORATION_FIRST
  // plus a decoration's slot hides that decoration alone.
  const HIDE_NONE = -1;
  const HIDE_TOPPING = LAYER_SLOTS;
  const HIDE_DECORATION_FIRST = LAYER_SLOTS + 1;

  // The field at p: x is the distance to the cake in metres, negative
  // inside it, and y the id of the material at its nearest surface.
  //
  // Every part is a solid of revolution about the Y axis, so the parts take
  // p in their plane of revolution, q: iq's opRevolution, with o = 0,
  // https://iquilezles.org/articles/distfunctions/. The wonky shapes are
  // worked out once per sample: the outline's shift of the radius and
  // every slot's top offset, added up the stack as levels, the offsets of
  // each slot's bottom and of the stack's top. The layers read them in
  // their frames, as layers.js sets out, and the topping takes q outlined
  // and lowered by the stack's top offset, so its cap, floor, pile, drips
  // and carve ride the wonky top.
  //
  // The layer whose bound is least is evaluated first, then the layers in
  // slot order, each skipped where its bound lies the skirt's blend or more
  // beyond the nearest distance so far. Such a layer can neither be the
  // nearest nor change the smoothed stack there, so the field's value is
  // that of every layer evaluated, and needs no step factor.
  //
  // With the topping or a layer hidden, the topping is left out, and a
  // hidden slot is left out of the stack too, as a translucent part covers
  // what is left. A shadow ray reads the layers without their holes, as no
  // light passes through crumb.
  fn cakeFieldOf(p: vec3f, hidden: i32, isShadowRay: bool) -> vec2f {
    let q = vec2f(length(p.xz), p.y);
    let outline = wonkyOutlineAt(p);
    let lumps = wonkyLumpsAt(p.xz);
    var levels: array<f32, LAYER_LEVELS>;
    levels[0] = 0.0;
    for (var slot = 0; slot < LAYER_SLOTS; slot++) {
      levels[slot + 1] = levels[slot] + layerTopOffsetAt(p.xz, lumps, slot);
    }

    // The layer whose bound is least, by its slot, or -1 for none.
    // @TODO Plan 36: start from the plate's bound.
    var leastBound = NO_SURFACE_METERS;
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

    // The stack: x and y the nearest layer's distance and slot, z the
    // smoothed stack's distance. The first slot seeds only x and y:
    // layersField() folds its distance into z at its own place in the
    // slot order.
    var stack = vec3f(NO_SURFACE_METERS, 0.0, NO_SURFACE_METERS);
    var first = NO_SURFACE_METERS;
    // @TODO Plan 36: read the plate where it goes first.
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
    // @TODO Plan 36: count the plate in the nearest distance so far.
    stack = layersField(
      p,
      q,
      outline,
      levels,
      toppingSkirtBlend(),
      stack.x,
      firstSlot,
      first,
      hidden,
      isShadowRay,
      stack
    );
    // The GLSL calls it "cake", which would hide the uniform variable here.
    var whole = stack.xy;
    if (hidden == HIDE_NONE || hidden >= HIDE_DECORATION_FIRST) {
      let topping = toppingField(
        p,
        vec2f(q.x - outline, q.y - levels[LAYER_SLOTS]),
        stack.z,
        levels[LAYER_SLOTS]
      );
      if (topping.x < whole.x) { whole = topping; }
    }
    // @TODO Plan 36: union the decorations, cut the eaten slice, then union
    // the plate.
    return whole;
  }
`;
