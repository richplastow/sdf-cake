/**
 * @fileoverview
 * The quality levels, and the quality a query string asks for. Pure: it
 * touches no renderer and no DOM, so Node can run it.
 */

// Each term level's factor: the side, in full-resolution pixels, of the
// block that shares one computed pixel, 0 for a term not computed.
const TERM_FACTORS = { eighth: 8, half: 2, max: 1, off: 0, quarter: 4 };

/** The render scale's levels: `auto` adapts, the rest are pinned. */
export const RESOLUTION_LEVELS = ["auto", "max", "full", "half", "third"];
/** A term's levels, from every pixel to not at all. */
export const TERM_LEVELS = ["max", "half", "quarter", "eighth", "off"];

/** #### Gives the quality a query string asks for
 * - A key or a value it does not know is ignored, so that lever keeps its
 *   default, as Plan 32's Decision 1 sets them: the frame as it was before
 *   any level existed.
 * @param search The query string, as `location.search` gives it.
 * @returns The quality: `forceSplit`, from `split=on`, and the levels of
 *   `occlusion`, `reflections`, `resolution` and `shadows`.
 */
export const qualityOfQuery = (search) => {
  const params = new URLSearchParams(search);
  const levelOf = (key, levels, fallback) =>
    levels.includes(params.get(key)) ? params.get(key) : fallback;
  return {
    forceSplit: params.get("split") === "on",
    occlusion: levelOf("occlusion", TERM_LEVELS, "max"),
    reflections: levelOf("reflections", TERM_LEVELS, "max"),
    resolution: levelOf("resolution", RESOLUTION_LEVELS, "auto"),
    shadows: levelOf("shadows", TERM_LEVELS, "max"),
  };
};

/** #### Gives a term level's factor
 * @param level A level, as `TERM_LEVELS` names them.
 * @returns The side of the block of pixels that shares one computed pixel:
 *   1, 2, 4 or 8, and 0 for `off`.
 */
export const termFactorOf = (level) => TERM_FACTORS[level];
