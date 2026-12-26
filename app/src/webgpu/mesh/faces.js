/**
 * @fileoverview
 * The faces the mesher turns the cake into, each a grid of cells over one
 * part of it, and the counts and sizes their buffers take. Pure: nothing
 * here touches WebGPU, so Node can run it.
 */

/** A vertex's size, in bytes: its position and whether it is valid, then its
 * normal and a spare number, each a `vec4f`. */
export const VERTEX_BYTES = 32;

const INDEX_BYTES = 4; // a u32
const INDICES_PER_CELL = 6; // two triangles
const TRIANGLES_PER_CELL = 2;

/** #### The faces, each a grid of `columns` by `rows` cells
 * - `part` is what it covers: the `plate`, or the `stack`, everything that
 *   stands on it, taken whole, as if no slice were eaten.
 * - `made` is how its vertices are placed: by casting `rays down`, `rays
 *   inward` to the Y axis or `rays up` at the part, whose columns are then
 *   angles that go the whole way round; or as a `sheet` on one of the two
 *   planes of the eaten wedge, whose columns are radii.
 * - `wedgeSide`, on a sheet alone, is the plane it stands on: 1 for the one
 *   half the eaten angle round from +X towards +Z, -1 for the other.
 * - The grids are first guesses, to tune by eye.
 */
export const FACES = [
  { name: "top", part: "stack", columns: 384, rows: 128, made: "rays down" },
  { name: "side", part: "stack", columns: 384, rows: 96, made: "rays inward" },
  {
    name: "plateTop",
    part: "plate",
    columns: 384,
    rows: 96,
    made: "rays down",
  },
  { name: "rim", part: "plate", columns: 384, rows: 16, made: "rays inward" },
  { name: "under", part: "plate", columns: 192, rows: 32, made: "rays up" },
  {
    name: "cutA",
    part: "stack",
    columns: 128,
    rows: 96,
    made: "sheet",
    wedgeSide: 1,
  },
  {
    name: "cutB",
    part: "stack",
    columns: 128,
    rows: 96,
    made: "sheet",
    wedgeSide: -1,
  },
];

/** #### Gives the size of a face's index buffer, in bytes
 * @param face A face, from `FACES`.
 */
export const indexBytesOf = (face) => indexCountOf(face) * INDEX_BYTES;

/** #### Counts a face's indices, dropped cells' included
 * @param face A face, from `FACES`.
 */
export const indexCountOf = ({ columns, rows }) =>
  columns * rows * INDICES_PER_CELL;

/** #### Tells whether a face is a sheet, placed on a plane, not traced
 * @param face A face, from `FACES`.
 */
export const isSheet = ({ made }) => made === "sheet";

/** #### Counts a face's triangles, dropped cells' included
 * @param face A face, from `FACES`.
 */
export const triangleCountOf = ({ columns, rows }) =>
  columns * rows * TRIANGLES_PER_CELL;

/** #### Gives the size of a face's vertex buffer, in bytes
 * @param face A face, from `FACES`.
 */
export const vertexBytesOf = (face) => vertexCountOf(face) * VERTEX_BYTES;

/** #### Counts the vertices along one row of a face
 * - A traced face's last column shares its vertices with its first, as its
 *   columns go the whole way round; a sheet's does not.
 * @param face A face, from `FACES`.
 */
export const vertexColumnsOf = (face) =>
  isSheet(face) ? face.columns + 1 : face.columns;

/** #### Counts a face's vertices
 * @param face A face, from `FACES`.
 */
export const vertexCountOf = (face) =>
  vertexColumnsOf(face) * (face.rows + 1);
