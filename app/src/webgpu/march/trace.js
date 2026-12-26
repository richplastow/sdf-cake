import { WONKY_GRADIENT } from "../../cake/wonky.js";
import { toGlslFloat } from "../../sdf/decorations.js";

/** #### The WGSL that walks the cake's field: marches, normal and occlusion
 * - Mirrors those functions of src/raymarch/fragment.js, name for name and
 *   in its order, with the constants they need, but for smoothFieldOf() and
 *   smoothNormalAt(), which only the mesher reads, and cavityOcclusionAt()
 *   and hasOpenHoles(), the guards that the GLSL's shadeAt() makes itself.
 * - Needs uniformsWgsl and the modules of src/webgpu/sdf/ beside it. It
 *   reads neither a pixel's place nor a texture, so a compute shader can
 *   paste it too.
 */
export const traceWgsl = /* wgsl */ `
  // The march: its most steps, and how close to the surface, in metres,
  // counts as hitting it. It ends where its ray leaves the bound.
  //
  // A ray that runs almost parallel to a flat face, such as a cut's face
  // seen edge-on or a layer's top seen from just above it, crawls: every
  // step is the ray's own offset from that face, a few tenths of a
  // millimetre, so it needs one step per offset along the whole cake, not
  // the handful a head-on ray needs. At 96 steps such a ray ran out and
  // its fragment was discarded, which showed the page through the cake.
  // Measured in a port of this march, bare cakes with the cut seen edge-on
  // need up to 888 steps, so 768 missed up to 83 rays there, and the
  // chocolate cake, with its drips' step factor, up to 765; 1024 holds
  // both with a margin. Only a crawling ray pays for the steps, so the
  // mean over the six cakes at the view at load stays a few steps a
  // pixel. The cap scales with the frame's height in pixels, since the
  // offset a ray crawls at is about a pixel's footprint. A longer loop is
  // also a compile risk that only the browser settles: a driver may take
  // longer to compile it, or refuse it.
  const MAX_MARCH_STEPS = 1024;
  // The share of the field's distance the march steps while any layer is
  // irregular, unitless: the displacement raises the field's gradient to
  // about 1.03 at 1 mm and 1.08 at the cap of 2 mm, so stepping 0.9 of the
  // distance never crosses the surface. It sits here, not on the layer's
  // term, since a scaled layer would also thin the topping's coat.
  const IRREGULARITY_STEP_FACTOR = 0.9;
  // How far the wonky shapes raise the field's gradient per unit of wonky,
  // unitless, from src/cake/wonky.js: the outline's, the tops' and the
  // tear's summed, 1.26, though they peak at different points, so one step
  // factor, 1 / (1 + WONKY_GRADIENT x wonky), keeps the bound everywhere:
  // about 0.53 on the pancake and 0.94 on the Sachertorte. The shadow and
  // glaze marches take none: a shadow step is clamped short of the
  // thinnest wonky solid, and a glaze march is a few steps beneath a hit.
  const WONKY_GRADIENT = ${toGlslFloat(WONKY_GRADIENT)};
  const SURFACE_EPSILON_METERS = 0.0001;
  // The offset either side of a hit point over which the normal is read.
  const NORMAL_EPSILON_METERS = 0.0005;
  // The ambient occlusion of a holed layer's cavities: the depth below the
  // plain layer, in metres, over which it fades in, so only a cavity reads
  // it; how many times the layer is read along the normal, how far apart,
  // in metres; and how strongly the shortfall, in steps, darkens, unitless.
  // Tuning values. AO_FADE_STRENGTH, which shadeAt() fades it in by, is in
  // src/webgpu/shading/surface.js.
  const AO_DEPTH_FADE_METERS = 0.0002;
  const AO_SAMPLES = 4;
  const AO_STEP_METERS = 0.001;
  const AO_STRENGTH = 2.0;
  // The shadow march towards a light: its most steps, and how far it goes.
  const MAX_SHADOW_STEPS = 48;
  const SHADOW_MAX_DISTANCE_METERS = 0.5;
  // iq's light size, unitless: the penumbra's width per metre from the
  // caster. 0.027 spans a shadow edge's 10 to 90 % over the same width as
  // the linear form at a softness of 24 did: 0.8 / (24 * 1.2168).
  const SHADOW_LIGHT_SIZE = 0.027;
  // How far along the normal the shadow march starts, in metres: ten times
  // SURFACE_EPSILON_METERS, so the start clears the surface even where the
  // light grazes it. The irregularity's lumps, about 8 cm across, curve the
  // surface no tighter than a radius of about 10 cm, even at the 2 mm cap
  // src/cake/resolve.js sets on their amplitude, so over 1 mm a wavy
  // surface is flat and the start clears it too.
  const SHADOW_NORMAL_OFFSET_METERS = 0.001;
  // The least and most a shadow step moves, in metres: iq's 0.005 and 0.5
  // scaled to shadows that reach 0.5 m. The least bounds a crawl along a
  // face, at MAX_SHADOW_STEPS, to 24 mm, past the bound's margin, and is
  // half a wick's diameter, so no wick is stepped over; the most keeps the
  // samples dense enough not to step over a penumbra's darkest point.
  const SHADOW_MIN_STEP_METERS = 0.0005;
  const SHADOW_MAX_STEP_METERS = 0.025;
  // How far the shadow march's bound passes the cake's, in metres, so it
  // can end where its ray leaves the bound and still shade exactly as one
  // that runs its full distance. iq's soft shadow takes the least of
  // h / (SHADOW_LIGHT_SIZE * t) along the ray, so a ray passing near the
  // cake darkens even outside the cake's cylinders. Every part lies inside
  // its cylinder, and the cut only raises the stack's distance, so outside
  // the cylinders grown by this margin h is at least the margin; with t at
  // most SHADOW_MAX_DISTANCE_METERS, the term is then at least 1, and
  // cannot lower the share. 13.5 mm.
  const SHADOW_BOUND_MARGIN_METERS =
    SHADOW_LIGHT_SIZE * SHADOW_MAX_DISTANCE_METERS;
  // The least a ray's direction may move along an axis, or across it, for
  // the cylinder test to divide by that movement: unitless, as the
  // direction is a unit vector. A ray that moves less is taken as level
  // with the axis's slab, or parallel to the axis; with the 2 mm margin
  // src/cake/resolve.js grows each cylinder by, no march reaches far enough
  // for the difference to show.
  const MIN_SPAN_DIRECTION = 1e-6;
  // The span of a ray that misses a bound, in metres: an exit behind the
  // ray's origin.
  const NO_SPAN_METERS = vec2f(-1.0);

  // Where a ray stops: how far along it, in metres, which material it met,
  // and whether it hit at all.
  struct Hit {
    distanceMeters: f32,
    materialId: f32,
    isHit: bool,
  }

  // How far along the ray, in metres, it enters and leaves the cylinder on
  // the Y axis from the bottom to the top of the radius: the slab in y
  // intersected with the quadratic in xz, after iq's capped-cylinder
  // intersector, https://iquilezles.org/articles/intersectors/. A ray
  // parallel to the axis takes the slab's test alone, and one level with
  // the slab the quadratic's alone, so neither divides by zero. A span
  // that starts behind the ray's origin starts at 0.0, as for a ray from
  // inside the cylinder. A span that ends behind it, a cylinder of zero
  // radius, and a ray that misses give NO_SPAN_METERS.
  fn cylinderSpan(
    bottom: f32,
    direction: vec3f,
    origin: vec3f,
    radius: f32,
    top: f32
  ) -> vec2f {
    if (radius <= 0.0) { return NO_SPAN_METERS; }
    // Unbounded until a test bounds them, as one always does: a unit
    // direction cannot be both level with the slab and parallel to the axis.
    var entryMeters = -NO_SURFACE_METERS;
    var exitMeters = NO_SURFACE_METERS;

    // The slab in y.
    if (abs(direction.y) >= MIN_SPAN_DIRECTION) {
      let toBottom = (bottom - origin.y) / direction.y;
      let toTop = (top - origin.y) / direction.y;
      entryMeters = min(toBottom, toTop);
      exitMeters = max(toBottom, toTop);
    } else if (origin.y < bottom || origin.y > top) {
      return NO_SPAN_METERS;
    }

    // The quadratic in xz: |origin.xz + t * direction.xz| = radius.
    let a = dot(direction.xz, direction.xz);
    let b = dot(origin.xz, direction.xz);
    let c = dot(origin.xz, origin.xz) - radius * radius;
    if (a >= MIN_SPAN_DIRECTION * MIN_SPAN_DIRECTION) {
      var h = b * b - a * c;
      if (h < 0.0) { return NO_SPAN_METERS; }
      h = sqrt(h);
      entryMeters = max(entryMeters, (-b - h) / a);
      exitMeters = min(exitMeters, (-b + h) / a);
    } else if (c > 0.0) {
      return NO_SPAN_METERS;
    }

    if (exitMeters < max(entryMeters, 0.0)) { return NO_SPAN_METERS; }
    return vec2f(max(entryMeters, 0.0), exitMeters);
  }

  // How far along the ray, in metres, it enters and leaves the cake's
  // bound, the union of the plate's and the stack's cylinders, each grown
  // in radius and at both ends by the margin: the earlier entry to the
  // later exit, or NO_SPAN_METERS where it misses both. A cylinder of zero
  // radius, the plate's for a cake with none, is never grown, so it stays
  // a miss.
  fn boundSpan(direction: vec3f, marginMeters: f32, origin: vec3f) -> vec2f {
    let plateMargin =
      select(0.0, marginMeters, cake.plateBoundRadiusMeters > 0.0);
    let stackMargin =
      select(0.0, marginMeters, cake.stackBoundRadiusMeters > 0.0);
    let plate = cylinderSpan(
      cake.plateBoundBottomMeters - plateMargin,
      direction,
      origin,
      cake.plateBoundRadiusMeters + plateMargin,
      cake.plateBoundTopMeters + plateMargin
    );
    let stack = cylinderSpan(
      cake.stackBoundBottomMeters - stackMargin,
      direction,
      origin,
      cake.stackBoundRadiusMeters + stackMargin,
      cake.stackBoundTopMeters + stackMargin
    );
    if (plate.y < 0.0) { return stack; }
    if (stack.y < 0.0) { return plate; }
    return vec2f(min(plate.x, stack.x), max(plate.y, stack.y));
  }

  // The share of a light that reaches p, from 0.0 in full shadow to 1.0 in
  // none, by marching towards the light from just off the surface, along
  // its unit normal: iq's clamped-step soft shadow,
  // https://iquilezles.org/articles/rmshadows/. The hit point lies within
  // SURFACE_EPSILON_METERS of the surface, so a start along the light
  // alone can still lie within it where the light grazes the surface, and
  // shadow the point itself. The share is the least of h / (w * t), which
  // turns negative inside a caster: the ray carries on through it, so the
  // inner penumbra shades smoothly rather than in bands where samples miss
  // its darkest point between steps, and nothing ends on a hit. Each step
  // is clamped, so the march neither crawls along a face nor skips a thin
  // caster, and it ends once the shadow is full. The share from -1 to 1 is
  // then remapped by a smoothstep to 0 to 1. The march also ends where its
  // ray, measured from its own start, leaves the bound grown by
  // SHADOW_BOUND_MARGIN_METERS, past which nothing can lower the share, or
  // at SHADOW_MAX_DISTANCE_METERS. The part beneath a translucent part is
  // shadowed with what cakeFieldOf() hides left out, as that part would
  // otherwise hide it from every light. The field is read as a shadow
  // ray's: a holed layer's inside then lies deep enough below 0 for the
  // march to reach full shadow, where its holes, no more than a few
  // millimetres apart, would keep it near 0 and let light through.
  fn lightShareAt(
    directionToLight: vec3f,
    hidden: i32,
    normal: vec3f,
    p: vec3f
  ) -> f32 {
    let origin = p + normal * SHADOW_NORMAL_OFFSET_METERS;
    let endMeters = min(
      boundSpan(directionToLight, SHADOW_BOUND_MARGIN_METERS, origin).y,
      SHADOW_MAX_DISTANCE_METERS
    );
    var share = 1.0;
    var t = SHADOW_MIN_STEP_METERS;
    for (var i = 0; i < MAX_SHADOW_STEPS; i++) {
      let h = cakeFieldOf(origin + directionToLight * t, hidden, true).x;
      share = min(share, h / (SHADOW_LIGHT_SIZE * t));
      t += clamp(h, SHADOW_MIN_STEP_METERS, SHADOW_MAX_STEP_METERS);
      if (share < -1.0 || t > endMeters) { break; }
    }
    share = max(share, -1.0);
    return 0.25 * (1.0 + share) * (1.0 + share) * (2.0 - share);
  }

  // The step factor of the march from the camera, unitless:
  // IRREGULARITY_STEP_FACTOR while any layer or the plate has an
  // irregularity, and that over 1 + WONKY_GRADIENT x wonky.
  fn marchStepFactor() -> f32 {
    var stepFactor = 1.0;
    for (var slot = 0; slot < LAYER_SLOTS; slot++) {
      if (slot >= cake.layerCount) { break; }
      if (cake.layerCrumbs[slot].w > 0.0) {
        stepFactor = IRREGULARITY_STEP_FACTOR;
      }
    }
    if (cake.plateCrumb.w > 0.0) { stepFactor = IRREGULARITY_STEP_FACTOR; }
    return stepFactor / (1.0 + WONKY_GRADIENT * cake.wonky);
  }

  // Marches the ray from the start distance until it hits the cake, runs
  // out of steps or passes the end distance, stepping the step factor
  // times the field, with what is hidden left out, as cakeFieldOf() reads
  // the field.
  fn march(
    origin: vec3f,
    direction: vec3f,
    startMeters: f32,
    endMeters: f32,
    hidden: i32,
    stepFactor: f32,
    maxSteps: i32
  ) -> Hit {
    var hit = Hit(startMeters, 0.0, false);
    for (var i = 0; i < maxSteps; i++) {
      let field = cakeFieldOf(
        origin + direction * hit.distanceMeters,
        hidden,
        false
      );
      if (field.x < SURFACE_EPSILON_METERS) {
        hit.materialId = field.y;
        hit.isHit = true;
        break;
      }
      hit.distanceMeters += stepFactor * field.x;
      if (hit.distanceMeters > endMeters) { break; }
    }
    return hit;
  }

  // The surface's unit normal at p, from four field reads at the corners
  // of a tetrahedron: iq's technique,
  // https://iquilezles.org/articles/normalsSDF/. With what is hidden left
  // out, as cakeFieldOf() reads the field. The loop starts at a zero the
  // compiler cannot prove, as decorationCount is never negative, so it
  // cannot unroll the loop and inline the field four times, which crashes
  // some shader compilers (the same article, "An important implementation
  // detail"). Corner i is (1,-1,-1), (-1,-1,1), (-1,1,-1), then (1,1,1).
  fn normalAt(p: vec3f, hidden: i32) -> vec3f {
    const e = NORMAL_EPSILON_METERS;
    var sum = vec3f(0.0);
    for (var i = min(cake.decorationCount, 0); i < 4; i++) {
      let k = 2.0 * vec3f(
        f32(((i + 3) >> 1) & 1),
        f32((i >> 1) & 1),
        f32(i & 1)
      ) - 1.0;
      sum += k * cakeFieldOf(p + k * e, hidden, false).x;
    }
    return normalize(sum);
  }

  // The distance in metres to one part of the cake, the plate or all that
  // stands on it, as smooth as a shadow ray reads it: without its holes, so
  // a mesh of it is not pitted, and without the candles' flames.
  fn smoothFieldOf(p: vec3f, hidden: i32, isPlate: bool) -> f32 {
    if (isPlate) { return plateField(p, vec2f(length(p.xz), p.y), true).x; }
    return stackFieldOf(p, hidden, true).x;
  }

  // The unit normal at p of the part smoothFieldOf() gives, by normalAt()'s
  // tetrahedron, whose loop starts at the same zero for the same reason.
  fn smoothNormalAt(p: vec3f, hidden: i32, isPlate: bool) -> vec3f {
    const e = NORMAL_EPSILON_METERS;
    var sum = vec3f(0.0);
    for (var i = min(cake.decorationCount, 0); i < 4; i++) {
      let k = 2.0 * vec3f(
        f32(((i + 3) >> 1) & 1),
        f32((i >> 1) & 1),
        f32(i & 1)
      ) - 1.0;
      sum += k * smoothFieldOf(p + k * e, hidden, isPlate);
    }
    return normalize(sum);
  }

  // The eaten cut as a term to take the max() of with a layer's distance,
  // positive inside the cut, torn as eatenTearAt() tears it: the half-space
  // beyond the slice's face on p's side, or, as biteShare goes
  // from 0 to 1, the bite's oval, which biteDistance() gives, so a bitten
  // cake's holes are occluded wherever its crumb remains. With nothing
  // eaten, the face's offset puts the bite too far off to cut anything.
  fn eatenFaceTermAt(q: vec3f, faceNormal: vec2f, faceOffset: f32) -> f32 {
    let face = dot(q.xz, faceNormal) + faceOffset;
    let bite = select(
      faceOffset,
      -biteDistance(q.xz),
      cake.eatenAngleRadians > 0.0
    );
    return mix(face, bite, cake.biteShare) + eatenTearAt(q);
  }

  // The ambient occlusion of a holed layer's cavities at p, 0 fully
  // occluded to 1 open, from AO_SAMPLES reads along its unit normal,
  // AO_STEP_METERS apart: each read's shortfall from its own distance
  // along the normal, in steps, weighted by 1 / 2^i, summed, scaled by
  // AO_STRENGTH and taken from 1. iq's SDF ambient occlusion, from his
  // Rendering Worlds with Two Triangles,
  // https://iquilezles.org/articles/nvscene2008/.
  //
  // It reads the slot's own layer alone, the wonky layer in its frame at
  // each read, holed beneath its skin, with the half-space beyond the
  // eaten slice's face on p's side cut from it, torn as the cut is torn by
  // eatenTearAt(), so only the crumb's own holes occlude. The whole field
  // would also read the decorations' slab and the scatter's clamp, lower
  // bounds that lie millimetres short of the true distance and darkened a
  // band round the layers and the honey cake's invisible cap, and the
  // facing cut face across a narrow slice, which darkened its apex.
  //
  // Only a cavity occludes. The plain layer cut by the face is convex, but
  // for its gentle irregularity, so a point on its surface sees none of it
  // above its tangent plane. Its edges are sharp, though, where a cut face
  // meets an outer surface or a hole's rim, so the normal is blended
  // across them, and reads along it meet the corner, where max() lies
  // short of the true distance: every such edge read as a cavity. So the
  // occlusion fades in with p's depth below the plain surface over
  // AO_DEPTH_FADE_METERS, and a point on it reads none.
  fn occlusionAt(normal: vec3f, p: vec3f, slot: i32) -> f32 {
    // The eaten slice's face on p's side: its unit normal in xz, pointing
    // out of the cake into the slice, and, with nothing eaten, an offset
    // that puts it too far off to cut anything.
    let halfAngle = 0.5 * cake.eatenAngleRadians;
    let faceNormal = vec2f(
      sin(halfAngle),
      select(-1.0, 1.0, p.z < 0.0) * cos(halfAngle)
    );
    let faceOffset =
      select(-NO_SURFACE_METERS, 0.0, cake.eatenAngleRadians > 0.0);
    let depth = -max(
      layerPlainDistance(p, layerFrameAt(p, slot), slot),
      eatenFaceTermAt(p, faceNormal, faceOffset)
    );
    if (depth <= 0.0) { return 1.0; }
    var shortfall = 0.0;
    var weight = 0.5;
    for (var i = 1; i <= AO_SAMPLES; i++) {
      let along = f32(i) * AO_STEP_METERS;
      let s = p + normal * along;
      let d = max(
        layerDistance(s, layerFrameAt(s, slot), slot, false),
        eatenFaceTermAt(s, faceNormal, faceOffset)
      );
      shortfall += weight * (along - d) / AO_STEP_METERS;
      weight *= 0.5;
    }
    return mix(
      1.0,
      clamp(1.0 - AO_STRENGTH * shortfall, 0.0, 1.0),
      smoothstep(0.0, AO_DEPTH_FADE_METERS, depth)
    );
  }

  // Whether a material is a layer whose holes show: one with holes that are
  // not filled.
  fn hasOpenHoles(materialId: f32) -> bool {
    if (materialId >= MATERIAL_PLATE - 0.5) { return false; }
    let slot = i32(materialId + 0.5);
    return cake.layerCrumbs[slot].x > 0.0 && cake.layerFinishes[slot].w <= 0.5;
  }

  // The occlusion at a hit, for shadeAt(), read only on a layer whose holes
  // show: 1.0 on every other material.
  fn cavityOcclusionAt(materialId: f32, normal: vec3f, point: vec3f) -> f32 {
    if (!hasOpenHoles(materialId)) { return 1.0; }
    return occlusionAt(normal, point, i32(materialId + 0.5));
  }
`;
