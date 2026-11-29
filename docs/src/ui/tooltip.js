import { LONG_PRESS_MILLISECONDS } from "./button-rules.js";
import { renderRichText } from "./rich-text.js";

// How long a mouse or pen must hover a button, unclicked, before its
// tooltip shows, as a native tooltip waits, in milliseconds.
const TOOLTIP_HOVER_DELAY_MILLISECONDS = 1500;
// How long a mouse or pen button must be held down on a button before its
// tooltip shows, as a touch long-press shows it, in milliseconds.
const TOOLTIP_LONG_CLICK_MILLISECONDS = 1500;

/** #### Connects the one tooltip, and gives the function that attaches it
 * - Finds the `.tooltip` element index.html holds, which every attached
 *   button shares: it shows beside the button after a mouse or pen has
 *   hovered it for `TOOLTIP_HOVER_DELAY_MILLISECONDS` without a click, on
 *   keyboard focus (only where `:focus-visible` matches, so a click leaves
 *   none open), on a touch long-press and, after
 *   `TOOLTIP_LONG_CLICK_MILLISECONDS`, on a mouse or pen long-click, and
 *   sets the button's `aria-describedby` to it while it shows. Its text is
 *   the lines of parts the button's text function gives, drawn by
 *   renderRichText(). Never the native `title`.
 * - A click (Enter on a focused button included), a mouse press or leaving
 *   the button cancels the hover's wait and hides a showing tooltip, which
 *   a mouse then brings back only by leaving and hovering for the full
 *   delay again, and a keyboard only by focusing again. It also hides on
 *   blur, the end of a press, a resize and Escape, and stays hidden
 *   while the controls are hidden.
 * - It shows and hides with the CSS animations `data-state` selects, `showing`
 *   or `hiding`. `hidden` is set only once the hide animation has ended, or
 *   at once when none runs, and a show or a hide that interrupts the other
 *   wins: each hide carries a number, and only the latest may finish.
 *   `aria-describedby` and `aria-hidden` change when a hide starts, so
 *   assistive technology never reads a tooltip that is leaving.
 * - Escape hides a showing tooltip and is then spent: the listener is on
 *   `window` in the capture phase and stops propagation only when it hides
 *   one, so src/ui/controls-toggle.js sees Escape only with none showing.
 * - Throws at once if the page has no `.tooltip`.
 * @param controls The element holding the buttons, `.controls`, which
 *   hides its tooltips by its `data-hidden` attribute.
 * @returns `attach`, which takes a button and a function giving its text
 *   as lines of parts, and returns `refresh`, to call when the text may
 *   have changed or the button was hidden, and `dismiss`, to call when a
 *   keyboard shortcut activates the button: it hides the button's showing
 *   tooltip and cancels a pending hover, as a click does.
 */
export const connectTooltip = (controls) => {
  const element = document.querySelector(".tooltip");
  if (element === null) {
    throw new Error("No tooltip: .tooltip");
  }
  let current = null; // the button showing it, and its text function
  let hideNumber = 0; // the latest show or hide, so an older hide can't end it

  const hide = () => {
    if (current === null) return;
    current.button.removeAttribute("aria-describedby");
    current = null;
    element.setAttribute("aria-hidden", "true");
    element.dataset.state = "hiding";
    const number = ++hideNumber;
    // Reading the animations applies the new state's style first. None
    // running gives an empty list, which settles at once.
    Promise.allSettled(
      element.getAnimations().map((animation) => animation.finished),
    ).then(() => {
      if (number !== hideNumber) return; // a show or a newer hide took over
      element.hidden = true;
      element.removeAttribute("data-state");
    });
  };

  // Place the tooltip above a button in the viewport's lower half and below
  // one in its upper half, its pointer under the button's centre, and the
  // box kept within the viewport's sides.
  const place = (button) => {
    const rect = button.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const isAbove = rect.top + rect.height / 2 > innerHeight / 2;
    element.dataset.placement = isAbove ? "above" : "below";
    element.style.top = isAbove
      ? ""
      : `calc(${rect.bottom}px + var(--tooltip-gap))`;
    element.style.bottom = isAbove
      ? `calc(${innerHeight - rect.top}px + var(--tooltip-gap))`
      : "";
    const width = element.offsetWidth;
    const wantedLeft = `${centerX - width / 2}px`;
    const greatestLeft = `100% - var(--tooltip-gutter) - ${width}px`;
    const leastLeft = "var(--tooltip-gutter)";
    element.style.left = `clamp(${leastLeft}, ${wantedLeft}, ${greatestLeft})`;
    // Layout position, unlike a bounding rectangle, ignores the scale of a
    // show or hide animation in progress.
    const left = element.offsetLeft;
    element.style.setProperty("--tooltip-pointer-x", `${centerX - left}px`);
  };

  const show = (button, textOf) => {
    if (controls.hasAttribute("data-hidden") || isHidden(button)) return;
    const isSame = current !== null && current.button === button;
    if (current !== null && !isSame) {
      current.button.removeAttribute("aria-describedby");
    }
    // A refresh of a tooltip already showing keeps its animation. Any other
    // show, including one that interrupts a hide, plays from its start.
    const isRefresh = isSame && element.dataset.state === "showing";
    current = { button, textOf };
    ++hideNumber;
    element.replaceChildren(...renderRichText(textOf()));
    element.removeAttribute("aria-hidden");
    button.setAttribute("aria-describedby", element.id);
    if (isRefresh) {
      place(button);
      return;
    }
    element.removeAttribute("data-state");
    element.hidden = false;
    place(button); // measured with no animation, so unscaled
    element.dataset.state = "showing";
  };

  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape" || current === null) return;
      hide();
      event.stopPropagation();
    },
    true,
  );
  window.addEventListener("resize", hide);
  new MutationObserver(() => {
    if (controls.hasAttribute("data-hidden")) hide();
  }).observe(controls, {
    attributeFilter: ["data-hidden"],
    attributes: true,
  });

  return {
    attach: (button, textOf) => {
      let hoverTimer = null;
      let longPressTimer = null;
      let isTouchPressed = false;
      const isShowing = () => current !== null && current.button === button;
      const hideThis = () => {
        if (isShowing()) hide();
      };
      const cancelHover = () => {
        clearTimeout(hoverTimer);
        hideThis();
      };
      button.addEventListener("pointerenter", (event) => {
        if (event.pointerType === "touch") return;
        clearTimeout(hoverTimer);
        hoverTimer = setTimeout(
          () => show(button, textOf),
          TOOLTIP_HOVER_DELAY_MILLISECONDS,
        );
      });
      button.addEventListener("pointerleave", (event) => {
        if (event.pointerType === "touch") return;
        clearTimeout(longPressTimer);
        cancelHover();
      });
      button.addEventListener("focus", () => {
        if (button.matches(":focus-visible")) show(button, textOf);
      });
      button.addEventListener("blur", hideThis);
      // A click, Enter on a focused button included, dismisses the tooltip.
      button.addEventListener("click", cancelHover);
      button.addEventListener("pointerdown", (event) => {
        const isTouch = event.pointerType === "touch";
        isTouchPressed = isTouch;
        if (!isTouch) cancelHover();
        if (!isTouch && event.button !== 0) return;
        clearTimeout(longPressTimer);
        longPressTimer = setTimeout(
          () => show(button, textOf),
          isTouch ? LONG_PRESS_MILLISECONDS : TOOLTIP_LONG_CLICK_MILLISECONDS,
        );
      });
      const endPress = () => {
        clearTimeout(longPressTimer);
        isTouchPressed = false;
        hideThis();
      };
      button.addEventListener("pointerup", endPress);
      button.addEventListener("pointercancel", endPress);
      // A touch long-press would open the browser's context menu.
      button.addEventListener("contextmenu", (event) => {
        if (isTouchPressed || event.pointerType === "touch") {
          event.preventDefault();
        }
      });
      return {
        dismiss: cancelHover,
        refresh: () => {
          if (!isShowing()) return;
          if (isHidden(button)) hide();
          else show(button, textOf);
        },
      };
    },
  };
};

/** Tells whether a button is hidden, by its own `hidden` or a wrapper's. */
const isHidden = (button) => button.closest("[hidden]") !== null;
