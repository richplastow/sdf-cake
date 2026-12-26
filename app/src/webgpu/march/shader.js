/**
 * @fileoverview
 * The march view's shader: a full-screen triangle, whose fragment shader
 * builds each pixel's ray from the camera, marches the cake's field, and
 * shades what it hits.
 */

import { cakeWgsl } from "../sdf/cake.js";
import { crumbWgsl } from "../sdf/crumb.js";
import { decorationsWgsl } from "../sdf/decorations.js";
import { layersWgsl } from "../sdf/layers.js";
import { plateWgsl } from "../sdf/plate.js";
import { primitivesWgsl } from "../sdf/primitives.js";
import { toppingWgsl } from "../sdf/topping.js";
import { brdfWgsl } from "../shading/brdf.js";
import { outputWgsl } from "../shading/output.js";
import { surfaceWgsl } from "../shading/surface.js";
import { uniformsWgsl } from "../uniforms.js";
import { traceWgsl } from "./trace.js";

/** #### The march view's WGSL, with its vertex and fragment entry points
 * - `vertexMain` needs no vertex buffer: it is drawn as three vertices.
 * - The ray is src/raymarch/fragment.js's, name for name. A hit is
 *   shaded by shadeAt(), with the key light's marched shadow and the
 *   crumb's occlusion, and a flame gives the light it emits. Nothing is
 *   reflected or refracted: a translucent part shades as an opaque one of
 *   its own colour.
 * - A pixel that misses the cake is clear, so the page shows through, but
 *   for the vignette's band round the viewport's edge.
 */
export const marchShaderWgsl = /* wgsl */ `
${uniformsWgsl}
${primitivesWgsl}
${crumbWgsl}
${plateWgsl}
${layersWgsl}
${toppingWgsl}
${decorationsWgsl}
${cakeWgsl}
${traceWgsl}
${brdfWgsl}
${surfaceWgsl}
${outputWgsl}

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

  // The world-space direction of the ray through the fragment: the far
  // plane's point in view space, by the inverse projection, turned into the
  // world by the camera's world matrix.
  fn rayDirectionAt(ndc: vec2f) -> vec3f {
    let farView = frame.cameraProjectionMatrixInverse * vec4f(ndc, 1.0, 1.0);
    let directionView = farView.xyz / farView.w;
    return normalize((frame.cameraWorldMatrix * vec4f(directionView, 0.0)).xyz);
  }

  // The key light's share at a hit, for shadeAt(), marched only where the
  // surface faces the light: shadeAt() gives a face turned from it none.
  fn keyShareAt(normal: vec3f, point: vec3f) -> f32 {
    let directionToLight = frame.directionalLightDirections[0].xyz;
    if (dot(normal, directionToLight) <= 0.0) { return 1.0; }
    return lightShareAt(directionToLight, HIDE_NONE, normal, point);
  }

  // The occlusion at a hit, for shadeAt(), read only on a layer whose holes
  // show: 1.0 on every other material.
  fn cavityOcclusionAt(materialId: f32, normal: vec3f, point: vec3f) -> f32 {
    if (materialId >= MATERIAL_PLATE - 0.5) { return 1.0; }
    let slot = i32(materialId + 0.5);
    if (cake.layerCrumbs[slot].x <= 0.0 || cake.layerFinishes[slot].w > 0.5) {
      return 1.0;
    }
    return occlusionAt(normal, point, slot);
  }

  @fragment
  fn fragmentMain(input: VertexOutput) -> @location(0) vec4f {
    let direction = rayDirectionAt(input.ndc);
    let origin = frame.cameraWorldMatrix[3].xyz; // the camera's place
    let spanMeters = boundSpan(direction, 0.0, origin);
    if (spanMeters.y < 0.0) {
      return emptyColorAt(input.ndc, input.position.xy);
    }
    let hit = march(
      origin,
      direction,
      spanMeters.x,
      spanMeters.y,
      HIDE_NONE,
      marchStepFactor(),
      MAX_MARCH_STEPS
    );
    if (!hit.isHit) { return emptyColorAt(input.ndc, input.position.xy); }
    let point = origin + direction * hit.distanceMeters;
    var outgoingLight = vec3f(0.0);
    if (hit.materialId > MATERIAL_FLAME_FIRST - 0.5) {
      // A flame emits its own light, and is neither shaded nor reads a
      // normal.
      outgoingLight = flameRadianceAt(hit.materialId, point);
    } else {
      let normal = normalAt(point, HIDE_NONE);
      outgoingLight = totalOf(
        shadeAt(
          hit.materialId,
          normal,
          point,
          -direction,
          keyShareAt(normal, point),
          cavityOcclusionAt(hit.materialId, normal, point)
        )
      );
    }
    return outputColorOf(outgoingLight, input.ndc, input.position.xy);
  }
`;
