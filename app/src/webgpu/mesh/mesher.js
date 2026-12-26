/**
 * @fileoverview
 * The mesher: compute shaders that turn the cake's field into triangles, a
 * face at a time, by casting a grid of rays at one part of the cake and
 * keeping where they land. The cost is a mesh's, paid only when the cake's
 * shape changes, not a march's, paid for every pixel of every frame. The
 * decorations are left out of every face: instances.js draws them. A
 * translucent topping is left out of the stack's faces too, and traced as
 * faces of its own, the glaze shell, which glaze.js draws. The pipelines are
 * made once a device, and the GLB export's meshes are traced with them too.
 */

import {
  BOUND_MARGIN_METERS,
  SKIRT_BULGE_PER_THICKNESS,
} from "../../cake/resolve.js";
import { toGlslFloat } from "../../sdf/decorations.js";
import { createShaderModule } from "../device.js";
import { traceWgsl } from "../march/trace.js";
import { cakeWgsl } from "../sdf/cake.js";
import { crumbWgsl } from "../sdf/crumb.js";
import { decorationsWgsl } from "../sdf/decorations.js";
import { layersWgsl } from "../sdf/layers.js";
import { plateWgsl } from "../sdf/plate.js";
import { primitivesWgsl } from "../sdf/primitives.js";
import { toppingWgsl } from "../sdf/topping.js";
import {
  componentTypesOf,
  CUT_UNIFORMS,
  haveComponentsChanged,
  layoutOf,
  NON_SHAPE_UNIFORMS,
  packUniforms,
  structWgslOf,
  uniformsWgsl,
} from "../uniforms.js";
import { gridOf } from "./detail.js";
import {
  FACES,
  GLAZE_MIN_TRANSLUCENCY,
  indexBytesOf,
  isGlazed,
  isSheet,
  triangleCountOf,
  vertexBytesOf,
  vertexColumnsOf,
} from "./faces.js";

// How a face's vertices are placed, `made` in FACES, as the shader has it.
const MADE_IDS = {
  "rays down": 0,
  "rays inward": 1,
  "rays up": 2,
  sheet: 3,
};
// The most a uniform may differ from its value as last meshed, in its own
// unit, with no meshing: the springs that ease the sliders never come quite
// to rest.
const REMESH_TOLERANCE = 0.00001;
const WORKGROUP_SIZE = 8; // invocations along each side of a workgroup

// What the shader reads of the face it meshes, in the form of
// CAKE_UNIFORM_TABLE.
const FACE_UNIFORM_TABLE = [
  ["columns", "i32"],
  ["isGlaze", "i32"],
  ["isPlate", "i32"],
  ["made", "i32"],
  ["rows", "i32"],
  ["wedgeSide", "f32"],
];

/** #### The WGSL of a face's uniforms, and the bound its grid spans
 * - The mesher lays a face's grid over partBound(), and the mesh view's
 *   shader finds a pixel's place on it again, to read the face's textures, so
 *   the two share it.
 * - Needs uniformsWgsl and the modules of src/webgpu/sdf/ beside it, and a
 *   uniform variable `face`, a `FaceUniforms`, which each shader declares at a
 *   group of its own.
 */
export const faceBoundWgsl = /* wgsl */ `
${structWgslOf("FaceUniforms", FACE_UNIFORM_TABLE)}

  const MADE_RAYS_DOWN = ${MADE_IDS["rays down"]};
  const MADE_RAYS_INWARD = ${MADE_IDS["rays inward"]};
  const MADE_SHEET = ${MADE_IDS.sheet};

  // The margin of the stack's bound, in metres, and the coat's bulge, as a
  // fraction of the topping's thickness, unitless, from
  // src/cake/resolve.js, which stackTopMeters() reads.
  const BOUND_MARGIN_METERS = ${toGlslFloat(BOUND_MARGIN_METERS)};
  const SKIRT_BULGE_PER_THICKNESS = ${toGlslFloat(SKIRT_BULGE_PER_THICKNESS)};

  // The top of the stack without its decorations, in metres: what
  // writeCakeBounds() in src/cake/resolve.js gives a cake with none. The
  // uniform stackBoundTopMeters rises with each decoration that drops, which
  // must mesh nothing. As there, a length below 0, which a spring can pass
  // through, counts as 0.
  fn stackTopMeters() -> f32 {
    var irregularity = 0.0;
    var layerTop = cake.toppingBaseMeters;
    var usedSlotShare = 0.0;
    for (var slot = 0; slot < LAYER_SLOTS; slot++) {
      if (slot >= cake.layerCount) { break; }
      let shape = cake.layerShapes[slot];
      if (shape.y <= 0.0) { continue; }
      irregularity = max(irregularity, cake.layerCrumbs[slot].w);
      layerTop = max(layerTop, shape.x + shape.y);
      usedSlotShare += min(shape.y / LAYER_BLEND_FADE_METERS, 1.0);
    }
    return layerTop + irregularity +
      max(cake.wonky, 0.0) * (WONKY_RISE_METERS + WONKY_LUMP_METERS) *
        usedSlotShare +
      (1.0 + SKIRT_BULGE_PER_THICKNESS) *
        max(cake.toppingThicknessMeters, 0.0) +
      max(cake.toppingPileMeters, 0.0) + BOUND_MARGIN_METERS;
  }

  // The bounding cylinder of the face's part: its bottom, its radius and
  // its top, in metres, the stack's without its decorations.
  fn partBound() -> vec3f {
    if (face.isPlate == 1) {
      return vec3f(
        cake.plateBoundBottomMeters,
        cake.plateBoundRadiusMeters,
        cake.plateBoundTopMeters
      );
    }
    return vec3f(
      cake.stackBoundBottomMeters,
      cake.stackBoundRadiusMeters,
      stackTopMeters()
    );
  }
`;

/** #### The mesher's WGSL, with its four compute entry points
 * - `traceMain` casts a face's rays and writes its vertices, and `glazeMain`
 *   those of a face of the glaze shell, each with the topping's thickness
 *   there; `indexMain` joins them into triangles, a cell at a time;
 *   `placeMain` places a sheet on its plane of the eaten wedge.
 * - The first three read a copy of the cake's uniforms with nothing eaten,
 *   and the last the live ones, both as `cake`.
 */
const mesherWgsl = /* wgsl */ `
${uniformsWgsl}
${primitivesWgsl}
${crumbWgsl}
${plateWgsl}
${layersWgsl}
${toppingWgsl}
${decorationsWgsl}
${cakeWgsl}
${traceWgsl}
${faceBoundWgsl}

  // A vertex, in the field's space: its position, in metres, then 1.0, or
  // 0.0 where its ray missed; and its unit normal, then a spare number,
  // 1.0, or, on the glaze shell, the topping's thickness there, in metres,
  // and 0.0 where the shell is not the topping's surface.
  struct Vertex {
    position: vec4f,
    normal: vec4f,
  }

  @group(1) @binding(0) var<uniform> face: FaceUniforms;
  @group(1) @binding(1) var<storage, read_write> vertices: array<Vertex>;
  @group(1) @binding(2) var<storage, read_write> indices: array<u32>;

  // The most two corners of a cell of the stack's side, and of its top, may
  // lie apart along their rays, in metres: farther is a cliff, which the
  // other of the two faces meshes face-on. Custard pie's flared foot steps
  // 12.4 mm between the side's rows, and must be bridged. The honey cake's
  // upper bread stands 10 to 15 mm above the lower one's edge, and must
  // not be, or the top hangs a curtain over the honey between them.
  const MESHER_CLIFF_METERS = 0.015;
  const MESHER_TOP_CLIFF_METERS = 0.01;
  // The same for a cell of the glaze shell's top that the shell's side
  // meshes too: a steeper one hangs from the rim to a drip's shoulder, just
  // in front of the side, and draws a dark tick over it.
  const MESHER_GLAZE_TOP_CLIFF_METERS = 0.002;
  // How far outside the part's bound a ray starts, in metres.
  const MESHER_MARGIN_METERS = 0.005;
  const MESHER_MAX_STEPS = 64;
  // How near a grazing ray must pass its face to be moved onto it, in
  // metres; the steps that move it; and how near it must then lie.
  const MESHER_SNAP_METERS = 0.001;
  const MESHER_SNAP_STEPS = 3;
  const MESHER_SNAP_EPSILON_METERS = 0.0005;
  // How near the surface a ray must come to have landed, in metres, and so
  // how high the mesh may float: at 0.2 mm the cake's top hid much of the
  // flakes and sesame seeds, which stand about 0.5 mm above it.
  const MESHER_SURFACE_EPSILON_METERS = 0.00005;
  // The translucency above which the topping is glazed, unitless, from
  // faces.js, and the most steps of the march that measures its thickness.
  const GLAZE_MIN_TRANSLUCENCY = ${toGlslFloat(GLAZE_MIN_TRANSLUCENCY)};
  const GLAZE_THICKNESS_STEPS = 8;
  // The corners of a cell's two triangles, as cornersOf() numbers them.
  const CELL_INDICES = array<i32, 6>(0, 1, 2, 2, 1, 3);
  const VERTEX_SPARE = 1.0;

  // A ray cast at a part, from outside its bound: its unit direction, how
  // far it goes, in metres, and where it starts.
  struct Ray {
    direction: vec3f,
    lengthMeters: f32,
    origin: vec3f,
  }

  // The ray of a traced face's vertex. Its columns are angles about the Y
  // axis from +X towards +Z, and its rows are radii from the axis to the
  // bound, or, for a ray inward, heights up it. The stack's heights start
  // at the plate's top, y = 0: lower rays would pass beneath the cake, and
  // leave a ring gap round its foot.
  fn rayOf(column: i32, row: i32) -> Ray {
    let angle = 2.0 * PI * f32(column) / f32(face.columns);
    let outward = vec3f(cos(angle), 0.0, sin(angle));
    let share = f32(row) / f32(face.rows);
    let bound = partBound();
    if (face.made == MADE_RAYS_INWARD) {
      let bottom = select(0.0, bound.x, face.isPlate == 1);
      let start = bound.y + MESHER_MARGIN_METERS;
      let height = mix(bottom, bound.z, share);
      return Ray(-outward, start, outward * start + vec3f(0.0, height, 0.0));
    }
    let isDown = face.made == MADE_RAYS_DOWN;
    let height = select(
      bound.x - MESHER_MARGIN_METERS,
      bound.z + MESHER_MARGIN_METERS,
      isDown
    );
    return Ray(
      vec3f(0.0, select(1.0, -1.0, isDown), 0.0),
      bound.z - bound.x + 2.0 * MESHER_MARGIN_METERS,
      outward * (share * bound.y) + vec3f(0.0, height, 0.0)
    );
  }

  // Where a ray first lands on its part, as a vertex, sphere-traced as
  // march() is. A ray that ends without landing may have grazed the face's
  // outline: it takes its first nearest approach, where that is within
  // MESHER_SNAP_METERS, and moves it onto the surface along the normal, so
  // the face reaches its outline and never stops a cell short of it. It
  // reads the stack with what hidden names left out.
  fn landingOf(ray: Ray, hidden: i32) -> Vertex {
    let isPlate = face.isPlate == 1;
    let stepFactor = marchStepFactor();
    var isLanded = false;
    var isPast = false; // past the first nearest approach
    var leastMeters = MESHER_SNAP_METERS;
    var nearestMeters = -1.0; // along the ray, or -1.0 for no approach
    var alongMeters = 0.0;
    for (var i = 0; i < MESHER_MAX_STEPS; i++) {
      let d = smoothFieldOf(
        ray.origin + ray.direction * alongMeters,
        hidden,
        isPlate
      );
      if (d < MESHER_SURFACE_EPSILON_METERS) {
        isLanded = true;
        break;
      }
      if (!isPast && d < leastMeters) {
        leastMeters = d;
        nearestMeters = alongMeters;
      } else if (nearestMeters >= 0.0) {
        isPast = true;
      }
      alongMeters += stepFactor * d;
      if (alongMeters > ray.lengthMeters) { break; }
    }

    let missed = Vertex(vec4f(0.0), vec4f(0.0));
    if (!isLanded && nearestMeters < 0.0) { return missed; }
    var position =
      ray.origin + ray.direction * select(nearestMeters, alongMeters, isLanded);
    if (!isLanded) {
      for (var i = 0; i < MESHER_SNAP_STEPS; i++) {
        position -= smoothNormalAt(position, hidden, isPlate) *
          smoothFieldOf(position, hidden, isPlate);
      }
      let left = abs(smoothFieldOf(position, hidden, isPlate));
      if (left >= MESHER_SNAP_EPSILON_METERS) { return missed; }
    }
    return Vertex(
      vec4f(position, 1.0),
      vec4f(smoothNormalAt(position, hidden, isPlate), VERTEX_SPARE)
    );
  }

  // The topping's thickness beneath a point on its surface, in metres: how
  // far a march along the inward normal travels, over the cake without its
  // topping, until it lands on it. It is the coat's full depth, the cap and
  // the pile, at most, which a march that never lands takes, and at least
  // the epsilon, so that a point on the topping never stores 0.0.
  fn glazeThicknessOf(point: vec3f, normal: vec3f) -> f32 {
    let capMeters =
      max(cake.toppingThicknessMeters + cake.toppingPileMeters, 0.0);
    let stepFactor = marchStepFactor();
    var alongMeters = 0.0;
    var isLanded = false;
    for (var i = 0; i < GLAZE_THICKNESS_STEPS; i++) {
      let d = smoothFieldOf(
        point - normal * alongMeters,
        HIDE_TOPPING_AND_DECORATIONS,
        false
      );
      if (d < MESHER_SURFACE_EPSILON_METERS) {
        isLanded = true;
        break;
      }
      alongMeters += stepFactor * d;
      if (alongMeters >= capMeters) { break; }
    }
    let meters = select(capMeters, min(alongMeters, capMeters), isLanded);
    return max(meters, MESHER_SURFACE_EPSILON_METERS);
  }

  // Where a vertex lies in the face's buffer. A traced face's last column
  // is its first again, and a sheet's is not.
  fn vertexIndexOf(column: i32, row: i32) -> i32 {
    if (face.made == MADE_SHEET) { return row * (face.columns + 1) + column; }
    return row * face.columns + column % face.columns;
  }

  // The vertices at a cell's four corners: its own, the next column's, the
  // next row's, and the next of both.
  fn cornersOf(column: i32, row: i32) -> array<i32, 4> {
    return array<i32, 4>(
      vertexIndexOf(column, row),
      vertexIndexOf(column + 1, row),
      vertexIndexOf(column, row + 1),
      vertexIndexOf(column + 1, row + 1)
    );
  }

  // Whether the rays inward see a cell of a face made by rays down: whether,
  // along each of its two columns, no vertex farther out stands higher than
  // the cell's lower corner there.
  fn isSeenFromSide(column: i32, row: i32) -> bool {
    for (var i = column; i <= column + 1; i++) {
      var leastHeight = vertices[vertexIndexOf(i, row)].position.y;
      for (var outer = row + 1; outer <= face.rows; outer++) {
        let position = vertices[vertexIndexOf(i, outer)].position;
        if (position.w < 0.5) { continue; }
        if (outer == row + 1) { leastHeight = min(leastHeight, position.y); }
        if (position.y > leastHeight) { return false; }
      }
    }
    return true;
  }

  // Whether a cell is drawn: every cell of a sheet, and of a traced face
  // each whose four rays landed, unless, on the stack, they landed a cliff
  // apart. The plate keeps those, so a tin's inner wall is drawn. A cell of
  // the glaze shell must have the topping at one corner, too, where the
  // spare number is above 0.0: on every other traced face it is 1.0. A steep
  // cell of its top is left to its side, where that sees it.
  fn isCellKept(column: i32, row: i32) -> bool {
    if (face.made == MADE_SHEET) { return true; }
    let corners = cornersOf(column, row);
    var leastDepth = NO_SURFACE_METERS;
    var mostDepth = -NO_SURFACE_METERS;
    var mostSpare = 0.0;
    for (var i = 0; i < 4; i++) {
      let position = vertices[corners[i]].position;
      if (position.w < 0.5) { return false; }
      mostSpare = max(mostSpare, vertices[corners[i]].normal.w);
      // How far along its own ray the corner landed, in metres.
      let ray = rayOf(column + (i & 1), row + (i >> 1));
      let depth = dot(position.xyz - ray.origin, ray.direction);
      leastDepth = min(leastDepth, depth);
      mostDepth = max(mostDepth, depth);
    }
    let isDown = face.made == MADE_RAYS_DOWN;
    let cliff = select(MESHER_CLIFF_METERS, MESHER_TOP_CLIFF_METERS, isDown);
    let drop = mostDepth - leastDepth;
    if (mostSpare <= 0.0 || (face.isPlate == 0 && drop > cliff)) {
      return false;
    }
    let isSteepGlaze = isDown && face.isGlaze == 1 &&
      drop > MESHER_GLAZE_TOP_CLIFF_METERS;
    return !(isSteepGlaze && isSeenFromSide(column, row));
  }

  @compute @workgroup_size(${WORKGROUP_SIZE}, ${WORKGROUP_SIZE})
  fn traceMain(@builtin(global_invocation_id) id: vec3u) {
    let column = i32(id.x);
    let row = i32(id.y);
    if (column >= face.columns || row > face.rows) { return; }
    // A glazed topping is left out, to be traced as the shell. The plate
    // takes no notice of what is hidden.
    let hidden = select(
      HIDE_DECORATIONS,
      HIDE_TOPPING_AND_DECORATIONS,
      cake.toppingTranslucency > GLAZE_MIN_TRANSLUCENCY
    );
    vertices[vertexIndexOf(column, row)] =
      landingOf(rayOf(column, row), hidden);
  }

  // Traces a face of the glaze shell: the topping's surface, each vertex
  // with the topping's thickness there as its spare number where the
  // surface is the topping's own, and 0.0 where a layer shows.
  @compute @workgroup_size(${WORKGROUP_SIZE}, ${WORKGROUP_SIZE})
  fn glazeMain(@builtin(global_invocation_id) id: vec3u) {
    let column = i32(id.x);
    let row = i32(id.y);
    if (column >= face.columns || row > face.rows) { return; }
    var vertex = landingOf(rayOf(column, row), HIDE_DECORATIONS);
    vertex.normal.w = 0.0;
    if (vertex.position.w > 0.5) {
      let point = vertex.position.xyz;
      let materialId = stackFieldOf(point, HIDE_DECORATIONS, true).y;
      if (abs(materialId - MATERIAL_TOPPING) < 0.5) {
        vertex.normal.w = glazeThicknessOf(point, vertex.normal.xyz);
      }
    }
    vertices[vertexIndexOf(column, row)] = vertex;
  }

  // Writes a cell's six indices, or six zeros, two triangles of no area,
  // where it is dropped.
  @compute @workgroup_size(${WORKGROUP_SIZE}, ${WORKGROUP_SIZE})
  fn indexMain(@builtin(global_invocation_id) id: vec3u) {
    let column = i32(id.x);
    let row = i32(id.y);
    if (column >= face.columns || row >= face.rows) { return; }
    let corners = cornersOf(column, row);
    let isKept = isCellKept(column, row);
    let first = 6 * (row * face.columns + column);
    for (var i = 0; i < 6; i++) {
      let corner = u32(corners[CELL_INDICES[i]]);
      indices[first + i] = select(0u, corner, isKept);
    }
  }

  // Places a sheet's vertex. Its plane stands on the Y axis, half the eaten
  // angle to one side of +X; its columns are radii and its rows heights up
  // the stack's bound. It is moved off its plane by the tear, into the cake
  // that is left, as the cut is, and its normal is that cake's, out of it
  // into the slice: the gradient of the tear less the plane's own.
  @compute @workgroup_size(${WORKGROUP_SIZE}, ${WORKGROUP_SIZE})
  fn placeMain(@builtin(global_invocation_id) id: vec3u) {
    let column = i32(id.x);
    let row = i32(id.y);
    if (column > face.columns || row > face.rows) { return; }
    let angle = 0.5 * face.wedgeSide * cake.eatenAngleRadians;
    let outOfWedge = face.wedgeSide * vec3f(-sin(angle), 0.0, cos(angle));
    let bound = partBound();
    let radius = bound.y * f32(column) / f32(face.columns);
    let height = mix(bound.x, bound.z, f32(row) / f32(face.rows));
    let flatPoint = vec3f(radius * cos(angle), height, radius * sin(angle));
    let x = vec3f(NORMAL_EPSILON_METERS, 0.0, 0.0);
    let y = x.yxy;
    let z = x.yyx;
    let tearGradient = vec3f(
      eatenTearAt(flatPoint + x) - eatenTearAt(flatPoint - x),
      eatenTearAt(flatPoint + y) - eatenTearAt(flatPoint - y),
      eatenTearAt(flatPoint + z) - eatenTearAt(flatPoint - z)
    ) / (2.0 * NORMAL_EPSILON_METERS);
    vertices[vertexIndexOf(column, row)] = Vertex(
      vec4f(flatPoint + outOfWedge * eatenTearAt(flatPoint), 1.0),
      vec4f(normalize(tearGradient - outOfWedge), VERTEX_SPARE)
    );
  }
`;

/** #### Creates every face's mesh, its buffers empty
 * @param device The device, from createDevice().
 * @param level The level of detail, as detailSettingsOf() in detail.js takes
 *   it.
 * @returns One mesh for each of `FACES`, in its order: its `face`, with the
 *   level's grid, its `indexBuffer` and `vertexBuffer`; `isDrawn` and
 *   `isGlazed`, which the mesher sets each frame: whether the mesh is drawn,
 *   and whether the topping is a glaze shell; and `isBaked`, which
 *   face-textures.js sets: whether it is drawn from its textures.
 */
export const createMeshes = (device, level) =>
  FACES.map((face) => ({
    ...createGrid(device, face, level),
    isBaked: false,
    isDrawn: false,
    isGlazed: false,
  }));

/** #### Creates a copy of the cake's uniforms with nothing eaten
 * - The stack is traced, and its traced faces' textures are baked, as if no
 *   slice were eaten, so eating one needs neither.
 * @param cakeLayout The layout of the `cake` struct, from layoutOf().
 * @param device The device, from createDevice().
 * @returns `buffer`, the GPUBuffer that holds it, and `write`, which takes the
 *   packed cake uniforms as a Float32Array and copies them there with
 *   `CUT_UNIFORMS` at 0. A write lands before any of its frame's passes runs,
 *   wherever it falls among them, so write one copy at most once a frame.
 */
export const createUncutCake = (cakeLayout, device) => {
  const buffer = device.createBuffer({
    label: "uncut cake",
    size: cakeLayout.size,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.UNIFORM,
  });
  const cutOffsets = cakeLayout.entries
    .filter(({ name }) => CUT_UNIFORMS.includes(name))
    .map(({ offset }) => offset);
  const zero = new Float32Array(1);
  return {
    buffer,
    write: (floats) => {
      device.queue.writeBuffer(buffer, 0, floats);
      for (let index = 0; index < cutOffsets.length; index++) {
        device.queue.writeBuffer(buffer, cutOffsets[index], zero);
      }
    },
  };
};

/** #### Gives every mesh the grid of a level of detail, its buffers empty
 * - Changes the meshes in place, as the passes hold them, and frees the
 *   buffers they had, so the mesher's rebind() must follow, before anything
 *   more is encoded.
 * @param device The device, from createDevice().
 * @param level The level of detail, as createMeshes() takes it.
 * @param meshes The meshes, from createMeshes().
 */
export const resizeMeshes = (device, level, meshes) => {
  meshes.forEach((mesh, index) => {
    mesh.indexBuffer.destroy();
    mesh.vertexBuffer.destroy();
    Object.assign(mesh, createGrid(device, FACES[index], level));
  });
};

/** #### Compiles the mesher's pipelines, with the bind group layouts they take
 * - Rejects where the shader or a pipeline is invalid. It compiles one
 *   pipeline at a time, as createMeshPass() in pass.js does.
 * @param device The device, from createDevice().
 * @returns `cakeBindGroupLayout` and `faceBindGroupLayout`, and the
 *   `glazePipeline`, `indexPipeline`, `placePipeline` and `tracePipeline`.
 */
export const createMesherPipelines = async (device) => {
  const cakeBindGroupLayout = device.createBindGroupLayout({
    entries: [{ binding: 1, buffer: {}, visibility: GPUShaderStage.COMPUTE }],
    label: "mesher cake",
  });
  const faceBindGroupLayout = device.createBindGroupLayout({
    entries: ["uniform", "storage", "storage"].map((type, binding) => ({
      binding,
      buffer: { type },
      visibility: GPUShaderStage.COMPUTE,
    })),
    label: "mesher face",
  });
  const layout = device.createPipelineLayout({
    bindGroupLayouts: [cakeBindGroupLayout, faceBindGroupLayout],
  });
  const module = await createShaderModule(mesherWgsl, device, "mesher");
  const createPipeline = (entryPoint) =>
    device.createComputePipelineAsync({
      compute: { entryPoint, module },
      label: `mesher ${entryPoint}`,
      layout,
    });
  const tracePipeline = await createPipeline("traceMain");
  const indexPipeline = await createPipeline("indexMain");
  const placePipeline = await createPipeline("placeMain");
  const glazePipeline = await createPipeline("glazeMain");
  return {
    cakeBindGroupLayout,
    faceBindGroupLayout,
    glazePipeline,
    indexPipeline,
    placePipeline,
    tracePipeline,
  };
};

/** #### Creates the mesher of a set of meshes
 * - The stack is traced uncut, from a copy of the cake's uniforms with
 *   `CUT_UNIFORMS` at 0, so eating a slice traces nothing.
 * @param cakeLayout The layout of the `cake` struct, from layoutOf().
 * @param cakeOffset Where the struct starts in `uniformBuffer`, in bytes.
 * @param device The device, from createDevice().
 * @param meshes The meshes to fill, from createMeshes().
 * @param pipelines The pipelines, from createMesherPipelines().
 * @param uniformBuffer The buffer that holds the live `cake` struct.
 * @returns `counts`, kept up to date: `remeshCount`, how many times the
 *   faces have been traced, and `triangleCount`, how many triangles are
 *   drawn, dropped ones included; `dispose`, which destroys the mesher's own
 *   buffers, though not its meshes'; `faceBuffers`, each face's uniform
 *   buffer, a `FaceUniforms`, in the order of `meshes`; `rebind`, which takes
 *   up the grids and the buffers resizeMeshes() has given the meshes, and has
 *   the next update trace every face afresh; and `update`, which takes a
 *   GPUCommandEncoder, the packed cake uniforms as a Float32Array and an
 *   Int32Array, and the values they were packed from, says which meshes are
 *   drawn this frame, and encodes the work of any that are due.
 */
export const createMesher = ({
  cakeLayout,
  cakeOffset,
  device,
  meshes,
  pipelines,
  uniformBuffer,
}) => {
  const {
    cakeBindGroupLayout,
    faceBindGroupLayout,
    glazePipeline,
    indexPipeline,
    placePipeline,
    tracePipeline,
  } = pipelines;

  const uncut = createUncutCake(cakeLayout, device);
  const createCakeBindGroup = (buffer, offset) =>
    device.createBindGroup({
      entries: [
        { binding: 1, resource: { buffer, offset, size: cakeLayout.size } },
      ],
      layout: cakeBindGroupLayout,
    });
  const liveCake = createCakeBindGroup(uniformBuffer, cakeOffset);
  const uncutCake = createCakeBindGroup(uncut.buffer, 0);
  // Each face's uniform buffer is made once, and written again when its grid
  // changes; its bind group is made afresh, as its mesh's buffers are new.
  const faceLayout = layoutOf(FACE_UNIFORM_TABLE);
  const faceBuffers = meshes.map(({ face }) =>
    device.createBuffer({
      label: `${face.name} uniforms`,
      size: faceLayout.size,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.UNIFORM,
    }),
  );
  const bindFace = (mesh, index) => {
    const faceBuffer = faceBuffers[index];
    device.queue.writeBuffer(faceBuffer, 0, packFace(mesh.face, faceLayout));
    return device.createBindGroup({
      entries: [faceBuffer, mesh.vertexBuffer, mesh.indexBuffer].map(
        (buffer, binding) => ({ binding, resource: { buffer } }),
      ),
      label: mesh.face.name,
      layout: faceBindGroupLayout,
    });
  };
  let faceBindGroups = meshes.map(bindFace);

  const cutTypes = componentTypesOf(cakeLayout, CUT_UNIFORMS);
  const shapeTypes = componentTypesOf(
    cakeLayout,
    cakeLayout.entries
      .map(({ name }) => name)
      .filter((name) => !NON_SHAPE_UNIFORMS.includes(name)),
  );
  // The uniforms the faces were last traced from, and the sheets last placed
  // from, each as floats and as integers.
  const tracedFloats = new Float32Array(
    cakeLayout.size / Float32Array.BYTES_PER_ELEMENT,
  );
  const tracedInts = new Int32Array(tracedFloats.buffer);
  const placedFloats = new Float32Array(tracedFloats.length);
  const placedInts = new Int32Array(placedFloats.buffer);
  let hasStarted = false; // whether the faces' buffers have been traced
  let wasGlazed = false; // as the faces were last traced
  const counts = { remeshCount: 0, triangleCount: 0 };

  const dispatch = (pass, pipeline, columns, rows) => {
    pass.setPipeline(pipeline);
    pass.dispatchWorkgroups(
      Math.ceil(columns / WORKGROUP_SIZE),
      Math.ceil(rows / WORKGROUP_SIZE),
    );
  };

  // Encodes the placing of the sheets and, where the shape has changed, the
  // tracing of the other faces and every face's indices. A part of zero
  // radius, which the cake lacks, is left as it was, as it is not drawn, and
  // so is the glaze shell while the topping is not glazed.
  const encode = (encoder, isShapeDue, values) => {
    const pass = encoder.beginComputePass();
    for (let index = 0; index < meshes.length; index++) {
      const mesh = meshes[index];
      const { face } = mesh;
      const isPlaced = isSheet(face);
      if (partRadiusOf(face, values) <= 0) continue;
      if (face.isGlaze && !mesh.isGlazed) continue;
      if (!isShapeDue && !isPlaced) continue;
      pass.setBindGroup(0, isPlaced ? liveCake : uncutCake);
      pass.setBindGroup(1, faceBindGroups[index]);
      let pipeline = isPlaced ? placePipeline : tracePipeline;
      if (face.isGlaze) pipeline = glazePipeline;
      dispatch(pass, pipeline, vertexColumnsOf(face), face.rows + 1);
      if (isShapeDue) dispatch(pass, indexPipeline, face.columns, face.rows);
    }
    pass.end();
  };

  return {
    counts,
    dispose: () => {
      uncut.buffer.destroy();
      for (const faceBuffer of faceBuffers) faceBuffer.destroy();
    },
    faceBuffers,
    rebind: () => {
      faceBindGroups = meshes.map(bindFace);
      hasStarted = false;
    },
    update: (encoder, floats, ints, values) => {
      counts.triangleCount = 0;
      let hasPart = false;
      const isGlazedNow = isGlazed(values);
      for (let index = 0; index < meshes.length; index++) {
        const mesh = meshes[index];
        const isPresent = partRadiusOf(mesh.face, values) > 0;
        hasPart ||= isPresent;
        mesh.isGlazed = isGlazedNow;
        mesh.isDrawn =
          isPresent &&
          (!isSheet(mesh.face) || values.eatenAngleRadians.value > 0) &&
          (!mesh.face.isGlaze || isGlazedNow);
        if (mesh.isDrawn) counts.triangleCount += triangleCountOf(mesh.face);
      }

      // Crossing the glaze's threshold meshes again, however small the
      // change, so no frame draws the topping twice or not at all.
      const isShapeDue =
        !hasStarted ||
        isGlazedNow !== wasGlazed ||
        haveComponentsChanged(
          floats,
          ints,
          tracedFloats,
          tracedInts,
          REMESH_TOLERANCE,
          shapeTypes,
        );
      const isCutDue =
        isShapeDue ||
        haveComponentsChanged(
          floats,
          ints,
          placedFloats,
          placedInts,
          REMESH_TOLERANCE,
          cutTypes,
        );
      if (!isCutDue) return;
      placedFloats.set(floats);
      if (isShapeDue) {
        hasStarted = true;
        wasGlazed = isGlazedNow;
        tracedFloats.set(floats);
        uncut.write(tracedFloats);
      }
      if (!hasPart) return;
      if (isShapeDue) counts.remeshCount++;
      encode(encoder, isShapeDue, values);
    },
  };
};

// Makes what of a face's mesh depends on the level of detail: the face, with
// the level's grid, and its two buffers.
const createGrid = (device, unscaledFace, level) => {
  const face = { ...unscaledFace, ...gridOf(unscaledFace, level) };
  return {
    face,
    indexBuffer: device.createBuffer({
      label: `${face.name} indices`,
      size: indexBytesOf(face),
      usage:
        GPUBufferUsage.COPY_SRC |
        GPUBufferUsage.INDEX |
        GPUBufferUsage.STORAGE,
    }),
    vertexBuffer: device.createBuffer({
      label: `${face.name} vertices`,
      size: vertexBytesOf(face),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.VERTEX,
    }),
  };
};

// Packs a face's uniforms into a new ArrayBuffer, at the offsets of the
// layout of FACE_UNIFORM_TABLE.
const packFace = (face, layout) => {
  const packed = new ArrayBuffer(layout.size);
  packUniforms(new Float32Array(packed), new Int32Array(packed), layout, {
    columns: { value: face.columns },
    isGlaze: { value: face.isGlaze ? 1 : 0 },
    isPlate: { value: face.part === "plate" ? 1 : 0 },
    made: { value: MADE_IDS[face.made] },
    rows: { value: face.rows },
    wedgeSide: { value: face.wedgeSide ?? 0 },
  });
  return packed;
};

// The radius of the cylinder that bounds a face's part, in metres, 0 for a
// part the cake lacks.
const partRadiusOf = (face, values) =>
  face.part === "plate"
    ? values.plateBoundRadiusMeters.value
    : values.stackBoundRadiusMeters.value;
