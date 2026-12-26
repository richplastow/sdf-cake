/**
 * @fileoverview
 * The key light's shadow map: the depth of the cake's meshes and decorations
 * seen from the light, drawn every frame, which the mesh view's pixels
 * compare their own depth with. Nothing here imports from `three`, so Node
 * can run its maths.
 */

import { indexCountOf, isSheet, VERTEX_BYTES } from "./faces.js";

const FACE_GROUP = 2; // the group of a face's textures, as shader.js has it
const FAR_DEPTH = 1; // the depth farthest from the light
const SHADOW_FORMAT = "depth32float";
// The least radius of the sphere the map is fitted to, in metres, so a page
// with no cake never divides by zero.
const SHADOW_MIN_RADIUS_METERS = 0.001;

/** #### Creates the key light's shadow map, and the pass that draws it
 * - The map is fitted to the cake by `frame.keyShadowMatrix`, which
 *   writeKeyShadowMatrix() writes.
 * - The pass draws the meshes and decorations the colour pass does, but for
 *   the flames and the glaze shell, and discards the same pixels, so an
 *   eaten slice casts no shadow.
 * - Compiles one pipeline at a time, as createMeshPass() in pass.js does.
 * - Rejects where a pipeline is invalid.
 * @param bindGroup The bind group of the `frame` and `cake` uniforms.
 * @param bindGroupLayout The layout `bindGroup` was made with.
 * @param device The device, from createDevice().
 * @param instances The decorations, from createInstances().
 * @param meshes The meshes, from createMeshes().
 * @param module The mesh view's shader module, which holds the entry points.
 * @param size The map's size, in texels along each side.
 * @returns `draw`, which takes a GPUCommandEncoder and encodes the pass;
 *   `mapBindGroup` and `mapBindGroupLayout`, the map and its sampler as a
 *   colour pipeline reads them, at group 1, the first replaced by `resize`,
 *   so it is to be read afresh for each draw; and `resize`, which takes a new
 *   size, and must not be called between encoding a frame and submitting it.
 *   The shadow pass must not set group 1: a texture bound in a pass counts as
 *   read there.
 */
export const createShadowMap = async ({
  bindGroup,
  bindGroupLayout,
  device,
  instances,
  meshes,
  module,
  size,
}) => {
  const layout = device.createPipelineLayout({
    bindGroupLayouts: [bindGroupLayout],
  });
  // A face whose every pixel is drawn needs no fragment stage.
  const createPipeline = (fragmentName, vertexName = "shadowVertexMain") =>
    device.createRenderPipelineAsync({
      depthStencil: {
        depthCompare: "less",
        depthWriteEnabled: true,
        format: SHADOW_FORMAT,
      },
      ...(fragmentName !== null && {
        fragment: { entryPoint: fragmentName, module, targets: [] },
      }),
      label: `shadow ${vertexName} ${fragmentName ?? "alone"}`,
      layout,
      vertex: {
        buffers: [
          {
            arrayStride: VERTEX_BYTES,
            attributes: [{ format: "float32x4", offset: 0, shaderLocation: 0 }],
          },
        ],
        entryPoint: vertexName,
        module,
      },
    });
  const pipelines = pipelinesOfMeshes(meshes, {
    glaze: null, // the shell casts no shadow
    plate: await createPipeline(null),
    sheet: await createPipeline("sheetCutMain"),
    stack: await createPipeline("stackCutMain"),
  });
  const instancePipelines = {
    cell: await createPipeline("instanceCutMain", "cellShadowMain"),
    flame: null, // a flame casts no shadow
    slot: await createPipeline("instanceCutMain", "slotShadowMain"),
    wick: await createPipeline("instanceCutMain", "wickShadowMain"),
  };

  const mapBindGroupLayout = device.createBindGroupLayout({
    entries: [
      {
        binding: 0,
        texture: { sampleType: "depth" },
        visibility: GPUShaderStage.FRAGMENT,
      },
      {
        binding: 1,
        sampler: { type: "comparison" },
        visibility: GPUShaderStage.FRAGMENT,
      },
    ],
    label: "key shadow map",
  });
  // Passes, as lit, a depth no farther from the light than the map's.
  const sampler = device.createSampler({
    compare: "less-equal",
    magFilter: "linear",
    minFilter: "linear",
  });

  // Made once, with the map's view replaced as its size changes, so a draw
  // allocates none.
  const depthStencilAttachment = {
    depthClearValue: FAR_DEPTH,
    depthLoadOp: "clear",
    depthStoreOp: "store",
    view: null,
  };
  const passDescriptor = {
    colorAttachments: [],
    depthStencilAttachment,
    label: "key shadow map",
  };
  let texture = null;

  const shadowMap = {
    draw: (encoder) => {
      const pass = encoder.beginRenderPass(passDescriptor);
      pass.setBindGroup(0, bindGroup);
      drawMeshes(meshes, pass, pipelines);
      instances.draw(pass, instancePipelines);
      pass.end();
    },
    mapBindGroup: null,
    mapBindGroupLayout,
    resize: (newSize) => {
      if (texture?.width === newSize) return;
      texture?.destroy();
      texture = device.createTexture({
        format: SHADOW_FORMAT,
        label: "key shadow map",
        size: [newSize, newSize],
        usage:
          GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
      const view = texture.createView();
      depthStencilAttachment.view = view;
      shadowMap.mapBindGroup = device.createBindGroup({
        entries: [
          { binding: 0, resource: view },
          { binding: 1, resource: sampler },
        ],
        label: "key shadow map",
        layout: mapBindGroupLayout,
      });
    },
  };
  shadowMap.resize(size);
  return shadowMap;
};

/** #### Encodes the draw of every mesh that is drawn this frame
 * - Both the shadow pass and the colour pass call it. Allocates nothing.
 * - A mesh whose pipeline is `null` is left out of the draw.
 * @param meshes The meshes, from createMeshes().
 * @param pass The GPURenderPassEncoder, its bind groups set.
 * @param pipelines Each mesh's pipeline, from pipelinesOfMeshes().
 * @param bindGroups Each mesh's own bind group, for `FACE_GROUP`, `null` for a
 *   mesh with none; or `null`, the default, where no pipeline takes one.
 */
export const drawMeshes = (meshes, pass, pipelines, bindGroups = null) => {
  for (let index = 0; index < meshes.length; index++) {
    const { face, indexBuffer, isDrawn, vertexBuffer } = meshes[index];
    if (!isDrawn || pipelines[index] === null) continue;
    pass.setPipeline(pipelines[index]);
    if (bindGroups !== null && bindGroups[index] !== null) {
      pass.setBindGroup(FACE_GROUP, bindGroups[index]);
    }
    pass.setVertexBuffer(0, vertexBuffer);
    pass.setIndexBuffer(indexBuffer, "uint32");
    pass.drawIndexed(indexCountOf(face));
  }
};

/** #### Gives each mesh the pipeline that draws its kind of face
 * @param meshes The meshes, from createMeshes().
 * @param pipelines The pipelines of the `glaze` shell's faces, of the
 *   `plate`'s, of a cut's `sheet` and of the `stack`'s other faces; `null`
 *   for faces that are not to be drawn.
 * @returns A list of one pipeline a mesh, in the order of `meshes`.
 */
export const pipelinesOfMeshes = (meshes, { glaze, plate, sheet, stack }) =>
  meshes.map(({ face }) => {
    if (face.isGlaze) return glaze;
    if (face.part === "plate") return plate;
    return isSheet(face) ? sheet : stack;
  });

/** #### Writes the matrix that takes the world to the shadow map's clip space
 * - The projection is orthographic, along the light, fitted to the sphere
 *   round the cake's two bounding cylinders, as fitSphereOfBounds() in
 *   src/camera/fit.js makes it: x and y run from -1 to 1 across the sphere,
 *   x to the light's right and y up it, and depth from 0, at the sphere's
 *   point nearest the light, to 1 at its farthest.
 * - Allocates nothing, so it is safe on the per-frame path.
 * @param keyWorldElements The key light's world matrix, as 16 numbers by
 *   columns, whose Y axis is the map's up. It must not be parallel to
 *   `toLight`: both ride the rig, so the two never line up.
 * @param matrix The Float32Array of 16 numbers to write, by columns.
 * @param toLight The unit vector from the cake towards the light, in world
 *   space, as an array's first three numbers.
 * @param uniforms The cake's uniforms, whose bounds, in metres, are read.
 */
export const writeKeyShadowMatrix = (
  keyWorldElements,
  matrix,
  toLight,
  uniforms,
) => {
  // The sphere, centred on the Y axis. A part the cake lacks is left out.
  const plateRadius = uniforms.plateBoundRadiusMeters.value;
  const stackRadius = uniforms.stackBoundRadiusMeters.value;
  let bottom = Infinity;
  let top = -Infinity;
  if (plateRadius > 0) {
    bottom = uniforms.plateBoundBottomMeters.value;
    top = uniforms.plateBoundTopMeters.value;
  }
  if (stackRadius > 0) {
    bottom = Math.min(bottom, uniforms.stackBoundBottomMeters.value);
    top = Math.max(top, uniforms.stackBoundTopMeters.value);
  }
  const hasPart = top >= bottom;
  const centerY = hasPart ? 0.5 * (bottom + top) : 0;
  const halfHeight = hasPart ? 0.5 * (top - bottom) : 0;
  const radius = Math.max(
    Math.hypot(Math.max(plateRadius, stackRadius), halfHeight),
    SHADOW_MIN_RADIUS_METERS,
  );

  // The map's axes: right is the rig's Y axis crossed with the way to the
  // light, and up is that way crossed with right.
  const lightX = toLight[0];
  const lightY = toLight[1];
  const lightZ = toLight[2];
  let rightX = keyWorldElements[5] * lightZ - keyWorldElements[6] * lightY;
  let rightY = keyWorldElements[6] * lightX - keyWorldElements[4] * lightZ;
  let rightZ = keyWorldElements[4] * lightY - keyWorldElements[5] * lightX;
  const length = Math.hypot(rightX, rightY, rightZ);
  rightX /= length;
  rightY /= length;
  rightZ /= length;
  const upX = lightY * rightZ - lightZ * rightY;
  const upY = lightZ * rightX - lightX * rightZ;
  const upZ = lightX * rightY - lightY * rightX;

  const scale = 1 / radius;
  const depthScale = -0.5 / radius;
  matrix[0] = scale * rightX;
  matrix[1] = scale * upX;
  matrix[2] = depthScale * lightX;
  matrix[3] = 0;
  matrix[4] = scale * rightY;
  matrix[5] = scale * upY;
  matrix[6] = depthScale * lightY;
  matrix[7] = 0;
  matrix[8] = scale * rightZ;
  matrix[9] = scale * upZ;
  matrix[10] = depthScale * lightZ;
  matrix[11] = 0;
  matrix[12] = -scale * rightY * centerY;
  matrix[13] = -scale * upY * centerY;
  matrix[14] = 0.5 - depthScale * lightY * centerY;
  matrix[15] = 1;
};
