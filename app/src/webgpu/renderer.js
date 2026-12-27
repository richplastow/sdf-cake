/**
 * @fileoverview
 * The WebGPU renderer, the entry of its own chunk, which src/main.js imports
 * when the engine is first wanted, at the start where the browser supports it
 * and the query string does not ask for WebGL: it draws the same scene as the
 * WebGL renderer, from the same camera, lights and cake uniforms, on a canvas
 * of its own, by one of two views: the cake's field as triangles, at one of
 * four levels of detail, or marched for every pixel. It also writes the cake
 * as a GLB file, in either view.
 */

import { Matrix4 } from "three";
import { createCakeUniforms } from "../sdf/cake.js";
import { createDevice, createShaderModule } from "./device.js";
import { bakeMeshes, createBakePipelines } from "./export/bake.js";
import { glbOf } from "./export/glb.js";
import { createMarchPass } from "./march/pass.js";
import { detailSettingsOf } from "./mesh/detail.js";
import { createFaceTextures } from "./mesh/face-textures.js";
import { isBakedFace, scatterHalfCellsOf } from "./mesh/faces.js";
import { createInstances, traceShapes } from "./mesh/instances.js";
import {
  createMesher,
  createMesherPipelines,
  createMeshes,
  resizeMeshes,
} from "./mesh/mesher.js";
import { createMeshPass } from "./mesh/pass.js";
import { meshShaderWgsl } from "./mesh/shader.js";
import { writeKeyShadowMatrix } from "./mesh/shadow-map.js";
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
// Takes clip space with Three.js's depth, -1 to 1 between the near and far
// planes, to WebGPU's, 0 to 1: z' = (z + w) / 2,
// https://www.w3.org/TR/webgpu/#coordinate-systems.
const DEPTH_REMAP_MATRIX = new Matrix4().set(
  ...[1, 0, 0, 0],
  ...[0, 1, 0, 0],
  ...[0, 0, 0.5, 0.5],
  ...[0, 0, 0, 1],
);
// What an exported file says made it.
const GLB_GENERATOR = "sdf-cake";

/** #### Creates the WebGPU renderer, once its view's pipelines have compiled
 * - Reads the cake's values from the quad material's own uniforms, which
 *   writeCakeUniforms() and setLightsForColorScheme() keep writing, and the
 *   lights from the light objects, as only the WebGL renderer fills the
 *   material's light uniforms.
 * - Rejects, with nothing left behind, where the device or a pipeline cannot
 *   be made.
 * @param camera The PerspectiveCamera, a descendant of `scene`.
 * @param canvas The canvas to draw to.
 * @param costs The costs of the mesh view to leave out, for measuring, from
 *   costsOfQuery() in src/scene/engine.js. The march view reads none.
 * @param detail The mesh view's level of detail to start at, as
 *   `DETAIL_LEVELS` in src/scene/quality.js names them.
 * @param lights The `back`, `fill`, `key`, `plate` and `plateFill` lights,
 *   from createLights().
 * @param onDeviceLost Called with the browser's message when the device is
 *   lost, after which the renderer draws nothing.
 * @param scene The Scene that holds the camera and the lights.
 * @param uniforms The quad material's uniforms.
 * @param view The view, as `VIEWS` in src/scene/engine.js names them.
 * @returns `counts`, kept up to date by each draw, all 0 in the march view:
 *   `bakeCount`, how many faces' textures have been baked, `liveFaceCount`,
 *   how many of the faces drawn that have textures were drawn from the field
 *   instead, as theirs were stale, `remeshCount`, how many times the cake has
 *   been meshed, `sampleCount`, the samples a pixel of the frame just drawn,
 *   fewer while a face is drawn from the field, and `triangleCount`, how many
 *   triangles its meshes hold;
 *   `dispose`, which frees all it made, the device with it; `draw`, which
 *   takes the seconds since the last frame and draws one; `exportGlb`, which
 *   takes a copy of the cake's uniforms, its topping opaque, and gives the
 *   ArrayBuffer of its GLB file, or `null` for a cake of no triangle, one
 *   call at a time, changing nothing the screen draws; `resize`, which takes
 *   the canvas's width and height, in CSS pixels, and the pixel ratio to draw
 *   at, sizes the canvas, and must be called before the first draw; and
 *   `setDetail`, which takes the mesh view's level of detail for the draws
 *   that follow. `setDetail` allocates nothing where the level is the one
 *   drawn, and does nothing in the march view; a new level frees the meshes
 *   and the faces' textures, and has the next draw trace the cake again and
 *   the next ones bake it.
 */
export const createWebgpuRenderer = async ({
  camera,
  canvas,
  costs,
  detail,
  lights,
  onDeviceLost,
  scene,
  uniforms,
  view,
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
  const visibility = GPUShaderStage.FRAGMENT | GPUShaderStage.VERTEX;
  const bindGroupLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, buffer: {}, visibility },
      { binding: 1, buffer: {}, visibility },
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
  frameValues.flatShading.value = costs.isFlat ? 1 : 0;
  frameValues.shadowTapsPerSide.value = costs.shadowTapsPerSide;

  // The view's pass, and the mesher, which the march view has none of. The
  // mesher's pipelines and the instances' shapes serve the export too, whose
  // own pipelines are made at the first one.
  const passOptions = { bindGroup, bindGroupLayout, device, format };
  let bakePipelines = null;
  let faceTextures = null; // `null`, too, where a query leaves out baking
  let instances = null;
  let mesherPipelines = null;
  let mesher = null;
  let meshes = null;
  let pass;
  try {
    if (view === "march") {
      pass = await createMarchPass(passOptions);
    } else {
      instances = createInstances({ device, frameValues, uniforms });
      meshes = createMeshes(device, detail);
      // In turn, not side by side, as createMeshPass() explains.
      mesherPipelines = await createMesherPipelines(device);
      mesher = createMesher({
        cakeLayout,
        cakeOffset,
        device,
        meshes,
        pipelines: mesherPipelines,
        uniformBuffer,
      });
      await traceShapes(device, instances);
      const module = await createShaderModule(meshShaderWgsl, device, "mesh");
      if (costs.isBaked) {
        faceTextures = await createFaceTextures({
          bindGroupLayout,
          cakeLayout,
          cakeOffset,
          device,
          faceBuffers: mesher.faceBuffers,
          frameLayout,
          level: detail,
          meshes,
          module,
          uniformBuffer,
        });
      }
      pass = await createMeshPass({
        ...passOptions,
        faceTextures,
        instances,
        isAntialiased: costs.isAntialiased,
        isShadowed: costs.shadowTapsPerSide > 0,
        meshes,
        module,
        shadowMapSize: detailSettingsOf(detail).shadowMapSize,
      });
    }
  } catch (error) {
    dispose();
    throw error;
  }

  // The pipelines made once the page draws, the second set of the mesh view's
  // and the export's, are compiled in turn, as createMeshPass() explains.
  let lastTurn = Promise.resolve();
  const compileInTurn = (compile) => {
    const turn = lastTurn.then(compile);
    // A failure reaches the caller by `turn`, and must not stop the next turn.
    lastTurn = turn.catch(() => {});
    return turn;
  };
  // Without this set a changing cake is only slower to draw, so a failure is
  // reported and the renderer kept.
  const compileUnsampled = async () => {
    try {
      await compileInTurn(pass.compileUnsampled);
    } catch (error) {
      console.error(
        `WebGPU: a changing cake stays antialiased: ${error.message}`,
      );
    }
  };
  // The march view's pass has no such set, and `samples=1` needs none.
  let isUnsampledDue = Boolean(pass.compileUnsampled);

  const commandBuffers = [null]; // submitted each frame, its entry replaced
  let drawnDetail = detail;
  const counts = {
    bakeCount: 0,
    liveFaceCount: 0,
    remeshCount: 0,
    sampleCount: 0,
    triangleCount: 0,
  };
  const updateCounts = () => {
    counts.bakeCount = faceTextures?.counts.bakeCount ?? 0;
    counts.liveFaceCount = 0;
    for (let index = 0; index < meshes.length; index++) {
      const { face, isBaked, isDrawn } = meshes[index];
      if (isDrawn && isBakedFace(face) && !isBaked) counts.liveFaceCount++;
    }
    counts.remeshCount = mesher.counts.remeshCount;
    counts.triangleCount = mesher.counts.triangleCount;
  };

  return {
    counts,
    dispose,
    draw: (deltaSeconds) => {
      scene.updateMatrixWorld();
      frameValues.viewProjectionMatrix.value
        .multiplyMatrices(DEPTH_REMAP_MATRIX, camera.projectionMatrix)
        .multiply(camera.matrixWorldInverse);
      writeLights(frameValues, lights);
      writeKeyShadowMatrix(
        lights.key.matrixWorld.elements,
        frameValues.keyShadowMatrix.value,
        frameValues.directionalLightDirections.value, // the key's is first
        uniforms,
      );
      frameValues.scatterHalfCells.value = scatterHalfCellsOf(uniforms);
      frameValues.drawingBufferSize.value[0] = canvas.width;
      frameValues.drawingBufferSize.value[1] = canvas.height;
      packUniforms(frameFloats, frameInts, frameLayout, frameValues);
      packUniforms(cakeFloats, cakeInts, cakeLayout, uniforms);
      device.queue.writeBuffer(uniformBuffer, 0, packed);
      const encoder = device.createCommandEncoder();
      if (mesher !== null) {
        mesher.update(encoder, cakeFloats, cakeInts, uniforms);
        // After the mesher, whose vertices a bake reads, and before the
        // passes, which draw from what it bakes.
        faceTextures?.update(deltaSeconds, encoder, cakeFloats, cakeInts);
        updateCounts();
      }
      const canvasView = context.getCurrentTexture().createView();
      // The march view's pass counts no samples.
      counts.sampleCount =
        pass.draw(encoder, canvasView, counts.liveFaceCount) ?? 0;
      commandBuffers[0] = encoder.finish();
      device.queue.submit(commandBuffers);
      // Only now, so that the first frame does not wait for it.
      if (isUnsampledDue) {
        isUnsampledDue = false;
        compileUnsampled();
      }
    },
    exportGlb: async (values) => {
      await compileInTurn(async () => {
        // The march view draws no mesh, so these are made at its first export.
        mesherPipelines ??= await createMesherPipelines(device);
        if (instances === null) {
          const made = createInstances({ device, frameValues, uniforms });
          await traceShapes(device, made);
          instances = made;
        }
        bakePipelines ??= await createBakePipelines(device);
      });
      const baked = await bakeMeshes({
        bakePipelines,
        cakeLayout,
        device,
        instances,
        mesherPipelines,
        values,
      });
      return glbOf({ generator: GLB_GENERATOR, meshes: baked });
    },
    resize: (width, height, pixelRatio) => {
      // Floored, as WebGLRenderer.setSize() does, so both canvases match.
      canvas.width = Math.max(Math.floor(width * pixelRatio), 1);
      canvas.height = Math.max(Math.floor(height * pixelRatio), 1);
      pass.resize?.(canvas.width, canvas.height);
    },
    setDetail: (level) => {
      if (level === drawnDetail || mesher === null) return;
      drawnDetail = level;
      resizeMeshes(device, level, meshes);
      mesher.rebind();
      faceTextures?.resize(level);
      pass.resizeShadowMap(detailSettingsOf(level).shadowMapSize);
    },
  };
};

// Gives the values of FRAME_UNIFORM_TABLE, made once. The camera's matrices
// and the material's uniforms are held by reference, so they are read live;
// the flat arrays, the view projection matrix and the scatter's count of
// cells are written each frame, and the two costs left out for measuring
// once, at the start.
const createFrameValues = (camera, uniforms) => ({
  cameraProjectionMatrixInverse: { value: camera.projectionMatrixInverse },
  cameraWorldMatrix: { value: camera.matrixWorld },
  colorSchemeBlend: uniforms.colorSchemeBlend,
  directionalLightColors: { value: new Float32Array(16) },
  directionalLightDirections: { value: new Float32Array(16) },
  drawingBufferSize: { value: new Float32Array(2) },
  flatShading: { value: 0 },
  grazingDim: uniforms.grazingDim,
  hemisphereDirection: { value: new Float32Array(3) },
  hemisphereGroundColor: { value: new Float32Array(3) },
  hemisphereSkyColor: { value: new Float32Array(3) },
  keyShadowMatrix: { value: new Float32Array(16) },
  scatterHalfCells: { value: 0 },
  shadowTapsPerSide: { value: 0 },
  sheenTint: uniforms.sheenTint,
  viewProjectionMatrix: { value: new Matrix4() },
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
