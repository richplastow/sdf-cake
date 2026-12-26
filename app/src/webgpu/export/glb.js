/**
 * @fileoverview
 * Writes meshes as a GLB file, the binary form of glTF 2.0: a header, a JSON
 * chunk and one binary chunk, all little-endian, as every typed array of a
 * browser is,
 * https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#glb-file-format-specification.
 * Pure: nothing here touches WebGPU or the DOM, so Node can run it.
 */

import { roundUpTo } from "../uniforms.js";

// The numbers of the specification: the file's mark, "glTF", and version, and
// the two chunks' types, "JSON" and "BIN".
const GLB_MAGIC = 0x46546c67;
const GLB_VERSION = 2;
const JSON_CHUNK_TYPE = 0x4e4f534a;
const BIN_CHUNK_TYPE = 0x004e4942;
const FILE_HEADER_BYTES = 12;
const CHUNK_HEADER_BYTES = 8;
const CHUNK_ALIGNMENT_BYTES = 4;
// The JSON chunk is padded with spaces.
const JSON_PADDING = 0x20;
// glTF's component types: a 32-bit float and a 32-bit unsigned integer.
const FLOAT_COMPONENT = 5126;
const UINT_COMPONENT = 5125;

/** #### Writes meshes as a GLB file
 * - One scene, with a node, a mesh and a material for each entry, each named
 *   for it; one buffer, with a bufferView for each accessor; and the `min`
 *   and `max` of every `POSITION`. Both material factors are always written,
 *   as glTF's default for each is 1.
 * @param generator The name of what made the file.
 * @param meshes The meshes, each with its `name`; `positions`, in metres,
 *   `normals`, of unit length, and `colors`, linear RGB from 0 to 1, as
 *   Float32Arrays of 3 numbers a vertex; `indices`, a Uint32Array of 3 a
 *   triangle; and its material's `metalness` and `roughness`, 0 to 1.
 * @returns The file's ArrayBuffer, or `null` where there is no mesh.
 */
export const glbOf = ({ generator, meshes }) => {
  if (meshes.length === 0) return null;
  const accessors = [];
  const arrays = [];
  const bufferViews = [];
  let binBytes = 0;
  // Gives an array, of 4 bytes a number, its bufferView and accessor, and
  // returns the accessor's index.
  const addAccessor = (array, componentType, type, width, bounds) => {
    bufferViews.push({
      buffer: 0,
      byteLength: array.byteLength,
      byteOffset: binBytes,
    });
    accessors.push({
      bufferView: bufferViews.length - 1,
      componentType,
      count: array.length / width,
      ...bounds,
      type,
    });
    arrays.push(array);
    binBytes += array.byteLength;
    return accessors.length - 1;
  };
  const addVectors = (array, bounds) =>
    addAccessor(array, FLOAT_COMPONENT, "VEC3", 3, bounds);
  const gltfMeshes = meshes.map(
    ({ colors, indices, name, normals, positions }, material) => ({
      name,
      primitives: [
        {
          attributes: {
            COLOR_0: addVectors(colors),
            NORMAL: addVectors(normals),
            POSITION: addVectors(positions, boundsOf(positions)),
          },
          indices: addAccessor(indices, UINT_COMPONENT, "SCALAR", 1),
          material,
        },
      ],
    }),
  );
  const json = {
    accessors,
    asset: { generator, version: "2.0" },
    bufferViews,
    buffers: [{ byteLength: binBytes }],
    materials: meshes.map(({ metalness, name, roughness }) => ({
      name,
      pbrMetallicRoughness: {
        metallicFactor: metalness,
        roughnessFactor: roughness,
      },
    })),
    meshes: gltfMeshes,
    nodes: meshes.map(({ name }, mesh) => ({ mesh, name })),
    scene: 0,
    scenes: [{ nodes: meshes.map((_mesh, node) => node) }],
  };

  const text = new TextEncoder().encode(JSON.stringify(json));
  const jsonBytes = roundUpTo(CHUNK_ALIGNMENT_BYTES, text.length);
  const jsonStart = FILE_HEADER_BYTES + CHUNK_HEADER_BYTES;
  const binHeaderStart = jsonStart + jsonBytes;
  const binStart = binHeaderStart + CHUNK_HEADER_BYTES;
  const buffer = new ArrayBuffer(binStart + binBytes);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  [
    [0, GLB_MAGIC],
    [4, GLB_VERSION],
    [8, buffer.byteLength],
    [FILE_HEADER_BYTES, jsonBytes],
    [FILE_HEADER_BYTES + 4, JSON_CHUNK_TYPE],
    [binHeaderStart, binBytes],
    [binHeaderStart + 4, BIN_CHUNK_TYPE],
  ].forEach(([offset, word]) => view.setUint32(offset, word, true));
  bytes.fill(JSON_PADDING, jsonStart, binHeaderStart);
  bytes.set(text, jsonStart);
  arrays.forEach((array, index) => {
    bytes.set(
      new Uint8Array(array.buffer, array.byteOffset, array.byteLength),
      binStart + bufferViews[index].byteOffset,
    );
  });
  return buffer;
};

// The least and greatest of each coordinate of the positions, in metres.
const boundsOf = (positions) => {
  const max = [-Infinity, -Infinity, -Infinity];
  const min = [Infinity, Infinity, Infinity];
  for (let index = 0; index < positions.length; index++) {
    const axis = index % 3;
    max[axis] = Math.max(max[axis], positions[index]);
    min[axis] = Math.min(min[axis], positions[index]);
  }
  return { max, min };
};
