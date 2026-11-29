import { connectBouncyButton, playPressCycle } from "./bouncy-button.js";

/** #### Connects the Previous Track button, `<<`, and its fade in and out
 * - Finds the `<button>` inside the slot index.html holds, which stands
 *   fixed at the top left, and makes it bounce and activate like
 *   every round button, calling the handler on each activation.
 * - The slot, not the button, carries the appearing and disappearing
 *   animation, since the button's own `scale` is the hover bounce's. The
 *   CSS animations `data-state` selects, `showing` or `hiding`, play it.
 *   `hidden` is set only once the hide animation has ended, or at once
 *   when none runs, so the button then leaves the layout and the
 *   accessibility tree; a show or a hide that interrupts the other wins,
 *   as each carries a number and only the latest may finish.
 * - A hide moves focus from the button to `fallbackButton` first, so a
 *   keyboard visitor is never left on a button that has gone, and hides
 *   the button's tooltip.
 * - Showing it again while it shows, or hiding it while it is hidden, does
 *   nothing, so repeated presses of the button, each arriving at a page
 *   that keeps it, never replay the animation.
 * @param slot The element holding the button, `.previous-track`.
 * @param fallbackButton The `<button>` that takes focus when the Previous
 *   Track button hides while it has focus.
 * @param onActivate Called with no arguments when the button activates.
 * @param textOf Gives the button's tooltip text, as lines of parts.
 * @param tooltip What connectTooltip() gives, to attach the button to.
 * @returns `isShown`, giving whether the button shows, or is fading in;
 *   `press`, which dismisses its tooltip and plays its press cycle for a
 *   keyboard shortcut; `refresh`, to call when its tooltip's text may have
 *   changed; and `setShown`, taking whether it should show.
 */
export const connectPreviousTrack = (
  slot,
  { fallbackButton, onActivate, textOf, tooltip },
) => {
  const button = slot.querySelector("button");
  connectBouncyButton(button, onActivate);
  const tooltipHandle = tooltip.attach(button, textOf);
  let isShown = false;
  let changeNumber = 0; // the latest show or hide; an older hide can't end it

  const hide = () => {
    // Focus moves while the button is still rendered, so it can leave it.
    if (slot.contains(document.activeElement)) fallbackButton.focus();
    tooltipHandle.dismiss();
    slot.dataset.state = "hiding";
    const number = ++changeNumber;
    // Reading the animations applies the new state's style first. None
    // running gives an empty list, which settles at once.
    Promise.allSettled(
      slot.getAnimations().map((animation) => animation.finished),
    ).then(() => {
      if (number !== changeNumber) return; // a show or a newer hide took over
      slot.hidden = true;
      slot.removeAttribute("data-state");
    });
  };

  const show = () => {
    ++changeNumber;
    slot.hidden = false;
    slot.dataset.state = "showing";
  };

  return {
    isShown: () => isShown,
    press: () => {
      tooltipHandle.dismiss();
      playPressCycle(button);
    },
    refresh: tooltipHandle.refresh,
    setShown: (shown) => {
      if (shown === isShown) return;
      isShown = shown;
      if (shown) show();
      else hide();
    },
  };
};
