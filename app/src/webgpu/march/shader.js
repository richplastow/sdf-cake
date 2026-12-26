/**
 * @fileoverview
 * The march view's shader: a full-screen triangle, whose fragment shader
 * builds each pixel's ray from the camera and draws the two cylinders that
 * bound the cake.
 */

import { uniformsWgsl } from "../uniforms.js";

/** #### The march view's WGSL, with its vertex and fragment entry points
 * - `vertexMain` needs no vertex buffer: it is drawn as three vertices.
 * - The ray, and cylinderSpan(), are src/raymarch/fragment.js's, name for
 *   name. The cylinders are each lit by the key light alone, by the cosine
 *   of its angle, and written as they stand, with no tone mapping and no
 *   colour-space conversion.
 * - A pixel that misses both is clear, so the page shows through.
 */
export const marchShaderWgsl = /* wgsl */ `
${uniformsWgsl}

  // The least a ray's direction may move along an axis, or across it, for
  // the cylinder test to divide by that movement: unitless, as the
  // direction is a unit vector.
  const MIN_SPAN_DIRECTION = 1e-6;
  // The span of a ray that misses a bound, in metres: an exit behind the
  // ray's origin.
  const NO_SPAN_METERS = vec2f(-1.0);
  // A distance far past the reach of any ray, in metres.
  const NO_SURFACE_METERS = 1e3;

  struct VertexOutput {
    @builtin(position) position: vec4f,
    // The fragment's normalised device coordinates, -1 to 1 across the
    // viewport, y up.
    @location(0) ndc: vec2f,
  }

  // One triangle that covers the viewport: its corners are (-1, -1),
  // (3, -1) and (-1, 3) in clip space.
  @vertex
  fn vertexMain(@builtin(vertex_index) index: u32) -> VertexOutput {
    let ndc = vec2f(
      select(-1.0, 3.0, index == 1u),
      select(-1.0, 3.0, index == 2u)
    );
    return VertexOutput(vec4f(ndc, 0.0, 1.0), ndc);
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

  // The world-space direction of the ray through the fragment: the far
  // plane's point in view space, by the inverse projection, turned into the
  // world by the camera's world matrix.
  fn rayDirectionAt(ndc: vec2f) -> vec3f {
    let farView = frame.cameraProjectionMatrixInverse * vec4f(ndc, 1.0, 1.0);
    let directionView = farView.xyz / farView.w;
    return normalize((frame.cameraWorldMatrix * vec4f(directionView, 0.0)).xyz);
  }

  // The unit normal of a cylinder on the Y axis at a point of its surface:
  // that of its top, its bottom or its side, whichever lies nearest.
  fn cylinderNormalAt(
    bottom: f32,
    point: vec3f,
    radius: f32,
    top: f32
  ) -> vec3f {
    let toBottom = abs(point.y - bottom);
    let toSide = abs(length(point.xz) - radius);
    let toTop = abs(point.y - top);
    if (toSide < min(toBottom, toTop)) {
      return vec3f(point.x, 0.0, point.z) / radius;
    }
    return vec3f(0.0, select(-1.0, 1.0, toTop < toBottom), 0.0);
  }

  // A colour lit by the key light alone, by the cosine of the angle between
  // the light and the surface's unit normal.
  fn litColorOf(color: vec3f, normal: vec3f) -> vec4f {
    let towardsKey = frame.directionalLightDirections[0].xyz;
    return vec4f(color * max(dot(normal, towardsKey), 0.0), 1.0);
  }

  @fragment
  fn fragmentMain(input: VertexOutput) -> @location(0) vec4f {
    let direction = rayDirectionAt(input.ndc);
    let origin = frame.cameraWorldMatrix[3].xyz; // the camera's place
    let plate = cylinderSpan(
      cake.plateBoundBottomMeters,
      direction,
      origin,
      cake.plateBoundRadiusMeters,
      cake.plateBoundTopMeters
    );
    let stack = cylinderSpan(
      cake.stackBoundBottomMeters,
      direction,
      origin,
      cake.stackBoundRadiusMeters,
      cake.stackBoundTopMeters
    );
    let isPlateHit = plate.y >= 0.0;
    let isStackHit = stack.y >= 0.0;
    if (isStackHit && (!isPlateHit || stack.x < plate.x)) {
      let normal = cylinderNormalAt(
        cake.stackBoundBottomMeters,
        origin + stack.x * direction,
        cake.stackBoundRadiusMeters,
        cake.stackBoundTopMeters
      );
      return litColorOf(cake.layerColors[0].rgb, normal);
    }
    if (isPlateHit) {
      let normal = cylinderNormalAt(
        cake.plateBoundBottomMeters,
        origin + plate.x * direction,
        cake.plateBoundRadiusMeters,
        cake.plateBoundTopMeters
      );
      return litColorOf(cake.plateColor, normal);
    }
    return vec4f(0.0);
  }
`;
