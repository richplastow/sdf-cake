import { connectPopup } from "./modal.js";

/** #### Connects the Performance popup
 * - Finds the `.performance-dialog` element index.html holds, its radios,
 *   named `quality-mode`, `detail`, `shadows`, `occlusion`, `reflections`
 *   and `resolution`, and its frame-rate line, `.frame-rate`. The CSS shows
 *   the detail only while the WebGPU engine draws, and the three after it
 *   only while the WebGL one does.
 * - The popup is src/ui/modal.js's to open and close: not modal, at the
 *   upper left of the viewport, so the page behind stays live.
 * - Throws at once if the page lacks the popup, the Menu button or the
 *   line.
 * @param handlers `isTouch`, called with no arguments to tell whether the
 *   device is a touch screen; `onChange`, called with a changed radio's
 *   name and value; `onClose`, called as a close starts, and `onOpen`,
 *   called as an open ends, each with no arguments, to hide any tooltip
 *   shown before; and `tooltip`, from connectTooltip().
 * @returns `close`, which starts to close the popup; `hasFocus`, giving
 *   whether focus is inside it; `isOpen`, giving whether it is open and not
 *   closing; `open`, which opens it, its frame-rate line blank;
 *   `showFrameRate`, taking the whole number of frames drawn a second; and
 *   `sync`, taking `isSplitSupported`, whether the device can draw the split
 *   frame, and `quality`, the `mode` and every lever's level, which checks
 *   and disables the radios to match.
 */
export const connectPerformanceDialog = ({
  isTouch,
  onChange,
  onClose,
  onOpen,
  tooltip,
}) => {
  const dialog = document.querySelector(".performance-dialog");
  const menuButton = document.querySelector(".menu-button");
  const frameRate = dialog?.querySelector(".frame-rate");
  if (dialog === null || menuButton === null || frameRate === null) {
    throw new Error(
      "No performance dialog: .performance-dialog, .menu-button, .frame-rate",
    );
  }
  const radios = [...dialog.querySelectorAll('input[type="radio"]')];
  const popup = connectPopup({
    element: dialog,
    isTouch,
    menuButton,
    onClose,
    onOpen,
    tooltip,
  });
  dialog.addEventListener("change", ({ target }) => {
    onChange(target.name, target.value);
  });

  return {
    close: popup.close,
    hasFocus: popup.hasFocus,
    isOpen: popup.isOpen,
    open: () => {
      frameRate.textContent = ""; // the last figure read may be minutes old
      popup.open();
    },
    showFrameRate: (framesPerSecond) => {
      frameRate.textContent = `FPS: ${framesPerSecond}`;
    },
    sync: ({ isSplitSupported, quality }) => {
      for (const radio of radios) {
        const { name, value } = radio;
        const isMode = name === "quality-mode";
        radio.checked = value === (isMode ? quality.mode : quality[name]);
        // A term's levels between `max` and `off` need the split frame. The
        // detail and the resolution need none.
        const isTerm = !isMode && name !== "detail" && name !== "resolution";
        const needsSplit = isTerm && value !== "max" && value !== "off";
        radio.disabled =
          !isMode &&
          (quality.mode === "auto" || (needsSplit && !isSplitSupported));
      }
    },
  };
};
