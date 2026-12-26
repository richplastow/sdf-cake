/**
 * @fileoverview
 * When each baked face's textures are baked: which faces are stale, and which
 * one, at most, to bake in a frame. A face is baked once the values it shows
 * have come to rest, so a changing cake bakes nothing and a still one is
 * baked once. Pure: it touches no GPU and allocates nothing per step, so Node
 * can run it.
 */

/** The most a uniform may move, in its own unit, and still count as holding.
 * It is ten times the mesher's `REMESH_TOLERANCE`: the layers ride a spring
 * that rings for seconds, by less than the eye sees, and with the mesher's a
 * face was baked again and again until it stopped. */
export const BAKE_SETTLE_TOLERANCE = 0.0001;

/** The most a uniform may differ from its value as last baked, in its own
 * unit, before the face is stale. It is above `BAKE_SETTLE_TOLERANCE`, so
 * what still rings after a bake never undoes it, and moves the layers under
 * their picture by a third of a millimetre at most. No two cakes at rest
 * differ by so little. */
export const BAKE_STALE_TOLERANCE = 0.0003;

// The most faces baked in one frame, so that no frame pays for more.
const BAKES_PER_FRAME = 1;
// How long a face's values must hold before it is baked, in seconds.
const BAKE_SETTLE_SECONDS = 0.2;

/** #### Creates the schedule, every face stale
 * @param faceCount How many faces it is for.
 * @returns One entry a face, for stepBakeSchedule(). The caller writes three
 *   booleans before each step: `hasMoved`, whether a value has moved by more
 *   than `BAKE_SETTLE_TOLERANCE` since the hold began, when the caller then
 *   begins the hold afresh; `isChanged`, whether the face differs from what
 *   its textures were baked with, by more than `BAKE_STALE_TOLERANCE` or by
 *   its mesh's size; and `isDrawn`. The step writes two: `isBaked`, whether
 *   its textures hold the shading of the cake as it stands, false for a stale
 *   face; and `isDue`, whether to bake it in this frame, which it then counts
 *   as done. `heldSeconds` is the step's own.
 */
export const createBakeSchedule = (faceCount) =>
  Array.from({ length: faceCount }, () => ({
    hasMoved: false,
    heldSeconds: 0,
    isBaked: false,
    isChanged: false,
    isDrawn: false,
    isDue: false,
  }));

/** #### Steps the schedule by one frame, in place
 * - A stale face stays stale until it is baked, even where its values return
 *   to those it was baked with, so a spring that swings past them never
 *   flickers between the two ways of drawing it.
 * - Allocates nothing, so it is safe on the per-frame path.
 * @param deltaSeconds The time since the last frame, in seconds.
 * @param schedule The schedule, from createBakeSchedule(), its three inputs
 *   written for this frame.
 */
export const stepBakeSchedule = (deltaSeconds, schedule) => {
  let bakesLeft = BAKES_PER_FRAME;
  for (let index = 0; index < schedule.length; index++) {
    const entry = schedule[index];
    entry.heldSeconds = entry.hasMoved ? 0 : entry.heldSeconds + deltaSeconds;
    if (entry.isChanged) entry.isBaked = false;
    entry.isDue =
      bakesLeft > 0 &&
      entry.isDrawn &&
      !entry.isBaked &&
      entry.heldSeconds >= BAKE_SETTLE_SECONDS;
    if (!entry.isDue) continue;
    entry.isBaked = true;
    bakesLeft--;
  }
};
