/**
 * @fileoverview
 * What each level of the mesh view's detail sets: how fine the meshes and the
 * shadow map are, and how much of the field each pixel reads. Pure: it
 * touches no GPU, so Node can run it.
 */

import { roundUpTo } from "../uniforms.js";

// The settings of each level, all first guesses, to tune by eye. A coarser
// grid costs less to trace and to draw. A pixel reads the field up to 14
// times in surfaceOf() in shader.js with both flags on, up to 10 with
// `relief` alone, and once with both off, as every level needs the material:
// that one read says how far the pixel is from a pore's wall too, so the
// lowest level still shows its pores, at no more reads.
const DETAIL_SETTINGS = {
  max: {
    gridScale: 1,
    relief: true,
    fieldNormals: true,
    shadowMapSize: 1024,
  },
  high: {
    gridScale: 0.75,
    relief: true,
    fieldNormals: true,
    shadowMapSize: 1024,
  },
  medium: {
    gridScale: 0.5,
    relief: true,
    fieldNormals: false,
    shadowMapSize: 512,
  },
  low: {
    gridScale: 0.3,
    relief: false,
    fieldNormals: false,
    shadowMapSize: 512,
  },
};
// A grid's columns and rows are multiples of this many cells.
const GRID_STEP_CELLS = 4;

/** #### Gives what a level of detail sets
 * @param level The level, as `DETAIL_LEVELS` in src/scene/quality.js names
 *   them.
 * @returns `gridScale`, the share of its columns and rows a face keeps,
 *   unitless; `relief`, whether a pixel over a pore marches to the pore's
 *   wall, rather than guess its depth; `fieldNormals`, whether such a pixel,
 *   and any of a pitted surface, takes the field's normal in place of the
 *   mesh's; and `shadowMapSize`, in texels along each side.
 */
export const detailSettingsOf = (level) => DETAIL_SETTINGS[level];

/** #### Gives a face's grid at a level of detail
 * - Its columns and rows are scaled, then rounded up to a whole
 *   `GRID_STEP_CELLS`. The rows never go below the face's `leastRows`.
 * @param face A face, from `FACES` in faces.js.
 * @param level The level, as detailSettingsOf() takes it.
 * @returns The grid's `columns` and `rows`.
 */
export const gridOf = ({ columns, leastRows = 0, rows }, level) => {
  const { gridScale } = DETAIL_SETTINGS[level];
  return {
    columns: roundUpTo(GRID_STEP_CELLS, gridScale * columns),
    rows: Math.max(roundUpTo(GRID_STEP_CELLS, gridScale * rows), leastRows),
  };
};
