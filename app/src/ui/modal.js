/**
 * @fileoverview
 * What the two dialogs behind the Menu button share, the modal Help and
 * Settings and the Performance popup, which is not modal: the fades, the
 * dismiss button with its tooltip, the ‘x’ key and keeping one apart from the
 * other. Then what each kind adds.
 */

import { connectBouncyButton, setButtonDisabled } from "./bouncy-button.js";

// Each connected dialog's way to end at once, so that opening one can end
// the rest.
const enders = new Set();
// Each connected dialog's way to close as ‘x’ does.
const keyDismissers = new Set();
// Whether a dismiss button's tooltip has named the ‘x’ key, and whether ‘x’
// has closed a dialog since. Both are forgotten on a reload.
let hasShownKeyHint = false;
let hasLearntKey = false;

/** #### Connects a modal dialog that the Menu button stands behind
 * - Opens the `<dialog>` with `showModal()`, so the page behind is inert and
 *   focus stays inside, starting on the dismiss button. The Menu button is
 *   disabled while the dialog is open, and takes focus back once it has
 *   closed.
 * - A click or tap outside the dialog closes it, as the dismiss button does.
 * - Escape never closes it, since it hides and shows the controls: a
 *   `keydown` listener on `window`, in the capture phase, cancels the press
 *   while the dialog is open, and so the browser's close request. The
 *   `cancel` event, which a browser may stop letting a page cancel when it
 *   repeats with no user activation between, is cancelled too, as a
 *   backstop. Neither stops propagation, so the controls still toggle.
 * - The rest is connectPanel()'s: the fades, the dismiss button and never
 *   two dialogs at once.
 * @param options `dialog`, the `<dialog>` element; `isTouch`, called with no
 *   arguments to tell whether the device is a touch screen; `menuButton`,
 *   the `.menu-button`; `onClose`, called as a close starts, and `onOpen`,
 *   called as an open ends, each with no arguments, to hide any tooltip
 *   shown before, which a top-layer dialog would stand above; and
 *   `tooltip`, from connectTooltip().
 * @returns `close`, which starts to close the dialog; `isOpen`, giving
 *   whether it is open and not closing; and `open`, which opens it.
 */
export const connectModal = ({
  dialog,
  isTouch,
  menuButton,
  onClose,
  onOpen,
  tooltip,
}) => {
  const modal = connectPanel({
    afterClose: () => menuButton.focus(),
    element: dialog,
    hide: () => {
      dialog.close();
      setButtonDisabled(menuButton, false);
    },
    isShown: () => dialog.open,
    isTouch,
    onClose,
    onOpen,
    show: (dismissButton) => {
      setButtonDisabled(menuButton, true);
      if (dialog.open) dismissButton.focus(); // an open during a close
      else dialog.showModal(); // focuses the dismiss button, `autofocus`
    },
    tooltip,
  });

  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && dialog.open) event.preventDefault();
    },
    { capture: true },
  );
  dialog.addEventListener("cancel", (event) => event.preventDefault());
  // A click or tap on the backdrop lands on the dialog itself, from outside
  // its box. One inside its padding, or a keyboard-made click, does not.
  dialog.addEventListener("click", ({ clientX, clientY, target }) => {
    if (target !== dialog) return;
    const { bottom, left, right, top } = dialog.getBoundingClientRect();
    const isOutside =
      clientX < left || clientX > right || clientY < top || clientY > bottom;
    if (isOutside) modal.close();
  });

  return modal;
};

/** #### Connects a popup that is not modal, over a page that stays live
 * - A plain element, shown and hidden by its `hidden` attribute, so that
 *   opening it moves no focus: `dialog.show()` would run the HTML spec's
 *   dialog focusing steps. Nothing is inert, nothing outside it is listened
 *   to, so a click outside leaves it open, and Escape is not its concern.
 * - A pointer never leaves focus inside: a `mousedown` on it is cancelled,
 *   which stops the browser moving focus, a tap included, and focus that Tab
 *   had brought inside is dropped. `click` and `change` still fire. A press
 *   on the body's scrollbar is not cancelled, so dragging it still scrolls.
 * - A click or tap on a label would focus its radio all the same, as
 *   Chromium's and WebKit's label activation does, so that click is
 *   cancelled and the radio clicked in its place, which focuses nothing.
 *   So focus enters only by Tab.
 * - A close moves focus to the Menu button only if it was inside; the end
 *   that another dialog's opening brings drops it.
 * - The Menu button stays enabled.
 * - The rest is connectPanel()'s: the fades, the dismiss button and never
 *   two dialogs at once.
 * @param options `element`, the popup, holding its scrolling `.modal-body`;
 *   `isTouch`, `menuButton`, `onClose`, `onOpen` and `tooltip`, as
 *   connectModal() takes them.
 * @returns `close`, `isOpen` and `open`, as connectModal() gives them, and
 *   `hasFocus`, giving whether focus is inside the popup.
 */
export const connectPopup = ({
  element,
  isTouch,
  menuButton,
  onClose,
  onOpen,
  tooltip,
}) => {
  const body = element.querySelector(".modal-body");
  const hasFocus = () => element.contains(document.activeElement);
  const dropFocus = () => {
    if (hasFocus()) document.activeElement.blur();
  };
  const popup = connectPanel({
    beforeClose: () => {
      if (hasFocus()) menuButton.focus();
    },
    element,
    hide: () => {
      dropFocus();
      element.hidden = true;
    },
    isShown: () => !element.hidden,
    isTouch,
    onClose,
    onOpen,
    show: () => {
      element.hidden = false;
    },
    tooltip,
  });

  element.addEventListener("mousedown", (event) => {
    dropFocus();
    // Past the body's client width lies its scrollbar, where one takes room.
    const { offsetX, target } = event;
    if (target === body && offsetX >= body.clientWidth) return;
    event.preventDefault();
  });
  element.addEventListener("click", (event) => {
    const radio = event.target.closest("label")?.control;
    // A click on the radio itself, the keyboard's included, is left alone.
    if (!radio || event.target === radio) return;
    event.preventDefault();
    radio.click();
  });

  return { ...popup, hasFocus };
};

/** #### Closes whichever dialog is open, as the ‘x’ key does
 * - Help or the Performance popup. Does nothing with neither open.
 */
export const dismissModalByKey = () => {
  for (const dismiss of keyDismissers) dismiss();
};

/** #### Gives a button's tooltip text as lines of parts
 * - Its name and, with a mouse, a grey italic hint line naming the key, such
 *   as "Press [h] to open".
 * @param name The button's name.
 * @param key The key that does what the button does.
 * @param verb What that key does, such as `"open"`.
 * @param isTouch Whether the device is a touch screen, which has no keys.
 * @returns The lines, as renderRichText() takes them.
 */
export const tooltipTextOf = (name, key, verb, isTouch) =>
  isTouch
    ? [[name]]
    : [[name], [{ hint: ["Press ", { key }, ` to ${verb}`] }]];

// Connects what both kinds of dialog share.
// - Fades in and out, its `data-state` being `showing` or `hiding`, and is
//   hidden only once the animation has finished, as src/ui/dialogs.js does.
//   It counts as closed from the moment a close starts, so the page resumes
//   at once, and an open during a close cancels it.
// - Never two at once: opening one first ends any other, open or still
//   closing, with no animation and its pending close cancelled.
// - Once a dismiss button's tooltip has named the ‘x’ key, and ‘x’ has then
//   closed a dialog, the key is taken as learnt: keyboard focus no longer
//   shows that tooltip on any dialog. Hover and long-press still do.
// - Throws at once if the element has no dismiss button, `.modal-dismiss`.
// `show`, taking the dismiss button, and `hide` show and hide the element,
// which `isShown` tells of; `beforeClose` and `afterClose` are called as a
// close starts and once it has run to its end.
const connectPanel = ({
  afterClose = () => {},
  beforeClose = () => {},
  element,
  hide,
  isShown,
  isTouch,
  onClose,
  onOpen,
  show,
  tooltip,
}) => {
  const dismissButton = element.querySelector(".modal-dismiss");
  if (dismissButton === null) {
    throw new Error("No dismiss button: .modal-dismiss");
  }
  let isOpenNow = false; // open and not closing
  let changeNumber = 0; // the latest open or close; an older close can't end it

  // Hides the element, and leaves it as it was before it opened.
  const finishClose = () => {
    hide();
    element.inert = false;
    element.removeAttribute("data-state");
  };

  // Ends the dialog at once, for another to open.
  const end = () => {
    if (!isShown()) return;
    if (isOpenNow) onClose();
    isOpenNow = false;
    ++changeNumber;
    finishClose();
  };
  enders.add(end);

  const open = () => {
    if (isOpenNow) return;
    for (const endOne of enders) {
      if (endOne !== end) endOne();
    }
    isOpenNow = true;
    ++changeNumber;
    element.inert = false;
    show(dismissButton);
    element.dataset.state = "showing";
    // After show(), whose focus may have shown the dismiss button's tooltip,
    // beside the button while it still scales.
    onOpen();
  };

  const close = () => {
    if (!isOpenNow) return;
    isOpenNow = false;
    const number = ++changeNumber;
    beforeClose();
    element.inert = true;
    element.dataset.state = "hiding";
    onClose();
    // Reading the animations applies the new state's style first, and the
    // subtree holds any slower `::backdrop` scrim's. None running gives an
    // empty list, which settles at once.
    Promise.allSettled(
      element
        .getAnimations({ subtree: true })
        .map((animation) => animation.finished),
    ).then(() => {
      if (number !== changeNumber) return; // an open or an end took over
      finishClose();
      afterClose();
    });
  };

  connectBouncyButton(dismissButton, close, { waitsForAnimation: true });
  tooltip.attach(
    dismissButton,
    () => tooltipTextOf("Dismiss", "x", "close", isTouch()),
    {
      ignoresHiddenControls: true,
      onShow: () => {
        if (!isTouch()) hasShownKeyHint = true; // a touch text names no key
      },
      showsOnFocus: () => !hasLearntKey,
    },
  );
  keyDismissers.add(() => {
    if (!isOpenNow) return;
    if (hasShownKeyHint) hasLearntKey = true;
    close();
  });

  return { close, isOpen: () => isOpenNow, open };
};
