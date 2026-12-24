/**
 * @fileoverview
 * The passes that draw a frame, as data, worked out from the quality. Pure:
 * it touches no renderer, so Node can run it. It runs when the quality
 * changes, never per frame.
 */

import { termFactorOf } from "./quality.js";

/** #### Gives the passes of a frame, in the order they draw
 * - With every term at `max` or `off`, or no support for the split frame,
 *   one `direct` pass, each term computed in place or left out, as one draw
 *   costs less than a surface and a composite. A level between then draws
 *   as `max`.
 * - Otherwise the `surface`, then a pass for each term between `max` and
 *   `off`, A to Z, then the `composite`.
 * @param isSplitSupported Whether the device can draw the split frame.
 * @param quality The quality, as qualityOfQuery() gives it.
 * @returns The passes, each with its `factor`, the side of the block of
 *   full-resolution pixels one of its pixels stands for; its `kind`; and
 *   each term's mode for that draw, `occlusion`, `reflections` and
 *   `shadows`: `inline`, computed in place, `sampled`, read from the term's
 *   own pass, or `off`.
 */
export const framePassesOf = (isSplitSupported, quality) => {
  const { forceSplit, occlusion, reflections, shadows } = quality;
  const levels = { occlusion, reflections, shadows };
  const between = isSplitSupported
    ? Object.keys(levels).filter((term) => termFactorOf(levels[term]) > 1)
    : [];
  const isSplit = isSplitSupported && (forceSplit || between.length > 0);
  // How a draw of the whole frame takes a term.
  const modeOf = (term) => {
    if (levels[term] === "off") return "off";
    return between.includes(term) ? "sampled" : "inline";
  };
  const whole = (kind) => ({
    factor: 1,
    kind,
    occlusion: modeOf("occlusion"),
    reflections: modeOf("reflections"),
    shadows: modeOf("shadows"),
  });
  if (!isSplit) return [whole("direct")];

  // A term's pass computes its own term alone. The reflections pass also
  // shades what its ray hits, so it computes the other terms there, unless
  // they are off.
  const termPassOf = (term) => {
    const otherModeOf = (other) =>
      term === "reflections" && levels[other] !== "off" ? "inline" : "off";
    return {
      factor: termFactorOf(levels[term]),
      kind: term,
      occlusion: term === "occlusion" ? "inline" : otherModeOf("occlusion"),
      reflections: term === "reflections" ? "inline" : "off",
      shadows: term === "shadows" ? "inline" : otherModeOf("shadows"),
    };
  };
  const surface = {
    factor: 1,
    kind: "surface",
    occlusion: "off",
    reflections: "off",
    shadows: "off",
  };
  return [surface, ...between.map(termPassOf), whole("composite")];
};
