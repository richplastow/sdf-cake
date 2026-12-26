/**
 * @fileoverview
 * The GLB export's meshes: the cake traced again at the highest detail, into
 * buffers of its own, then every vertex's colour, roughness and cut mark
 * baked by the GPU and read back. The screen cuts the eaten slice and reads
 * each material per pixel, which a file cannot, so both are done per vertex
 * here.
 */

import { DECORATION_KINDS } from "../../cake/place.js";
import { toGlslFloat } from "../../sdf/decorations.js";
import { createShaderModule } from "../device.js";
import {
  CUT_EDGE_EPSILON_METERS,
  isSheet,
  scatterHalfCellsOf,
  vertexColumnsOf,
  vertexCountOf,
} from "../mesh/faces.js";
import {
  CANDLE_KIND,
  gridIndicesOf,
  isSlotDrawn,
  placementWgsl,
  SHAPE_LAYOUT,
} from "../mesh/instances.js";
import { createMesher, createMeshes } from "../mesh/mesher.js";
import { cakeWgsl } from "../sdf/cake.js";
import { crumbWgsl } from "../sdf/crumb.js";
import { decorationsWgsl } from "../sdf/decorations.js";
import { layersWgsl } from "../sdf/layers.js";
import { plateWgsl } from "../sdf/plate.js";
import { primitivesWgsl } from "../sdf/primitives.js";
import { toppingWgsl } from "../sdf/topping.js";
import {
  layoutOf,
  packUniforms,
  structWgslOf,
  uniformsWgsl,
} from "../uniforms.js";
import { compactOf } from "./compact.js";

// What a dispatch bakes: a face of the stack that is traced, a sheet of the
// eaten wedge, a face of the plate, a slot's decoration, a candle's wick or
// the scatter's items.
const BAKE_STACK = 0;
const BAKE_SHEET = 1;
const BAKE_PLATE = 2;
const BAKE_SLOT = 3;
const BAKE_WICK = 4;
const BAKE_CELLS = 5;
// A baked vertex's numbers, as compactOf() reads them, three `vec4f`s.
const BAKED_FLOATS = 12;
const BAKED_BYTES = BAKED_FLOATS * Float32Array.BYTES_PER_ELEMENT;
const WORKGROUP_SIZE = 64; // invocations
// The level of detail every export is meshed at, whatever the screen's.
const EXPORT_DETAIL = "max";

// What the shader reads of the part it bakes, in the form of
// CAKE_UNIFORM_TABLE. `firstVertex` and `vertexCount` are an instance's
// shape's, `slot` its decoration's, and `halfCells` the scatter's.
const BAKE_UNIFORM_TABLE = [
  ["firstVertex", "i32"],
  ["halfCells", "i32"],
  ["made", "i32"],
  ["slot", "i32"],
  ["vertexCount", "i32"],
];

/** #### The bake's WGSL, with its two compute entry points
 * - `faceBakeMain` bakes a face's vertices, one for one. Each material is one
 *   read of the smooth field where the vertex stands, so it has no pores.
 * - `instanceBakeMain` places a shape's vertices where the cake wears them,
 *   once, or once a cell of the scatter, with the colour its fragment shader
 *   in mesh/instances.js gives it.
 * - Both mark what the screen would cut away. Both read the live `cake`, its
 *   eaten angle included.
 */
const bakeWgsl = /* wgsl */ `
${uniformsWgsl}
${primitivesWgsl}
${crumbWgsl}
${plateWgsl}
${layersWgsl}
${toppingWgsl}
${decorationsWgsl}
${cakeWgsl}
${placementWgsl}
${structWgslOf("BakeUniforms", BAKE_UNIFORM_TABLE)}

  // A vertex as the mesher and the shapes' tracer write it.
  struct Vertex {
    position: vec4f,
    normal: vec4f,
  }

  // Its position, then 1.0 where the screen would cut it away, else 0.0; its
  // normal and a spare number; and its colour, linear, then its roughness.
  struct Baked {
    position: vec4f,
    normal: vec4f,
    color: vec4f,
  }

  @group(1) @binding(0) var<uniform> bake: BakeUniforms;
  @group(1) @binding(1) var<storage, read> vertices: array<Vertex>;
  @group(1) @binding(2) var<storage, read_write> baked: array<Baked>;

  const BAKE_SHEET = ${BAKE_SHEET};
  const BAKE_PLATE = ${BAKE_PLATE};
  const BAKE_SLOT = ${BAKE_SLOT};
  const BAKE_WICK = ${BAKE_WICK};
  // How far outside the cake a sheet's vertex may lie, in metres, and still
  // be kept, from mesh/faces.js.
  const CUT_EDGE_EPSILON_METERS = ${toGlslFloat(CUT_EDGE_EPSILON_METERS)};

  @compute @workgroup_size(${WORKGROUP_SIZE})
  fn faceBakeMain(@builtin(global_invocation_id) id: vec3u) {
    let index = id.x;
    if (index >= arrayLength(&baked)) { return; }
    let vertex = vertices[index];
    // A missed ray's vertex is in dropped cells alone.
    if (vertex.position.w < 0.5) { return; }
    let point = vertex.position.xyz;

    var materialId = MATERIAL_PLATE;
    var isCut = false; // the plate is never eaten
    if (bake.made != BAKE_PLATE) {
      let field = stackFieldOf(point, HIDE_DECORATIONS, true);
      materialId = field.y;
      // A sheet stands on the cut, so what lies outside the cake is dropped.
      if (bake.made == BAKE_SHEET) {
        isCut = field.x > CUT_EDGE_EPSILON_METERS;
      } else {
        isCut = cutDistanceOf(point) < 0.0;
      }
    }
    // A worn metal plate's patina and scratches, as shadeAt() reads them.
    var plateWear = vec3f(0.0);
    if (
      abs(materialId - MATERIAL_PLATE) < 0.5 &&
      isPlateTexture(PLATE_TEXTURE_WORN_METAL)
    ) {
      plateWear = plateWearAt(point);
    }
    baked[index] = Baked(
      vec4f(point, select(0.0, 1.0, isCut)),
      vertex.normal,
      vec4f(
        cakeAlbedoOf(materialId, plateWear, point),
        cakeRoughnessOf(materialId, plateWear, point)
      )
    );
  }

  @compute @workgroup_size(${WORKGROUP_SIZE})
  fn instanceBakeMain(@builtin(global_invocation_id) id: vec3u) {
    if (id.x >= arrayLength(&baked)) { return; }
    let index = i32(id.x);
    let item = index / bake.vertexCount;
    let vertex = vertices[bake.firstVertex + index % bake.vertexCount];

    var placement: Placement;
    var color: vec3f;
    var materialId: f32;
    var isDrawn = true;
    if (bake.made == BAKE_SLOT) {
      placement =
        slotPlacementOf(vertex.normal.xyz, vertex.position.xyz, bake.slot);
      color = cake.decorationLooks[bake.slot].rgb;
      materialId = MATERIAL_SLOT_FIRST + f32(bake.slot);
    } else if (bake.made == BAKE_WICK) {
      placement =
        wickPlacementOf(vertex.normal.xyz, vertex.position.xyz, bake.slot);
      color = WICK_COLOR;
      materialId = MATERIAL_WICK_FIRST + f32(bake.slot);
    } else {
      // The item's cell, as cellOf() in mesh/instances.js counts it.
      let across = 2 * bake.halfCells;
      let cell = vec2i(item % across, item / across) - bake.halfCells;
      let placed =
        cellPlacementOf(cell, vertex.normal.xyz, vertex.position.xyz);
      placement = Placement(placed.normal, placed.point);
      isDrawn = placed.scale > 0.0;
      color = cake.scatterColor;
      materialId = MATERIAL_FLAKE;
      if (i32(cake.scatterKind + 0.5) == SPRINKLE_KIND) {
        color = sprinkleColorOf(placed.colorDraw);
        materialId = MATERIAL_SPRINKLE;
      }
    }
    // As instanceCutMain() in mesh/instances.js discards, and an item that is
    // not drawn.
    let slabBottom = cake.toppingBaseMeters - DECORATION_SLAB_BELOW_METERS;
    let isCut = !isDrawn || cutDistanceOf(placement.point) < 0.0 ||
      placement.point.y < slabBottom;
    baked[id.x] = Baked(
      vec4f(placement.point, select(0.0, 1.0, isCut)),
      vec4f(placement.normal, 0.0),
      vec4f(color, decorationRoughnessOf(materialId))
    );
  }
`;

/** #### Compiles the bake's pipelines, with the bind group layouts they take
 * - Rejects where the shader or a pipeline is invalid. It compiles one
 *   pipeline at a time, as createMeshPass() in mesh/pass.js does.
 * @param device The device, from createDevice().
 * @returns `cakeBindGroupLayout` and `partBindGroupLayout`, and the
 *   `facePipeline` and `instancePipeline`.
 */
export const createBakePipelines = async (device) => {
  const cakeBindGroupLayout = device.createBindGroupLayout({
    entries: [{ binding: 1, buffer: {}, visibility: GPUShaderStage.COMPUTE }],
    label: "bake cake",
  });
  const partBindGroupLayout = device.createBindGroupLayout({
    entries: ["uniform", "read-only-storage", "storage"].map(
      (type, binding) => ({
        binding,
        buffer: { type },
        visibility: GPUShaderStage.COMPUTE,
      }),
    ),
    label: "bake part",
  });
  const layout = device.createPipelineLayout({
    bindGroupLayouts: [cakeBindGroupLayout, partBindGroupLayout],
  });
  const module = await createShaderModule(bakeWgsl, device, "bake");
  const createPipeline = (entryPoint) =>
    device.createComputePipelineAsync({
      compute: { entryPoint, module },
      label: `bake ${entryPoint}`,
      layout,
    });
  const facePipeline = await createPipeline("faceBakeMain");
  const instancePipeline = await createPipeline("instanceBakeMain");
  return {
    cakeBindGroupLayout,
    facePipeline,
    instancePipeline,
    partBindGroupLayout,
  };
};

/** #### Meshes a cake for a file, at the highest detail, with its colours
 * - Reads a copy of the cake's uniforms, so what the screen shows may change
 *   meanwhile, and touches neither the screen's meshes nor its mesher.
 * - Reads back one mesh at a time, so the page draws frames between them.
 * - Every buffer it makes is destroyed at its end, failed or not. Rejects
 *   where the GPU reports a fault, such as on a lost device.
 * @param bakePipelines The pipelines, from createBakePipelines().
 * @param cakeLayout The layout of the `cake` struct, from layoutOf().
 * @param device The device, from createDevice().
 * @param instances The instances, from createInstances(), their shapes traced.
 * @param mesherPipelines The pipelines, from createMesherPipelines().
 * @param values The copy of the cake's uniforms, as createCakeUniforms() in
 *   src/sdf/cake.js makes them, its topping opaque.
 * @returns The meshes, as glbOf() takes them: the faces in the order of
 *   `FACES`, then each decoration slot, with a candle's wick after it, then
 *   the scatter, each but those of which nothing is left.
 */
export const bakeMeshes = async ({
  bakePipelines,
  cakeLayout,
  device,
  instances,
  mesherPipelines,
  values,
}) => {
  const buffers = [];
  const createBuffer = (label, size, usage) => {
    const buffer = device.createBuffer({ label, size, usage });
    buffers.push(buffer);
    return buffer;
  };
  let faceMeshes = [];
  let mesher = null;
  try {
    const packed = new ArrayBuffer(cakeLayout.size);
    const floats = new Float32Array(packed);
    const ints = new Int32Array(packed);
    packUniforms(floats, ints, cakeLayout, values);
    const cakeBuffer = createBuffer(
      "export cake",
      cakeLayout.size,
      GPUBufferUsage.COPY_DST | GPUBufferUsage.UNIFORM,
    );
    device.queue.writeBuffer(cakeBuffer, 0, packed);
    const cakeBindGroup = device.createBindGroup({
      entries: [{ binding: 1, resource: { buffer: cakeBuffer } }],
      layout: bakePipelines.cakeBindGroupLayout,
    });

    // A new mesher has traced nothing, so its first update traces it all.
    await runChecked(device, () => {
      faceMeshes = createMeshes(device, EXPORT_DETAIL);
      mesher = createMesher({
        cakeLayout,
        cakeOffset: 0,
        device,
        meshes: faceMeshes,
        pipelines: mesherPipelines,
        uniformBuffer: cakeBuffer,
      });
      const encoder = device.createCommandEncoder();
      mesher.update(encoder, floats, ints, values);
      device.queue.submit([encoder.finish()]);
    });

    // Bakes a part's `count` vertices from `source`, reads them back, with
    // the indices where a buffer holds them, and gives what compactOf()
    // makes of them.
    const bakePart = async ({
      count,
      indexBuffer,
      indices,
      middle,
      pipeline,
      source,
      uniforms,
    }) => {
      const bakedBytes = count * BAKED_BYTES;
      const bakedBuffer = createBuffer(
        "baked vertices",
        bakedBytes,
        GPUBufferUsage.COPY_SRC | GPUBufferUsage.STORAGE,
      );
      const readBuffer = createBuffer(
        "read back",
        bakedBytes + (indexBuffer?.size ?? 0),
        GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      );
      const uniformBuffer = createBuffer(
        "bake uniforms",
        layoutOf(BAKE_UNIFORM_TABLE).size,
        GPUBufferUsage.COPY_DST | GPUBufferUsage.UNIFORM,
      );
      device.queue.writeBuffer(uniformBuffer, 0, packBake(uniforms));
      await runChecked(device, () => {
        const bindGroup = device.createBindGroup({
          entries: [uniformBuffer, source, bakedBuffer].map(
            (buffer, binding) => ({ binding, resource: { buffer } }),
          ),
          layout: bakePipelines.partBindGroupLayout,
        });
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginComputePass();
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, cakeBindGroup);
        pass.setBindGroup(1, bindGroup);
        pass.dispatchWorkgroups(Math.ceil(count / WORKGROUP_SIZE));
        pass.end();
        encoder.copyBufferToBuffer(bakedBuffer, 0, readBuffer, 0, bakedBytes);
        if (indexBuffer !== undefined) {
          encoder.copyBufferToBuffer(
            indexBuffer,
            0,
            readBuffer,
            bakedBytes,
            indexBuffer.size,
          );
        }
        device.queue.submit([encoder.finish()]);
      });
      await readBuffer.mapAsync(GPUMapMode.READ);
      const range = readBuffer.getMappedRange();
      const compacted = compactOf(
        indices ?? new Uint32Array(range, bakedBytes),
        middle,
        new Float32Array(range, 0, count * BAKED_FLOATS),
      );
      readBuffer.unmap();
      return compacted;
    };

    const meshes = [];
    const addMesh = (name, metalness, compacted) => {
      if (compacted !== null) meshes.push({ ...compacted, metalness, name });
    };

    for (const { face, indexBuffer, isDrawn, vertexBuffer } of faceMeshes) {
      if (!isDrawn) continue;
      const isPlate = face.part === "plate";
      let made = isSheet(face) ? BAKE_SHEET : BAKE_STACK;
      if (isPlate) made = BAKE_PLATE;
      addMesh(
        face.name,
        isPlate ? values.plateMetalness.value : 0,
        await bakePart({
          count: vertexCountOf(face),
          indexBuffer,
          middle: (face.rows / 2) * vertexColumnsOf(face) + face.columns / 2,
          pipeline: bakePipelines.facePipeline,
          source: vertexBuffer,
          uniforms: { made },
        }),
      );
    }

    // Bakes a shape's mesh, `items` times over.
    const bakeInstances = async (
      name,
      { firstVertex, grid },
      items,
      uniforms,
    ) => {
      const vertexCount = vertexCountOf(grid);
      const gridIndices = gridIndicesOf(grid);
      const indices = new Uint32Array(items * gridIndices.length);
      for (let item = 0; item < items; item++) {
        const offset = item * gridIndices.length;
        for (let index = 0; index < gridIndices.length; index++) {
          indices[offset + index] = item * vertexCount + gridIndices[index];
        }
      }
      addMesh(
        name,
        0,
        await bakePart({
          count: items * vertexCount,
          indices,
          middle: (grid.rows / 2) * grid.columns + grid.columns / 2,
          pipeline: bakePipelines.instancePipeline,
          source: instances.vertexBuffer,
          uniforms: { ...uniforms, firstVertex, vertexCount },
        }),
      );
    };

    const kinds = values.decorationKinds.value;
    for (let slot = 0; slot < values.decorationCount.value; slot++) {
      if (!isSlotDrawn(slot, values)) continue;
      const kind = kinds[2 * slot];
      await bakeInstances(
        `${DECORATION_KINDS[kind - 1].name}${slot}`,
        SHAPE_LAYOUT.kinds[kind],
        1,
        { made: BAKE_SLOT, slot },
      );
      if (kind !== CANDLE_KIND) continue;
      await bakeInstances(`wick${slot}`, SHAPE_LAYOUT.wick, 1, {
        made: BAKE_WICK,
        slot,
      });
    }
    const halfCells = scatterHalfCellsOf(values);
    if (halfCells > 0) {
      const kind = values.scatterKind.value;
      await bakeInstances(
        DECORATION_KINDS[kind - 1].name,
        SHAPE_LAYOUT.scatter[kind],
        4 * halfCells * halfCells,
        { halfCells, made: BAKE_CELLS },
      );
    }
    return meshes;
  } finally {
    mesher?.dispose();
    for (const { indexBuffer, vertexBuffer } of faceMeshes) {
      indexBuffer.destroy();
      vertexBuffer.destroy();
    }
    for (const buffer of buffers) buffer.destroy();
  }
};

// Packs the bake's uniforms, those not given as 0, into a new ArrayBuffer.
const packBake = ({
  firstVertex = 0,
  halfCells = 0,
  made,
  slot = 0,
  vertexCount = 0,
}) => {
  const layout = layoutOf(BAKE_UNIFORM_TABLE);
  const packed = new ArrayBuffer(layout.size);
  packUniforms(new Float32Array(packed), new Int32Array(packed), layout, {
    firstVertex: { value: firstVertex },
    halfCells: { value: halfCells },
    made: { value: made },
    slot: { value: slot },
    vertexCount: { value: vertexCount },
  });
  return packed;
};

// Runs what encodes and submits some work, and rejects where the GPU reports
// a fault in it, which would otherwise leave a buffer of zeros and so a mesh
// missing from the file. The scope opens and closes in one turn, so it holds
// no frame's work.
const runChecked = async (device, work) => {
  device.pushErrorScope("validation");
  let fault;
  try {
    work();
  } finally {
    fault = device.popErrorScope();
  }
  const error = await fault;
  if (error !== null) throw new Error(error.message);
};
