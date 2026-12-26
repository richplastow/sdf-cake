/**
 * @fileoverview
 * The WebGPU renderer, the entry of its own chunk, which src/main.js imports
 * only when the engine is first switched to it: it draws the same scene as
 * the WebGL renderer, from the same camera, lights and cake uniforms, on a
 * canvas of its own.
 */

import { createCakeUniforms } from "../sdf/cake.js";
import { createDevice } from "./device.js";
import { createMarchPass } from "./march/pass.js";
import {
  CAKE_UNIFORM_TABLE,
  FRAME_UNIFORM_TABLE,
  layoutOf,
  packUniforms,
  roundUpTo,
} from "./uniforms.js";

// The alignment of a uniform binding's offset, in bytes, that every device
// takes: WebGPU's default `minUniformBufferOffsetAlignment`,
// https://www.w3.org/TR/webgpu/#limits.
const UNIFORM_OFFSET_ALIGNMENT_BYTES = 256;

/** #### Creates the WebGPU renderer, once its pipeline has compiled
 * - Reads the cake's values from the quad material's own uniforms, which
 *   writeCakeUniforms() and setLightsForColorScheme() keep writing, and the
 *   lights from the light objects, as only the WebGL renderer fills the
 *   material's light uniforms.
 * - Rejects, with nothing left behind, where the device or a pipeline cannot
 *   be made.
 * @param camera The PerspectiveCamera, a descendant of `scene`.
 * @param canvas The canvas to draw to.
 * @param lights The `back`, `fill`, `key`, `plate` and `plateFill` lights,
 *   from createLights().
 * @param onDeviceLost Called with the browser's message when the device is
 *   lost, after which the renderer draws nothing.
 * @param scene The Scene that holds the camera and the lights.
 * @param uniforms The quad material's uniforms.
 * @returns `dispose`, which frees all it made; `draw`, which draws one frame;
 *   and `resize`, which takes the canvas's width and height, in CSS pixels,
 *   and the pixel ratio to draw at, and sizes the canvas.
 */
export const createWebgpuRenderer = async ({
  camera,
  canvas,
  lights,
  onDeviceLost,
  scene,
  uniforms,
}) => {
  reportTableDrift();
  const { context, device, dispose, format } = await createDevice({
    canvas,
    onDeviceLost,
  });

  // One buffer holds both structs, and one ArrayBuffer their packed values.
  const frameLayout = layoutOf(FRAME_UNIFORM_TABLE);
  const cakeLayout = layoutOf(CAKE_UNIFORM_TABLE);
  const cakeOffset = roundUpTo(
    UNIFORM_OFFSET_ALIGNMENT_BYTES,
    frameLayout.size,
  );
  const packed = new ArrayBuffer(cakeOffset + cakeLayout.size);
  const frameLength = frameLayout.size / Float32Array.BYTES_PER_ELEMENT;
  const frameFloats = new Float32Array(packed, 0, frameLength);
  const frameInts = new Int32Array(packed, 0, frameLength);
  const cakeFloats = new Float32Array(packed, cakeOffset);
  const cakeInts = new Int32Array(packed, cakeOffset);
  const uniformBuffer = device.createBuffer({
    label: "uniforms",
    size: packed.byteLength,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.UNIFORM,
  });
  // Named here, not inferred from a shader, as an inferred layout drops the
  // bindings its shader does not read.
  const bindGroupLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, buffer: {}, visibility: GPUShaderStage.FRAGMENT },
      { binding: 1, buffer: {}, visibility: GPUShaderStage.FRAGMENT },
    ],
    label: "uniforms",
  });
  const bindGroup = device.createBindGroup({
    entries: [
      {
        binding: 0,
        resource: { buffer: uniformBuffer, size: frameLayout.size },
      },
      {
        binding: 1,
        resource: {
          buffer: uniformBuffer,
          offset: cakeOffset,
          size: cakeLayout.size,
        },
      },
    ],
    label: "uniforms",
    layout: bindGroupLayout,
  });
  const frameValues = createFrameValues(camera, uniforms);

  let marchPass;
  try {
    marchPass = await createMarchPass({
      bindGroup,
      bindGroupLayout,
      device,
      format,
    });
  } catch (error) {
    dispose();
    throw error;
  }

  const commandBuffers = [null]; // submitted each frame, its entry replaced

  return {
    dispose,
    draw: () => {
      scene.updateMatrixWorld();
      writeLights(frameValues, lights);
      frameValues.drawingBufferSize.value[0] = canvas.width;
      frameValues.drawingBufferSize.value[1] = canvas.height;
      packUniforms(frameFloats, frameInts, frameLayout, frameValues);
      packUniforms(cakeFloats, cakeInts, cakeLayout, uniforms);
      device.queue.writeBuffer(uniformBuffer, 0, packed);
      const encoder = device.createCommandEncoder();
      marchPass.draw(encoder, context.getCurrentTexture().createView());
      commandBuffers[0] = encoder.finish();
      device.queue.submit(commandBuffers);
    },
    resize: (width, height, pixelRatio) => {
      // Floored, as WebGLRenderer.setSize() does, so both canvases match.
      canvas.width = Math.max(Math.floor(width * pixelRatio), 1);
      canvas.height = Math.max(Math.floor(height * pixelRatio), 1);
    },
  };
};

// Gives the values of FRAME_UNIFORM_TABLE, made once. The camera's matrices
// and the material's uniforms are held by reference, so they are read live;
// the flat arrays are written each frame.
const createFrameValues = (camera, uniforms) => ({
  cameraProjectionMatrixInverse: { value: camera.projectionMatrixInverse },
  cameraWorldMatrix: { value: camera.matrixWorld },
  colorSchemeBlend: uniforms.colorSchemeBlend,
  directionalLightColors: { value: new Float32Array(16) },
  directionalLightDirections: { value: new Float32Array(16) },
  drawingBufferSize: { value: new Float32Array(2) },
  grazingDim: uniforms.grazingDim,
  hemisphereDirection: { value: new Float32Array(3) },
  hemisphereGroundColor: { value: new Float32Array(3) },
  hemisphereSkyColor: { value: new Float32Array(3) },
  sheenTint: uniforms.sheenTint,
  viewportAspect: uniforms.viewportAspect,
});

// Reports any uniform of the cake that its table lacks or no longer has.
const reportTableDrift = () => {
  const declared = Object.keys(createCakeUniforms());
  const listed = CAKE_UNIFORM_TABLE.map(([name]) => name);
  const missing = declared.filter((name) => !listed.includes(name));
  const unknown = listed.filter((name) => !declared.includes(name));
  if (missing.length === 0 && unknown.length === 0) return;
  console.error(
    `CAKE_UNIFORM_TABLE lacks [${missing}] and wrongly has [${unknown}]`,
  );
};

// Writes a light's colour times its intensity, in linear space.
const writeColor = (color, intensity, offset, target) => {
  target[offset] = color.r * intensity;
  target[offset + 1] = color.g * intensity;
  target[offset + 2] = color.b * intensity;
};

// Writes the unit vector from one object's world position to another's, or
// from the world's origin where `from` is null. A matrix's last column, its
// elements 12 to 14, is the position.
const writeDirection = (from, offset, target, to) => {
  const end = to.matrixWorld.elements;
  const start = from === null ? null : from.matrixWorld.elements;
  const x = end[12] - (start === null ? 0 : start[12]);
  const y = end[13] - (start === null ? 0 : start[13]);
  const z = end[14] - (start === null ? 0 : start[14]);
  const length = Math.hypot(x, y, z);
  target[offset] = x / length;
  target[offset + 1] = y / length;
  target[offset + 2] = z / length;
};

// Writes the directional light at an index, as setup() and setupView() in
// Three.js r187's src/renderers/webgl/WebGLLights.js work it out, but in
// world space, not view space.
const writeDirectionalLight = (frameValues, index, light) => {
  const offset = 4 * index;
  writeColor(
    light.color,
    light.intensity,
    offset,
    frameValues.directionalLightColors.value,
  );
  writeDirection(
    light.target,
    offset,
    frameValues.directionalLightDirections.value,
    light,
  );
};

// Writes every light, once the scene's world matrices are up to date.
const writeLights = (frameValues, { back, fill, key, plate, plateFill }) => {
  writeDirectionalLight(frameValues, 0, key);
  writeDirectionalLight(frameValues, 1, back);
  writeDirectionalLight(frameValues, 2, plate);
  writeDirectionalLight(frameValues, 3, plateFill);
  writeDirection(null, 0, frameValues.hemisphereDirection.value, fill);
  writeColor(
    fill.groundColor,
    fill.intensity,
    0,
    frameValues.hemisphereGroundColor.value,
  );
  writeColor(
    fill.color,
    fill.intensity,
    0,
    frameValues.hemisphereSkyColor.value,
  );
};
