import { createShaderModule } from "../device.js";
import { indexCountOf, isSheet, VERTEX_BYTES } from "./faces.js";
import { meshShaderWgsl } from "./shader.js";

const DEPTH_FORMAT = "depth24plus";
const FAR_DEPTH = 1; // the far plane's depth in WebGPU's clip space
const NORMAL_OFFSET_BYTES = 16; // a vertex's normal follows its position
const SAMPLE_COUNT = 4; // a pixel, for antialiasing
const TRIANGLE_VERTEX_COUNT = 3; // one triangle covers the viewport

/** #### Creates the mesh view's render pass
 * - Draws the empty ground, then every mesh that is drawn, antialiased, with
 *   no face culled, as a cut lets the inside of the outside show.
 * - Compiles its pipelines without blocking the page, and rejects where the
 *   shader or a pipeline is invalid.
 * @param bindGroup The bind group of the `frame` and `cake` uniforms.
 * @param bindGroupLayout The layout `bindGroup` was made with.
 * @param device The device, from createDevice().
 * @param format The texture format of the view it draws to.
 * @param meshes The meshes, from createMeshes().
 * @returns `draw`, which takes a GPUCommandEncoder and the GPUTextureView to
 *   draw to, and encodes the pass; and `resize`, which takes the canvas's
 *   size in pixels, as the pass's own textures must have it, and must be
 *   called before the first draw.
 */
export const createMeshPass = async ({
  bindGroup,
  bindGroupLayout,
  device,
  format,
  meshes,
}) => {
  const module = await createShaderModule(meshShaderWgsl, device, "mesh");
  const layout = device.createPipelineLayout({
    bindGroupLayouts: [bindGroupLayout],
  });
  const createPipeline = (fragmentName, vertex, depthStencil) =>
    device.createRenderPipelineAsync({
      depthStencil: { ...depthStencil, format: DEPTH_FORMAT },
      fragment: { entryPoint: fragmentName, module, targets: [{ format }] },
      label: `mesh ${fragmentName}`,
      layout,
      multisample: { count: SAMPLE_COUNT },
      vertex: { ...vertex, module },
    });
  const createFacePipeline = (fragmentName) =>
    createPipeline(
      fragmentName,
      {
        buffers: [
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
        ],
        entryPoint: "faceVertexMain",
      },
      { depthCompare: "less-equal", depthWriteEnabled: true },
    );
  const [emptyPipeline, platePipeline, sheetPipeline, stackPipeline] =
    await Promise.all([
      createPipeline(
        "emptyFragmentMain",
        { entryPoint: "emptyVertexMain" },
        { depthCompare: "always", depthWriteEnabled: false },
      ),
      createFacePipeline("plateFragmentMain"),
      createFacePipeline("sheetFragmentMain"),
      createFacePipeline("stackFragmentMain"),
    ]);
  const pipelines = meshes.map(({ face }) => {
    if (face.part === "plate") return platePipeline;
    return isSheet(face) ? sheetPipeline : stackPipeline;
  });

  // Made once, with the views replaced as they change, so a draw allocates
  // none. Only the resolved picture is kept.
  const colorAttachment = {
    clearValue: { r: 0, g: 0, b: 0, a: 0 },
    loadOp: "clear",
    resolveTarget: null,
    storeOp: "discard",
    view: null,
  };
  const depthStencilAttachment = {
    depthClearValue: FAR_DEPTH,
    depthLoadOp: "clear",
    depthStoreOp: "discard",
    view: null,
  };
  const passDescriptor = {
    colorAttachments: [colorAttachment],
    depthStencilAttachment,
  };
  let colorTexture = null;
  let depthTexture = null;

  return {
    draw: (encoder, view) => {
      colorAttachment.resolveTarget = view;
      const pass = encoder.beginRenderPass(passDescriptor);
      pass.setBindGroup(0, bindGroup);
      pass.setPipeline(emptyPipeline);
      pass.draw(TRIANGLE_VERTEX_COUNT);
      for (let index = 0; index < meshes.length; index++) {
        const { face, indexBuffer, isDrawn, vertexBuffer } = meshes[index];
        if (!isDrawn) continue;
        pass.setPipeline(pipelines[index]);
        pass.setVertexBuffer(0, vertexBuffer);
        pass.setIndexBuffer(indexBuffer, "uint32");
        pass.drawIndexed(indexCountOf(face));
      }
      pass.end();
    },
    resize: (width, height) => {
      if (colorTexture?.width === width && colorTexture.height === height) {
        return;
      }
      colorTexture?.destroy();
      depthTexture?.destroy();
      const createTexture = (label, textureFormat) =>
        device.createTexture({
          format: textureFormat,
          label,
          sampleCount: SAMPLE_COUNT,
          size: [width, height],
          usage: GPUTextureUsage.RENDER_ATTACHMENT,
        });
      colorTexture = createTexture("mesh color", format);
      depthTexture = createTexture("mesh depth", DEPTH_FORMAT);
      colorAttachment.view = colorTexture.createView();
      depthStencilAttachment.view = depthTexture.createView();
    },
  };
};
