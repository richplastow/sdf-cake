/**
 * @fileoverview
 * The quality levels, and the quality a query string asks for. Pure: it
 * touches no renderer and no DOM, so Node can run it.
 */

// The level Auto starts each term at, where the split frame is supported.
const AUTO_START_TERM_LEVEL = "half";
// The mesh view's detail where the query names none, in Auto and in Manual.
const DEFAULT_DETAIL_LEVEL = "high";
// Each term level's factor: the side, in full-resolution pixels, of the
// block that shares one computed pixel, 0 for a term not computed.
const TERM_FACTORS = { eighth: 8, half: 2, max: 1, off: 0, quarter: 4 };

/** The mesh view's levels of detail, which only the WebGPU engine draws, from
 * the finest down: what each sets is in src/webgpu/mesh/detail.js. */
export const DETAIL_LEVELS = ["max", "high", "medium", "low"];
/** The resolution's levels, from the render scale's ceiling down. */
export const RESOLUTION_LEVELS = [
  "max",
  "full",
  "four-fifths",
  "two-thirds",
  "half",
  "third",
];
/** A term's levels, from every pixel to not at all. */
export const TERM_LEVELS = ["max", "half", "quarter", "eighth", "off"];

/** #### Gives the quality a query string asks for
 * - A key or a value it does not know is ignored, so that lever keeps its
 *   default.
 * - A query that names any lever with a value it knows asks for Manual, so
 *   those levels hold, a lever it leaves out at `max`, `full` for the
 *   resolution, or `high` for the detail.
 * - Any other starts in Auto, `split=on` alone included, high but not at the
 *   maximum: the detail at `high`, the resolution at `full` and the terms at
 *   `half`, or at `max` where the split frame is not supported, as `half`
 *   would draw as `max`.
 * @param isSplitSupported Whether the device can draw the split frame.
 * @param search The query string, as `location.search` gives it.
 * @returns The quality: `forceSplit`, from `split=on`; `mode`, `"auto"` or
 *   `"manual"`; and the levels of `detail`, `occlusion`, `reflections`,
 *   `resolution` and `shadows`.
 */
export const qualityOfQuery = (isSplitSupported, search) => {
  const params = new URLSearchParams(search);
  let isLeverNamed = false;
  const namedLevelOf = (key, levels) => {
    if (!levels.includes(params.get(key))) return null;
    isLeverNamed = true;
    return params.get(key);
  };
  const detail = namedLevelOf("detail", DETAIL_LEVELS);
  const occlusion = namedLevelOf("occlusion", TERM_LEVELS);
  const reflections = namedLevelOf("reflections", TERM_LEVELS);
  const resolution = namedLevelOf("resolution", RESOLUTION_LEVELS);
  const shadows = namedLevelOf("shadows", TERM_LEVELS);
  const termDefault =
    !isLeverNamed && isSplitSupported ? AUTO_START_TERM_LEVEL : "max";
  return {
    detail: detail ?? DEFAULT_DETAIL_LEVEL,
    forceSplit: params.get("split") === "on",
    mode: isLeverNamed ? "manual" : "auto",
    occlusion: occlusion ?? termDefault,
    reflections: reflections ?? termDefault,
    resolution: resolution ?? "full",
    shadows: shadows ?? termDefault,
  };
};

/** #### Gives a term level's factor
 * @param level A level, as `TERM_LEVELS` names them.
 * @returns The side of the block of pixels that shares one computed pixel:
 *   1, 2, 4 or 8, and 0 for `off`.
 */
export const termFactorOf = (level) => TERM_FACTORS[level];
