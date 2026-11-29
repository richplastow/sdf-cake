import {
  connectBouncyButton,
  isButtonDisabled,
  playPressCycle,
  setButtonDisabled,
} from "./bouncy-button.js";
import { tooltipTextOf } from "./button-rules.js";

// The steps the progress ring's angle is drawn in, per turn, so the angle
// written each frame comes from strings made once, and changes only when
// it moves a step.
const PROGRESS_STEPS_PER_TURN = 720;
// The width of a beat's gap in the progress ring, in CSS pixels.
const PROGRESS_GAP_PIXELS = 2;
// The progress ring's angles as CSS values, one per step, made once.
const PROGRESS_ANGLES = Array.from(
  { length: PROGRESS_STEPS_PER_TURN + 1 },
  (_, step) => `${(step * 360) / PROGRESS_STEPS_PER_TURN}deg`,
);

/** #### Connects the Play/Pause button, and gives the setter that shows it
 * - Finds the button index.html holds in the container, by its
 *   `data-action` attribute, and calls the handler on each activation,
 *   which a tap and Enter also make. connectBouncyButton() ignores a click
 *   while the button is disabled.
 * - The setter writes the action the button takes, `play` or `pause`, as
 *   its `data-action`, which the CSS reads to show its icon, and as its
 *   `aria-label`, "Play" or "Pause". It writes to the DOM only on a
 *   change, so it is safe to call every frame.
 * - A disabled button is `aria-disabled`, so it stays focusable and its
 *   tooltip can say why.
 * @param container The element holding the button, `.controls`.
 * @param handlers `onPress`, called with no arguments on an activation;
 *   `isTouch`, called with no arguments to tell whether the device is a
 *   touch screen; and `tooltip`, from connectTooltip().
 * - A progress ring round the button, `.play-progress`, shows how far
 *   autoplay has come, from the first caption to the end prompt, with a
 *   gap where each caption begins; it fades in and out by its
 *   `data-shown`. The setter writes its angle only when it moves a step
 *   of `PROGRESS_STEPS_PER_TURN`, from strings made once.
 * @returns `showPlayButton`, which takes the action, `"play"`, `"pause"`
 *   or `null` to hide the button, and whether it is disabled;
 *   `pressPlayButton`, which dismisses the button's tooltip, then plays its
 *   press cycle, for the ‘p’ shortcut; `setProgressMarkers`, which takes
 *   each caption's start as a fraction of the whole, once per page; and
 *   `showProgress`, which takes the fraction done, or -1 to hide the ring.
 */
export const connectPlayButton = (container, { isTouch, onPress, tooltip }) => {
  const button = container.querySelector("button[data-action]");
  const ring = button.querySelector(".play-progress");
  connectBouncyButton(button, onPress);
  let markers = [];
  let areGapsDrawn = true; // no markers yet, so no gaps to draw
  let shownStep = -1;
  let isRingShown = false;
  let shownAction = button.dataset.action;
  let shownDisabled = isButtonDisabled(button);
  let shownHidden = button.hidden;
  const playTooltip = tooltip.attach(button, () =>
    tooltipTextOf({
      action: shownAction,
      isDisabled: shownDisabled,
      isTouch: isTouch(),
      kind: "play-pause",
    }),
  );
  return {
    setProgressMarkers: (fractions) => {
      markers = fractions;
      areGapsDrawn = false;
    },
    showProgress: (fraction) => {
      const isShown = fraction >= 0;
      if (isShown !== isRingShown) {
        isRingShown = isShown;
        ring.toggleAttribute("data-shown", isShown);
      }
      if (!isShown) return;
      // The gaps' angle depends on the ring's size, so they are drawn the
      // first time it shows on a page, when the button has a size.
      if (!areGapsDrawn && ring.offsetWidth > 0) {
        areGapsDrawn = true;
        ring.style.setProperty(
          "--play-progress-gaps",
          gapMaskOf(markers, ring.offsetWidth / 2),
        );
      }
      const step = Math.round(
        Math.min(Math.max(fraction, 0), 1) * PROGRESS_STEPS_PER_TURN,
      );
      if (step === shownStep) return;
      shownStep = step;
      ring.style.setProperty("--play-progress-angle", PROGRESS_ANGLES[step]);
    },
    pressPlayButton: () => {
      playTooltip.dismiss();
      playPressCycle(button);
    },
    showPlayButton: (action, isDisabled) => {
      const isHidden = action === null;
      if (isHidden !== shownHidden) {
        shownHidden = isHidden;
        button.hidden = isHidden;
        playTooltip.refresh();
      }
      if (isHidden) return;
      if (action !== shownAction) {
        shownAction = action;
        button.dataset.action = action;
        button.setAttribute(
          "aria-label",
          action === "play" ? "Play" : "Pause",
        );
        playTooltip.refresh();
      }
      if (isDisabled !== shownDisabled) {
        shownDisabled = isDisabled;
        setButtonDisabled(button, isDisabled);
        playTooltip.refresh();
      }
    },
  };
};

/** #### Gives the progress ring's mask: opaque but for a gap at each marker
 * - Each gap is `PROGRESS_GAP_PIXELS` wide at the ring's outer edge,
 *   centred on its marker; one at 0 wraps round to 360 degrees.
 * @param fractions Each marker as a fraction of a turn, ascending.
 * @param radiusPixels The ring's outer radius, in CSS pixels.
 * @returns A CSS `conic-gradient()`.
 */
const gapMaskOf = (fractions, radiusPixels) => {
  const gap = (PROGRESS_GAP_PIXELS * 180) / (Math.PI * radiusPixels);
  const stops = ["#000 0deg"];
  for (const fraction of fractions) {
    const angle = fraction * 360;
    const from = Math.max(angle - gap / 2, 0);
    const to = angle + gap / 2;
    stops.push(`#000 ${from}deg`, `transparent ${from}deg`);
    stops.push(`transparent ${to}deg`, `#000 ${to}deg`);
  }
  if (fractions[0] === 0) {
    stops.push(`#000 ${360 - gap / 2}deg`, "transparent 0");
  }
  return `conic-gradient(${stops.join(", ")})`;
};
