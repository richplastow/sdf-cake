/**
 * @fileoverview
 * Turns a baked grid into the triangles a file holds. Pure: nothing here
 * touches WebGPU, so Node can run it.
 */

// The numbers of a baked vertex: its position and its cut mark, 0 or 1; its
// normal and a spare number; and its colour and roughness.
const VERTEX_FLOATS = 12;
const MARK_OFFSET = 3;
const NORMAL_OFFSET = 4;
const COLOR_OFFSET = 8;
const ROUGHNESS_OFFSET = 11;

/** #### Compacts a baked grid to the triangles to keep
 * - Drops each triangle with a repeated index, a dropped cell's, or a marked
 *   vertex, one the screen would cut away.
 * - Turns all the rest together, where they must be, so that their faces,
 *   wound counter-clockwise, point the way their vertices' normals do, as
 *   glTF's front faces do. A grid winds one way throughout, so one answer
 *   serves it: in a crease, where one layer meets the next, a triangle's own
 *   normals may point against it, and turned alone it would show as a hole.
 * - Keeps the vertices used, in their order, their colours clamped to 0 to 1.
 * @param indices The grid's indices, 3 a triangle.
 * @param middle The vertex whose roughness stands for the mesh's: where it is
 *   dropped, the next one kept does, or else the last.
 * @param vertices The baked vertices, 12 numbers each: position, in metres,
 *   and cut mark; normal and a spare; colour, linear RGB, and roughness.
 * @returns `positions`, `normals` and `colors`, Float32Arrays of 3 numbers a
 *   vertex; `indices`, a Uint32Array of 3 a triangle; and `roughness`; or
 *   `null` where no triangle is left.
 */
export const compactOf = (indices, middle, vertices) => {
  const vertexCount = vertices.length / VERTEX_FLOATS;
  const isMarked = (vertex) =>
    vertices[VERTEX_FLOATS * vertex + MARK_OFFSET] > 0.5;
  const isUsed = new Uint8Array(vertexCount);
  const kept = new Uint32Array(indices.length);
  let keptCount = 0;
  for (let first = 0; first < indices.length; first += 3) {
    const a = indices[first];
    const b = indices[first + 1];
    const c = indices[first + 2];
    if (a === b || b === c || c === a) continue;
    if (isMarked(a) || isMarked(b) || isMarked(c)) continue;
    isUsed[a] = isUsed[b] = isUsed[c] = 1;
    kept[keptCount++] = a;
    kept[keptCount++] = b;
    kept[keptCount++] = c;
  }
  if (keptCount === 0) return null;

  const usedCount = isUsed.reduce((sum, used) => sum + used, 0);
  const positions = new Float32Array(3 * usedCount);
  const normals = new Float32Array(3 * usedCount);
  const colors = new Float32Array(3 * usedCount);
  const newIndices = new Uint32Array(vertexCount);
  let next = 0;
  let roughness = null;
  let lastRoughness = null;
  for (let vertex = 0; vertex < vertexCount; vertex++) {
    if (!isUsed[vertex]) continue;
    const start = VERTEX_FLOATS * vertex;
    for (let axis = 0; axis < 3; axis++) {
      positions[3 * next + axis] = vertices[start + axis];
      normals[3 * next + axis] = vertices[start + NORMAL_OFFSET + axis];
      const color = vertices[start + COLOR_OFFSET + axis];
      colors[3 * next + axis] = Math.min(Math.max(color, 0), 1);
    }
    lastRoughness = vertices[start + ROUGHNESS_OFFSET];
    if (vertex >= middle) roughness ??= lastRoughness;
    newIndices[vertex] = next++;
  }

  const triangles = kept
    .subarray(0, keptCount)
    .map((vertex) => newIndices[vertex]);
  let facing = 0;
  for (let first = 0; first < keptCount; first += 3) {
    facing += facingOf(first, normals, positions, triangles);
  }
  if (facing < 0) {
    for (let first = 0; first < keptCount; first += 3) {
      const second = triangles[first + 1];
      triangles[first + 1] = triangles[first + 2];
      triangles[first + 2] = second;
    }
  }
  return {
    colors,
    indices: triangles,
    normals,
    positions,
    roughness: roughness ?? lastRoughness,
  };
};

// How far the face of the triangle whose indices start at `first`, wound
// counter-clockwise, points the way the sum of its vertices' normals does: the
// dot of that sum and the cross product of two of its edges, so a larger
// triangle weighs more, and below 0 where it points against them.
const facingOf = (first, normals, positions, triangles) => {
  const a = 3 * triangles[first];
  const b = 3 * triangles[first + 1];
  const c = 3 * triangles[first + 2];
  let facing = 0;
  for (let axis = 0; axis < 3; axis++) {
    const i = (axis + 1) % 3;
    const j = (axis + 2) % 3;
    const cross =
      (positions[b + i] - positions[a + i]) *
        (positions[c + j] - positions[a + j]) -
      (positions[c + i] - positions[a + i]) *
        (positions[b + j] - positions[a + j]);
    facing +=
      cross * (normals[a + axis] + normals[b + axis] + normals[c + axis]);
  }
  return facing;
};
