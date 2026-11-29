/**
 * @fileoverview
 * Autoplay on a `presentation` page with a script: it holds the beat the
 * sliders caption for its reading time, then moves one slider one stop
 * up at a time to the next beat, and stops at the last, where it asks for
 * the end prompt after a while. A pure state machine, stepped by the
 * animation loop's elapsed time and mutated in place, so the per-frame
 * path allocates nothing; Node can run it.
 */

import { beatIndexAt, holdSecondsOf } from "./beats.js";

// The time between autoplay's moves of one stop on the way to the next
// beat, and from the end of a beat's hold to the first, in seconds. A
// first guess, to tune by eye.
const AUTOPLAY_STEP_SECONDS = 0.8;
// How long a page waits, paused and with no caption, before autoplay
// presses Play by itself, in seconds, unless the visitor acts first.
const AUTOPLAY_START_DELAY_SECONDS = 1.5;
// How long the sliders stay at a script's last beat, playing or paused,
// before the end prompt shows, in seconds.
const END_PROMPT_DELAY_SECONDS = 4;
// The beat index that means no beat is held yet, so the next step holds
// the beat the sliders are at afresh.
const NO_BEAT = -1;

/** #### Creates autoplay for one arrival at a page with a script
 * - It starts paused, so the page shows no caption, and a pending start
 *   plays it after `AUTOPLAY_START_DELAY_SECONDS`, from the first step,
 *   holding the beat the sliders are at. The visitor's pause() or play(),
 *   before then, cancels the pending start.
 * @returns The state: the beat held, the seconds left until the next
 *   move, whether it is paused, whether the sliders are at the last beat
 *   and for how many seconds, whether a Right came since they got there,
 *   whether the automatic start is pending and the seconds left to it.
 */
export const createAutoplay = () => ({
  beatIndex: NO_BEAT,
  endSeconds: 0,
  isAtEnd: false,
  isPaused: true,
  isRightPressed: false,
  isStartPending: true,
  startSeconds: AUTOPLAY_START_DELAY_SECONDS,
  waitSeconds: 0,
});

/** #### Steps autoplay by the time elapsed since the last frame
 * - Whether playing or paused, it notes whether the sliders are at the
 *   last beat, and for how long; leaving it resets that time and any
 *   Right.
 * - While playing and short of the last beat, it holds each beat it
 *   reaches for holdSecondsOf() and `AUTOPLAY_STEP_SECONDS` more, then
 *   asks for a move every `AUTOPLAY_STEP_SECONDS`: the reveal slider
 *   while it is below the next beat's stop, else the eaten slider, each
 *   one stop up, never down.
 * @param autoplay The state, as createAutoplay() gives it, mutated.
 * @param beats The page's script's beats.
 * @param deltaSeconds The time elapsed since the last frame, in seconds.
 * @param eatenStep The eaten slider's current step.
 * @param revealStop The reveal slider's current stop.
 * - While its automatic start is pending, it counts the delay down.
 * @returns `"reveal"` or `"eaten"`, the slider to move one stop up this
 *   frame, `"play"` once the automatic start is due, when the caller
 *   presses Play, which calls play(), or `null`.
 */
export const stepAutoplay = (
  autoplay,
  beats,
  deltaSeconds,
  eatenStep,
  revealStop,
) => {
  const index = beatIndexAt(beats, eatenStep, revealStop);
  autoplay.isAtEnd = index === beats.length - 1;
  if (autoplay.isAtEnd) {
    autoplay.endSeconds += deltaSeconds;
  } else {
    autoplay.endSeconds = 0;
    autoplay.isRightPressed = false;
  }
  if (autoplay.isStartPending) {
    autoplay.startSeconds -= deltaSeconds;
    return autoplay.startSeconds <= 0 ? "play" : null;
  }
  if (autoplay.isPaused || autoplay.isAtEnd) return null;
  if (index !== autoplay.beatIndex) {
    autoplay.beatIndex = index;
    autoplay.waitSeconds = holdSecondsOf(beats[index]) + AUTOPLAY_STEP_SECONDS;
  }
  autoplay.waitSeconds -= deltaSeconds;
  if (autoplay.waitSeconds > 0) return null;
  autoplay.waitSeconds += AUTOPLAY_STEP_SECONDS;
  return revealStop < beats[index + 1].reveal ? "reveal" : "eaten";
};

/** #### Tells whether the sliders are at the script's last beat
 * - As of the last step; autoplay makes no move there.
 * @param autoplay The state.
 * @returns Whether they are at the end.
 */
export const isAtEnd = (autoplay) => autoplay.isAtEnd;

/** #### Tells whether the end prompt is due
 * - Once the sliders have stayed at the last beat for
 *   `END_PROMPT_DELAY_SECONDS`, playing or paused, unless a Right came
 *   since they got there.
 * @param autoplay The state.
 * @returns Whether to show the end prompt.
 */
export const isEndPromptDue = (autoplay) =>
  autoplay.isAtEnd &&
  !autoplay.isRightPressed &&
  autoplay.endSeconds >= END_PROMPT_DELAY_SECONDS;

/** #### Notes a Right, by key or button
 * - At the end, it dismisses the end prompt until the sliders leave the
 *   end; elsewhere it does nothing, so a Right that reaches the end still
 *   prompts there.
 * @param autoplay The state, mutated.
 */
export const noteRight = (autoplay) => {
  if (autoplay.isAtEnd) autoplay.isRightPressed = true;
};

/** #### Pauses autoplay, which then makes no move until play()
 * - Cancels a pending automatic start.
 * @param autoplay The state, mutated.
 */
export const pause = (autoplay) => {
  autoplay.isPaused = true;
  autoplay.isStartPending = false;
};

/** #### Resumes autoplay from the beat the sliders are at
 * - Cancels a pending automatic start.
 * - That beat is held afresh, for its full reading time.
 * @param autoplay The state, mutated.
 */
export const play = (autoplay) => {
  autoplay.isPaused = false;
  autoplay.isStartPending = false;
  autoplay.beatIndex = NO_BEAT;
};

/** #### Gives the timing of a script's autoplay, for its progress ring
 * - Each path position holds for `AUTOPLAY_STEP_SECONDS`, and the first
 *   position of each beat for that beat's holdSecondsOf() more, as
 *   stepAutoplay() times them; the last position holds until the end
 *   prompt is due, `END_PROMPT_DELAY_SECONDS`.
 * - Allocates, so it is built once per arrival at a page with a script,
 *   never per frame.
 * @param beats The script's beats.
 * @param path The script's path, as pathOf() in src/tour/path.js gives it.
 * @returns `beatOf`, each position's beat index; `durations` and
 *   `starts`, each position's hold and the seconds from the path's start
 *   to it; `markers`, each beat's start as a fraction of the whole; and
 *   `totalSeconds`, from the start to the end prompt.
 */
export const timelineOf = (beats, path) => {
  const beatOf = [];
  const durations = [];
  const starts = [];
  const markers = [];
  let seconds = 0;
  let lastBeat = NO_BEAT;
  for (let i = 0; i < path.length; i += 1) {
    const beat = beatIndexAt(beats, path[i].eaten, path[i].reveal);
    const isBeatStart = beat !== lastBeat;
    lastBeat = beat;
    const isLast = i === path.length - 1;
    const duration = isLast
      ? END_PROMPT_DELAY_SECONDS
      : AUTOPLAY_STEP_SECONDS +
        (isBeatStart ? holdSecondsOf(beats[beat]) : 0);
    if (isBeatStart) markers.push(seconds);
    beatOf.push(beat);
    durations.push(duration);
    starts.push(seconds);
    seconds += duration;
  }
  return {
    beatOf,
    durations,
    markers: markers.map((start) => start / seconds),
    starts,
    totalSeconds: seconds,
  };
};

/** #### Gives how far autoplay has come, from the first caption to the end
 *   prompt
 * - Counts the path positions passed, then the time spent at the current
 *   one: the hold used up, or at the last position the seconds there. A
 *   position whose beat autoplay has not yet taken up, as just after a
 *   move or a play(), counts from its start, so the ring never jumps.
 * - Allocates nothing.
 * @param autoplay The state.
 * @param index The sliders' index on the path, from pathIndexOf().
 * @param timeline The script's timeline, as timelineOf() gives it.
 * @returns The fraction done, from 0 to 1, or -1 off the path.
 */
export const progressOf = (autoplay, index, timeline) => {
  if (index < 0) return -1;
  const { beatOf, durations, starts, totalSeconds } = timeline;
  const duration = durations[index];
  let spent = 0;
  if (index === durations.length - 1) {
    spent = Math.min(autoplay.endSeconds, duration);
  } else if (beatOf[index] === autoplay.beatIndex) {
    spent = Math.min(Math.max(duration - autoplay.waitSeconds, 0), duration);
  }
  return (starts[index] + spent) / totalSeconds;
};

/** #### Tells whether the automatic start is still pending
 * - While it is, the page is paused and shows no caption.
 * @param autoplay The state.
 * @returns Whether the page waits to press Play by itself.
 */
export const isStartPending = (autoplay) => autoplay.isStartPending;
