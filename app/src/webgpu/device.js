/**
 * @fileoverview
 * The WebGPU device and the canvas it draws to, with every way the browser
 * reports a fault: a shader's messages, a validation error and the device's
 * loss.
 */

const WGSL_MESSAGE_LOGGERS = {
  error: console.error,
  info: console.info,
  warning: console.warn,
};

/** #### Asks for a WebGPU device, and configures a canvas for it
 * - The canvas is premultiplied, as the WebGL one is, so the page shows
 *   through where a shader writes a clear pixel, and takes the browser's
 *   preferred format.
 * - Reports each validation error no scope captures with `console.error()`.
 * - Throws where the browser gives no adapter, device or canvas context.
 * @param canvas The canvas to draw to, which must hold no other context.
 * @param onDeviceLost Called with the browser's message when the device is
 *   lost, though not when `dispose` destroys it.
 * @returns `context`, the canvas's; `device`; `dispose`, which destroys the
 *   device and all made with it; and `format`, the canvas's texture format.
 */
export const createDevice = async ({ canvas, onDeviceLost }) => {
  const adapter = await navigator.gpu.requestAdapter();
  if (adapter === null) throw new Error("the browser gave no GPU adapter");
  const context = canvas.getContext("webgpu");
  if (context === null) throw new Error("the canvas gave no WebGPU context");
  const device = await adapter.requestDevice();
  device.addEventListener("uncapturederror", (event) => {
    // Cancelled, so the browser does not log the same error itself.
    event.preventDefault();
    console.error(`WebGPU: ${event.error.message}`);
  });
  device.lost.then(({ message, reason }) => {
    if (reason !== "destroyed") onDeviceLost(message);
  });
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ alphaMode: "premultiplied", device, format });
  return { context, device, dispose: () => device.destroy(), format };
};

/** #### Compiles a WGSL shader module, and reports all the compiler says
 * - Logs each message at its own level, with the module's name, the line and
 *   the column. An invalid module is still returned: a pipeline made from it
 *   then fails.
 * @param code The module's WGSL.
 * @param device The device, from createDevice().
 * @param label The module's name, for the messages.
 * @returns The GPUShaderModule, once its messages have been read.
 */
export const createShaderModule = async (code, device, label) => {
  const module = device.createShaderModule({ code, label });
  const { messages } = await module.getCompilationInfo();
  for (const { lineNum, linePos, message, type } of messages) {
    const place = `${label}, line ${lineNum}, column ${linePos}`;
    WGSL_MESSAGE_LOGGERS[type](`WGSL ${type} in ${place}: ${message}`);
  }
  return module;
};
