/**
 * @fileoverview
 * Auto: the controller that holds the highest levels of the shadows, the
 * occlusion, the reflections and the resolution that keep about 30 frames a
 * second, by lowering and raising them one notch at a time, while the WebGL
 * engine draws. Its measuring and judging of frames are shared with
 * auto-detail.js, the WebGPU engine's own controller. Pure: it imports only
 * the two other pure modules, touches no renderer and, once its first step
 * has seeded the history, allocates nothing per step, so Node can run it.
 */

import { RESOLUTION_LEVELS, TERM_LEVELS } from "./quality.js";
import { renderScaleOf } from "./render-scale.js";

// How long raising pauses after a raise fails, in seconds: the first time,
// and at most, as each further failure in a row doubles it.
const FIRST_RAISE_PAUSE_SECONDS = 2;
const MAX_RAISE_PAUSE_SECONDS = 16;
// The frame time at and under which a level may rise, and a raise on trial
// stands, in seconds: 29 fps, not 30, as a browser that caps the page at 30
// fps gives 1/30 s with jitter either side.
const KEEP_FRAME_SECONDS = 1 / 29;
// The least time that a window of frames holds, in seconds.
const MIN_WINDOW_SECONDS = 0.25;
// A pause on raising ends early once a window's mean is at most this share
// of the mean that prompted the failed raise, unitless: so large a fall says
// the scene got lighter, and a display's cap never shows one.
const RECOVERY_FACTOR = 0.8;
// How long Auto ignores every frame after a change, at the start and on
// arrival at a cake, in seconds.
const SETTLE_SECONDS = 0.25;
// The frame time past which one lever goes down a notch, in seconds: 24
// fps, as an occasional 25 fps is fine for a cake. The gap from
// `KEEP_FRAME_SECONDS` stops noise lowering a raise that has just passed.
const SLOW_FRAME_SECONDS = 1 / 24;
// The frame time past which every lever goes down a notch at once, in
// seconds: 12 fps, as a phone that slow may stop answering touches.
const URGENT_FRAME_SECONDS = 2 / 24;

// The levers, in the order a round lowers them, as indices into the state's
// `levels`. A level is an index into `TERM_LEVELS`, or into
// `RESOLUTION_LEVELS` for the resolution, a greater one being lower.
const REFLECTIONS = 0;
const OCCLUSION = 1;
const SHADOWS = 2;
const RESOLUTION = 3;
const LEVER_COUNT = 4;
const NO_LEVER = -1;
// The level a term or the resolution cannot go below, and the resolution's
// level before Auto first raises it.
const TERM_OFF = TERM_LEVELS.indexOf("off");
const RESOLUTION_FULL = RESOLUTION_LEVELS.indexOf("full");
const RESOLUTION_THIRD = RESOLUTION_LEVELS.indexOf("third");
// The most lowerings not yet undone, one per notch: four for each of the
// three terms, and five for the resolution.
const MAX_LOWERINGS =
  3 * (TERM_LEVELS.length - 1) + RESOLUTION_LEVELS.length - 1;

/** #### Creates Auto's state, already settling
 * - The levels it starts from count as lowerings already made, which the
 *   first stepAuto() works out, as it alone is told whether the split frame
 *   is supported.
 * @param quality The levels to start from, `occlusion`, `reflections`,
 *   `resolution` and `shadows`, as src/scene/quality.js names them.
 * @returns The state, for settleAuto(), stepAuto() and qualityOfAuto().
 */
export const createAutoState = ({
  occlusion,
  reflections,
  resolution,
  shadows,
}) => {
  const levels = new Uint8Array(LEVER_COUNT);
  levels[REFLECTIONS] = TERM_LEVELS.indexOf(reflections);
  levels[OCCLUSION] = TERM_LEVELS.indexOf(occlusion);
  levels[SHADOWS] = TERM_LEVELS.indexOf(shadows);
  levels[RESOLUTION] = RESOLUTION_LEVELS.indexOf(resolution);
  return { ...createControllerState(levels, MAX_LOWERINGS), isSeeded: false };
};

/** #### Gives the levels Auto has reached
 * @param state The state, as createAutoState() made it.
 * @returns The levels of `occlusion`, `reflections`, `resolution` and
 *   `shadows`, as src/scene/quality.js names them.
 */
export const qualityOfAuto = ({ levels }) => ({
  occlusion: TERM_LEVELS[levels[OCCLUSION]],
  reflections: TERM_LEVELS[levels[REFLECTIONS]],
  resolution: RESOLUTION_LEVELS[levels[RESOLUTION]],
  shadows: TERM_LEVELS[levels[SHADOWS]],
});

/** #### Starts Auto settling and measuring afresh, in place
 * - The levels, the lowerings behind them, a raise on trial and any pause on
 *   raising all stay, so a trial is judged after the settle.
 * - For a change of level, and for a cake reached from a page with none, so
 *   that nothing measured before is judged.
 * - Allocates nothing.
 * @param state The state, as createAutoState() made it.
 */
export const settleAuto = (state) => {
  state.settleSeconds = SETTLE_SECONDS;
  clearWindow(state);
};

/** #### Steps Auto by one frame, in place
 * - Measures the frame by measureFrame(), and judges the mean it gives by
 *   judgeMean(): slow frames lower one lever, very slow ones every lever, and
 *   frames that keep up raise the latest lowering, as a trial.
 * - A change of level starts settling and measuring afresh.
 * - Allocates nothing after its first call, which seeds the history, so it
 *   is safe on the per-frame path.
 * @param ceiling The greatest render scale, in pixels per reference CSS
 *   pixel.
 * @param frameSeconds The time since the last frame, in seconds.
 * @param isSplitSupported Whether the device can draw the split frame:
 *   without it a term has two notches, `max` and `off`.
 * @param state The state, as createAutoState() made it.
 * @returns Whether a level changed.
 */
export const stepAuto = (ceiling, frameSeconds, isSplitSupported, state) => {
  if (!state.isSeeded) seedHistory(isSplitSupported, state);
  const meanSeconds = measureFrame(frameSeconds, state);
  if (meanSeconds === null) return false;
  const isChanged = apply(
    ceiling,
    isSplitSupported,
    judgeMean(meanSeconds, state),
    state,
  );
  if (isChanged) settleAuto(state);
  return isChanged;
};

/** #### Creates a controller's state, already settling
 * - createAutoState() makes one for the WebGL engine's four levers, and
 *   createAutoDetailState() in auto-detail.js one for WebGPU's two.
 * @param levels The levels to start from, one a lever, as a Uint8Array of
 *   indices into each lever's list of levels, a greater one being lower. The
 *   state keeps it, and changes it in place.
 * @param maxLowerings The most lowerings not yet undone, one a notch.
 * @returns The state, for the functions below and settleAuto().
 */
export const createControllerState = (levels, maxLowerings) => ({
  // The lowerings not yet undone, oldest first: each one's lever, and the
  // level it went down from.
  historyFrom: new Uint8Array(maxLowerings),
  historyLength: 0,
  historyLevers: new Uint8Array(maxLowerings),
  isTrialUndo: false,
  levels,
  nextPauseSeconds: FIRST_RAISE_PAUSE_SECONDS, // for the next failed raise
  pauseSeconds: 0, // how much longer raising is paused
  previousMeanSeconds: 0, // the last window's mean, 0 with none since a settle
  raisePromptSeconds: 0, // the mean that the latest raise followed
  settleSeconds: SETTLE_SECONDS, // how much longer frames are ignored
  trialFrom: 0, // the level the raise on trial went up from
  trialLever: NO_LEVER, // the lever a raise is on trial for
  windowFrames: 0,
  windowSeconds: 0,
});

/** #### Judges a mean frame time, and says what to do
 * - A raise on trial is judged first, and put back here if frames no longer
 *   keep up. One that passes may be followed by the next at once.
 * - A pause on raising ends early once frames take much less time than those
 *   that prompted the failed raise.
 * - Allocates nothing.
 * @param meanSeconds The mean, in seconds, from measureFrame().
 * @param state The state, from createControllerState().
 * @returns `"reverted"`, a level having changed; what the caller is to do,
 *   `"lowerAll"`, `"lowerOne"` or `"raise"`; or `null`, for nothing.
 */
export const judgeMean = (meanSeconds, state) => {
  if (state.trialLever !== NO_LEVER) {
    if (meanSeconds > KEEP_FRAME_SECONDS) {
      revertTrial(state);
      return "reverted";
    }
    state.nextPauseSeconds = FIRST_RAISE_PAUSE_SECONDS;
    state.trialLever = NO_LEVER;
  }
  if (
    state.pauseSeconds > 0 &&
    meanSeconds <= RECOVERY_FACTOR * state.raisePromptSeconds
  ) {
    state.pauseSeconds = 0;
    state.nextPauseSeconds = FIRST_RAISE_PAUSE_SECONDS;
  }
  if (meanSeconds > URGENT_FRAME_SECONDS) return "lowerAll";
  if (meanSeconds > SLOW_FRAME_SECONDS) return "lowerOne";
  if (meanSeconds > KEEP_FRAME_SECONDS || state.pauseSeconds > 0) return null;
  state.raisePromptSeconds = meanSeconds;
  return "raise";
};

/** #### Gives the level the resolution goes down to
 * - A level that draws at the same scale is passed over. Allocates nothing.
 * @param ceiling The greatest render scale, in pixels per reference CSS
 *   pixel.
 * @param isThirdAllowed Whether it may take its last level, `third`.
 * @param level Its level now, as an index into `RESOLUTION_LEVELS`.
 * @returns The level, as an index, or `null` if it cannot go down.
 */
export const lowerResolutionLevelOf = (ceiling, isThirdAllowed, level) => {
  const scale = renderScaleOf(ceiling, RESOLUTION_LEVELS[level]);
  for (let next = level + 1; next < RESOLUTION_LEVELS.length; next++) {
    if (next === RESOLUTION_THIRD && !isThirdAllowed) return null;
    if (renderScaleOf(ceiling, RESOLUTION_LEVELS[next]) < scale) return next;
  }
  return null;
};

/** #### Measures one frame, in place
 * - Counts the pause on raising down, and ignores the frame while settling.
 * - Else adds the frame to the window. Each window of `MIN_WINDOW_SECONDS`
 *   is judged beside the one before it, on the smaller of their means. One
 *   late frame, however long, falls in one window alone, so sways nothing.
 * - A mean counts every frame of its window. A busy GPU can hand frames over
 *   in bursts, two short and then one long, and a mean without the longest
 *   would take 20 frames a second for 28.
 * - Allocates nothing.
 * @param frameSeconds The time since the last frame, in seconds.
 * @param state The state, from createControllerState().
 * @returns The mean to judge, in seconds, or `null` while there is none.
 */
export const measureFrame = (frameSeconds, state) => {
  state.pauseSeconds = Math.max(state.pauseSeconds - frameSeconds, 0);
  if (state.settleSeconds > 0) {
    state.settleSeconds -= frameSeconds;
    return null;
  }

  state.windowFrames++;
  state.windowSeconds += frameSeconds;
  if (state.windowSeconds < MIN_WINDOW_SECONDS) return null;
  const meanSeconds = state.windowSeconds / state.windowFrames;
  const previousMeanSeconds = state.previousMeanSeconds;
  clearWindow(state);
  state.previousMeanSeconds = meanSeconds;
  return previousMeanSeconds === 0
    ? null
    : Math.min(previousMeanSeconds, meanSeconds);
};

/** #### Raises a level as a trial, which judgeMean() then judges
 * - Undoes the latest lowering, or with none left, takes the resolution from
 *   `full` to `max` where that draws more pixels. Allocates nothing.
 * @param ceiling The greatest render scale, in pixels per reference CSS
 *   pixel.
 * @param resolutionLever The resolution's index into the state's `levels`.
 * @param state The state, from createControllerState().
 * @returns Whether a level rose.
 */
export const raiseLevel = (ceiling, resolutionLever, state) => {
  const { levels } = state;
  if (state.historyLength > 0) {
    const index = --state.historyLength;
    const lever = state.historyLevers[index];
    state.isTrialUndo = true;
    state.trialFrom = levels[lever];
    state.trialLever = lever;
    levels[lever] = state.historyFrom[index];
    return true;
  }
  const level = levels[resolutionLever];
  if (
    level !== RESOLUTION_FULL ||
    renderScaleOf(ceiling, "max") <= renderScaleOf(ceiling, "full")
  ) {
    return false;
  }
  state.isTrialUndo = false;
  state.trialFrom = level;
  state.trialLever = resolutionLever;
  levels[resolutionLever] = RESOLUTION_LEVELS.indexOf("max");
  return true;
};

/** #### Notes a lowering, and takes its lever down to the level
 * - Allocates nothing.
 * @param lever The lever, as an index into the state's `levels`.
 * @param level The level it goes down to, as an index into its list.
 * @param state The state, from createControllerState().
 */
export const recordLowering = (lever, level, state) => {
  state.historyFrom[state.historyLength] = state.levels[lever];
  state.historyLevers[state.historyLength] = lever;
  state.historyLength++;
  state.levels[lever] = level;
};

// Does what judgeMean() said. Returns whether a level changed.
const apply = (ceiling, isSplitSupported, verdict, state) => {
  switch (verdict) {
    case "lowerAll":
      return lowerRound(ceiling, isSplitSupported, state);
    case "lowerOne":
      return lowerOne(ceiling, isSplitSupported, state);
    case "raise":
      return raiseLevel(ceiling, RESOLUTION, state);
    default:
      return verdict === "reverted";
  }
};

// Says whether the three terms are off, which lets the resolution take its
// last level.
const areTermsOff = ({ levels }) =>
  levels[REFLECTIONS] === TERM_OFF &&
  levels[OCCLUSION] === TERM_OFF &&
  levels[SHADOWS] === TERM_OFF;

// Empties the window of frames being measured, and forgets the one before.
const clearWindow = (state) => {
  state.previousMeanSeconds = 0;
  state.windowFrames = 0;
  state.windowSeconds = 0;
};

// Lowers the next lever, after that of the latest lowering, that can go
// down. Returns whether one could.
const lowerOne = (ceiling, isSplitSupported, state) => {
  const isThirdAllowed = areTermsOff(state);
  const first = nextLeverOf(ceiling, state);
  for (let offset = 0; offset < LEVER_COUNT; offset++) {
    const lever = (first + offset) % LEVER_COUNT;
    if (lower(ceiling, isSplitSupported, isThirdAllowed, lever, state)) {
      return true;
    }
  }
  return false;
};

// Takes a lever down a notch, if it can go down, and returns whether it did.
const lower = (ceiling, isSplitSupported, isThirdAllowed, lever, state) => {
  const level = lowerLevelOf(
    ceiling,
    isSplitSupported,
    isThirdAllowed,
    lever,
    state.levels[lever],
  );
  if (level === null) return false;
  recordLowering(lever, level, state);
  return true;
};

// Gives the level a lever goes down to, or `null` if it cannot go down.
const lowerLevelOf = (
  ceiling,
  isSplitSupported,
  isThirdAllowed,
  lever,
  level,
) => {
  if (lever === RESOLUTION) {
    return lowerResolutionLevelOf(ceiling, isThirdAllowed, level);
  }
  if (level === TERM_OFF) return null;
  return isSplitSupported ? level + 1 : TERM_OFF;
};

// Lowers every lever that can go down, a notch each, in the round's order.
// Whether the resolution may take its last level is judged on the levels
// before the round. Returns whether any lever went down.
const lowerRound = (ceiling, isSplitSupported, state) => {
  const isThirdAllowed = areTermsOff(state);
  const first = nextLeverOf(ceiling, state);
  let isChanged = false;
  for (let offset = 0; offset < LEVER_COUNT; offset++) {
    const lever = (first + offset) % LEVER_COUNT;
    if (lower(ceiling, isSplitSupported, isThirdAllowed, lever, state)) {
      isChanged = true;
    }
  }
  return isChanged;
};

// Gives the lever a round takes next: the one after that of the latest
// lowering not yet undone. With none, and the resolution drawing above
// `full`, the resolution, which undoes the last raise. So lowering and
// raising pass through the same levels, whatever came before.
const nextLeverOf = (ceiling, { historyLength, historyLevers, levels }) => {
  if (historyLength > 0) {
    return (historyLevers[historyLength - 1] + 1) % LEVER_COUNT;
  }
  const scale = renderScaleOf(ceiling, RESOLUTION_LEVELS[levels[RESOLUTION]]);
  return scale > renderScaleOf(ceiling, "full") ? RESOLUTION : REFLECTIONS;
};

// Puts a failed raise back, and pauses raising, for twice as long at the
// next failure in a row. A lowering the raise undid is still in the
// history's arrays, just past their end.
const revertTrial = (state) => {
  state.pauseSeconds = state.nextPauseSeconds;
  state.nextPauseSeconds = Math.min(
    2 * state.nextPauseSeconds,
    MAX_RAISE_PAUSE_SECONDS,
  );
  state.levels[state.trialLever] = state.trialFrom;
  if (state.isTrialUndo) state.historyLength++;
  state.trialLever = NO_LEVER;
};

// Records the levels the state starts from as lowerings already made, in the
// order the rounds would have made them from the terms at `max` and the
// resolution at `full`. The resolution takes three rounds to reach `half`,
// so its last level comes in the fourth, after each term's last.
const seedHistory = (isSplitSupported, state) => {
  const { levels } = state;
  const targets = levels.slice();
  levels.fill(0);
  levels[RESOLUTION] = Math.min(targets[RESOLUTION], RESOLUTION_FULL);
  const isShort = (lever) => levels[lever] < targets[lever];
  let lever = REFLECTIONS;
  while (
    isShort(REFLECTIONS) ||
    isShort(OCCLUSION) ||
    isShort(SHADOWS) ||
    isShort(RESOLUTION)
  ) {
    if (isShort(lever)) {
      const isOneNotch = lever === RESOLUTION || isSplitSupported;
      const level = isOneNotch ? levels[lever] + 1 : targets[lever];
      recordLowering(lever, level, state);
    }
    lever = (lever + 1) % LEVER_COUNT;
  }
  state.isSeeded = true;
};
