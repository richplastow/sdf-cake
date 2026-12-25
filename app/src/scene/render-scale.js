/**
 * @fileoverview
 * The render scale, in drawing-buffer pixels per reference CSS pixel: the
 * reference ratio a browser zoom cannot move, the ceiling on the scale, the
 * scale each resolution level draws at, and the pixel ratio to draw at. Pure:
 * it imports nothing and touches no renderer, so Node can run it.
 */

/** The least render scale, in drawing-buffer pixels per reference CSS pixel. */
export const MIN_RENDER_SCALE = 0.35;

// The scales of the two levels between `full` and `half`, in pixels per
// reference CSS pixel: 64 % and 44 % of the pixels of `full`, so each step
// from `full` down to `half` removes about a third of them or more.
const FOUR_FIFTHS_RENDER_SCALE = 0.8;
const TWO_THIRDS_RENDER_SCALE = 2 / 3;
// The scale each resolution level asks for, before the ceiling caps it, in
// pixels per reference CSS pixel.
const LEVEL_RENDER_SCALES = {
  "four-fifths": FOUR_FIFTHS_RENDER_SCALE,
  full: 1,
  half: 0.5,
  max: Infinity,
  third: MIN_RENDER_SCALE,
  "two-thirds": TWO_THIRDS_RENDER_SCALE,
};

/** #### Creates the zoom state, which remembers the reference ratio
 * - The reference ratio is the lowest `devicePixelRatio` seen, taken as the
 *   ratio at 100 % browser zoom. The CSS pixel at that ratio is the
 *   reference CSS pixel, which the render scale's units count.
 * @param ratio The device pixel ratio at load.
 * @returns The state, for stepLowestRatio().
 */
export const createZoomState = (ratio) => ({ lowestRatio: ratio });

/** #### Lowers the reference ratio to a new low, in place
 * - Allocates nothing, so it is safe on the per-frame path.
 * @param ratio The device pixel ratio now.
 * @param state The state, as createZoomState() made it.
 */
export const stepLowestRatio = (ratio, state) => {
  state.lowestRatio = Math.min(state.lowestRatio, ratio);
};

/** #### Gives the render scale's ceiling
 * @param lowestRatio The reference ratio, as the zoom state holds it.
 * @param maxRatio The cap, in drawing-buffer pixels per reference CSS pixel.
 * @returns The smaller of the two, in pixels per reference CSS pixel.
 */
export const renderScaleCeilingOf = (lowestRatio, maxRatio) =>
  Math.min(lowestRatio, maxRatio);

/** #### Gives the render scale a resolution level draws at
 * @param ceiling The greatest render scale, in pixels per reference CSS
 *   pixel.
 * @param level `"max"`, `"full"`, `"four-fifths"`, `"two-thirds"`,
 *   `"half"` or `"third"`, as src/scene/quality.js names them.
 * @returns The level's scale, capped at the ceiling, in pixels per
 *   reference CSS pixel.
 */
export const renderScaleOf = (ceiling, level) =>
  Math.min(LEVEL_RENDER_SCALES[level], ceiling);

/** #### Gives the pixel ratio to draw at, per actual CSS pixel
 * @param lowestRatio The reference ratio, as the zoom state holds it.
 * @param ratio The device pixel ratio now.
 * @param scale The render scale, in pixels per reference CSS pixel.
 * @returns The ratio that `renderer.setPixelRatio()` takes.
 */
export const drawnPixelRatioOf = (lowestRatio, ratio, scale) =>
  (scale * ratio) / lowestRatio;
