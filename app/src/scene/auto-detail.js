/**
 * @fileoverview
 * Auto while the WebGPU engine draws: the controller that holds the highest
 * levels of the mesh view's detail and of the resolution that keep about 30
 * frames a second, by lowering and raising them one notch at a time. How a
 * frame is measured and judged, and how a raise is tried, is
 * auto-quality.js's, the WebGL engine's own controller. Pure: it touches no
 * renderer and allocates nothing per step, so Node can run it.
 */

import {
  createControllerState,
  judgeMean,
  lowerResolutionLevelOf,
  measureFrame,
  raiseLevel,
  recordLowering,
  settleAuto,
} from "./auto-quality.js";
import { DETAIL_LEVELS, RESOLUTION_LEVELS } from "./quality.js";
import { renderScaleOf } from "./render-scale.js";

// The levers, as indices into the state's `levels`. A level is an index into
// `DETAIL_LEVELS` or `RESOLUTION_LEVELS`, a greater one being lower.
const DETAIL = 0;
const RESOLUTION = 1;
const LEVER_COUNT = 2;
// The levels a round measures each lever's notches from, and the detail's
// last.
const DETAIL_HIGH = DETAIL_LEVELS.indexOf("high");
const DETAIL_LOW = DETAIL_LEVELS.indexOf("low");
const RESOLUTION_FULL = RESOLUTION_LEVELS.indexOf("full");
// The most lowerings not yet undone, one a notch: three for the detail, and
// five for the resolution.
const MAX_LOWERINGS = DETAIL_LEVELS.length - 1 + RESOLUTION_LEVELS.length - 1;

/** #### Creates Auto's state for the WebGPU engine, already settling
 * - The levels it starts from count as lowerings already made, from the
 *   detail at `max` and the resolution at `full`.
 * @param quality The levels to start from, `detail` and `resolution`, as
 *   src/scene/quality.js names them.
 * @returns The state, for settleAutoDetail(), stepAutoDetail() and
 *   qualityOfAutoDetail().
 */
export const createAutoDetailState = ({ detail, resolution }) => {
  const levels = new Uint8Array(LEVER_COUNT);
  levels[DETAIL] = DETAIL_LEVELS.indexOf(detail);
  levels[RESOLUTION] = RESOLUTION_LEVELS.indexOf(resolution);
  const state = createControllerState(levels, MAX_LOWERINGS);
  seedHistory(state);
  return state;
};

/** #### Gives the levels Auto has reached
 * @param state The state, as createAutoDetailState() made it.
 * @returns The levels of `detail` and `resolution`, as src/scene/quality.js
 *   names them.
 */
export const qualityOfAutoDetail = ({ levels }) => ({
  detail: DETAIL_LEVELS[levels[DETAIL]],
  resolution: RESOLUTION_LEVELS[levels[RESOLUTION]],
});

/** #### Starts Auto settling and measuring afresh, in place
 * - As settleAuto() in auto-quality.js does. Allocates nothing.
 * @param state The state, as createAutoDetailState() made it.
 */
export const settleAutoDetail = (state) => settleAuto(state);

/** #### Steps Auto by one frame, in place
 * - Slow frames lower one lever, the detail first and then in turn, very slow
 *   ones both, and frames that keep up raise the latest lowering, as a trial,
 *   by the measures and thresholds of stepAuto() in auto-quality.js.
 * - A change of level starts settling and measuring afresh.
 * - Allocates nothing, so it is safe on the per-frame path.
 * @param ceiling The greatest render scale, in pixels per reference CSS
 *   pixel.
 * @param frameSeconds The time since the last frame, in seconds.
 * @param state The state, as createAutoDetailState() made it.
 * @returns Whether a level changed.
 */
export const stepAutoDetail = (ceiling, frameSeconds, state) => {
  const meanSeconds = measureFrame(frameSeconds, state);
  if (meanSeconds === null) return false;
  const isChanged = apply(ceiling, judgeMean(meanSeconds, state), state);
  if (isChanged) settleAutoDetail(state);
  return isChanged;
};

// Does what judgeMean() said. Returns whether a level changed.
const apply = (ceiling, verdict, state) => {
  switch (verdict) {
    case "lowerAll":
      return lowerRound(ceiling, true, state);
    case "lowerOne":
      return lowerRound(ceiling, false, state);
    case "raise":
      return raiseLevel(ceiling, RESOLUTION, state);
    default:
      return verdict === "reverted";
  }
};

// Takes a lever down a notch, if it can go down, and returns whether it did.
const lower = (ceiling, isThirdAllowed, lever, state) => {
  const level = lowerLevelOf(
    ceiling,
    isThirdAllowed,
    lever,
    state.levels[lever],
  );
  if (level === null) return false;
  recordLowering(lever, level, state);
  return true;
};

// Gives the level a lever goes down to, or `null` if it cannot go down.
const lowerLevelOf = (ceiling, isThirdAllowed, lever, level) => {
  if (lever === RESOLUTION) {
    return lowerResolutionLevelOf(ceiling, isThirdAllowed, level);
  }
  return level === DETAIL_LOW ? null : level + 1;
};

// Lowers the round's next lever that can go down a notch, or, for very slow
// frames, each one that can, in the round's order. The resolution may take
// its last level only where the detail is at its own as the round begins.
// Returns whether any lever went down.
const lowerRound = (ceiling, isEvery, state) => {
  const isThirdAllowed = state.levels[DETAIL] === DETAIL_LOW;
  const isResolutionFirst =
    isAboveFull(ceiling, state) || !isDetailNext(state);
  const first = isResolutionFirst ? RESOLUTION : DETAIL;
  let isChanged = false;
  for (let offset = 0; offset < LEVER_COUNT; offset++) {
    const lever = (first + offset) % LEVER_COUNT;
    if (!lower(ceiling, isThirdAllowed, lever, state)) continue;
    if (!isEvery) return true;
    isChanged = true;
  }
  return isChanged;
};

// Says whether the resolution draws above `full`, where only a raise, or the
// visitor in Manual, can have put it.
const isAboveFull = (ceiling, { levels }) =>
  renderScaleOf(ceiling, RESOLUTION_LEVELS[levels[RESOLUTION]]) >
  renderScaleOf(ceiling, "full");

// Says whether a round takes the detail next, so that a slow device loses its
// fine mesh before its sharp picture: unless the detail stands more notches
// below `high` than the resolution does below `full`. A resolution of `max`
// that draws as `full` does stands none below it.
const isDetailNext = ({ levels }) =>
  levels[DETAIL] - DETAIL_HIGH <=
  Math.max(levels[RESOLUTION] - RESOLUTION_FULL, 0);

// Records the levels the state starts from as lowerings already made, in the
// order the rounds would have made them from the detail at `max` and the
// resolution at `full`.
const seedHistory = (state) => {
  const { levels } = state;
  const targets = levels.slice();
  levels[DETAIL] = 0;
  levels[RESOLUTION] = Math.min(targets[RESOLUTION], RESOLUTION_FULL);
  const isShort = (lever) => levels[lever] < targets[lever];
  while (isShort(DETAIL) || isShort(RESOLUTION)) {
    const isDetailTaken =
      isShort(DETAIL) && (isDetailNext(state) || !isShort(RESOLUTION));
    const lever = isDetailTaken ? DETAIL : RESOLUTION;
    recordLowering(lever, levels[lever] + 1, state);
  }
};
