import { WONKY_GRADIENT } from "../../cake/wonky.js";
import { toGlslFloat } from "../../sdf/decorations.js";

/** #### The WGSL that walks the cake's field: its bound, march and normal
 * - Mirrors those functions of src/raymarch/fragment.js, name for name and
 *   in its order, with the constants they need.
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
`;
