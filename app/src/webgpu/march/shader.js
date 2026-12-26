/**
 * @fileoverview
 * The march view's shader: a full-screen triangle, whose fragment shader
 * builds each pixel's ray from the camera and marches the cake's field.
 */

import { cakeWgsl } from "../sdf/cake.js";
import { crumbWgsl } from "../sdf/crumb.js";
import { decorationsWgsl } from "../sdf/decorations.js";
import { layersWgsl } from "../sdf/layers.js";
import { plateWgsl } from "../sdf/plate.js";
import { primitivesWgsl } from "../sdf/primitives.js";
import { toppingWgsl } from "../sdf/topping.js";
import { uniformsWgsl } from "../uniforms.js";
import { traceWgsl } from "./trace.js";

/** #### The march view's WGSL, with its vertex and fragment entry points
 * - `vertexMain` needs no vertex buffer: it is drawn as three vertices.
 * - The ray is src/raymarch/fragment.js's, name for name. A hit takes its
 *   material's albedo, by cakeAlbedoOf(), plainly lit, and a flame the light
 *   it emits, by flameRadianceAt(), with no shadow and no tone mapping.
 * - A pixel that misses the cake is clear, so the page shows through.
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

  // The shares of a hit's colour that the ambient light and the key light
  // give, unitless.
  const AMBIENT_SHARE = 0.25;
  const KEY_SHARE = 0.75;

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

  // An opaque pixel of a colour, converted from linear space to sRGB, by
  // sRGBTransferOETF() in Three.js r187's colorspace_pars_fragment.glsl.js,
  // in src/renderers/shaders/ShaderChunk/. A channel above 1 is clipped by
  // the canvas.
  fn srgbColorOf(color: vec3f) -> vec4f {
    return vec4f(
      select(
        pow(color, vec3f(0.41666)) * 1.055 - 0.055,
        color * 12.92,
        color <= vec3f(0.0031308)
      ),
      1.0
    );
  }

  // A surface's colour, lit by a flat ambient share and by the key light,
  // by the cosine of the angle between the light and the unit normal.
  // @TODO Plan 37: replace it with the port of the shading.
  fn litColorOf(color: vec3f, normal: vec3f) -> vec4f {
    let towardsKey = frame.directionalLightDirections[0].xyz;
    let lit = color *
      (AMBIENT_SHARE + KEY_SHARE * max(dot(normal, towardsKey), 0.0));
    return srgbColorOf(lit);
  }

  @fragment
  fn fragmentMain(input: VertexOutput) -> @location(0) vec4f {
    let direction = rayDirectionAt(input.ndc);
    let origin = frame.cameraWorldMatrix[3].xyz; // the camera's place
    let spanMeters = boundSpan(direction, 0.0, origin);
    if (spanMeters.y < 0.0) { return vec4f(0.0); }
    let hit = march(
      origin,
      direction,
      spanMeters.x,
      spanMeters.y,
      HIDE_NONE,
      marchStepFactor(),
      MAX_MARCH_STEPS
    );
    if (!hit.isHit) { return vec4f(0.0); }
    let point = origin + direction * hit.distanceMeters;
    // A flame emits its light, and is not shaded.
    // @TODO Plan 37: tone map it, as the GLSL's shading does.
    if (hit.materialId > MATERIAL_FLAME_FIRST - 0.5) {
      return srgbColorOf(flameRadianceAt(hit.materialId, point));
    }
    // A worn metal plate's wear, as shadeAt() in the GLSL gates it.
    var plateWear = vec3f(0.0);
    if (
      abs(hit.materialId - MATERIAL_PLATE) < 0.5 &&
      isPlateTexture(PLATE_TEXTURE_WORN_METAL)
    ) {
      plateWear = plateWearAt(point);
    }
    return litColorOf(
      cakeAlbedoOf(hit.materialId, plateWear, point),
      normalAt(point, HIDE_NONE)
    );
  }
`;
