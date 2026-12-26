/**
 * @fileoverview
 * The decorations as instances: the shape of each kind, of a candle's wick
 * and of its flame, traced once into a small mesh when the renderer starts,
 * and drawn wherever the cake's uniforms put one, by the vertex shader. A
 * drop, a sink or a shower of the scatter therefore meshes nothing.
 */

import { DECORATION_KINDS, kindNamed } from "../../cake/place.js";
import { toGlslFloat } from "../../sdf/decorations.js";
import { createShaderModule } from "../device.js";
import { crumbWgsl } from "../sdf/crumb.js";
import { decorationsWgsl } from "../sdf/decorations.js";
import { layersWgsl } from "../sdf/layers.js";
import { primitivesWgsl } from "../sdf/primitives.js";
import { toppingWgsl } from "../sdf/topping.js";
import { uniformsWgsl } from "../uniforms.js";
import { indexCountOf, VERTEX_BYTES, vertexCountOf } from "./faces.js";

export const CANDLE_KIND = kindNamed("candle").id;
// The cells of a shape's grid: longitudes by latitudes.
const KIND_GRID_COLUMNS = 48;
const KIND_GRID_ROWS = 24;
// The same for the coarse mesh of a kind the scatter draws, hundreds at once.
const SCATTER_GRID_COLUMNS = 12;
const SCATTER_GRID_ROWS = 8;
// The shapes: a decoration kind's is its id, and these two follow the last.
const SHAPE_FLAME = DECORATION_KINDS.length + 1;
const SHAPE_WICK = DECORATION_KINDS.length + 2;
const WORKGROUP_SIZE = 8; // invocations along each side of a workgroup

// The two grids, with the first of each one's indices in the index buffer,
// which every shape meshed on that grid shares.
const KIND_GRID = {
  columns: KIND_GRID_COLUMNS,
  firstIndex: 0,
  rows: KIND_GRID_ROWS,
};
const SCATTER_GRID = {
  columns: SCATTER_GRID_COLUMNS,
  firstIndex: indexCountOf(KIND_GRID),
  rows: SCATTER_GRID_ROWS,
};

/** Lays the shapes' meshes end to end in one vertex buffer: each its `grid`,
 * its `shape` and its `firstVertex`. */
const layOutMeshes = (gridsAndShapes) => {
  let firstVertex = 0;
  return gridsAndShapes.map(([grid, shape]) => {
    const mesh = { firstVertex, grid, shape };
    firstVertex += vertexCountOf(grid);
    return mesh;
  });
};

const SHAPE_MESHES = layOutMeshes([
  ...DECORATION_KINDS.map(({ id }) => [KIND_GRID, id]),
  [KIND_GRID, SHAPE_FLAME],
  [KIND_GRID, SHAPE_WICK],
  ...DECORATION_KINDS.filter(({ isScattered }) => isScattered).map(({ id }) => [
    SCATTER_GRID,
    id,
  ]),
]);

/** Finds the mesh of a shape on a grid, or `undefined` for none. */
const meshOf = (grid, shape) =>
  SHAPE_MESHES.find((mesh) => mesh.grid === grid && mesh.shape === shape);

const FLAME_MESH = meshOf(KIND_GRID, SHAPE_FLAME);
const WICK_MESH = meshOf(KIND_GRID, SHAPE_WICK);
// The kinds' meshes, and the coarse ones of the kinds the scatter draws,
// each indexed by kind id, whose 0 is no kind.
const KIND_MESHES = [
  undefined,
  ...DECORATION_KINDS.map(({ id }) => meshOf(KIND_GRID, id)),
];
const SCATTER_MESHES = [
  undefined,
  ...DECORATION_KINDS.map(({ id }) => meshOf(SCATTER_GRID, id)),
];

/** Where each drawn shape's mesh lies in the instances' vertex buffer: each a
 * `grid` of `columns` by `rows`, and a `firstVertex`. `kinds` and `scatter`
 * are indexed by decoration kind id, and `wick` is a candle's. */
export const SHAPE_LAYOUT = {
  kinds: KIND_MESHES,
  scatter: SCATTER_MESHES,
  wick: WICK_MESH,
};

/** #### The WGSL of the shapes: their distances and their normals
 * - A shape is a decoration kind, by its id, `SHAPE_FLAME`, a unit sphere,
 *   or `SHAPE_WICK`, each centred on the origin of its own space, upright
 *   and at scale 1.
 * - Needs uniformsWgsl, decorationsWgsl and the modules decorationsWgsl needs
 *   beside it.
 */
const shapesWgsl = /* wgsl */ `
  const SHAPE_FLAME = ${SHAPE_FLAME};
  const SHAPE_WICK = ${SHAPE_WICK};
  // The offset either side of a point over which a shape's normal is read,
  // in metres: the march's own, 0.5 mm, would blur a flake 0.5 mm thick.
  const KIND_NORMAL_EPSILON_METERS = 0.00002;

  // The distance to a shape, in metres, or for the flame's in its radii.
  fn shapeDistance(p: vec3f, shape: i32) -> f32 {
    if (shape == SHAPE_FLAME) { return sphereDistance(p, 1.0); }
    if (shape == SHAPE_WICK) {
      return cappedCylinderDistance(
        p,
        0.5 * WICK_HEIGHT_METERS,
        WICK_RADIUS_METERS
      );
    }
    return decorationKindDistance(shape, p);
  }

  // A shape's unit normal at p, by normalAt()'s tetrahedron, in
  // src/webgpu/march/trace.js.
  fn shapeNormalAt(p: vec3f, shape: i32) -> vec3f {
    var sum = vec3f(0.0);
    for (var i = 0; i < 4; i++) {
      let k = 2.0 * vec3f(
        f32(((i + 3) >> 1) & 1),
        f32((i >> 1) & 1),
        f32(i & 1)
      ) - 1.0;
      sum += k * shapeDistance(p + k * KIND_NORMAL_EPSILON_METERS, shape);
    }
    return normalize(sum);
  }
`;

/** #### The compute shader that traces the shapes' meshes, all at once
 * - A shape's grid is laid in its own space with its bounding box scaled to a
 *   cube, so a tall candle and a flat disc are sampled as evenly as a cherry.
 *   Its columns are longitudes, the first at 45 degrees, so one runs down
 *   each upright edge of a box, and its rows latitudes, from the bottom pole.
 */
const shapeTracerWgsl = /* wgsl */ `
${uniformsWgsl}
${primitivesWgsl}
${crumbWgsl}
${layersWgsl}
${toppingWgsl}
${decorationsWgsl}
${shapesWgsl}

  // A vertex, in its shape's space, as the mesher's has it: its position,
  // then 1.0; and its unit normal, then a spare number.
  struct Vertex {
    position: vec4f,
    normal: vec4f,
  }

  // Past the uniforms' own bindings, which are declared here and never read.
  @group(0) @binding(2) var<storage, read_write> vertices: array<Vertex>;

  const FIRST_LONGITUDE_RADIANS = 0.25 * PI;
  // How near a shape a ray must come to have landed on it, in metres: the
  // mesher's own 0.05 mm would fatten a flake 0.5 mm thick by a fifth.
  const KIND_SURFACE_EPSILON_METERS = 0.000005;
  // The most steps a ray takes: all landed within 25 when measured.
  const KIND_MAX_STEPS = 40;
  // Where a ray starts, as a multiple of its shape's bounding box, unitless.
  const KIND_RAY_START = 1.01;
  // Half of each kind's size along x, y and z, in metres, in the order of
  // their ids, from src/cake/place.js.
  const KIND_HALF_EXTENTS_METERS = array<vec3f, ${DECORATION_KINDS.length}>(
    ${DECORATION_KINDS.map(halfExtentsWgslOf).join(",\n    ")}
  );
  // Each mesh's shape, columns, rows and first vertex.
  const SHAPE_MESHES = array<vec4i, ${SHAPE_MESHES.length}>(
    ${SHAPE_MESHES.map(meshWgslOf).join(",\n    ")}
  );

  // Half of a shape's bounding box, in metres, or in the flame's radii.
  fn shapeHalfExtentsOf(shape: i32) -> vec3f {
    if (shape == SHAPE_FLAME) { return vec3f(1.0); }
    if (shape == SHAPE_WICK) {
      return vec3f(
        WICK_RADIUS_METERS,
        0.5 * WICK_HEIGHT_METERS,
        WICK_RADIUS_METERS
      );
    }
    return KIND_HALF_EXTENTS_METERS[shape - 1];
  }

  // Casts a vertex's ray from just outside its shape's bounding box to the
  // centre, which every shape holds, so every ray lands.
  @compute @workgroup_size(${WORKGROUP_SIZE}, ${WORKGROUP_SIZE})
  fn shapeMain(@builtin(global_invocation_id) id: vec3u) {
    let mesh = SHAPE_MESHES[id.z];
    let shape = mesh.x;
    let columns = mesh.y;
    let rows = mesh.z;
    let column = i32(id.x);
    let row = i32(id.y);
    if (column >= columns || row > rows) { return; }

    let longitude =
      FIRST_LONGITUDE_RADIANS + 2.0 * PI * f32(column) / f32(columns);
    let latitude = PI * (f32(row) / f32(rows) - 0.5);
    let onSphere = vec3f(
      cos(latitude) * cos(longitude),
      sin(latitude),
      cos(latitude) * sin(longitude)
    );
    let size = abs(onSphere);
    let onCube = onSphere / max(size.x, max(size.y, size.z));
    var point = KIND_RAY_START * shapeHalfExtentsOf(shape) * onCube;
    let toCenter = -normalize(point);
    for (var i = 0; i < KIND_MAX_STEPS; i++) {
      let d = shapeDistance(point, shape);
      if (d < KIND_SURFACE_EPSILON_METERS) { break; }
      point += toCenter * d;
    }
    vertices[mesh.w + row * columns + column] =
      Vertex(vec4f(point, 1.0), vec4f(shapeNormalAt(point, shape), 0.0));
  }
`;

/** #### The WGSL that stands a shape's vertex where the cake wears it
 * - Plain functions of the `cake` uniforms, with no binding or entry point of
 *   their own, so a compute shader can paste them too. Each takes a point and
 *   a unit normal of a shape in its own space, as the shapes' meshes hold
 *   them, and gives them in the world, by undoing, last first, what
 *   decorationsField() or scatterNearest() does to a point of the world.
 * - Needs uniformsWgsl, decorationsWgsl and the modules decorationsWgsl needs
 *   beside it.
 */
export const placementWgsl = /* wgsl */ `
  // A point, in metres, and its unit normal, in the world.
  struct Placement {
    normal: vec3f,
    point: vec3f,
  }

  // The same for a scattered item, with its colour's draw, 0 to 1, and its
  // scale, unitless, 0.0 where the item is not drawn.
  struct CellPlacement {
    colorDraw: f32,
    normal: vec3f,
    point: vec3f,
    scale: f32,
  }

  // A vector turned as a slot's decoration is, by its quaternion, which is
  // unturnPoint() by the inverse.
  fn turnedBySlot(slot: i32, v: vec3f) -> vec3f {
    let turn = cake.decorationTurns[slot];
    return unturnPoint(v, vec4f(-turn.xyz, turn.w));
  }

  // A decoration's, by its slot: its point alone, for a shadow, scaled,
  // turned and moved to its centre; then the whole.
  fn slotPointOf(kindPoint: vec3f, slot: i32) -> vec3f {
    let kind = i32(cake.decorationKinds[slot].x + 0.5);
    let placement = cake.decorationPlacements[slot];
    return decorationCenterOf(placement, kind) +
      turnedBySlot(slot, placement.w * kindPoint);
  }
  fn slotPlacementOf(
    kindNormal: vec3f,
    kindPoint: vec3f,
    slot: i32
  ) -> Placement {
    return Placement(
      turnedBySlot(slot, kindNormal),
      slotPointOf(kindPoint, slot)
    );
  }

  // A candle's wick's, on top of the candle, as candleCrownDistance() has it:
  // its point alone, then the whole.
  fn wickPointOf(kindPoint: vec3f, slot: i32) -> vec3f {
    let height = CANDLE_HALF_HEIGHT_METERS + 0.5 * WICK_HEIGHT_METERS;
    return slotPointOf(kindPoint + vec3f(0.0, height, 0.0), slot);
  }
  fn wickPlacementOf(
    kindNormal: vec3f,
    kindPoint: vec3f,
    slot: i32
  ) -> Placement {
    return Placement(
      turnedBySlot(slot, kindNormal),
      wickPointOf(kindPoint, slot)
    );
  }

  // A candle's flame's, from a point of the unit sphere, which is its own
  // normal there: scaled and swayed by flameShapeOf(). The flame must be
  // above 0.
  fn flamePlacementOf(kindPoint: vec3f, slot: i32) -> Placement {
    let flame = cake.decorationKinds[slot].y;
    let shape = flameShapeOf(slot, flame);
    let radius = FLAME_RADIUS_METERS * flame;
    let radii = vec3f(radius, shape.w, radius);
    return slotPlacementOf(
      normalize(kindPoint / radii),
      shape.xyz + radii * kindPoint,
      slot
    );
  }

  // A scattered item's, by its cell's whole numbers along x and z:
  // scatterNearest() turns a point by the yaw, then back by each tilt, so
  // this turns one by the tilt about Z, then about X, then back by the yaw.
  fn cellPlacementOf(
    cell: vec2i,
    kindNormal: vec3f,
    kindPoint: vec3f
  ) -> CellPlacement {
    let item = scatterItemOf(scatterFlatRadius(), vec2f(cell), scatterReach());
    return CellPlacement(
      item.colorDraw,
      turnedByItem(item, kindNormal),
      itemPointOf(item, kindPoint),
      item.scale
    );
  }

  // A scattered item's point, in metres, in the world.
  fn itemPointOf(item: ScatterItem, kindPoint: vec3f) -> vec3f {
    return item.center + turnedByItem(item, item.scale * kindPoint);
  }

  // A vector turned as a scattered item is.
  fn turnedByItem(item: ScatterItem, v: vec3f) -> vec3f {
    var turned = vec3f(turnVector(v.xy, item.tiltZ), v.z);
    turned = vec3f(turned.x, turnVector(turned.yz, item.tiltX));
    let yawed = turnVector(turned.xz, -item.yaw);
    return vec3f(yawed.x, turned.y, yawed.y);
  }
`;

/** #### The instances' vertex and fragment entry points
 * - Four things are drawn, each by its own vertex entry point:
 *   `slotVertexMain` a decoration and `wickVertexMain` and `flameVertexMain` a
 *   candle's crown, whose `instance_index` is the decoration's slot; and
 *   `cellVertexMain` a scattered item, whose `instance_index` is its cell's.
 *   `slotShadowMain`, `wickShadowMain` and `cellShadowMain` put the same where
 *   the key light sees them.
 * - `instanceCutMain` draws depth alone, less what the slice has taken. The
 *   colour of the pixels whose depth is left comes from `slotFragmentMain`,
 *   `wickFragmentMain`, `flameFragmentMain` or `cellFragmentMain`, which
 *   discard nothing. None of them reads the cake's field or the scatter.
 * - Is pasted into the mesh view's shader, whose modules it needs, and whose
 *   keyShareAt() gives the shadow.
 */
export const instancesWgsl = /* wgsl */ `
${shapesWgsl}
${placementWgsl}

  // As FaceVertexOutput has it, with what an instance's colour needs: the
  // point in the shape's own space, its slot, 0 for a scattered item, and a
  // scattered item's colour's draw, 0 to 1.
  struct InstanceVertexOutput {
    @builtin(position) @invariant position: vec4f,
    @location(0) @interpolate(linear) ndc: vec2f,
    @location(1) @interpolate(perspective, centroid) normal: vec3f,
    @location(2) @interpolate(perspective, centroid) point: vec3f,
    @location(3) @interpolate(perspective, centroid) kindPoint: vec3f,
    @location(4) @interpolate(flat) slot: i32,
    @location(5) @interpolate(flat) colorDraw: f32,
  }

  @vertex
  fn slotVertexMain(
    @builtin(instance_index) index: u32,
    @location(0) position: vec4f,
    @location(1) normal: vec4f
  ) -> InstanceVertexOutput {
    let slot = i32(index);
    let placement = slotPlacementOf(normal.xyz, position.xyz, slot);
    return instanceVertexOf(0.0, position.xyz, placement, slot);
  }

  @vertex
  fn wickVertexMain(
    @builtin(instance_index) index: u32,
    @location(0) position: vec4f,
    @location(1) normal: vec4f
  ) -> InstanceVertexOutput {
    let slot = i32(index);
    let placement = wickPlacementOf(normal.xyz, position.xyz, slot);
    return instanceVertexOf(0.0, position.xyz, placement, slot);
  }

  @vertex
  fn flameVertexMain(
    @builtin(instance_index) index: u32,
    @location(0) position: vec4f
  ) -> InstanceVertexOutput {
    let slot = i32(index);
    let placement = flamePlacementOf(position.xyz, slot);
    return instanceVertexOf(0.0, position.xyz, placement, slot);
  }

  @vertex
  fn cellVertexMain(
    @builtin(instance_index) index: u32,
    @location(0) position: vec4f,
    @location(1) normal: vec4f
  ) -> InstanceVertexOutput {
    let item = cellPlacementOf(cellOf(index), normal.xyz, position.xyz);
    let placement = Placement(item.normal, item.point);
    return instanceVertexOf(item.colorDraw, position.xyz, placement, 0);
  }

  @vertex
  fn slotShadowMain(
    @builtin(instance_index) index: u32,
    @location(0) position: vec4f
  ) -> ShadowVertexOutput {
    return shadowVertexOf(slotPointOf(position.xyz, i32(index)));
  }

  @vertex
  fn wickShadowMain(
    @builtin(instance_index) index: u32,
    @location(0) position: vec4f
  ) -> ShadowVertexOutput {
    return shadowVertexOf(wickPointOf(position.xyz, i32(index)));
  }

  @vertex
  fn cellShadowMain(
    @builtin(instance_index) index: u32,
    @location(0) position: vec4f
  ) -> ShadowVertexOutput {
    let item =
      scatterItemOf(scatterFlatRadius(), vec2f(cellOf(index)), scatterReach());
    return shadowVertexOf(itemPointOf(item, position.xyz));
  }

  // The scatter's cell an instance is, counted along x, then along z, from
  // the corner frame.scatterHalfCells cells before the axis on both.
  fn cellOf(index: u32) -> vec2i {
    let i = i32(index);
    let across = 2 * frame.scatterHalfCells;
    return vec2i(i % across, i / across) - frame.scatterHalfCells;
  }

  fn instanceVertexOf(
    colorDraw: f32,
    kindPoint: vec3f,
    placement: Placement,
    slot: i32
  ) -> InstanceVertexOutput {
    let clip = frame.viewProjectionMatrix * vec4f(placement.point, 1.0);
    return InstanceVertexOutput(
      clip,
      clip.xy / clip.w,
      placement.normal,
      placement.point,
      kindPoint,
      slot,
      colorDraw
    );
  }

  // Discards what the slice has taken, whose cut shows a decoration hollow,
  // and what the field's slab hides: an item that has sunk past its foot,
  // which would show beneath a thin cake.
  @fragment
  fn instanceCutMain(
    @location(2) @interpolate(perspective, centroid) point: vec3f
  ) {
    let slabBottom = cake.toppingBaseMeters - DECORATION_SLAB_BELOW_METERS;
    if (cutDistanceOf(point) < 0.0 || point.y < slabBottom) { discard; }
  }

  // A decoration's normal is its shape's at the pixel, not its vertices',
  // which would dome a disc's flat top.
  @fragment
  fn slotFragmentMain(input: InstanceVertexOutput) -> @location(0) vec4f {
    let kind = i32(cake.decorationKinds[input.slot].x + 0.5);
    return instanceColorOf(
      cake.decorationLooks[input.slot].rgb,
      input,
      MATERIAL_SLOT_FIRST + f32(input.slot),
      turnedBySlot(input.slot, shapeNormalAt(input.kindPoint, kind))
    );
  }

  @fragment
  fn wickFragmentMain(input: InstanceVertexOutput) -> @location(0) vec4f {
    return instanceColorOf(
      WICK_COLOR,
      input,
      MATERIAL_WICK_FIRST + f32(input.slot),
      normalize(input.normal)
    );
  }

  // A flame emits its own light, and is not shaded.
  @fragment
  fn flameFragmentMain(input: InstanceVertexOutput) -> @location(0) vec4f {
    let radiance =
      flameRadianceAt(MATERIAL_FLAME_FIRST + f32(input.slot), input.point);
    return outputColorOf(radiance, input.ndc, input.position.xy);
  }

  @fragment
  fn cellFragmentMain(input: InstanceVertexOutput) -> @location(0) vec4f {
    var albedo = cake.scatterColor;
    var materialId = MATERIAL_FLAKE;
    if (i32(cake.scatterKind + 0.5) == SPRINKLE_KIND) {
      albedo = sprinkleColorOf(input.colorDraw);
      materialId = MATERIAL_SPRINKLE;
    }
    return instanceColorOf(albedo, input, materialId, normalize(input.normal));
  }

  // An instance's pixel, shaded with the albedo it is given, in linear space:
  // no decoration is worn or occluded.
  fn instanceColorOf(
    albedo: vec3f,
    input: InstanceVertexOutput,
    materialId: f32,
    normal: vec3f
  ) -> vec4f {
    let viewer = frame.cameraWorldMatrix[3].xyz; // the camera's place
    let outgoingLight = totalOf(
      shadeAlbedoAt(
        materialId,
        normal,
        input.point,
        normalize(viewer - input.point),
        keyShareAt(normal, input.point),
        1.0,
        albedo,
        vec3f(0.0)
      )
    );
    return outputColorOf(outgoingLight, input.ndc, input.position.xy);
  }
`;

/** #### Creates the instances, their shapes' meshes still empty
 * - traceShapes() must fill the meshes before the first draw.
 * @param device The device, from createDevice().
 * @param frameValues The frame's values, whose `scatterHalfCells` is read as
 *   each draw is encoded, as the vertex shader reads it.
 * @param uniforms The cake's uniforms, read in the same way.
 * @returns `draw`, which takes a GPURenderPassEncoder, its bind groups set,
 *   and the pipelines of a `cell`, a `flame`, or `null` to draw none, a
 *   `slot` and a `wick`, and encodes the draw of every decoration the cake
 *   wears, allocating nothing; and the shapes' `vertexBuffer`.
 */
export const createInstances = ({ device, frameValues, uniforms }) => {
  const indices = new Uint16Array([
    ...gridIndicesOf(KIND_GRID),
    ...gridIndicesOf(SCATTER_GRID),
  ]);
  const indexBuffer = device.createBuffer({
    label: "decoration indices",
    size: indices.byteLength,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.INDEX,
  });
  device.queue.writeBuffer(indexBuffer, 0, indices);
  const { firstVertex, grid } = SHAPE_MESHES[SHAPE_MESHES.length - 1];
  const vertexBuffer = device.createBuffer({
    label: "decoration vertices",
    size: (firstVertex + vertexCountOf(grid)) * VERTEX_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.VERTEX,
  });

  return {
    draw: (pass, { cell, flame, slot, wick }) => {
      pass.setVertexBuffer(0, vertexBuffer);
      pass.setIndexBuffer(indexBuffer, "uint16");
      drawSlots(pass, slot, uniforms);
      drawCrowns(true, FLAME_MESH, pass, flame, uniforms);
      drawCrowns(false, WICK_MESH, pass, wick, uniforms);
      const cellsAcross = 2 * frameValues.scatterHalfCells.value;
      if (cellsAcross === 0) return;
      pass.setPipeline(cell);
      drawShape(
        cellsAcross * cellsAcross,
        0,
        SCATTER_MESHES[uniforms.scatterKind.value],
        pass,
      );
    },
    vertexBuffer,
  };
};

/** #### Traces every shape into the instances' vertex buffer
 * - Is run once: a shape never changes, only its place.
 * - Rejects where the shader or the pipeline is invalid.
 * @param device The device, from createDevice().
 * @param instances The instances, from createInstances().
 */
export const traceShapes = async (device, { vertexBuffer }) => {
  const module = await createShaderModule(
    shapeTracerWgsl,
    device,
    "decoration shapes",
  );
  const pipeline = await device.createComputePipelineAsync({
    compute: { entryPoint: "shapeMain", module },
    label: "decoration shapes",
    layout: "auto",
  });
  const encoder = device.createCommandEncoder();
  const pass = encoder.beginComputePass();
  pass.setPipeline(pipeline);
  pass.setBindGroup(
    0,
    device.createBindGroup({
      entries: [{ binding: 2, resource: { buffer: vertexBuffer } }],
      label: "decoration shapes",
      layout: pipeline.getBindGroupLayout(0),
    }),
  );
  // One layer of workgroups a mesh, each wide enough for the finest grid.
  pass.dispatchWorkgroups(
    Math.ceil(KIND_GRID_COLUMNS / WORKGROUP_SIZE),
    Math.ceil((KIND_GRID_ROWS + 1) / WORKGROUP_SIZE),
    SHAPE_MESHES.length,
  );
  pass.end();
  device.queue.submit([encoder.finish()]);
};

// Draws the flame, or the wick, of every candle that has one; a flame of 0 is
// out. A null pipeline draws none.
const drawCrowns = (isFlame, mesh, pass, pipeline, uniforms) => {
  if (pipeline === null) return;
  const kinds = uniforms.decorationKinds.value;
  pass.setPipeline(pipeline);
  for (let slot = 0; slot < uniforms.decorationCount.value; slot++) {
    if (!isSlotDrawn(slot, uniforms)) continue;
    if (kinds[2 * slot] !== CANDLE_KIND) continue;
    if (isFlame && kinds[2 * slot + 1] <= 0) continue;
    drawShape(1, slot, mesh, pass);
  }
};

// Draws a shape's mesh `count` times, the first as `firstInstance`.
const drawShape = (count, firstInstance, { firstVertex, grid }, pass) =>
  pass.drawIndexed(
    indexCountOf(grid),
    count,
    grid.firstIndex,
    firstVertex,
    firstInstance,
  );

// Draws every decoration, each as the instance that is its slot.
const drawSlots = (pass, pipeline, uniforms) => {
  const kinds = uniforms.decorationKinds.value;
  pass.setPipeline(pipeline);
  for (let slot = 0; slot < uniforms.decorationCount.value; slot++) {
    if (!isSlotDrawn(slot, uniforms)) continue;
    drawShape(1, slot, KIND_MESHES[kinds[2 * slot]], pass);
  }
};

/** #### Gives a shape's grid's indices, two triangles a cell
 * - As the mesher's indexMain has them, its last column its first again.
 * @param grid The grid, of `columns` by `rows` cells.
 */
export const gridIndicesOf = ({ columns, rows }) => {
  const indices = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const first = row * columns + column;
      const second = row * columns + ((column + 1) % columns);
      const third = first + columns;
      const fourth = second + columns;
      indices.push(first, second, third, third, second, fourth);
    }
  }
  return indices;
};

/** #### Tells whether a slot's decoration is drawn
 * - One is whose scale, the fourth number of its placement, is above 0.
 * @param slot The slot, below the cake's `decorationCount`.
 * @param uniforms The cake's uniforms.
 */
export const isSlotDrawn = (slot, uniforms) =>
  uniforms.decorationPlacements.value[4 * slot + 3] > 0;

/** Gives half a kind's size, as the WGSL of a vector. */
function halfExtentsWgslOf({ sizeMeters }) {
  // Declared as a function so it is hoisted above the WGSL that calls it.
  const halves = sizeMeters.map((size) => toGlslFloat(0.5 * size));
  return `vec3f(${halves.join(", ")})`;
}

/** Gives a mesh's row of the tracer's table. */
function meshWgslOf({ firstVertex, grid, shape }) {
  // Hoisted, as halfExtentsWgslOf() is.
  return `vec4i(${shape}, ${grid.columns}, ${grid.rows}, ${firstVertex})`;
}
