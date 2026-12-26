/**
 * @fileoverview
 * The WebGPU renderer's uniforms: one table for the frame's and one for the
 * cake's, from which come the WGSL structs, the byte offsets and the packing
 * of the values into a buffer, so the three cannot drift apart. Pure:
 * nothing here imports from `three`, so Node can run it.
 */

import { DECORATION_SLOTS, LAYER_SLOTS } from "../cake/slots.js";

const BYTES_PER_COMPONENT = 4; // an f32 or an i32
// What componentTypesOf() says of each 4 bytes of a struct: padding or a
// uniform not asked for, an f32, or an i32.
const COMPONENT_SKIPPED = 0;
const COMPONENT_FLOAT = 1;
const COMPONENT_INT = 2;
// The byte alignment of an array's elements in a uniform buffer,
// https://www.w3.org/TR/WGSL/#address-space-layout-constraints.
const UNIFORM_ARRAY_ALIGNMENT_BYTES = 16;
// Each WGSL type's alignment, in bytes, and its count of 4-byte components,
// https://www.w3.org/TR/WGSL/#alignment-and-size.
const WGSL_TYPES = {
  f32: { alignmentBytes: 4, componentCount: 1 },
  i32: { alignmentBytes: 4, componentCount: 1 },
  mat4x4f: { alignmentBytes: 16, componentCount: 16 },
  vec2f: { alignmentBytes: 8, componentCount: 2 },
  vec3f: { alignmentBytes: 16, componentCount: 3 },
  vec4f: { alignmentBytes: 16, componentCount: 4 },
};

/** #### Every uniform createCakeUniforms() declares, in src/sdf/cake.js
 * - Each entry is a name, a WGSL type and, for an array, its length, then
 *   its stride where that is not 4: how many numbers of the value fill one
 *   element. What each holds is said beside its declaration there.
 * - An array's elements are `vec4f`, whatever the GLSL's type, as a uniform
 *   array's stride must be a multiple of 16 bytes.
 */
export const CAKE_UNIFORM_TABLE = [
  ["biteShare", "f32"],
  ["decorationCount", "i32"],
  ["decorationKinds", "vec4f", DECORATION_SLOTS, 2],
  ["decorationLooks", "vec4f", DECORATION_SLOTS],
  ["decorationPlacements", "vec4f", DECORATION_SLOTS],
  ["decorationTurns", "vec4f", DECORATION_SLOTS],
  ["eatenAngleRadians", "f32"],
  ["flameSeconds", "f32"],
  ["layerBakes", "vec4f", LAYER_SLOTS],
  ["layerColors", "vec4f", LAYER_SLOTS, 3],
  ["layerCount", "i32"],
  ["layerCrumbs", "vec4f", LAYER_SLOTS],
  ["layerFinishes", "vec4f", LAYER_SLOTS],
  ["layerInclusionWeights", "vec4f", LAYER_SLOTS],
  ["layerScorches", "vec4f", LAYER_SLOTS],
  ["layerShapes", "vec4f", LAYER_SLOTS],
  ["layerWonkies", "vec4f", LAYER_SLOTS],
  ["plateAccentColor", "vec3f"],
  ["plateBaseRadiusMeters", "f32"],
  ["plateBoundBottomMeters", "f32"],
  ["plateBoundRadiusMeters", "f32"],
  ["plateBoundTopMeters", "f32"],
  ["plateColor", "vec3f"],
  ["plateCrumb", "vec4f"],
  ["plateInclusionWeights", "vec4f"],
  ["plateLipHeightMeters", "f32"],
  ["plateMetalness", "f32"],
  ["plateReflectionFadeMeters", "f32"],
  ["plateRimRadiusMeters", "f32"],
  ["plateRoughness", "f32"],
  ["plateSweepHeightMeters", "f32"],
  ["plateTexture", "vec4f"],
  ["plateThicknessMeters", "f32"],
  ["scatterCellMeters", "f32"],
  ["scatterColor", "vec3f"],
  ["scatterKind", "f32"],
  ["scatterScale", "f32"],
  ["scatterShower", "vec4f"],
  ["spongeShadeTint", "vec3f"],
  ["stackBoundBottomMeters", "f32"],
  ["stackBoundRadiusMeters", "f32"],
  ["stackBoundTopMeters", "f32"],
  ["toppingBaseMeters", "f32"],
  ["toppingColor", "vec3f"],
  ["toppingCoverage", "f32"],
  ["toppingDripMeters", "f32"],
  ["toppingDripWaves", "f32"],
  ["toppingInvisible", "f32"],
  ["toppingPileMeters", "f32"],
  ["toppingRadiusMeters", "f32"],
  ["toppingReflectionFadeMeters", "f32"],
  ["toppingRimMagenta", "f32"],
  ["toppingRoughness", "f32"],
  ["toppingRoundingMeters", "f32"],
  ["toppingThicknessMeters", "f32"],
  ["toppingTranslucency", "f32"],
  ["wonky", "f32"],
  ["wonkyPhasesRadians", "vec3f"],
  ["wonkyRadiusMeters", "f32"],
];

/** #### The cake's uniforms that only the eaten cut reads
 * - The mesh's own copy of the uniforms holds each as 0, as the stack is
 *   meshed uncut.
 */
export const CUT_UNIFORMS = ["biteShare", "eatenAngleRadians"];

/** #### The cake's uniforms that no baked face's shading reads
 * - Only the decorations, the scatter and the flames read them, which are
 *   drawn live, so a change to one leaves every face's textures as they are.
 *   `CUT_UNIFORMS` are not among them, as the cut faces read those.
 */
export const NON_BAKE_UNIFORMS = [
  "decorationCount",
  "decorationKinds",
  "decorationLooks",
  "decorationPlacements",
  "decorationTurns",
  "flameSeconds",
  "scatterCellMeters",
  "scatterColor",
  "scatterKind",
  "scatterScale",
  "scatterShower",
  "stackBoundTopMeters",
];

/** #### The cake's uniforms whose change needs no meshing
 * - The cut is made per pixel, a colour is read per pixel, and the
 *   decorations, the scatter and the flames are meshes of their own, placed
 *   from these uniforms in every frame; `stackBoundTopMeters` rises with the
 *   tallest of them. The other uniforms that only the shading reads are left
 *   in, as they change only with the shape.
 */
export const NON_SHAPE_UNIFORMS = [
  ...CUT_UNIFORMS,
  ...NON_BAKE_UNIFORMS,
  "layerColors",
  "plateAccentColor",
  "plateColor",
  "spongeShadeTint",
  "toppingColor",
];

/** #### The uniforms of the view and the lights, in the form of the cake's
 * - The directional lights are in the order the shading assumes: key, back,
 *   plate, plate fill. A colour is the light's times its intensity, in
 *   linear space; a direction is a unit vector in world space, from the
 *   scene towards the light.
 * - `viewProjectionMatrix` takes a point in the world to clip space, with
 *   WebGPU's depth, 0 at the near plane to 1 at the far. `keyShadowMatrix`
 *   takes one to the clip space of the shadow map, seen from the key light,
 *   whose depth is 0 nearest the light.
 * - `flatShading`, 1 for on or 0 for off, and `shadowTapsPerSide`, 3, 2, 1 or
 *   0, are the mesh view's costs left out for measuring, as costsOfQuery() in
 *   src/scene/engine.js gives them.
 * - `scatterHalfCells` is how many of the scatter's cells are drawn each way
 *   from the axis, from scatterHalfCellsOf() in mesh/faces.js.
 * - `drawingBufferSize` is in pixels, and the rest as the GLSL has them.
 */
export const FRAME_UNIFORM_TABLE = [
  ["cameraProjectionMatrixInverse", "mat4x4f"],
  ["cameraWorldMatrix", "mat4x4f"],
  ["keyShadowMatrix", "mat4x4f"],
  ["viewProjectionMatrix", "mat4x4f"],
  ["directionalLightColors", "vec4f", 4],
  ["directionalLightDirections", "vec4f", 4],
  ["drawingBufferSize", "vec2f"],
  ["hemisphereDirection", "vec3f"],
  ["hemisphereGroundColor", "vec3f"],
  ["hemisphereSkyColor", "vec3f"],
  ["sheenTint", "vec3f"],
  ["colorSchemeBlend", "f32"],
  ["grazingDim", "f32"],
  ["viewportAspect", "f32"],
  ["flatShading", "i32"],
  ["scatterHalfCells", "i32"],
  ["shadowTapsPerSide", "i32"],
];

/** #### Says which components of a struct haveComponentsChanged() compares
 * @param layout The struct's layout, from layoutOf().
 * @param names The names of the uniforms to compare.
 * @returns A Uint8Array with one entry for each 4 bytes of the struct.
 */
export const componentTypesOf = (layout, names) => {
  const types = new Uint8Array(layout.size / BYTES_PER_COMPONENT);
  for (const { elementBytes, length, name, offset, type } of layout.entries) {
    if (!names.includes(name)) continue;
    const start = offset / BYTES_PER_COMPONENT;
    const count = (elementBytes * (length ?? 1)) / BYTES_PER_COMPONENT;
    types.fill(
      type === "i32" ? COMPONENT_INT : COMPONENT_FLOAT,
      start,
      start + count,
    );
  }
  return types;
};

/** #### Tells whether any compared component of a packed struct has changed
 * - A float has changed when it differs by more than the tolerance, an
 *   integer when it differs at all.
 * - Allocates nothing, so it is safe on the per-frame path.
 * @param floats A Float32Array over the struct's bytes.
 * @param ints An Int32Array over the same bytes.
 * @param lastFloats A Float32Array over the bytes to compare them with.
 * @param lastInts An Int32Array over those bytes.
 * @param tolerance The most a float may differ by, in its own unit.
 * @param types What to compare, from componentTypesOf().
 */
export const haveComponentsChanged = (
  floats,
  ints,
  lastFloats,
  lastInts,
  tolerance,
  types,
) => {
  for (let index = 0; index < types.length; index++) {
    if (types[index] === COMPONENT_FLOAT) {
      const difference = Math.abs(floats[index] - lastFloats[index]);
      if (difference > tolerance) return true;
    } else if (types[index] === COMPONENT_INT) {
      if (ints[index] !== lastInts[index]) return true;
    }
  }
  return false;
};

/** #### Lays a uniform table out as WGSL lays out its struct
 * - Follows https://www.w3.org/TR/WGSL/#alignment-and-size: each member
 *   starts at the next multiple of its alignment, and the struct's size is
 *   rounded up to the greatest alignment of any.
 * @param table A table, in the form of `CAKE_UNIFORM_TABLE`.
 * @returns `entries`, in the table's order, each with its `name`, `type`,
 *   `offset` in bytes, `length`, `null` for no array, `stride`, the numbers
 *   that fill one element, and `elementBytes`, from one element to the
 *   next; and `size`, the struct's size in bytes.
 */
export const layoutOf = (table) => {
  let end = 0;
  let structAlignmentBytes = 0;
  const entries = table.map(([name, type, length = null, stride]) => {
    const { componentCount } = WGSL_TYPES[type];
    let { alignmentBytes } = WGSL_TYPES[type];
    let elementBytes = componentCount * BYTES_PER_COMPONENT;
    if (length !== null) {
      alignmentBytes = Math.max(alignmentBytes, UNIFORM_ARRAY_ALIGNMENT_BYTES);
      elementBytes = roundUpTo(alignmentBytes, elementBytes);
    }
    const offset = roundUpTo(alignmentBytes, end);
    end = offset + elementBytes * (length ?? 1);
    structAlignmentBytes = Math.max(structAlignmentBytes, alignmentBytes);
    return {
      elementBytes,
      length,
      name,
      offset,
      stride: stride ?? componentCount,
      type,
    };
  });
  return { entries, size: roundUpTo(structAlignmentBytes, end) };
};

/** #### Packs values into a uniform buffer, at the offsets of a layout
 * - A value is a number, a Three.js Color, Vector2, Vector3, Vector4 or
 *   Matrix4, or a flat typed array of one vector; for an array, it is a list
 *   of those, or one flat typed array of its elements end to end, read in
 *   strides. Three.js's objects are read by their fields alone, so Node can
 *   check this with plain objects.
 * - A component its value does not fill, such as the fourth of a colour's
 *   `vec4f`, is left as it was, 0 in a new buffer.
 * - Allocates nothing, so it is safe on the per-frame path.
 * @param floats A Float32Array over the struct's bytes.
 * @param ints An Int32Array over the same bytes.
 * @param layout The struct's layout, from layoutOf().
 * @param values The values, keyed by name, each held under `value`, as
 *   Three.js holds a material's uniforms.
 */
export const packUniforms = (floats, ints, layout, values) => {
  const { entries } = layout;
  for (let index = 0; index < entries.length; index++) {
    const { elementBytes, length, name, offset, stride, type } =
      entries[index];
    const { value } = values[name];
    const start = offset / BYTES_PER_COMPONENT;
    if (type === "i32") {
      ints[start] = value;
      continue;
    }
    const isFlat = ArrayBuffer.isView(value);
    const elementComponents = elementBytes / BYTES_PER_COMPONENT;
    for (let element = 0; element < (length ?? 1); element++) {
      const to = start + element * elementComponents;
      if (isFlat) copyNumbers(stride, floats, element * stride, value, to);
      else writeValue(stride, floats, to, length ? value[element] : value);
    }
  }
};

/** #### Writes a uniform table as a WGSL struct
 * @param name The struct's name.
 * @param table A table, in the form of `CAKE_UNIFORM_TABLE`.
 * @returns The struct's WGSL, one member a line, in the table's order.
 */
export const structWgslOf = (name, table) => {
  const members = table.map(([member, type, length]) =>
    length === undefined
      ? `  ${member}: ${type},`
      : `  ${member}: array<${type}, ${length}>,`,
  );
  return [`struct ${name} {`, ...members, "}"].join("\n");
};

/** #### The WGSL that declares both structs and the two uniform variables
 * - Every shader of the WebGPU renderer pastes it first.
 */
export const uniformsWgsl = /* wgsl */ `
${structWgslOf("FrameUniforms", FRAME_UNIFORM_TABLE)}

${structWgslOf("CakeUniforms", CAKE_UNIFORM_TABLE)}

@group(0) @binding(0) var<uniform> frame: FrameUniforms;
@group(0) @binding(1) var<uniform> cake: CakeUniforms;
`;

/** #### Rounds a size or an offset up to a multiple of an alignment
 * @param alignment The alignment, above 0, in the unit of `size`.
 * @param size The size or offset.
 * @returns The least multiple of `alignment` not below `size`.
 */
export const roundUpTo = (alignment, size) =>
  Math.ceil(size / alignment) * alignment;

// Copies `count` numbers of a flat array, from an index, to `start`.
const copyNumbers = (count, floats, from, numbers, start) => {
  for (let index = 0; index < count; index++) {
    floats[start + index] = numbers[from + index];
  }
};

// Writes one number, matrix, colour or vector at `start`. A Matrix4's
// elements are column by column, as WGSL's are.
const writeValue = (componentCount, floats, start, value) => {
  if (typeof value === "number") {
    floats[start] = value;
  } else if (value.elements !== undefined) {
    copyNumbers(componentCount, floats, 0, value.elements, start);
  } else if (value.r !== undefined) {
    floats[start] = value.r;
    floats[start + 1] = value.g;
    floats[start + 2] = value.b;
  } else {
    floats[start] = value.x;
    floats[start + 1] = value.y;
    if (componentCount > 2) floats[start + 2] = value.z;
    if (componentCount > 3) floats[start + 3] = value.w;
  }
};
