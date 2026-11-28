/**
 * @fileoverview
 * The window's keyboard shortcuts: which press means what, and the listener
 * that calls a handler for each.
 */

import { IS_APPLE_PLATFORM } from "../input/platform.js";

/** #### Takes the window's shortcuts: arrow keys, Space, ‘p’ and two more
 * - Listens on `window` in the capture phase and cancels each press it
 *   handles, so the keys work whatever has focus, a focused range input
 *   never also steps itself, a focused button is never also pressed, and
 *   nothing else in the page sees them.
 * - What a press means is shortcutOf()'s: the plain keys, Shift + Left for
 *   the previous page on every platform, and Cmd + Ctrl + T (Ctrl + Alt +
 *   T off Apple devices) for the colour scheme cycle. Any other press with
 *   Alt, Ctrl or Cmd held is left alone, so the browser's own shortcuts,
 *   such as Alt-Left and Cmd-Left for back, and Ctrl-P, keep working.
 * - Key repeat is allowed for the arrows: each repeat calls its handler
 *   again. A held Space, ‘p’, Shift + Left or chord is cancelled but calls
 *   nothing after its first press, so holding one never flickers the
 *   turntable or the play state, or cycles the scheme or walks back, again
 *   and again.
 * @param handlers `onDown`, `onLeft`, `onPlayPause`, `onPreviousPage`,
 *   `onRight`, `onSchemeCycle`, `onSpace` and `onUp`, each called with no
 *   arguments on a press of its key or chord.
 */
export const connectKeys = ({
  onDown,
  onLeft,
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
      switch (shortcutOf(event, IS_APPLE_PLATFORM)) {
        case "down":
          onDown();
          break;
        case "left":
          onLeft();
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
 *   the arrows, `"space"` for Space, and `"play-pause"` for ‘p’ or ‘P’.
 *   Shift does not change them.
 * - Left, in the same way: `"previous-page"` with Shift held, on every
 *   platform, and `"left"` without it. Shift is read first, so Shift +
 *   Left never steps the slider. Chrome on macOS takes Cmd + Left for
 *   Back, and a page cannot cancel that reliably, so the chord is not Cmd
 *   or Ctrl + Left.
 * - One chord, by platform: `"scheme-cycle"` for Cmd + Ctrl + T on an
 *   Apple device and Ctrl + Alt + T elsewhere, with no other modifier of
 *   Alt, Ctrl and Cmd. A press of ‘t’ on its own, or with another
 *   combination, is `null`.
 * - Any other press with Alt, Ctrl or Cmd held, Cmd + Left and Ctrl + Left
 *   included, is `null`.
 * - Pure: reads only its arguments, so Node can run it.
 * @param event A key event's `altKey`, `ctrlKey`, `key`, `metaKey` and
 *   `shiftKey`.
 * @param isApple Whether the device is Apple's, where Cmd stands in for
 *   Ctrl.
 * @returns `"down"`, `"left"`, `"play-pause"`, `"previous-page"`,
 *   `"right"`, `"scheme-cycle"`, `"space"` or `"up"`, or `null`.
 */
export const shortcutOf = (event, isApple) => {
  const { altKey, ctrlKey, key, metaKey, shiftKey } = event;
  if (!altKey && !ctrlKey && !metaKey) {
    switch (key) {
      case " ":
        return "space";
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
      default:
        return null;
    }
  }

  // The pair of modifiers the chord's platform names for T.
  const isSchemeChord = isApple
    ? metaKey && ctrlKey && !altKey
    : ctrlKey && altKey && !metaKey;
  if ((key === "T" || key === "t") && isSchemeChord) return "scheme-cycle";
  return null;
};
