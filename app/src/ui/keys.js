/**
 * @fileoverview
 * The window's keyboard shortcuts: which press means what, and the listener
 * that calls a handler for each.
 */

// The arrows, which are left to the browser while focus is inside the
// Performance popup.
const ARROW_SHORTCUTS = new Set(["down", "left", "right", "up"]);
// The shortcuts that move the cake, which the paused app ignores, and which
// are left uncancelled while the modal Help dialog is open.
const PAUSED_SHORTCUTS = new Set([
  "down",
  "left",
  "play-pause",
  "previous-page",
  "right",
  "up",
]);

/** #### Takes the window's shortcuts: arrow keys, Space, ‘p’ and six more
 * - Listens on `window` in the capture phase and cancels each press it
 *   handles, so the keys work whatever has focus, a focused range input
 *   never also steps itself, a focused button is never also pressed, and
 *   nothing else in the page sees them.
 * - What a press means is shortcutOf()'s: the plain keys, Shift + Left for
 *   the previous page on every platform, ‘t’ for the colour scheme
 *   cycle, ‘r’ to switch the rendering engine, ‘h’ or ‘?’ for help, ‘x’ to
 *   dismiss it and ‘q’, for quality, to open or close the Performance
 *   popup, a shortcut the app never tells a visitor of. Any press with Alt,
 *   Ctrl or Cmd held is left alone, so the browser's own shortcuts, such as
 *   Alt-Left and Cmd-Left for back, Cmd-R and Ctrl-P, keep working.
 * - Key repeat is allowed for the arrows: each repeat calls its handler
 *   again. A held Space, ‘p’, ‘q’, ‘r’, ‘t’, ‘h’, ‘x’ or Shift + Left is
 *   cancelled but calls nothing after its first press, so holding one
 *   never flickers the turntable, the play state or the engine, or cycles
 *   the scheme or walks back, again and again.
 * - While the modal Help dialog is open, the arrows, ‘p’ and Shift + Left
 *   call nothing and are not cancelled, so they belong to the dialog, and a
 *   focused radio steps with the arrow keys as the browser means. Space,
 *   ‘q’, ‘r’, ‘t’, ‘h’ and ‘x’ are handled as ever.
 * - The Performance popup is not modal, so every shortcut works while it is
 *   open. Only while focus is inside it, which Tab alone brings, are the
 *   arrows left to the browser, so a focused group of radios steps.
 * @param handlers `isModalOpen`, called with no arguments to tell whether
 *   the Help dialog is open; `isPopupFocused`, called with no arguments to
 *   tell whether focus is inside the Performance popup; and `onDismiss`,
 *   `onDown`, `onEngineToggle`, `onHelp`, `onLeft`, `onPerformanceToggle`,
 *   `onPlayPause`, `onPreviousPage`, `onRight`, `onSchemeCycle`, `onSpace`
 *   and `onUp`, each called with no arguments on a press of its key.
 */
export const connectKeys = ({
  isModalOpen,
  isPopupFocused,
  onDismiss,
  onDown,
  onEngineToggle,
  onHelp,
  onLeft,
  onPerformanceToggle,
  onPlayPause,
  onPreviousPage,
  onRight,
  onSchemeCycle,
  onSpace,
  onUp,
}) => {
  window.addEventListener(
    "keydown",
    (event) => {
      const shortcut = shortcutOf(event);
      if (isModalOpen() && PAUSED_SHORTCUTS.has(shortcut)) return;
      if (ARROW_SHORTCUTS.has(shortcut) && isPopupFocused()) return;
      switch (shortcut) {
        case "dismiss":
          if (!event.repeat) onDismiss();
          break;
        case "down":
          onDown();
          break;
        case "engine-toggle":
          if (!event.repeat) onEngineToggle();
          break;
        case "help":
          if (!event.repeat) onHelp();
          break;
        case "left":
          onLeft();
          break;
        case "performance":
          if (!event.repeat) onPerformanceToggle();
          break;
        case "play-pause":
          if (!event.repeat) onPlayPause();
          break;
        case "previous-page":
          if (!event.repeat) onPreviousPage();
          break;
        case "right":
          onRight();
          break;
        case "scheme-cycle":
          if (!event.repeat) onSchemeCycle();
          break;
        case "space":
          if (!event.repeat) onSpace();
          break;
        case "up":
          onUp();
          break;
        default:
          return;
      }
      event.preventDefault();
      event.stopPropagation();
    },
    { capture: true },
  );
};

/** #### Names the shortcut a key press makes, or `null` to leave it alone
 * - Keys with no Alt, Ctrl or Cmd held: `"down"`, `"right"` and `"up"` for
 *   the arrows, `"space"` for Space, `"performance"` for ‘q’ or ‘Q’,
 *   `"play-pause"` for ‘p’ or ‘P’, `"engine-toggle"` for ‘r’ or ‘R’,
 *   `"scheme-cycle"` for ‘t’ or ‘T’, `"help"` for ‘h’, ‘H’ or ‘?’, and
 *   `"dismiss"` for ‘x’ or ‘X’. Shift does not change them, as ‘?’ needs it
 *   on most layouts.
 * - Left, in the same way: `"previous-page"` with Shift held, on every
 *   platform, and `"left"` without it. Shift is read first, so Shift +
 *   Left never steps the slider. Chrome on macOS takes Cmd + Left for
 *   Back, and a page cannot cancel that reliably, so the chord is not Cmd
 *   or Ctrl + Left.
 * - Any press with Alt, Ctrl or Cmd held, Cmd + Left and Ctrl + Left
 *   included, is `null`.
 * - Pure: reads only its argument, so Node can run it.
 * @param event A key event's `altKey`, `ctrlKey`, `key`, `metaKey` and
 *   `shiftKey`.
 * @returns `"dismiss"`, `"down"`, `"engine-toggle"`, `"help"`, `"left"`,
 *   `"performance"`, `"play-pause"`, `"previous-page"`, `"right"`,
 *   `"scheme-cycle"`, `"space"` or `"up"`, or `null`.
 */
export const shortcutOf = (event) => {
  const { altKey, ctrlKey, key, metaKey, shiftKey } = event;
  if (altKey || ctrlKey || metaKey) return null;
  switch (key) {
    case " ":
      return "space";
    case "?":
    case "H":
    case "h":
      return "help";
    case "ArrowDown":
      return "down";
    case "ArrowLeft":
      return shiftKey ? "previous-page" : "left";
    case "ArrowRight":
      return "right";
    case "ArrowUp":
      return "up";
    case "P":
    case "p":
      return "play-pause";
    case "Q":
    case "q":
      return "performance";
    case "R":
    case "r":
      return "engine-toggle";
    case "T":
    case "t":
      return "scheme-cycle";
    case "X":
    case "x":
      return "dismiss";
    default:
      return null;
  }
};
