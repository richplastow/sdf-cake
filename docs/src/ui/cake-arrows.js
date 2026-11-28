/** #### Connects the two arrow buttons at the eaten slider's ends
 * - Finds the buttons index.html holds in the container, by their
 *   `data-walk` attribute, `previous` or `next`, and calls the handler on
 *   each click, which a tap, Enter and Space also fire.
 * - The handlers decide what each button does. Next does what the Right
 *   key does, and Previous steps the eaten slider back and walks to the
 *   previous cake from the slider's first step, which the plain Left key
 *   no longer does, since a phone has no other way back.
 * @param container The element holding the buttons, `.controls`.
 * @param handlers `onNext` and `onPrevious`, each called with no
 *   arguments on a click of its button.
 * @returns `setNextDisabled` and `setPreviousDisabled`, each taking
 *   whether its button is disabled, which takes it out of the tab order.
 */
export const connectCakeArrows = (container, { onNext, onPrevious }) => {
  const next = container.querySelector('button[data-walk="next"]');
  const previous = container.querySelector('button[data-walk="previous"]');
  next.addEventListener("click", () => onNext());
  previous.addEventListener("click", () => onPrevious());
  return {
    setNextDisabled: (disabled) => {
      next.disabled = disabled;
    },
    setPreviousDisabled: (disabled) => {
      previous.disabled = disabled;
    },
  };
};
