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
import { faceBoundWgsl } from "./mesher.js";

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
 *   traced. They read the field once a pixel, for its material, and guess a
 *   pore's depth and occlusion from that read. The key light's shadow is
 *   read from the shadow map, at group 1.
 * - `bakedFragmentMain` draws the colour of a face that is baked, from its
 *   textures, at group 2. `plateBakeMain`, `stackBakeMain` and
 *   `beneathBakeMain`, with `bakeVertexMain`, fill those, a texel at a time,
 *   from the face's vertices, at a group 1 of their own. There a texel over
 *   a pore is shaded at the pore's floor, with the field's normal and the
 *   crumb's occlusion; one of a surface with no pores keeps the mesh's point
 *   and normal. face-textures.js runs them.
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
${faceBoundWgsl}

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
  // How far from the Y axis a point must lie to have an angle about it, in
  // metres.
  const AXIS_EPSILON_METERS = 0.000001;
  // The albedo, linear, of every face while frame.flatShading is on: a mid
  // grey, so the lighting and the shadow still show.
  const FLAT_ALBEDO = vec3f(0.5);

  // The key light's shadow map and its sampler, bound only for the pass that
  // draws the colour.
  @group(1) @binding(0) var shadowMap: texture_depth_2d;
  @group(1) @binding(1) var shadowSampler: sampler_comparison;

  // A baked face's uniforms and its textures, each as BakeOutput says, bound
  // for its own draw alone.
  @group(2) @binding(0) var<uniform> face: FaceUniforms;
  @group(2) @binding(1) var faceColor: texture_2d<f32>;
  @group(2) @binding(2) var faceNormal: texture_2d<f32>;
  @group(2) @binding(3) var faceFinish: texture_2d<f32>;
  @group(2) @binding(4) var faceSampler: sampler;

  // The face whose textures a bake fills, and its vertices, as the mesher
  // wrote them, bound in the shadow map's place, which a bake does not read.
  struct BakeVertex {
    position: vec4f,
    normal: vec4f,
  }

  @group(1) @binding(0) var<uniform> bakeFace: FaceUniforms;
  @group(1) @binding(1) var<storage, read> bakeVertices: array<BakeVertex>;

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

  // Draws a face of either part from its textures, and reads no field: for a
  // face that is baked, while the cake stands still.
  @fragment
  fn bakedFragmentMain(input: FaceVertexOutput) -> @location(0) vec4f {
    let place =
      texturePlaceOf(input.point, dpdx(input.point), dpdy(input.point));
    let color = textureSampleGrad(
      faceColor, faceSampler, place.uv, place.uvPerX, place.uvPerY
    );
    let normal = textureSampleGrad(
      faceNormal, faceSampler, place.uv, place.uvPerX, place.uvPerY
    );
    let finish = textureSampleGrad(
      faceFinish, faceSampler, place.uv, place.uvPerX, place.uvPerY
    );
    // Material ids do not mix, so the nearest texel's is taken, unblended. A
    // place across wraps by hand, as the sampler wraps it: a sheet's never
    // passes either end by more than rounding.
    let size = vec2i(textureDimensions(faceNormal));
    let texel = vec2i(floor(place.uv * vec2f(size)));
    let materialId = textureLoad(
      faceNormal,
      vec2i(
        ((texel.x % size.x) + size.x) % size.x,
        clamp(texel.y, 0, size.y - 1)
      ),
      0
    ).w;
    return materialColorOf(
      input,
      FaceMaterial(
        color.rgb,
        normalize(input.normal),
        materialId,
        color.a,
        input.point,
        finish.y,
        finish.x,
        normalize(normal.xyz)
      )
    );
  }

  // The three textures of a face, as one texel of each: what faceMaterialOf()
  // gives, less the point and the mesh's normal, which the pixel has. The
  // colour is linear here, and its target encodes it.
  struct BakeOutput {
    @location(0) colorAndOcclusion: vec4f,
    @location(1) normalAndMaterialId: vec4f,
    @location(2) roughnessAndPoreShare: vec2f,
  }

  // A texel's place across and down its face's textures, 0.0 to 1.0.
  struct BakeVertexOutput {
    @builtin(position) position: vec4f,
    @location(0) uv: vec2f,
  }

  // One triangle that covers the textures, whose v runs down.
  @vertex
  fn bakeVertexMain(@builtin(vertex_index) index: u32) -> BakeVertexOutput {
    let uv =
      vec2f(select(0.0, 2.0, index == 1u), select(0.0, 2.0, index == 2u));
    return BakeVertexOutput(
      vec4f(2.0 * uv.x - 1.0, 1.0 - 2.0 * uv.y, 0.0, 1.0),
      uv
    );
  }

  // The bakes keep the parts apart, as the colour's shaders above do.
  @fragment
  fn plateBakeMain(input: BakeVertexOutput) -> BakeOutput {
    return bakeOutputOf(HIDE_DECORATIONS, true, input.uv);
  }

  // The stack's traced faces and the sheets.
  @fragment
  fn stackBakeMain(input: BakeVertexOutput) -> BakeOutput {
    return bakeOutputOf(HIDE_DECORATIONS, false, input.uv);
  }

  // The stack's traced faces while the topping is a glaze shell.
  @fragment
  fn beneathBakeMain(input: BakeVertexOutput) -> BakeOutput {
    return bakeOutputOf(HIDE_TOPPING_AND_DECORATIONS, false, input.uv);
  }

  // Shades a texel as a live pixel is shaded, but in full, as a still cake
  // pays for it once, and with its march into a pore going along the mesh's
  // normal, not the line of sight: a texture is seen from every side.
  fn bakeOutputOf(hidden: i32, isPlate: bool, uv: vec2f) -> BakeOutput {
    let start = bakeStartOf(uv);
    let normal = normalize(start[1].xyz);
    let material = faceMaterialOf(
      -normal,
      true,
      hidden,
      isPlate,
      normal,
      true,
      start[0].xyz
    );
    return BakeOutput(
      vec4f(material.albedo, material.occlusion),
      vec4f(material.shadingNormal, material.materialId),
      vec2f(material.roughness, material.poreShare)
    );
  }

  // The mesh's point, then its normal, at a place on a face's textures:
  // between the four vertices of the cell it falls in, or the valid ones
  // among them. Where none is, no triangle is drawn, but a filter or a mipmap
  // would spread the hole over the face's edge, so it takes the nearest row
  // of its columns that has a valid one.
  fn bakeStartOf(uv: vec2f) -> mat2x4f {
    let place = uv * vec2f(f32(bakeFace.columns), f32(bakeFace.rows));
    let column = min(i32(place.x), bakeFace.columns - 1);
    let row = min(i32(place.y), bakeFace.rows - 1);
    let across = place.x - f32(column);
    let down = place.y - f32(row);
    var sum = bakeRowOf(across, column, row) * (1.0 - down) +
      bakeRowOf(across, column, row + 1) * down;
    for (var offset = 1; offset <= bakeFace.rows; offset++) {
      if (sum[0].w > 0.0) { break; }
      sum = bakeRowOf(across, column, row - offset);
      if (sum[0].w > 0.0) { break; }
      sum = bakeRowOf(across, column, row + 1 + offset);
    }
    // A face with no valid vertex in these columns draws nothing there.
    if (sum[0].w <= 0.0) {
      return mat2x4f(vec4f(0.0), vec4f(0.0, 1.0, 0.0, 0.0));
    }
    return sum * (1.0 / sum[0].w);
  }

  // Two neighbours in a row of a face's vertices, weighted by how near the
  // place across is to each: their points summed, with the valid ones'
  // weights, then their normals. A row the face lacks sums to 0.0.
  fn bakeRowOf(across: f32, column: i32, row: i32) -> mat2x4f {
    if (row < 0 || row > bakeFace.rows) {
      return mat2x4f(vec4f(0.0), vec4f(0.0));
    }
    // As the mesher's vertexIndexOf(): a traced face's last column is its
    // first again.
    let isPlaced = bakeFace.made == MADE_SHEET;
    let stride = bakeFace.columns + select(0, 1, isPlaced);
    let next = select((column + 1) % bakeFace.columns, column + 1, isPlaced);
    let near = bakeVertices[row * stride + column];
    let far = bakeVertices[row * stride + next];
    let nearWeight = select(0.0, 1.0 - across, near.position.w > 0.5);
    let farWeight = select(0.0, across, far.position.w > 0.5);
    return mat2x4f(near.position, near.normal) * nearWeight +
      mat2x4f(far.position, far.normal) * farWeight;
  }

  // Where a pixel finds its texel: its place across and down its face's
  // textures, and how far that moves from a pixel to the next, right and
  // down, which picks the mipmap.
  struct TexturePlace {
    uv: vec2f,
    uvPerX: vec2f,
    uvPerY: vec2f,
  }

  // The place of a point of the face on its textures, by its grid's own
  // parameters, as the mesher's rayOf() and placeMain() lay them. The point
  // moves by perX and perY from a pixel to the next, in metres. The place
  // moves by that times its own gradient, not by dpdx() of itself, which
  // would leap where the angle wraps, and draw a line of the least mipmap
  // down the cake.
  fn texturePlaceOf(point: vec3f, perX: vec3f, perY: vec3f) -> TexturePlace {
    let bound = partBound();
    let isInward = face.made == MADE_RAYS_INWARD;
    // Heights run up the bound, but for the stack's rays, from the plate's top.
    let bottom = select(bound.x, 0.0, isInward && face.isPlate == 0);
    let heightScale = 1.0 / (bound.z - bottom);
    let height = (point.y - bottom) * heightScale;
    if (face.made == MADE_SHEET) {
      // The distance along the sheet's plane, which leaves out the tear that
      // moved the point off it.
      let angle = 0.5 * face.wedgeSide * cake.eatenAngleRadians;
      let outward = vec2f(cos(angle), sin(angle)) / bound.y;
      return TexturePlace(
        vec2f(dot(point.xz, outward), height),
        vec2f(dot(perX.xz, outward), perX.y * heightScale),
        vec2f(dot(perY.xz, outward), perY.y * heightScale)
      );
    }
    // On the axis the angle is undefined, and its gradient infinite.
    let xz = select(
      vec2f(AXIS_EPSILON_METERS, 0.0),
      point.xz,
      length(point.xz) > AXIS_EPSILON_METERS
    );
    let radius = length(xz);
    let turn = vec2f(-xz.y, xz.x) / (2.0 * PI * radius * radius);
    let turns = atan2(xz.y, xz.x) / (2.0 * PI);
    if (isInward) {
      return TexturePlace(
        vec2f(turns, height),
        vec2f(dot(perX.xz, turn), perX.y * heightScale),
        vec2f(dot(perY.xz, turn), perY.y * heightScale)
      );
    }
    let outward = xz / (radius * bound.y);
    return TexturePlace(
      vec2f(turns, radius / bound.y),
      vec2f(dot(perX.xz, turn), dot(perX.xz, outward)),
      vec2f(dot(perY.xz, turn), dot(perY.xz, outward))
    );
  }

  // What a point of a face is shaded with, but for the light and the viewer:
  // its albedo, linear; the mesh's or the field's unit normal, as
  // shadeMaterialAt() takes a geometric one; its material; its cavity's
  // occlusion; where it lies; the share of the key light a pore keeps at its
  // depth, which the shadow map is too coarse to say; its roughness; and its
  // unit normal with a plate's bumps.
  struct FaceMaterial {
    albedo: vec3f,
    geometricNormal: vec3f,
    materialId: f32,
    occlusion: f32,
    point: vec3f,
    poreShare: f32,
    roughness: f32,
    shadingNormal: vec3f,
  }

  // The colour of a live pixel of a face of the plate, or of the stack, with
  // what hidden names left out of the stack's field, in one read of it: a
  // live face is one that is changing, for about three seconds, where a frame
  // must be cheap at every level of detail and its pores are hard to see.
  // With frame.flatShading on it reads none: the pixel keeps the mesh's point
  // and normal, and is shaded as the topping's material, whose every property
  // is a uniform, in FLAT_ALBEDO.
  fn faceColorOf(
    input: FaceVertexOutput,
    isPlate: bool,
    hidden: i32
  ) -> vec4f {
    let viewer = frame.cameraWorldMatrix[3].xyz; // the camera's place
    let normal = normalize(input.normal);
    var material = FaceMaterial(
      FLAT_ALBEDO,
      normal,
      MATERIAL_TOPPING,
      1.0,
      input.point,
      1.0,
      cake.toppingRoughness,
      normal
    );
    if (frame.flatShading != 1) {
      material = faceMaterialOf(
        normalize(input.point - viewer),
        false,
        hidden,
        isPlate,
        normal,
        false,
        input.point
      );
    }
    return materialColorOf(input, material);
  }

  // The colour of a pixel of a face, given its material.
  fn materialColorOf(input: FaceVertexOutput, material: FaceMaterial) -> vec4f {
    let viewer = frame.cameraWorldMatrix[3].xyz; // the camera's place
    let outgoingLight = totalOf(
      shadeMaterialAt(
        material.materialId,
        material.geometricNormal,
        material.shadingNormal,
        material.point,
        normalize(viewer - input.point),
        keyShareAt(material.geometricNormal, material.point) *
          material.poreShare,
        material.occlusion,
        material.albedo,
        material.roughness
      )
    );
    return outputColorOf(outgoingLight, input.ndc, input.position.xy);
  }

  // The material the detailed field gives a point of the smooth mesh, seen
  // along the direction, with surfaceOf()'s fieldNormals and relief.
  fn faceMaterialOf(
    direction: vec3f,
    fieldNormals: bool,
    hidden: i32,
    isPlate: bool,
    meshNormal: vec3f,
    relief: bool,
    start: vec3f
  ) -> FaceMaterial {
    let surface = surfaceOf(
      direction,
      fieldNormals,
      hidden,
      isPlate,
      meshNormal,
      relief,
      start
    );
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
    // As shadeAt() finds a worn metal plate's wear.
    var plateWear = vec3f(0.0);
    var shadingNormal = surface.normal;
    if (abs(surface.materialId - MATERIAL_PLATE) < 0.5) {
      if (isPlateTexture(PLATE_TEXTURE_WORN_METAL)) {
        plateWear = plateWearAt(surface.point);
      }
      shadingNormal =
        plateBumpNormal(surface.normal, surface.point, plateWear);
    }
    return FaceMaterial(
      cakeAlbedoOf(surface.materialId, plateWear, surface.point),
      surface.normal,
      surface.materialId,
      occlusion,
      surface.point,
      poreShare,
      cakeRoughnessOf(surface.materialId, plateWear, surface.point),
      shadingNormal
    );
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
  // A bake makes them all, and a live pixel only the first. With fieldNormals
  // off the normal's four are left out and the mesh's normal stays; with
  // relief off no pixel marches. With both off each pixel makes one read, for
  // its material, and that read's distance, to a pore's nearest wall, gives a
  // guess of the pore's depth, to which the pixel is moved.
  fn surfaceOf(
    direction: vec3f,
    fieldNormals: bool,
    hidden: i32,
    isPlate: bool,
    meshNormal: vec3f,
    relief: bool,
    start: vec3f
  ) -> Surface {
    var surface = Surface(0.0, false, 0.0, meshNormal, start);
    var alongMeters = 0.0;
    var gradient = vec3f(0.0);
    var stepFactor = 1.0;
    // Which read it is on: -1 for the march's, 0 to 3 for the normal's
    // corners, and 4 for the depth's.
    var stage = -1;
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
          surface.isRelief = relief && field.x >=
            select(RELIEF_START_METERS, SURFACE_EPSILON_METERS, isPitted);
          if (!relief && isPitted && field.x >= SURFACE_EPSILON_METERS) {
            // Counted from the threshold, so that a pore's rim fades in.
            surface.depthMeters = min(
              PORE_DEPTH_PER_DISTANCE * (field.x - SURFACE_EPSILON_METERS),
              RELIEF_MAX_METERS
            );
            surface.point -= meshNormal * surface.depthMeters;
          }
          if (!surface.isRelief && !(isPitted && fieldNormals)) { break; }
          stepFactor = marchStepFactor();
        }
        if (
          !surface.isRelief ||
          field.x < SURFACE_EPSILON_METERS ||
          alongMeters >= RELIEF_MAX_METERS ||
          i == RELIEF_MAX_STEPS
        ) {
          stage = select(4, 0, fieldNormals);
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
