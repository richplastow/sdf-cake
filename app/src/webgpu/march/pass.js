import { createShaderModule } from "../device.js";
import { marchShaderWgsl } from "./shader.js";

const TRIANGLE_VERTEX_COUNT = 3; // one triangle covers the viewport

/** #### Creates the march view's render pass
 * - Compiles its pipeline without blocking the page, and rejects where the
 *   shader or the pipeline is invalid.
 * @param bindGroup The bind group of the `frame` and `cake` uniforms.
 * @param bindGroupLayout The layout `bindGroup` was made with.
 * @param device The device, from createDevice().
 * @param format The texture format of the view it draws to.
 * @returns `draw`, which takes a GPUCommandEncoder and the GPUTextureView to
 *   draw to, and encodes the pass.
 */
export const createMarchPass = async ({
  bindGroup,
  bindGroupLayout,
  device,
  format,
}) => {
  const module = await createShaderModule(marchShaderWgsl, device, "march");
  const pipeline = await device.createRenderPipelineAsync({
    fragment: { entryPoint: "fragmentMain", module, targets: [{ format }] },
    label: "march",
    layout: device.createPipelineLayout({
      bindGroupLayouts: [bindGroupLayout],
    }),
    vertex: { entryPoint: "vertexMain", module },
  });
  // Made once, with the view replaced each frame, so a draw allocates none.
  const colorAttachment = {
    clearValue: { r: 0, g: 0, b: 0, a: 0 },
    loadOp: "clear",
    storeOp: "store",
    view: null,
  };
  const passDescriptor = { colorAttachments: [colorAttachment] };

  return {
    draw: (encoder, view) => {
      colorAttachment.view = view;
      const pass = encoder.beginRenderPass(passDescriptor);
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(TRIANGLE_VERTEX_COUNT);
      pass.end();
    },
  };
};
