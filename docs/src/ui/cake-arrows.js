import {
  connectBouncyButton,
  isButtonDisabled,
  playPressCycle,
  setButtonDisabled,
} from "./bouncy-button.js";
import {
  previousTrackOnArrival,
  previousTrackOnEaten,
  tooltipTextOf,
} from "./button-rules.js";
import { connectPreviousTrack } from "./previous-track.js";

/** #### Connects the two arrow buttons at the eaten slider's ends
 * - Finds the buttons index.html holds in the container, by their
 *   `data-walk` attribute, `previous` or `next`, and calls the handler on
 *   each activation, which a tap, a mouse click and Enter all make.
 *   connectBouncyButton() ignores a click on a disabled arrow and rules on
 *   the rest.
 * - The handlers decide what each button does. Next does what the Right
 *   key does, and Previous steps the eaten slider back, one step at a
 *   time. It is disabled at a cake's first step, so a rapid press never
 *   walks back a page nobody meant to; the Previous Track button, `<<`,
 *   above it, walks back a page instead. It shows when the eaten slider
 *   returns to its first step after leaving it, or after the visitor
 *   walked back with Shift + Left or with the button itself, as
 *   previousTrackOnArrival() and previousTrackOnEaten() rule, and goes
 *   when the visitor next walks on.
 * - Each button has a tooltip, which says what it does now, and why a
 *   disabled arrow is disabled. Next is also disabled at the eaten
 *   slider's end on a quiz cake not yet revealed, so a click there does
 *   nothing, while the Right key still answers with its hint.
 * @param container The element holding the buttons, `.controls`.
 * @param handlers `onNext`, `onPrevious` and `onPreviousTrack`, each
 *   called with no arguments on an activation of its button; `isTouch`,
 *   called with no arguments to tell whether the device is a touch
 *   screen; and `tooltip`, from connectTooltip().
 * @returns `setNextDisabled` and `setPreviousDisabled`, each taking
 *   whether the page disables its button, which greys it with
 *   `aria-disabled` and keeps it in the tab order, so its tooltip can say
 *   why; `setPage`, taking the page's `kind`, the kinds of the pages Next
 *   and Previous walk to, `nextKind` and `previousKind` (`null` where
 *   there is none), for the tooltips' wording, whether it shows a cake,
 *   `isCake`, and how it was reached, `arrival`, as
 *   previousTrackOnArrival() takes it; `setEaten`, taking the eaten
 *   slider's step and its last step, which decide whether an arrow steps
 *   a bite or walks to another page, and so whether Previous is disabled
 *   and the Previous Track button shows, so it follows `setPage`;
 *   `setReveal`, taking the reveal slider's stop and its last stop, which
 *   the blocked Next's tooltip words; `setRevealNeeded`, taking whether
 *   the page is a quiz cake not yet revealed, which disables Next at the
 *   slider's end; `setEatenLocked`, taking whether the eaten slider is
 *   locked, which disables Next; and `pressNext`, `pressPrevious` and
 *   `pressPreviousTrack`, which dismiss a button's tooltip and play its
 *   press cycle for a keyboard shortcut.
 */
export const connectCakeArrows = (
  container,
  { isTouch, onNext, onPrevious, onPreviousTrack, tooltip },
) => {
  const next = container.querySelector('button[data-walk="next"]');
  const previous = container.querySelector('button[data-walk="previous"]');
  connectBouncyButton(next, onNext);
  connectBouncyButton(previous, onPrevious);
  let pageKind = "welcome";
  let isCake = false;
  let nextKind = null; // the kind of page Next walks to, or null
  let previousKind = null; // likewise for Previous
  let isEatenAtEnd = false;
  let isEatenAtStart = true;
  let isEatenLocked = false;
  let isNextDisabledByPage = false;
  let isPreviousDisabledByPage = false;
  let isRevealAtMax = false;
  let isRevealNeeded = false;
  // Next is disabled by the page, at the slider's end until a quiz cake is
  // revealed, or while the eaten slider is locked.
  const isNextBlocked = () => isRevealNeeded && isEatenAtEnd;
  const writeNextDisabled = () => {
    const disabled =
      isNextDisabledByPage || isNextBlocked() || isEatenLocked;
    setButtonDisabled(next, disabled);
  };
  // Previous is disabled by the page, or at a cake's first step, where the
  // Previous Track button walks back instead.
  const writePreviousDisabled = () => {
    const disabled = isPreviousDisabledByPage || (isCake && isEatenAtStart);
    setButtonDisabled(previous, disabled);
  };
  // The Previous Track button's state: whether it shows, and whether the
  // eaten slider has left its first step on this page.
  let trackState = { hasLeftStart: false, isShown: false };
  const track = connectPreviousTrack(
    container.querySelector(".previous-track"),
    {
      fallbackButton: previous,
      onActivate: onPreviousTrack,
      textOf: () =>
        tooltipTextOf({
          isTouch: isTouch(),
          kind: "previous-track",
          targetKind: previousKind,
        }),
      tooltip,
    },
  );
  const nextTooltip = tooltip.attach(next, () =>
    tooltipTextOf({
      isDisabled: isButtonDisabled(next),
      isEatenAtEnd,
      isEatenLocked,
      isRevealAtMax,
      isRevealNeeded: isNextBlocked(),
      isTouch: isTouch(),
      kind: "next",
      pageKind,
      targetKind: nextKind,
    }),
  );
  const previousTooltip = tooltip.attach(previous, () =>
    tooltipTextOf({
      isDisabled: isButtonDisabled(previous),
      isPreviousTrackShown: track.isShown(),
      isTouch: isTouch(),
      kind: "previous",
      pageKind,
      targetKind: previousKind,
    }),
  );
  return {
    pressNext: () => {
      nextTooltip.dismiss();
      playPressCycle(next);
    },
    pressPrevious: () => {
      previousTooltip.dismiss();
      playPressCycle(previous);
    },
    pressPreviousTrack: track.press,
    setEaten: (step, lastStep) => {
      const wasAtEnd = isEatenAtEnd;
      const wasAtStart = isEatenAtStart;
      const wasTrackShown = trackState.isShown;
      isEatenAtEnd = step === lastStep;
      isEatenAtStart = step === 0;
      trackState = previousTrackOnEaten({
        hasEatenSlider: isCake,
        hasPrevious: previousKind !== null,
        isAtStart: isEatenAtStart,
        state: trackState,
      });
      track.setShown(trackState.isShown);
      writeNextDisabled();
      writePreviousDisabled();
      if (isEatenAtEnd !== wasAtEnd) nextTooltip.refresh();
      const hasTrackChanged = trackState.isShown !== wasTrackShown;
      if (isEatenAtStart !== wasAtStart || hasTrackChanged) {
        previousTooltip.refresh();
      }
    },
    setEatenLocked: (locked) => {
      if (locked === isEatenLocked) return;
      isEatenLocked = locked;
      writeNextDisabled();
      nextTooltip.refresh();
    },
    setNextDisabled: (disabled) => {
      isNextDisabledByPage = disabled;
      writeNextDisabled();
      nextTooltip.refresh();
    },
    setPage: (page) => {
      pageKind = page.kind;
      isCake = page.isCake;
      nextKind = page.nextKind;
      previousKind = page.previousKind;
      trackState = previousTrackOnArrival({
        arrival: page.arrival,
        hasPrevious: previousKind !== null,
      });
      track.setShown(trackState.isShown);
      writePreviousDisabled();
      nextTooltip.refresh();
      previousTooltip.refresh();
      track.refresh();
    },
    setPreviousDisabled: (disabled) => {
      isPreviousDisabledByPage = disabled;
      writePreviousDisabled();
      previousTooltip.refresh();
    },
    setReveal: (stop, max) => {
      const wasAtMax = isRevealAtMax;
      isRevealAtMax = stop === max;
      if (isRevealAtMax !== wasAtMax && isNextBlocked()) nextTooltip.refresh();
    },
    setRevealNeeded: (needed) => {
      if (needed === isRevealNeeded) return;
      isRevealNeeded = needed;
      writeNextDisabled();
      nextTooltip.refresh();
    },
  };
};
