import { connectBouncyButton, setButtonDisabled } from "./bouncy-button.js";
import { connectModal, tooltipTextOf } from "./modal.js";

/** #### Connects the Menu button and the Help and Settings modal
 * - Finds the `.help-dialog` element index.html holds, its Performance
 *   button, `.performance-button`, its Download 3D model button,
 *   `.download-button`, and the Menu button, `.menu-button`, which lies
 *   outside the controls so hiding them never hides it. The buttons bounce
 *   and activate like every other, and the Menu button has a tooltip, whose
 *   hint line shows only with a mouse.
 * - The dialog is src/ui/modal.js's to open and close: it grows in from a
 *   point near the Menu button, over a scrim.
 * - A change of a radio calls the handler for its setting, and `sync`
 *   checks the radios that match the app's state, whoever changed it.
 * - Throws at once if the page lacks the dialog or a button.
 * @param handlers `isTouch`, called with no arguments to tell whether the
 *   device is a touch screen; `onClose`, called as a close starts, and
 *   `onOpen`, called as an open ends, each with no arguments, to hide any
 *   tooltip shown before, which a top-layer dialog would stand above;
 *   `onControlsChange`, called with whether the controls should show;
 *   `onDownload`, called with no arguments when the Download 3D model
 *   button activates; `onEngineChange`, called with the rendering engine
 *   chosen, `"webgl"` or `"webgpu"`; `onPerformance`, called with no
 *   arguments when the Performance button activates; `onSchemeChange`, called
 *   with the colour scheme's mode, `"system"`, `"light"` or `"dark"`;
 *   `onTurntableChange`, called with whether the turntable should turn; and
 *   `tooltip`, from connectTooltip().
 * @returns `close`, which starts to close the modal; `disableEngine`, taking
 *   a rendering engine that can no longer be chosen, `"webgl"` or
 *   `"webgpu"`, which disables its radio for good; `isOpen`, giving whether
 *   it is open and not closing; `open`, which opens it;
 *   `setDownloadDisabled`, taking whether the Download 3D model button is
 *   disabled; and `sync`, taking `controlsShown`, `engine`, `schemeMode` and
 *   `turntableOn`, which checks the matching radios.
 */
export const connectHelpDialog = ({
  isTouch,
  onClose,
  onControlsChange,
  onDownload,
  onEngineChange,
  onOpen,
  onPerformance,
  onSchemeChange,
  onTurntableChange,
  tooltip,
}) => {
  const dialog = document.querySelector(".help-dialog");
  const menuButton = document.querySelector(".menu-button");
  const performanceButton = dialog?.querySelector(".performance-button");
  const downloadButton = dialog?.querySelector(".download-button");
  if (
    dialog === null ||
    menuButton === null ||
    performanceButton === null ||
    downloadButton === null
  ) {
    throw new Error(
      "No help dialog: .help-dialog, .menu-button, .performance-button, " +
        ".download-button",
    );
  }
  const radios = new Map(
    [...dialog.querySelectorAll('input[type="radio"]')].map((radio) => [
      `${radio.name}/${radio.value}`,
      radio,
    ]),
  );
  const modal = connectModal({
    dialog,
    isTouch,
    menuButton,
    onClose,
    onOpen,
    tooltip,
  });

  connectBouncyButton(menuButton, modal.open, { waitsForAnimation: true });
  connectBouncyButton(performanceButton, onPerformance, {
    waitsForAnimation: true,
  });
  connectBouncyButton(downloadButton, onDownload);
  tooltip.attach(
    menuButton,
    () => tooltipTextOf("Help and settings", "h", "open", isTouch()),
    { ignoresHiddenControls: true },
  );

  dialog.addEventListener("change", ({ target }) => {
    switch (target.name) {
      case "controls":
        onControlsChange(target.value === "show");
        break;
      case "renderer":
        onEngineChange(target.value);
        break;
      case "theme":
        onSchemeChange(target.value);
        break;
      case "turntable":
        onTurntableChange(target.value === "on");
        break;
    }
  });

  return {
    close: modal.close,
    disableEngine: (engine) => {
      radios.get(`renderer/${engine}`).disabled = true;
    },
    isOpen: modal.isOpen,
    open: modal.open,
    setDownloadDisabled: (isDisabled) => {
      setButtonDisabled(downloadButton, isDisabled);
    },
    sync: ({ controlsShown, engine, schemeMode, turntableOn }) => {
      radios.get(`controls/${controlsShown ? "show" : "hide"}`).checked = true;
      radios.get(`renderer/${engine}`).checked = true;
      radios.get(`theme/${schemeMode}`).checked = true;
      radios.get(`turntable/${turntableOn ? "on" : "off"}`).checked = true;
    },
  };
};
