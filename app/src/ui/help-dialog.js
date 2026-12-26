import { connectBouncyButton } from "./bouncy-button.js";
import { connectModal, tooltipTextOf } from "./modal.js";

/** #### Connects the Menu button and the Help and Settings modal
 * - Finds the `.help-dialog` element index.html holds, its Performance
 *   button, `.performance-button`, and the Menu button, `.menu-button`,
 *   which lies outside the controls so hiding them never hides it. The
 *   buttons bounce and activate like every other, and the Menu button has a
 *   tooltip, whose hint line shows only with a mouse.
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
 *   `onEngineChange`, called with the rendering engine chosen, `"webgl"` or
 *   `"webgpu"`; `onPerformance`, called with no arguments when the
 *   Performance button activates; `onSchemeChange`, called with the colour
 *   scheme's mode, `"system"`, `"light"` or `"dark"`; `onTurntableChange`,
 *   called with whether the turntable should turn; and `tooltip`, from
 *   connectTooltip().
 * @returns `close`, which starts to close the modal; `isOpen`, giving
 *   whether it is open and not closing; `open`, which opens it;
 *   `setWebgpuAvailable`, taking whether the WebGPU engine can be chosen,
 *   which enables or disables its radio; and `sync`, taking
 *   `controlsShown`, `engine`, `schemeMode` and `turntableOn`, which checks
 *   the matching radios.
 */
export const connectHelpDialog = ({
  isTouch,
  onClose,
  onControlsChange,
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
  if (dialog === null || menuButton === null || performanceButton === null) {
    throw new Error(
      "No help dialog: .help-dialog, .menu-button, .performance-button",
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
    isOpen: modal.isOpen,
    open: modal.open,
    setWebgpuAvailable: (isAvailable) => {
      radios.get("renderer/webgpu").disabled = !isAvailable;
    },
    sync: ({ controlsShown, engine, schemeMode, turntableOn }) => {
      radios.get(`controls/${controlsShown ? "show" : "hide"}`).checked = true;
      radios.get(`renderer/${engine}`).checked = true;
      radios.get(`theme/${schemeMode}`).checked = true;
      radios.get(`turntable/${turntableOn ? "on" : "off"}`).checked = true;
    },
  };
};
