/**
 * @fileoverview
 * The colour scheme's lighting blend: pure maths with no Three.js, so node
 * can run it.
 */

// How long a switch of scheme takes to fade the lights, in seconds.
export const COLOR_SCHEME_TRANSITION_SECONDS = 0.3;

/** #### Steps the lighting blend one frame towards its scheme
 * - Moves linearly, at the rate of a full 0 to 1 over
 *   `COLOR_SCHEME_TRANSITION_SECONDS`, and never overshoots.
 * @param blend The blend now, 0 for Dark Mode to 1 for Light Mode.
 * @param deltaSeconds The time elapsed since the last frame, in seconds.
 * @param isLight Whether the page is in Light Mode.
 * @returns The blend after the step, from 0 to 1.
 */
export const stepColorSchemeBlend = (blend, deltaSeconds, isLight) => {
  const step = deltaSeconds / COLOR_SCHEME_TRANSITION_SECONDS;
  return isLight ? Math.min(blend + step, 1) : Math.max(blend - step, 0);
};
