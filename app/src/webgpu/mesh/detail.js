/**
 * @fileoverview
 * What each level of the mesh view's detail sets: how fine the meshes, the
 * faces' textures and the shadow map are. Pure: it touches no GPU, so Node can
 * run it.
 */

import { roundUpTo } from "../uniforms.js";

// The settings of each level, all first guesses, to tune by eye. A coarser
// grid costs less to trace and to draw, and smaller textures less to bake and
// less memory: with their mipmaps, about 73 MB at `max`, 41 at `high`, 18 at
// `medium` and 5 at `low`. No level changes how a pixel is shaded.
const DETAIL_SETTINGS = {
  max: {
    bakeScale: 1,
    gridScale: 1,
    shadowMapSize: 1024,
  },
  high: {
    bakeScale: 0.75,
    gridScale: 0.75,
    shadowMapSize: 1024,
  },
  medium: {
    bakeScale: 0.5,
    gridScale: 0.5,
    shadowMapSize: 512,
  },
  low: {
    bakeScale: 0.25,
    gridScale: 0.3,
    shadowMapSize: 512,
  },
};
// A grid's columns and rows are multiples of this many cells.
const GRID_STEP_CELLS = 4;

/** #### Gives the size of a baked face's textures at a level of detail
 * @param face A face, from `FACES` in faces.js, for which isBakedFace() is
 *   true.
 * @param level The level, as detailSettingsOf() takes it.
 * @returns The `width` and `height`, in texels.
 */
export const bakeSizeOf = ({ texels: [width, height] }, level) => {
  const { bakeScale } = DETAIL_SETTINGS[level];
  return { width: bakeScale * width, height: bakeScale * height };
};

/** #### Gives what a level of detail sets
 * @param level The level, as `DETAIL_LEVELS` in src/scene/quality.js names
 *   them.
 * @returns `bakeScale`, the share of its texels each way a baked face keeps,
 *   and `gridScale`, that of its columns and rows, both unitless; and
 *   `shadowMapSize`, in texels along each side.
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
