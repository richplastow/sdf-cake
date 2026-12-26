/**
 * @fileoverview
 * The mesh view's shader: the triangles the mesher made, put in place by the
 * camera, with the eaten slice cut from them pixel by pixel, each pixel's
 * material and pores read from the field, and the key light's shadow map.
 */

import { toGlslFloat } from "../../sdf/decorations.js";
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
import { CUT_EDGE_EPSILON_METERS } from "./faces.js";
import { glazeWgsl } from "./glaze.js";
import { instancesWgsl } from "./instances.js";

/** #### The mesh view's WGSL, with its vertex and fragment entry points
 * - `emptyVertexMain` and `emptyFragmentMain` draw what shows where there is
 *   no cake, with no vertex buffer, as three vertices.
 * - `faceVertexMain` puts a face's vertices in place, and
 *   `shadowVertexMain` puts them where the key light sees them.
 * - `plateCutMain`, `sheetCutMain` and `stackCutMain` draw depth alone. The
 *   stack's discards what the slice has taken, and the sheet's, for a cut
 *   face, what lies outside the cake. The cut's edges are therefore where the
 *   uniforms put them in each frame, whatever the mesh's grid.
 * - `plateFragmentMain`, `stackFragmentMain` and, beneath the glaze shell,
 *   `beneathFragmentMain` draw the colour of the pixels whose depth is left.
 *   The last reads the field with the topping hidden, as its faces were
 *   traced. A pixel over a pore is shaded at the pore's wall, with the
 *   field's normal and the crumb's occlusion; one of a surface with no pores
 *   keeps the mesh's point and normal. A lower detail leaves the field's
 *   normals out, by `frame.fieldNormals`, and the lowest guesses the pores'
 *   depth and occlusion from its one read, by `frame.relief`, so that a
 *   change of level never makes the pores come and go. The key light's
 *   shadow is read from the shadow map, at group 1.
 * - Two costs can be left out, to measure them, as costsOfQuery() in
 *   src/scene/engine.js sets out: `frame.flatShading` shades every face as
 *   one grey material and reads no field, and `frame.shadowTapsPerSide`
 *   sets how often a pixel reads the shadow map.
 * - The decorations' own entry points are in instances.js, and the glaze
 *   shell's in glaze.js.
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
${instancesWgsl}
${glazeWgsl}

  // How far outside the cake a cut face's pixel may lie, in metres, and
  // still be drawn, from faces.js.
  const CUT_EDGE_EPSILON_METERS = ${toGlslFloat(CUT_EDGE_EPSILON_METERS)};
  // The march from a pixel of the smooth mesh into the detailed field: how
  // far it goes, in metres, its most reads of the field, and how far off the
  // surface a pixel must lie, in metres, to march at all. A pore's pixel
  // marches from SURFACE_EPSILON_METERS, the march view's own test of a hit,
  // as most pores are shallow; anything else waits until it is well clear of
  // the 0.05 mm by which the mesher lets a vertex float.
  const RELIEF_MAX_METERS = 0.008;
  const RELIEF_MAX_STEPS = 8;
  const RELIEF_START_METERS = 0.0003;
  // The most reads of the field surfaceOf() makes: the march's, the one where
  // it stops, the normal's four and the depth's.
  const SURFACE_MAX_READS = RELIEF_MAX_STEPS + 6;
  // The depths below the smooth surface, in metres, between which a pore
  // fades out of the key light. The shadow map holds the smooth mesh, and
  // its bias would leave much of a pore 1 to 2 mm deep lit.
  const RELIEF_SHADOW_START_METERS = 0.0005;
  const RELIEF_SHADOW_END_METERS = 0.002;
  // How deep a pore is guessed to be, as a multiple of a pixel's distance
  // from its nearest wall, unitless, where no pixel marches: about the depth
  // of a round pore cut through its middle, seen between its centre and its
  // rim. To tune by eye, against the look of a march.
  const PORE_DEPTH_PER_DISTANCE = 2.0;
  // How far a point is moved towards the key light before its depth is
  // compared with the shadow map's, in metres, so that no surface shadows
  // itself: always, and, as well, times one minus the cosine to the light,
  // since a texel covers more of a surface the light grazes.
  const SHADOW_BIAS_METERS = 0.0015;
  const SHADOW_SLOPE_BIAS_METERS = 0.004;
  // How far apart the reads that soften a shadow's edge lie, in texels.
  const SHADOW_FILTER_TEXELS = 1.5;
  // The albedo, linear, of every face while frame.flatShading is on: a mid
  // grey, so the lighting and the shadow still show.
  const FLAT_ALBEDO = vec3f(0.5);

  // The key light's shadow map and its sampler, bound only for the pass that
  // draws the colour.
  @group(1) @binding(0) var shadowMap: texture_depth_2d;
  @group(1) @binding(1) var shadowSampler: sampler_comparison;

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
    // Invariant, so that the colour's depth equals the depth drawn before it.
    @builtin(position) @invariant position: vec4f,
    // As EmptyVertexOutput has it, so it changes evenly across the screen.
    @location(0) @interpolate(linear) ndc: vec2f,
    @location(1) @interpolate(perspective, centroid) normal: vec3f,
    @location(2) @interpolate(perspective, centroid) point: vec3f,
  }

  // A vertex as the key light sees it, with its point where a cut's
  // fragment shader looks for it.
  struct ShadowVertexOutput {
    @builtin(position) position: vec4f,
    @location(2) @interpolate(perspective, centroid) point: vec3f,
  }

  // What a pixel of the mesh shows, found in the detailed field: how far its
  // point lies below the smooth surface, in metres, 0 but for a relief pixel
  // or one over a pore whose depth is guessed; whether it is a relief pixel,
  // moved off the mesh to the surface beneath by a march; its material; its
  // unit normal; and its point.
  struct Surface {
    depthMeters: f32,
    isRelief: bool,
    materialId: f32,
    normal: vec3f,
    point: vec3f,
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

  @vertex
  fn shadowVertexMain(@location(0) position: vec4f) -> ShadowVertexOutput {
    return shadowVertexOf(position.xyz);
  }

  fn shadowVertexOf(point: vec3f) -> ShadowVertexOutput {
    return ShadowVertexOutput(frame.keyShadowMatrix * vec4f(point, 1.0), point);
  }

  // Cuts nothing: the plate is never eaten.
  @fragment
  fn plateCutMain() {}

  @fragment
  fn sheetCutMain(
    @location(2) @interpolate(perspective, centroid) point: vec3f
  ) {
    // The plate is left out, or the sheet would draw a line where it meets
    // the plate beyond the cake.
    let outside = stackFieldOf(point, HIDE_DECORATIONS, true).x;
    if (outside > CUT_EDGE_EPSILON_METERS) { discard; }
  }

  @fragment
  fn stackCutMain(
    @location(2) @interpolate(perspective, centroid) point: vec3f
  ) {
    if (cutDistanceOf(point) < 0.0) { discard; }
  }

  // The colour is drawn by shaders that discard nothing, a part at a time,
  // each shading its part's own materials alone. Metal's compiler aborted on
  // one that both discarded and read the field for pores; and in one that
  // shaded both parts, a worn metal plate's pixels spoilt the colour of the
  // cake's pixels beside them (macOS 26, 26 December 2026).
  @fragment
  fn plateFragmentMain(input: FaceVertexOutput) -> @location(0) vec4f {
    return faceColorOf(input, true, HIDE_DECORATIONS);
  }

  @fragment
  fn stackFragmentMain(input: FaceVertexOutput) -> @location(0) vec4f {
    return faceColorOf(input, false, HIDE_DECORATIONS);
  }

  // The stack's faces while the topping is a glaze shell: the march from the
  // mesh would find the topping round it, were it not hidden.
  @fragment
  fn beneathFragmentMain(input: FaceVertexOutput) -> @location(0) vec4f {
    return faceColorOf(input, false, HIDE_TOPPING_AND_DECORATIONS);
  }

  // The colour of a pixel of a face of the plate, or of the stack, with what
  // hidden names left out of the stack's field. With frame.flatShading on it
  // reads no field: the pixel keeps the mesh's point and normal, and is
  // shaded as the topping's material, whose every property is a uniform, in
  // FLAT_ALBEDO.
  fn faceColorOf(
    input: FaceVertexOutput,
    isPlate: bool,
    hidden: i32
  ) -> vec4f {
    let viewer = frame.cameraWorldMatrix[3].xyz; // the camera's place
    let direction = normalize(input.point - viewer);
    let isFlat = frame.flatShading == 1;
    var surface = Surface(
      0.0,
      false,
      MATERIAL_TOPPING,
      normalize(input.normal),
      input.point
    );
    if (!isFlat) {
      surface =
        surfaceOf(direction, hidden, isPlate, surface.normal, input.point);
    }
    var occlusion = 1.0; // as it is all over the smooth surface
    if (surface.isRelief) {
      occlusion = cavityOcclusionAt(
        surface.materialId,
        surface.normal,
        surface.point
      );
    } else if (surface.depthMeters > 0.0) {
      occlusion = guessedOcclusionOf(surface.depthMeters);
    }
    let poreShare = 1.0 - smoothstep(
      RELIEF_SHADOW_START_METERS,
      RELIEF_SHADOW_END_METERS,
      surface.depthMeters
    );
    // As shadeAt() finds the albedo, and a worn metal plate's wear.
    var albedo = FLAT_ALBEDO;
    var plateWear = vec3f(0.0);
    if (!isFlat) {
      if (
        abs(surface.materialId - MATERIAL_PLATE) < 0.5 &&
        isPlateTexture(PLATE_TEXTURE_WORN_METAL)
      ) {
        plateWear = plateWearAt(surface.point);
      }
      albedo = cakeAlbedoOf(surface.materialId, plateWear, surface.point);
    }
    let outgoingLight = totalOf(
      shadeAlbedoAt(
        surface.materialId,
        surface.normal,
        surface.point,
        -direction,
        keyShareAt(surface.normal, surface.point) * poreShare,
        occlusion,
        albedo,
        plateWear
      )
    );
    return outputColorOf(outgoingLight, input.ndc, input.position.xy);
  }

  // The surface a pixel of the smooth mesh shows. Where the pixel floats
  // over a pore, or over anything else the mesh rounds off, it is moved
  // along its ray to the surface beneath, a few steps, as march() steps.
  // There, or where the mesh is full of pores, it takes the detailed field's
  // normal, by normalAt()'s tetrahedron, in place of the mesh's.
  //
  // One loop makes every read of the field, by one call: the march's, whose
  // first says whether to march at all, and whose last gives a march that
  // ran out the material nearest to where it stopped; then the normal's
  // four; then the depth's. A GPU's compiler pastes the whole field in at
  // each call written, so one call keeps the shader small.
  //
  // A lower detail makes fewer. With frame.fieldNormals off the normal's four
  // are left out and the mesh's normal stays; with frame.relief off no pixel
  // marches. With both off each pixel makes one read, for its material, and
  // that read's distance, to a pore's nearest wall, gives a guess of the
  // pore's depth, to which the pixel is moved.
  fn surfaceOf(
    direction: vec3f,
    hidden: i32,
    isPlate: bool,
    meshNormal: vec3f,
    start: vec3f
  ) -> Surface {
    var surface = Surface(0.0, false, 0.0, meshNormal, start);
    var alongMeters = 0.0;
    var gradient = vec3f(0.0);
    var stepFactor = 1.0;
    // Which read it is on: -1 for the march's, 0 to 3 for the normal's
    // corners, and 4 for the depth's.
    var stage = -1;
    let hasFieldNormals = frame.fieldNormals == 1;
    for (var i = 0; i < SURFACE_MAX_READS; i++) {
      let corner = 2.0 * vec3f(
        f32(((stage + 3) >> 1) & 1),
        f32((stage >> 1) & 1),
        f32(stage & 1)
      ) - 1.0;
      let isCorner = stage >= 0 && stage < 4;
      let offset = select(0.0, NORMAL_EPSILON_METERS, isCorner) * corner;
      let field =
        partFieldOf(hidden, isPlate, stage == 4, surface.point + offset);

      if (stage < 0) {
        surface.materialId = field.y;
        if (i == 0) {
          let isPitted = isPittedAt(field.y);
          surface.isRelief = frame.relief == 1 && field.x >=
            select(RELIEF_START_METERS, SURFACE_EPSILON_METERS, isPitted);
          if (
            frame.relief == 0 && isPitted && field.x >= SURFACE_EPSILON_METERS
          ) {
            // Counted from the threshold, so that a pore's rim fades in.
            surface.depthMeters = min(
              PORE_DEPTH_PER_DISTANCE * (field.x - SURFACE_EPSILON_METERS),
              RELIEF_MAX_METERS
            );
            surface.point -= meshNormal * surface.depthMeters;
          }
          if (!surface.isRelief && !(isPitted && hasFieldNormals)) { break; }
          stepFactor = marchStepFactor();
        }
        if (
          !surface.isRelief ||
          field.x < SURFACE_EPSILON_METERS ||
          alongMeters >= RELIEF_MAX_METERS ||
          i == RELIEF_MAX_STEPS
        ) {
          stage = select(4, 0, hasFieldNormals);
        } else {
          alongMeters =
            min(alongMeters + stepFactor * field.x, RELIEF_MAX_METERS);
          surface.point = start + direction * alongMeters;
        }
      } else if (isCorner) {
        gradient += corner * field.x;
        stage++;
        if (stage == 4) {
          surface.normal = normalize(gradient);
          if (!surface.isRelief) { break; }
        }
      } else {
        surface.depthMeters = -field.x;
        break;
      }
    }
    return surface;
  }

  // The occlusion of a pore's floor, 0 fully occluded to 1 open, from its
  // depth below the smooth surface, in metres: what occlusionAt() gives a
  // floor whose reads along its normal all lie beyond the pore, each short
  // of its own distance by that depth, their weights summed. It reads no
  // field.
  fn guessedOcclusionOf(depthMeters: f32) -> f32 {
    let weights = 1.0 - pow(0.5, f32(AO_SAMPLES));
    let shortfall = weights * depthMeters / AO_STEP_METERS;
    return mix(
      1.0,
      clamp(1.0 - AO_STRENGTH * shortfall, 0.0, 1.0),
      smoothstep(0.0, AO_DEPTH_FADE_METERS, depthMeters)
    );
  }

  // The field of one part of the cake, the plate or all that stands on it
  // but what hidden names, at p, as cakeFieldOf() gives the whole's: the
  // detailed field, or the smooth one.
  fn partFieldOf(
    hidden: i32,
    isPlate: bool,
    isSmooth: bool,
    p: vec3f
  ) -> vec2f {
    if (isPlate) { return plateField(p, vec2f(length(p.xz), p.y), isSmooth); }
    return stackFieldOf(p, hidden, isSmooth);
  }

  // The share of the key light that reaches a point, for shadeAt(), from 0.0
  // in full shadow to 1.0 in none, by the shadow map: the mean of a square
  // block of comparisons, frame.shadowTapsPerSide along each side, 3 unless
  // a cost is left out for measuring, each itself blended between four
  // texels, so a shadow's edge is soft. With none it reads nothing, and
  // gives 1.0. It takes the unit normal the point is shaded
  // with. A face turned from the light reads nothing: shadeAt() gives it
  // none. Anything that casts into the map can call it.
  fn keyShareAt(normal: vec3f, point: vec3f) -> f32 {
    let directionToLight = frame.directionalLightDirections[0].xyz;
    let cosine = dot(normal, directionToLight);
    let side = frame.shadowTapsPerSide;
    if (cosine <= 0.0 || side == 0) { return 1.0; }
    let bias = SHADOW_BIAS_METERS + SHADOW_SLOPE_BIAS_METERS * (1.0 - cosine);
    let clip =
      frame.keyShadowMatrix * vec4f(point + directionToLight * bias, 1.0);
    // A texture's v runs down, where clip space's y runs up.
    let uv = vec2f(0.5 + 0.5 * clip.x, 0.5 - 0.5 * clip.y);
    let spacing = SHADOW_FILTER_TEXELS / vec2f(textureDimensions(shadowMap));
    // The block is centred on the point: its first read lies half its
    // width back along each axis.
    let first = -0.5 * f32(side - 1);
    var sum = 0.0;
    for (var y = 0; y < side; y++) {
      for (var x = 0; x < side; x++) {
        sum += textureSampleCompareLevel(
          shadowMap,
          shadowSampler,
          uv + (first + vec2f(f32(x), f32(y))) * spacing,
          clip.z
        );
      }
    }
    return sum / f32(side * side);
  }

  // Whether a material's surface is full of pores: a layer whose holes show,
  // or a plate of stone or earthenware with holes.
  fn isPittedAt(materialId: f32) -> bool {
    let isPlate = abs(materialId - MATERIAL_PLATE) < 0.5;
    return hasOpenHoles(materialId) ||
      (isPlate && isPlateStoneLike() && cake.plateCrumb.x > 0.0);
  }
`;
