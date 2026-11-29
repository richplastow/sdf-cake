/** #### Connects the eaten and reveal sliders, and gives their setters
 * - Finds the two range inputs index.html holds in the container, by their
 *   `data-slider` attribute, `eaten` or `reveal`, and calls the handler
 *   with the new value on each `input` event, which a key, a click on the
 *   track and every step of a drag fire.
 * - The setters change an input's `max` and value together, firing no
 *   `input` event; the eaten slider is disabled while its `max` is 0, and
 *   both while setDisabled() holds them so.
 * - The reveal slider fades in and out, without scaling, as
 *   setRevealShown() says: its `data-state` is `showing` or `hiding`, and
 *   it leaves the layout only once its animation has finished.
 * @param container The element holding the inputs, `.controls`.
 * @param handlers `onEaten` and `onReveal`, each called with the input's
 *   new value, a whole number.
 * @returns `setEaten` and `setReveal`, each taking a value and a `max`,
 *   `setDisabled`, taking whether both sliders are disabled,
 *   `setLocked`, taking whether the eaten and the reveal slider are
 *   locked, which disables each too, and `setRevealShown`, taking whether
 *   the reveal slider shows.
 */
export const connectSliders = (container, { onEaten, onReveal }) => {
  const eaten = container.querySelector('input[data-slider="eaten"]');
  const reveal = container.querySelector('input[data-slider="reveal"]');
  eaten.addEventListener("input", () => onEaten(eaten.valueAsNumber));
  reveal.addEventListener("input", () => onReveal(reveal.valueAsNumber));
  let isDisabled = false;
  let eatenLocked = false;
  let revealLocked = false;
  // A slider is disabled by the page, or locked by autoplay's path; the
  // eaten one also while its `max` is 0.
  const writeDisabled = () => {
    eaten.disabled = isDisabled || eatenLocked || eaten.max === "0";
    reveal.disabled = isDisabled || revealLocked;
  };
  let isRevealShown = false;
  let changeNumber = 0; // the latest show or hide; an older hide can't end it
  return {
    setDisabled: (disabled) => {
      isDisabled = disabled;
      writeDisabled();
    },
    setLocked: (isEatenLocked, isRevealLocked) => {
      eatenLocked = isEatenLocked;
      revealLocked = isRevealLocked;
      writeDisabled();
    },
    setEaten: (value, max) => {
      eaten.max = String(max);
      eaten.value = String(value);
      writeDisabled();
    },
    setRevealShown: (shown) => {
      if (shown === isRevealShown) return;
      isRevealShown = shown;
      const number = ++changeNumber;
      if (shown) {
        reveal.hidden = false;
        reveal.dataset.state = "showing";
        return;
      }
      reveal.dataset.state = "hiding";
      // Reading the animations applies the new state's style first. None
      // running gives an empty list, which settles at once.
      Promise.allSettled(
        reveal.getAnimations().map((animation) => animation.finished),
      ).then(() => {
        if (number !== changeNumber) return; // a show took over
        reveal.hidden = true;
        reveal.removeAttribute("data-state");
      });
    },
    setReveal: (value, max) => {
      reveal.max = String(max);
      reveal.value = String(value);
    },
  };
};
