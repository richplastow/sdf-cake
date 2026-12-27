/**
 * @fileoverview
 * The mesh view's render passes, and what the colour pass draws to at each of
 * its two sample counts.
 */

import { VERTEX_BYTES } from "./faces.js";
import {
  createShadowMap,
  drawMeshes,
  pipelinesOfMeshes,
} from "./shadow-map.js";

// The stencil lets each sample take the glaze's colour only once.
const DEPTH_FORMAT = "depth24plus-stencil8";
const FAR_DEPTH = 1; // the far plane's depth in WebGPU's clip space
const NORMAL_OFFSET_BYTES = 16; // a vertex's normal follows its position
// Draws where the stencil is still as cleared, and then marks it.
const ONCE_STENCIL = { compare: "equal", passOp: "increment-clamp" };
// What is drawn is laid over what the target holds, by its alpha, with its
// colour premultiplied by it.
const PREMULTIPLIED_BLEND = {
  dstFactor: "one-minus-src-alpha",
  srcFactor: "one",
};
const SAMPLE_COUNT = 4; // a pixel, for antialiasing
const UNSAMPLED_COUNT = 1; // a pixel, with no antialiasing
const TRIANGLE_VERTEX_COUNT = 3; // one triangle covers the viewport

/** #### Creates the mesh view's render passes
 * - The first draws the key light's shadow map, in every frame, as the light
 *   turns with the viewer, unless `isShadowed` is false.
 * - The second draws the empty ground, then every mesh and decoration that is
 *   drawn, twice: its depth, less what is cut from it, and then the colour of
 *   the pixels whose depth is left, so each is shaded once: from its face's
 *   textures where the mesh's `isBaked` says so, and else from the field. No
 *   face is culled, as a cut lets the inside of the outside show. A
 *   translucent topping is then drawn last, as a shell over the cake beneath:
 *   its depth, and then its colour, blended, once a sample: the shell's two
 *   faces overlap, and where their depths tie both would pass.
 * - The second is antialiased while the cake rests, and draws one sample a
 *   pixel, straight to the view, while any face is shaded from the field:
 *   that shading is most of a frame's cost on a phone, antialiasing
 *   multiplies it, and a moving cake hides its jagged edges. A pipeline's
 *   sample count is fixed when it is made, and must be its pass's, so this
 *   takes a second set of the pass's pipelines, from `compileUnsampled`.
 * - Compiles its pipelines without blocking the page, and rejects where the
 *   shader or a pipeline is invalid. It compiles one at a time, never side by
 *   side: macOS's Metal compiler has aborted in LLVM's parsing of its own
 *   options, each time with two compiles running in it, which are taken to
 *   have collided (three crash reports, macOS 26, 26 December 2026).
 * @param bindGroup The bind group of the `frame` and `cake` uniforms.
 * @param bindGroupLayout The layout `bindGroup` was made with.
 * @param device The device, from createDevice().
 * @param faceTextures The faces' textures, from createFaceTextures(), or
 *   `null` where no face is ever baked, to measure what baking saves.
 * @param format The texture format of the view it draws to.
 * @param instances The decorations, from createInstances().
 * @param isAntialiased Whether the colour pass is antialiased while the cake
 *   rests: false only to measure what antialiasing costs, when every frame is
 *   drawn one sample a pixel.
 * @param isShadowed Whether the shadow map is drawn: false only where no
 *   pixel reads it, to measure what the shadow costs.
 * @param meshes The meshes, from createMeshes().
 * @param module The mesh view's shader module, of meshShaderWgsl.
 * @param shadowMapSize The shadow map's size, in texels along each side.
 * @returns `compileUnsampled`, which compiles the second set of pipelines,
 *   puts it into use once all of it is ready, every frame being antialiased
 *   until then, and rejects where one is invalid; or `null` where
 *   `isAntialiased` is false, which needs no second set; `draw`, which takes a
 *   GPUCommandEncoder, the GPUTextureView to draw to and how many faces are
 *   shaded from the field, encodes both passes, and gives the samples a pixel
 *   it drew; `resize`, which takes the canvas's size in pixels, as the colour
 *   pass's own textures must have it, and must be called before the first
 *   draw; and `resizeShadowMap`, which takes the shadow map's new size.
 */
export const createMeshPass = async ({
  bindGroup,
  bindGroupLayout,
  device,
  faceTextures,
  format,
  instances,
  isAntialiased,
  isShadowed,
  meshes,
  module,
  shadowMapSize,
}) => {
  const shadowMap = await createShadowMap({
    bindGroup,
    bindGroupLayout,
    device,
    instances,
    meshes,
    module,
    size: shadowMapSize,
  });
  const liveLayouts = [bindGroupLayout, shadowMap.mapBindGroupLayout];
  const liveLayout = device.createPipelineLayout({
    bindGroupLayouts: liveLayouts,
  });
  const bakedLayout =
    faceTextures === null
      ? null
      : device.createPipelineLayout({
          bindGroupLayouts: [...liveLayouts, faceTextures.bindGroupLayout],
        });
  const buffers = [
    {
      arrayStride: VERTEX_BYTES,
      attributes: [
        { format: "float32x4", offset: 0, shaderLocation: 0 },
        {
          format: "float32x4",
          offset: NORMAL_OFFSET_BYTES,
          shaderLocation: 1,
        },
      ],
    },
  ];
  // Makes every pipeline of the colour pass, one at a time.
  const createPipelines = async (sampleCount) => {
    const createPipeline = (
      fragmentName,
      target,
      vertex,
      depthStencil,
      layout = liveLayout,
    ) =>
      device.createRenderPipelineAsync({
        depthStencil: { ...depthStencil, format: DEPTH_FORMAT },
        fragment: {
          entryPoint: fragmentName,
          module,
          targets: [{ format, ...target }],
        },
        label: `mesh ${fragmentName}`,
        layout,
        multisample: { count: sampleCount },
        vertex: { ...vertex, module },
      });
    // Depth alone, with the cut's discards: the colour target is not written.
    const createCutPipeline = (fragmentName, entryPoint = "faceVertexMain") =>
      createPipeline(
        fragmentName,
        { writeMask: 0 },
        { buffers, entryPoint },
        { depthCompare: "less", depthWriteEnabled: true },
      );
    const createColorPipeline = (
      fragmentName,
      entryPoint = "faceVertexMain",
      target = {},
      stencil = {},
      layout = liveLayout,
    ) =>
      createPipeline(
        fragmentName,
        target,
        { buffers, entryPoint },
        { depthCompare: "equal", depthWriteEnabled: false, ...stencil },
        layout,
      );
    // Makes the pipelines instances.draw() takes. A decoration's depth and its
    // colour share a vertex entry point, so that the two depths agree.
    const createInstancePipelines = async (createOne) => ({
      cell: await createOne("cell"),
      flame: await createOne("flame"),
      slot: await createOne("slot"),
      wick: await createOne("wick"),
    });
    const empty = await createPipeline(
      "emptyFragmentMain",
      {},
      { entryPoint: "emptyVertexMain" },
      { depthCompare: "always", depthWriteEnabled: false },
    );
    const cuts = pipelinesOfMeshes(meshes, {
      glaze: null,
      plate: await createCutPipeline("plateCutMain"),
      sheet: await createCutPipeline("sheetCutMain"),
      stack: await createCutPipeline("stackCutMain"),
    });
    const instanceCuts = await createInstancePipelines((name) =>
      createCutPipeline("instanceCutMain", `${name}VertexMain`),
    );
    const stackColor = await createColorPipeline("stackFragmentMain");
    const plateColor = await createColorPipeline("plateFragmentMain");
    const colors = pipelinesOfMeshes(meshes, {
      glaze: null,
      plate: plateColor,
      sheet: stackColor,
      stack: stackColor,
    });
    const instanceColors = await createInstancePipelines((name) =>
      createColorPipeline(`${name}FragmentMain`, `${name}VertexMain`),
    );
    // The colour while the topping is a glaze shell, which leaves the stack's
    // faces, but not its cut faces, without their topping.
    const underGlazeColors = pipelinesOfMeshes(meshes, {
      glaze: null,
      plate: plateColor,
      sheet: stackColor,
      stack: await createColorPipeline("beneathFragmentMain"),
    });
    const baked =
      bakedLayout === null
        ? null
        : await createColorPipeline(
            "bakedFragmentMain",
            "faceVertexMain",
            {},
            {},
            bakedLayout,
          );
    const glazeCuts = pipelinesOfMeshes(meshes, {
      glaze: await createCutPipeline("glazeCutMain", "glazeVertexMain"),
      plate: null,
      sheet: null,
      stack: null,
    });
    const glazeColors = pipelinesOfMeshes(meshes, {
      glaze: await createColorPipeline(
        "glazeFragmentMain",
        "glazeVertexMain",
        { blend: { alpha: PREMULTIPLIED_BLEND, color: PREMULTIPLIED_BLEND } },
        // Both sides, as no face is culled.
        { stencilBack: ONCE_STENCIL, stencilFront: ONCE_STENCIL },
      ),
      plate: null,
      sheet: null,
      stack: null,
    });
    return {
      baked,
      colors,
      cuts,
      empty,
      glazeColors,
      glazeCuts,
      instanceColors,
      instanceCuts,
      underGlazeColors,
    };
  };

  const restingTarget = createTarget(
    device,
    format,
    isAntialiased ? SAMPLE_COUNT : UNSAMPLED_COUNT,
  );
  restingTarget.pipelines = await createPipelines(restingTarget.sampleCount);
  // Its pipelines stay `null` until compileUnsampled() has made them all.
  const changingTarget = isAntialiased
    ? createTarget(device, format, UNSAMPLED_COUNT)
    : restingTarget;
  // The pipeline that draws each face's colour this frame, filled in place.
  const facePipelines = meshes.map(() => null);
  const faceBindGroups = faceTextures?.bindGroups ?? null;

  return {
    compileUnsampled: isAntialiased
      ? async () => {
          changingTarget.pipelines = await createPipelines(UNSAMPLED_COUNT);
        }
      : null,
    draw: (encoder, view, liveFaceCount) => {
      if (isShadowed) shadowMap.draw(encoder);
      const target =
        liveFaceCount > 0 && changingTarget.pipelines !== null
          ? changingTarget
          : restingTarget;
      const { pipelines } = target;
      target.setView(view);
      const pass = encoder.beginRenderPass(target.passDescriptor);
      pass.setBindGroup(0, bindGroup);
      pass.setBindGroup(1, shadowMap.mapBindGroup);
      pass.setPipeline(pipelines.empty);
      pass.draw(TRIANGLE_VERTEX_COUNT);
      drawMeshes(meshes, pass, pipelines.cuts);
      instances.draw(pass, pipelines.instanceCuts);
      // The mesher sets every mesh's isGlazed alike.
      const livePipelines = meshes[0].isGlazed
        ? pipelines.underGlazeColors
        : pipelines.colors;
      for (let index = 0; index < meshes.length; index++) {
        facePipelines[index] = meshes[index].isBaked
          ? pipelines.baked
          : livePipelines[index];
      }
      drawMeshes(meshes, pass, facePipelines, faceBindGroups);
      instances.draw(pass, pipelines.instanceColors);
      // The glaze shell, drawn last over all that lies beneath it. While the
      // topping is not glazed, none of its meshes is drawn.
      drawMeshes(meshes, pass, pipelines.glazeCuts);
      drawMeshes(meshes, pass, pipelines.glazeColors);
      pass.end();
      return target.sampleCount;
    },
    resize: (width, height) => {
      restingTarget.resize(width, height);
      // The same target, already sized, where nothing is antialiased.
      changingTarget.resize(width, height);
    },
    resizeShadowMap: shadowMap.resize,
  };
};

// Makes what the colour pass draws to at one sample count, and holds the
// pipelines made for it, `null` until they are set. The descriptor is made
// once, with its views replaced as they change, so a draw allocates none.
// With several samples a pixel, only the picture resolved to the view is kept;
// with one there is nothing to resolve, and the pass draws to the view itself.
const createTarget = (device, format, sampleCount) => {
  const isResolved = sampleCount > UNSAMPLED_COUNT;
  const colorAttachment = {
    clearValue: { r: 0, g: 0, b: 0, a: 0 },
    loadOp: "clear",
    ...(isResolved && { resolveTarget: null }),
    storeOp: isResolved ? "discard" : "store",
    view: null,
  };
  const depthStencilAttachment = {
    depthClearValue: FAR_DEPTH,
    depthLoadOp: "clear",
    depthStoreOp: "discard",
    stencilClearValue: 0,
    stencilLoadOp: "clear",
    stencilStoreOp: "discard",
    view: null,
  };
  let colorTexture = null;
  let depthTexture = null;
  return {
    passDescriptor: {
      colorAttachments: [colorAttachment],
      depthStencilAttachment,
    },
    pipelines: null,
    resize: (width, height) => {
      if (depthTexture?.width === width && depthTexture.height === height) {
        return;
      }
      colorTexture?.destroy();
      depthTexture?.destroy();
      const createTexture = (label, textureFormat) =>
        device.createTexture({
          format: textureFormat,
          label,
          sampleCount,
          size: [width, height],
          usage: GPUTextureUsage.RENDER_ATTACHMENT,
        });
      depthTexture = createTexture("mesh depth", DEPTH_FORMAT);
      depthStencilAttachment.view = depthTexture.createView();
      if (isResolved) {
        colorTexture = createTexture("mesh color", format);
        colorAttachment.view = colorTexture.createView();
      }
    },
    sampleCount,
    setView: (view) => {
      if (isResolved) colorAttachment.resolveTarget = view;
      else colorAttachment.view = view;
    },
  };
};
