/**
 * @fileoverview
 * The mesh view's shader: the triangles the mesher made, put in place by the
 * camera, with each pixel's material read from the field and the eaten slice
 * cut from them pixel by pixel.
 */

import { traceWgsl } from "../march/trace.js";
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

/** #### The mesh view's WGSL, with its vertex and fragment entry points
 * - `emptyVertexMain` and `emptyFragmentMain` draw what shows where there is
 *   no cake, with no vertex buffer, as three vertices.
 * - `faceVertexMain` puts a face's vertices in place. Its pixels are drawn
 *   by `plateFragmentMain`, by `stackFragmentMain`, which discards what the
 *   slice has taken, or by `sheetFragmentMain`, for a cut face, which
 *   discards what lies outside the cake. The cut's edges are therefore where
 *   the uniforms put them in each frame, whatever the mesh's grid.
 * - A pixel is shaded with the vertices' normal, with no shadow and no
 *   occlusion.
 */
export const meshShaderWgsl = /* wgsl */ `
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

  // How far outside the cake a cut face's pixel may lie, in metres, and
  // still be drawn.
  const CUT_EDGE_EPSILON_METERS = 0.0005;

  struct EmptyVertexOutput {
    @builtin(position) position: vec4f,
    // The fragment's normalised device coordinates, -1 to 1 across the
    // viewport, y up.
    @location(0) ndc: vec2f,
  }

  // A face's point and normal are read at the part of the pixel the triangle
  // covers, by "centroid", as beyond an edge-on triangle's edge both would
  // run far off the surface.
  struct FaceVertexOutput {
    @builtin(position) position: vec4f,
    // As EmptyVertexOutput has it, so it changes evenly across the screen.
    @location(0) @interpolate(linear) ndc: vec2f,
    @location(1) @interpolate(perspective, centroid) normal: vec3f,
    @location(2) @interpolate(perspective, centroid) point: vec3f,
  }

  // One triangle that covers the viewport, as the march view draws.
  @vertex
  fn emptyVertexMain(@builtin(vertex_index) index: u32) -> EmptyVertexOutput {
    let ndc = vec2f(
      select(-1.0, 3.0, index == 1u),
      select(-1.0, 3.0, index == 2u)
    );
    return EmptyVertexOutput(vec4f(ndc, 0.0, 1.0), ndc);
  }

  @fragment
  fn emptyFragmentMain(input: EmptyVertexOutput) -> @location(0) vec4f {
    return emptyColorAt(input.ndc, input.position.xy);
  }

  // The field's space is the world's, so a vertex needs no matrix of its own.
  @vertex
  fn faceVertexMain(
    @location(0) position: vec4f,
    @location(1) normal: vec4f
  ) -> FaceVertexOutput {
    let clip = frame.viewProjectionMatrix * vec4f(position.xyz, 1.0);
    return FaceVertexOutput(clip, clip.xy / clip.w, normal.xyz, position.xyz);
  }

  // The colour of a pixel of a face, with its material from the field, holes
  // and all, at its point on the smooth mesh.
  fn faceColorOf(input: FaceVertexOutput) -> vec4f {
    let materialId = cakeFieldOf(input.point, HIDE_NONE, false).y;
    var outgoingLight = vec3f(0.0);
    if (materialId > MATERIAL_FLAME_FIRST - 0.5) {
      // A flame emits its own light, and is not shaded.
      outgoingLight = flameRadianceAt(materialId, input.point);
    } else {
      let viewer = frame.cameraWorldMatrix[3].xyz; // the camera's place
      outgoingLight = totalOf(
        shadeAt(
          materialId,
          normalize(input.normal),
          input.point,
          normalize(viewer - input.point),
          1.0, // the key light's share: no shadow
          1.0 // no occlusion
        )
      );
    }
    return outputColorOf(outgoingLight, input.ndc, input.position.xy);
  }

  @fragment
  fn plateFragmentMain(input: FaceVertexOutput) -> @location(0) vec4f {
    return faceColorOf(input);
  }

  @fragment
  fn sheetFragmentMain(input: FaceVertexOutput) -> @location(0) vec4f {
    // The plate is left out, or the sheet would draw a line where it meets
    // the plate beyond the cake.
    let outside = stackFieldOf(input.point, HIDE_NONE, true).x;
    if (outside > CUT_EDGE_EPSILON_METERS) { discard; }
    return faceColorOf(input);
  }

  @fragment
  fn stackFragmentMain(input: FaceVertexOutput) -> @location(0) vec4f {
    if (cutDistanceOf(input.point) < 0.0) { discard; }
    return faceColorOf(input);
  }
`;
