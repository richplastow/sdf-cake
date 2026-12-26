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
 *   face is culled, as a cut lets the inside of the outside show. It is
 *   antialiased, unless `isAntialiased` is false, when it draws one sample a
 *   pixel, straight to the view. A translucent topping is then drawn last, as
 *   a shell over the cake beneath: its depth, and then its colour, blended,
 *   once a sample: the shell's two faces overlap, and where their depths tie
 *   both would pass.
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
 * @param isAntialiased Whether the colour pass is antialiased: false only to
 *   measure what antialiasing costs.
 * @param isShadowed Whether the shadow map is drawn: false only where no
 *   pixel reads it, to measure what the shadow costs.
 * @param meshes The meshes, from createMeshes().
 * @param module The mesh view's shader module, of meshShaderWgsl.
 * @param shadowMapSize The shadow map's size, in texels along each side.
 * @returns `draw`, which takes a GPUCommandEncoder and the GPUTextureView to
 *   draw to, and encodes both passes; `resize`, which takes the canvas's size
 *   in pixels, as the colour pass's own textures must have it, and must be
 *   called before the first draw; and `resizeShadowMap`, which takes the
 *   shadow map's new size.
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
  const sampleCount = isAntialiased ? SAMPLE_COUNT : UNSAMPLED_COUNT;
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
  const emptyPipeline = await createPipeline(
    "emptyFragmentMain",
    {},
    { entryPoint: "emptyVertexMain" },
    { depthCompare: "always", depthWriteEnabled: false },
  );
  const cutPipelines = pipelinesOfMeshes(meshes, {
    glaze: null,
    plate: await createCutPipeline("plateCutMain"),
    sheet: await createCutPipeline("sheetCutMain"),
    stack: await createCutPipeline("stackCutMain"),
  });
  const instanceCutPipelines = await createInstancePipelines((name) =>
    createCutPipeline("instanceCutMain", `${name}VertexMain`),
  );
  const stackColor = await createColorPipeline("stackFragmentMain");
  const plateColor = await createColorPipeline("plateFragmentMain");
  const colorPipelines = pipelinesOfMeshes(meshes, {
    glaze: null,
    plate: plateColor,
    sheet: stackColor,
    stack: stackColor,
  });
  const instanceColorPipelines = await createInstancePipelines((name) =>
    createColorPipeline(`${name}FragmentMain`, `${name}VertexMain`),
  );
  // The colour while the topping is a glaze shell, which leaves the stack's
  // faces, but not its cut faces, without their topping.
  const underGlazeColorPipelines = pipelinesOfMeshes(meshes, {
    glaze: null,
    plate: plateColor,
    sheet: stackColor,
    stack: await createColorPipeline("beneathFragmentMain"),
  });
  const bakedPipeline =
    faceTextures === null
      ? null
      : await createColorPipeline(
          "bakedFragmentMain",
          "faceVertexMain",
          {},
          {},
          device.createPipelineLayout({
            bindGroupLayouts: [...liveLayouts, faceTextures.bindGroupLayout],
          }),
        );
  const glazeCutPipelines = pipelinesOfMeshes(meshes, {
    glaze: await createCutPipeline("glazeCutMain", "glazeVertexMain"),
    plate: null,
    sheet: null,
    stack: null,
  });
  const glazeColorPipelines = pipelinesOfMeshes(meshes, {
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

  // Made once, with the views replaced as they change, so a draw allocates
  // none. Only the resolved picture is kept; with no antialiasing there is
  // nothing to resolve, and the pass draws to the view itself.
  const colorAttachment = isAntialiased
    ? {
        clearValue: { r: 0, g: 0, b: 0, a: 0 },
        loadOp: "clear",
        resolveTarget: null,
        storeOp: "discard",
        view: null,
      }
    : {
        clearValue: { r: 0, g: 0, b: 0, a: 0 },
        loadOp: "clear",
        storeOp: "store",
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
  const passDescriptor = {
    colorAttachments: [colorAttachment],
    depthStencilAttachment,
  };
  // The pipeline that draws each face's colour this frame, filled in place.
  const facePipelines = meshes.map(() => null);
  const faceBindGroups = faceTextures?.bindGroups ?? null;
  let colorTexture = null;
  let depthTexture = null;

  return {
    draw: (encoder, view) => {
      if (isShadowed) shadowMap.draw(encoder);
      if (isAntialiased) colorAttachment.resolveTarget = view;
      else colorAttachment.view = view;
      const pass = encoder.beginRenderPass(passDescriptor);
      pass.setBindGroup(0, bindGroup);
      pass.setBindGroup(1, shadowMap.mapBindGroup);
      pass.setPipeline(emptyPipeline);
      pass.draw(TRIANGLE_VERTEX_COUNT);
      drawMeshes(meshes, pass, cutPipelines);
      instances.draw(pass, instanceCutPipelines);
      // The mesher sets every mesh's isGlazed alike.
      const livePipelines = meshes[0].isGlazed
        ? underGlazeColorPipelines
        : colorPipelines;
      for (let index = 0; index < meshes.length; index++) {
        facePipelines[index] = meshes[index].isBaked
          ? bakedPipeline
          : livePipelines[index];
      }
      drawMeshes(meshes, pass, facePipelines, faceBindGroups);
      instances.draw(pass, instanceColorPipelines);
      // The glaze shell, drawn last over all that lies beneath it. While the
      // topping is not glazed, none of its meshes is drawn.
      drawMeshes(meshes, pass, glazeCutPipelines);
      drawMeshes(meshes, pass, glazeColorPipelines);
      pass.end();
    },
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
      if (isAntialiased) {
        colorTexture = createTexture("mesh color", format);
        colorAttachment.view = colorTexture.createView();
      }
      depthStencilAttachment.view = depthTexture.createView();
    },
    resizeShadowMap: shadowMap.resize,
  };
};
