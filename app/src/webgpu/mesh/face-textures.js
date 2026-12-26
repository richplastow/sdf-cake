/**
 * @fileoverview
 * The faces' textures: each baked face's shading, computed from the cake's
 * field once, when the cake comes to rest, and kept, so that a still cake is
 * drawn with no read of the field. bake-schedule.js says when a face is
 * baked, and shader.js holds the shaders that bake it and that draw it.
 */

import { createShaderModule } from "../device.js";
import {
  componentTypesOf,
  CUT_UNIFORMS,
  haveComponentsChanged,
  NON_BAKE_UNIFORMS,
} from "../uniforms.js";
import {
  BAKE_SETTLE_TOLERANCE,
  BAKE_STALE_TOLERANCE,
  createBakeSchedule,
  stepBakeSchedule,
} from "./bake-schedule.js";
import { bakeSizeOf } from "./detail.js";
import { isBakedFace, isSheet } from "./faces.js";
import { createUncutCake } from "./mesher.js";

// The textures of a face, as BakeOutput in shader.js writes them: 14 bytes a
// texel, and 18 of the 32 bytes a sample that WebGPU lets one pass write,
// https://www.w3.org/TR/webgpu/#limits. The normal is a half float, as 8 bits
// would show as bands in a glossy highlight.
const TEXTURE_FORMATS = ["rgba8unorm-srgb", "rgba16float", "rg8unorm"];
// The most samples taken along a slanted surface, each of a smaller mipmap.
// Near the axis a texel spans far less angle than radius, and with 1 the
// angle alone chose the mipmap, which blurred the middle of the top.
const MAX_ANISOTROPY = 4;
const TRIANGLE_VERTEX_COUNT = 3; // one triangle covers the target

// Fills one level of a face's three mipmaps from the level above it. Where a
// side is halved, its middle lies between four texels, which the sampler
// averages. The material id is averaged too, to no meaning, as it is only
// ever read from the largest level.
const mipmapWgsl = /* wgsl */ `
  struct MipmapVertexOutput {
    @builtin(position) position: vec4f,
    @location(0) uv: vec2f,
  }

  struct MipmapOutput {
    @location(0) color: vec4f,
    @location(1) normal: vec4f,
    @location(2) finish: vec2f,
  }

  @group(0) @binding(0) var colorAbove: texture_2d<f32>;
  @group(0) @binding(1) var normalAbove: texture_2d<f32>;
  @group(0) @binding(2) var finishAbove: texture_2d<f32>;
  @group(0) @binding(3) var mipmapSampler: sampler;

  // One triangle that covers the level, whose v runs down.
  @vertex
  fn mipmapVertexMain(
    @builtin(vertex_index) index: u32
  ) -> MipmapVertexOutput {
    let uv =
      vec2f(select(0.0, 2.0, index == 1u), select(0.0, 2.0, index == 2u));
    return MipmapVertexOutput(
      vec4f(2.0 * uv.x - 1.0, 1.0 - 2.0 * uv.y, 0.0, 1.0),
      uv
    );
  }

  @fragment
  fn mipmapFragmentMain(input: MipmapVertexOutput) -> MipmapOutput {
    return MipmapOutput(
      textureSampleLevel(colorAbove, mipmapSampler, input.uv, 0.0),
      textureSampleLevel(normalAbove, mipmapSampler, input.uv, 0.0),
      textureSampleLevel(finishAbove, mipmapSampler, input.uv, 0.0).xy
    );
  }
`;

/** #### Creates the baked faces' textures, and the passes that fill them
 * - Compiles one pipeline at a time, as createMeshPass() in pass.js does, and
 *   rejects where a shader or a pipeline is invalid.
 * - A traced face is baked from a copy of the cake's uniforms with nothing
 *   eaten, as it was traced, or the slice would be baked into it. The copy is
 *   not the mesher's, which is not written when only a colour changes. A
 *   sheet stands on the cut, so it is baked from the live ones.
 * @param bindGroupLayout The layout of the `frame` and `cake` uniforms.
 * @param cakeLayout The layout of the `cake` struct, from layoutOf().
 * @param cakeOffset Where the struct starts in `uniformBuffer`, in bytes.
 * @param device The device, from createDevice().
 * @param faceBuffers Each face's uniform buffer, from createMesher().
 * @param frameLayout The layout of the `frame` struct, from layoutOf().
 * @param level The level of detail, as bakeSizeOf() in detail.js takes it.
 * @param meshes The meshes, from createMeshes(), whose `isBaked` it sets.
 * @param module The mesh view's shader module, which holds the bakes' entry
 *   points.
 * @param uniformBuffer The buffer that holds both live structs.
 * @returns `bindGroupLayout`, that of a baked face's draw, for group 2;
 *   `bindGroups`, each mesh's bind group for it, `null` for the glaze
 *   shell's, replaced in place by `resize`; `counts`, whose `bakeCount` is how
 *   many faces have been baked; `resize`, which takes a new level of detail,
 *   frees the textures and makes them afresh, and must follow
 *   resizeMeshes(), whose vertices they are baked from, and never fall
 *   between encoding a frame and submitting it; and `update`, which takes the
 *   seconds since the last frame, a GPUCommandEncoder and the packed cake
 *   uniforms as a Float32Array and an Int32Array, says which meshes are baked
 *   this frame, and encodes the bake of any that is due. It must follow the
 *   mesher's update, which writes the vertices.
 */
export const createFaceTextures = async ({
  bindGroupLayout: uniformsLayout,
  cakeLayout,
  cakeOffset,
  device,
  faceBuffers,
  frameLayout,
  level: firstLevel,
  meshes,
  module,
  uniformBuffer,
}) => {
  const visibility = GPUShaderStage.FRAGMENT;
  const textureEntriesFrom = (first) =>
    TEXTURE_FORMATS.map((_format, index) => ({
      binding: first + index,
      texture: {},
      visibility,
    }));
  const bakeLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, buffer: {}, visibility },
      { binding: 1, buffer: { type: "read-only-storage" }, visibility },
    ],
    label: "face bake",
  });
  const drawLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, buffer: {}, visibility },
      ...textureEntriesFrom(1),
      { binding: 4, sampler: {}, visibility },
    ],
    label: "face textures",
  });
  const mipmapLayout = device.createBindGroupLayout({
    entries: [
      ...textureEntriesFrom(0),
      { binding: 3, sampler: {}, visibility },
    ],
    label: "face mipmap",
  });

  const createPipeline = (
    pipelineModule,
    vertexName,
    fragmentName,
    bindGroupLayouts,
  ) =>
    device.createRenderPipelineAsync({
      fragment: {
        entryPoint: fragmentName,
        module: pipelineModule,
        targets: TEXTURE_FORMATS.map((format) => ({ format })),
      },
      label: `face ${fragmentName}`,
      layout: device.createPipelineLayout({ bindGroupLayouts }),
      vertex: { entryPoint: vertexName, module: pipelineModule },
    });
  const createBakePipeline = (fragmentName) =>
    createPipeline(module, "bakeVertexMain", fragmentName, [
      uniformsLayout,
      bakeLayout,
    ]);
  const stackPipeline = await createBakePipeline("stackBakeMain");
  const platePipeline = await createBakePipeline("plateBakeMain");
  const beneathPipeline = await createBakePipeline("beneathBakeMain");
  const mipmapPipeline = await createPipeline(
    await createShaderModule(mipmapWgsl, device, "face mipmap"),
    "mipmapVertexMain",
    "mipmapFragmentMain",
    [mipmapLayout],
  );

  const createSampler = (addressModeU) =>
    device.createSampler({
      addressModeU,
      magFilter: "linear",
      maxAnisotropy: MAX_ANISOTROPY,
      minFilter: "linear",
      mipmapFilter: "linear",
    });
  // A traced face's angles go the whole way round.
  const roundSampler = createSampler("repeat");
  const sheetSampler = createSampler("clamp-to-edge");

  const uncut = createUncutCake(cakeLayout, device);
  const createUniformsBindGroup = (buffer, offset) =>
    device.createBindGroup({
      entries: [
        {
          binding: 0,
          resource: { buffer: uniformBuffer, size: frameLayout.size },
        },
        { binding: 1, resource: { buffer, offset, size: cakeLayout.size } },
      ],
      label: "face bake uniforms",
      layout: uniformsLayout,
    });
  const liveUniforms = createUniformsBindGroup(uniformBuffer, cakeOffset);
  const uncutUniforms = createUniformsBindGroup(uncut.buffer, 0);

  // Makes a face's textures, and all that its bakes and its draws take, so
  // that a frame allocates none of it. `mipmaps` holds each level but the
  // largest: the pass that fills it, and the level above, which it reads.
  const createEntry = (mesh, index, level) => {
    const { width, height } = bakeSizeOf(mesh.face, level);
    const mipLevelCount = Math.floor(Math.log2(Math.max(width, height))) + 1;
    const textures = TEXTURE_FORMATS.map((format) =>
      device.createTexture({
        format,
        label: `${mesh.face.name} ${format}`,
        mipLevelCount,
        size: [width, height],
        usage:
          GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      }),
    );
    const viewsOf = (baseMipLevel) =>
      textures.map((texture) =>
        texture.createView({ baseMipLevel, mipLevelCount: 1 }),
      );
    const passOf = (views) => ({
      colorAttachments: views.map((view) => ({
        clearValue: { r: 0, g: 0, b: 0, a: 0 },
        loadOp: "clear",
        storeOp: "store",
        view,
      })),
      label: `${mesh.face.name} bake`,
    });
    const levelViews = Array.from({ length: mipLevelCount }, (_, mipLevel) =>
      viewsOf(mipLevel),
    );
    const faceEntry = { binding: 0, resource: { buffer: faceBuffers[index] } };
    const sampler = isSheet(mesh.face) ? sheetSampler : roundSampler;
    return {
      bakeBindGroup: device.createBindGroup({
        entries: [
          faceEntry,
          { binding: 1, resource: { buffer: mesh.vertexBuffer } },
        ],
        label: `${mesh.face.name} bake`,
        layout: bakeLayout,
      }),
      bakePass: passOf(levelViews[0]),
      drawBindGroup: device.createBindGroup({
        entries: [
          faceEntry,
          ...textures.map((texture, textureIndex) => ({
            binding: 1 + textureIndex,
            resource: texture.createView(),
          })),
          { binding: 4, resource: sampler },
        ],
        label: `${mesh.face.name} textures`,
        layout: drawLayout,
      }),
      mipmaps: levelViews.slice(1).map((views, above) => ({
        bindGroup: device.createBindGroup({
          entries: [
            ...levelViews[above].map((view, binding) => ({
              binding,
              resource: view,
            })),
            { binding: 3, resource: sheetSampler },
          ],
          label: `${mesh.face.name} mipmap`,
          layout: mipmapLayout,
        }),
        pass: passOf(views),
      })),
      textures,
    };
  };
  const createEntries = (level) =>
    meshes.map((mesh, index) =>
      isBakedFace(mesh.face) ? createEntry(mesh, index, level) : null,
    );
  let entries = createEntries(firstLevel);
  const bindGroups = entries.map((entry) => entry?.drawBindGroup ?? null);

  // The uniforms a sheet's shading reads, and a traced face's, which is baked
  // uncut.
  const sheetNames = cakeLayout.entries
    .map(({ name }) => name)
    .filter((name) => !NON_BAKE_UNIFORMS.includes(name));
  const tracedNames = sheetNames.filter((name) => !CUT_UNIFORMS.includes(name));
  const createKept = () => {
    const floats = new Float32Array(
      cakeLayout.size / Float32Array.BYTES_PER_ELEMENT,
    );
    return { floats, ints: new Int32Array(floats.buffer) };
  };
  const createHold = (names) => ({
    ...createKept(), // the uniforms as the hold began
    hasMoved: false,
    types: componentTypesOf(cakeLayout, names),
  });
  const sheetHold = createHold(sheetNames);
  const tracedHold = createHold(tracedNames);
  const holds = meshes.map(({ face }) =>
    isSheet(face) ? sheetHold : tracedHold,
  );
  // What each face was last baked with.
  const baked = meshes.map(() => ({ ...createKept(), isGlazed: false }));
  const schedule = createBakeSchedule(meshes.length);
  let isResized = false;
  const counts = { bakeCount: 0 };

  // Begins a hold afresh where a value has moved since it began, so that a
  // slow drift is never taken for rest.
  const stepHold = (floats, hold, ints) => {
    hold.hasMoved = haveComponentsChanged(
      floats,
      ints,
      hold.floats,
      hold.ints,
      BAKE_SETTLE_TOLERANCE,
      hold.types,
    );
    if (hold.hasMoved) hold.floats.set(floats);
  };

  // Tells whether a face differs from what it was baked with. The mesher
  // traces the stack with or without its topping as the glaze's threshold is
  // crossed, however small the step, so its textures follow.
  const isFaceChanged = (floats, index, ints) => {
    const { face, isGlazed } = meshes[index];
    const last = baked[index];
    const isBeneathGlaze = face.part === "stack" && !isSheet(face);
    return (
      isResized ||
      (isBeneathGlaze && isGlazed !== last.isGlazed) ||
      haveComponentsChanged(
        floats,
        ints,
        last.floats,
        last.ints,
        BAKE_STALE_TOLERANCE,
        holds[index].types,
      )
    );
  };

  const fill = (bindGroup, encoder, pass, pipeline, uniforms) => {
    const renderPass = encoder.beginRenderPass(pass);
    renderPass.setPipeline(pipeline);
    if (uniforms === null) {
      renderPass.setBindGroup(0, bindGroup);
    } else {
      renderPass.setBindGroup(0, uniforms);
      renderPass.setBindGroup(1, bindGroup);
    }
    renderPass.draw(TRIANGLE_VERTEX_COUNT);
    renderPass.end();
  };

  // Encodes the bake of one face, then its mipmaps, each from the level above.
  const bake = (encoder, floats, index) => {
    const { face, isGlazed } = meshes[index];
    const { bakeBindGroup, bakePass, mipmaps } = entries[index];
    const isPlaced = isSheet(face);
    let pipeline = isGlazed && !isPlaced ? beneathPipeline : stackPipeline;
    if (face.part === "plate") pipeline = platePipeline;
    // One face is baked in a frame, and any more would share these values.
    if (!isPlaced) uncut.write(floats);
    fill(
      bakeBindGroup,
      encoder,
      bakePass,
      pipeline,
      isPlaced ? liveUniforms : uncutUniforms,
    );
    for (let level = 0; level < mipmaps.length; level++) {
      const { bindGroup, pass } = mipmaps[level];
      fill(bindGroup, encoder, pass, mipmapPipeline, null);
    }
    baked[index].floats.set(floats);
    baked[index].isGlazed = isGlazed;
    counts.bakeCount++;
  };

  return {
    bindGroupLayout: drawLayout,
    bindGroups,
    counts,
    resize: (level) => {
      for (const entry of entries) {
        entry?.textures.forEach((texture) => texture.destroy());
      }
      entries = createEntries(level);
      entries.forEach((entry, index) => {
        bindGroups[index] = entry?.drawBindGroup ?? null;
      });
      isResized = true;
    },
    update: (deltaSeconds, encoder, floats, ints) => {
      stepHold(floats, sheetHold, ints);
      stepHold(floats, tracedHold, ints);
      for (let index = 0; index < meshes.length; index++) {
        const entry = schedule[index];
        entry.hasMoved = holds[index].hasMoved;
        entry.isDrawn = entries[index] !== null && meshes[index].isDrawn;
        // A stale face stays so until it is baked, so it is not compared.
        entry.isChanged = entry.isBaked && isFaceChanged(floats, index, ints);
      }
      isResized = false;
      stepBakeSchedule(deltaSeconds, schedule);
      for (let index = 0; index < meshes.length; index++) {
        if (schedule[index].isDue) bake(encoder, floats, index);
        meshes[index].isBaked = schedule[index].isBaked;
      }
    },
  };
};
