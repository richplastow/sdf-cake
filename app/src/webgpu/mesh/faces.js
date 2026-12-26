/**
 * @fileoverview
 * The faces the mesher turns the cake into, each a grid of cells over one
 * part of it, the counts and sizes their buffers take, and how much of the
 * scatter's grid is drawn. Pure: nothing here touches WebGPU, so Node can
 * run it.
 */

/** The translucency above which the topping is glazed, unitless: the spring
 * that carries it to 0 never quite arrives. */
export const GLAZE_MIN_TRANSLUCENCY = 0.001;

/** How far outside the cake a cut face's point may lie, in metres, and still
 * be kept: drawn by the screen, and exported in a GLB. */
export const CUT_EDGE_EPSILON_METERS = 0.0005;

/** A vertex's size, in bytes: its position and whether it is valid, then its
 * normal and a spare number, each a `vec4f`. */
export const VERTEX_BYTES = 32;

// The coverage at which the topping's cap is full, unitless, as
// src/webgpu/sdf/topping.js has it.
const COVERAGE_TOP = 0.5;
const INDEX_BYTES = 4; // a u32
const INDICES_PER_CELL = 6; // two triangles
// The most scattered items drawn, one a cell, and so the most cells each way
// from the axis. A settled cake needs 400. As one cake turns into a wider
// one its old, close cells may need more for a moment, as they sink: those
// farthest from the axis are then left out.
const SCATTER_MAX_INSTANCES = 1024;
const SCATTER_MAX_HALF_CELLS = 0.5 * Math.sqrt(SCATTER_MAX_INSTANCES);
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
 * - `leastRows` is the fewest rows gridOf() in detail.js scales a face down
 *   to. The two faces that meet at the plate's outer edge have it: each drops
 *   its outermost cells, and with fewer rows those are wider than the faces
 *   overlap, so a see-through ring runs round the plate.
 * - `isGlaze` marks the two faces of the glaze shell, the topping's own
 *   surface over the cake, traced and drawn only while isGlazed() says so.
 *   The faces of the stack are then traced with the topping hidden.
 * - `texels` is the size, across and down, of the textures that a baked face's
 *   shading is kept in, face-textures.js. The glaze shell has none.
 * - The grids and the textures are those of the `max` level of detail, and
 *   first guesses, to tune by eye.
 */
export const FACES = [
  {
    name: "top",
    part: "stack",
    columns: 384,
    rows: 128,
    made: "rays down",
    texels: [2048, 512],
  },
  {
    name: "side",
    part: "stack",
    columns: 384,
    rows: 96,
    made: "rays inward",
    texels: [2048, 512],
  },
  {
    name: "plateTop",
    part: "plate",
    columns: 384,
    rows: 96,
    leastRows: 48,
    made: "rays down",
    texels: [2048, 512],
  },
  {
    name: "rim",
    part: "plate",
    columns: 384,
    rows: 16,
    leastRows: 16,
    made: "rays inward",
    texels: [2048, 64],
  },
  {
    name: "under",
    part: "plate",
    columns: 192,
    rows: 32,
    made: "rays up",
    texels: [1024, 128],
  },
  {
    name: "cutA",
    part: "stack",
    columns: 128,
    rows: 96,
    made: "sheet",
    texels: [512, 512],
    wedgeSide: 1,
  },
  {
    name: "cutB",
    part: "stack",
    columns: 128,
    rows: 96,
    made: "sheet",
    texels: [512, 512],
    wedgeSide: -1,
  },
  {
    name: "topGlaze",
    part: "stack",
    columns: 384,
    rows: 128,
    made: "rays down",
    isGlaze: true,
  },
  {
    name: "sideGlaze",
    part: "stack",
    columns: 384,
    rows: 96,
    made: "rays inward",
    isGlaze: true,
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

/** #### Tells whether a face's shading is baked into textures
 * - The glaze shell's is not: it reads no field, and what shows through it
 *   depends on where it is seen from.
 * @param face A face, from `FACES`.
 */
export const isBakedFace = ({ texels }) => texels !== undefined;

/** #### Tells whether the topping is translucent enough to be a glaze shell
 * - Compares both numbers as f32s, so that it agrees with the mesher's WGSL.
 * - Allocates nothing, so it is safe on the per-frame path.
 * @param uniforms The cake's uniforms.
 */
export const isGlazed = (uniforms) =>
  Math.fround(uniforms.toppingTranslucency.value) >
  Math.fround(GLAZE_MIN_TRANSLUCENCY);

/** #### Tells whether a face is a sheet, placed on a plane, not traced
 * @param face A face, from `FACES`.
 */
export const isSheet = ({ made }) => made === "sheet";

/** #### Counts the scatter's cells to draw each way from the axis
 * - They cover the flat of the topping's cap, its radius less the rounding of
 *   its edge, as scatterFlatRadius() in src/webgpu/sdf/decorations.js works
 *   it out: every item drawn lies wholly within it.
 * - Allocates nothing, so it is safe on the per-frame path.
 * @param uniforms The cake's uniforms.
 * @returns A whole number of cells, `n`, so `2n` by `2n` are drawn; 0 where
 *   nothing is scattered.
 */
export const scatterHalfCellsOf = (uniforms) => {
  const cellMeters = uniforms.scatterCellMeters.value;
  const hasScatter =
    uniforms.scatterKind.value > 0 && uniforms.scatterScale.value > 0;
  if (!hasScatter || cellMeters <= 0) return 0;
  const thicknessMeters = uniforms.toppingThicknessMeters.value;
  const capShare = Math.min(uniforms.toppingCoverage.value / COVERAGE_TOP, 1);
  const capRadiusMeters =
    Math.max(capShare, 0) *
    (uniforms.toppingRadiusMeters.value + thicknessMeters);
  const roundingMeters = Math.min(
    uniforms.toppingRoundingMeters.value,
    0.5 * thicknessMeters,
    capRadiusMeters,
  );
  const flatMeters = capRadiusMeters - roundingMeters;
  if (flatMeters <= 0) return 0;
  return Math.min(Math.ceil(flatMeters / cellMeters), SCATTER_MAX_HALF_CELLS);
};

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
