/**
 * @fileoverview
 * The button rules that need no DOM: when a pointer press activates a
 * button, when the Previous Track button shows, and what a circular icon
 * button's tooltip says, as plain data.
 */

/** How long a press may last, in milliseconds, before it is a long-press. */
export const LONG_PRESS_MILLISECONDS = 500;

/** #### Tells whether a pointer press activates its button
 * - A press activates only when released over the button, and held for
 *   less than the long-press time.
 * @param heldMilliseconds How long the press lasted, in milliseconds.
 * @param isOverButton Whether the press was released over the button.
 * @param longPressMilliseconds The long-press time, in milliseconds.
 * @returns Whether the press activates the button.
 */
export const pressActivates = ({
  heldMilliseconds,
  isOverButton,
  longPressMilliseconds,
}) => isOverButton && heldMilliseconds < longPressMilliseconds;

// The arrow key caps' glyphs. Each has an emoji form too, so U+FE0E, the
// text variation selector, follows to make it render as text.
const TEXT_VARIATION_SELECTOR = "\uFE0E";
// Leftwards black arrow.
const LEFT_KEY_CAP = `\u2B05${TEXT_VARIATION_SELECTOR}`;
// Black rightwards arrow.
const RIGHT_KEY_CAP = `\u27A1${TEXT_VARIATION_SELECTOR}`;
// Shift's key cap glyph, upwards white arrow, which has no emoji form.
const SHIFT_KEY_CAP = "\u21E7";
// The part that draws the Previous Track button's icon in a small circle.
const PREVIOUS_TRACK_ICON_PART = { icon: "previous-track" };

/** #### Gives the Previous Track button's state on arriving at a page
 * - The Previous Track button, `<<`, walks to the previous page from a
 *   cake's first eaten step, where the Previous arrow is disabled. It
 *   shows on arrival only when the page was reached by Shift + Left
 *   (`"chord"`) or by the button itself (`"previous-track"`), so repeated
 *   presses stay under the visitor's finger. Any other arrival, forward
 *   use included, hides it, as does a page with no previous page.
 * - Pure: reads only its arguments, so Node can run it.
 * @param arrival How the page was reached: `"chord"`, `"previous-track"`
 *   or `"other"`, which is every other way, a load included.
 * @param hasPrevious Whether the page has a previous page to walk to.
 * @returns The state: `hasLeftStart`, whether the eaten slider has held a
 *   step above its first on this page, which is `false` on arrival, and
 *   `isShown`, whether the button shows.
 */
export const previousTrackOnArrival = ({ arrival, hasPrevious }) => ({
  hasLeftStart: false,
  isShown: hasPrevious && (arrival === "chord" || arrival === "previous-track"),
});

/** #### Gives the Previous Track button's state after the eaten slider moves
 * - The button appears when the slider returns to its first step after
 *   holding a higher one on this page. Moving it up again does not hide
 *   it: only another arrival does.
 * - Pure: reads only its arguments, so Node can run it.
 * @param hasEatenSlider Whether the page shows a cake and its slider.
 * @param hasPrevious Whether the page has a previous page to walk to.
 * @param isAtStart Whether the slider is at its first step now.
 * @param state The state before, as previousTrackOnArrival() gives.
 * @returns The state after, in the same shape.
 */
export const previousTrackOnEaten = ({
  hasEatenSlider,
  hasPrevious,
  isAtStart,
  state,
}) => {
  if (!hasEatenSlider) return state;
  if (!isAtStart) return { hasLeftStart: true, isShown: state.isShown };
  return {
    hasLeftStart: state.hasLeftStart,
    isShown: state.isShown || (state.hasLeftStart && hasPrevious),
  };
};

/** #### Gives the tooltip text of one of the four circular icon buttons
 * - The text says what the button does now. An arrow steps a bite within
 *   a cake, "Bite more" for Next and "Bite less" for Previous, and Next
 *   walks to another page from the eaten slider's end, where its word
 *   follows the kind of page it walks to: "page" for an interlude and
 *   "cake" for any other, as in "Next cake". On an interlude, Previous
 *   says "Previous page".
 * - Previous is disabled at a cake's first eaten step, where it names the
 *   page to reach ("To reach the previous cake") and the way there: the
 *   Previous Track button's small icon while that shows, else Shift +
 *   Left on a mouse device and "move the slider, then back" on a touch
 *   screen. The Previous Track button, kind `"previous-track"`, names the
 *   page it walks to ("Previous cake", "Previous page", "Back to start")
 *   and, on a mouse device, the chord in a hint.
 * - Next is disabled while the eaten slider is locked, with two plain
 *   lines: "Drag the vertical slider", "to the top, to proceed".
 * - A quiz cake's Next is disabled at the eaten slider's end until the
 *   cake is revealed. Its two plain lines say "To reach the next cake",
 *   then "build up the cake" while the reveal slider is below its
 *   maximum, or "Reveal the cake" at its maximum.
 * - The text is plain data, for renderRichText() to turn into DOM nodes:
 *   an array of lines, each an array of parts. A part is a string, a key
 *   cap `{ key }`, or a hint `{ hint: [...] }` of strings and key caps,
 *   which draws grey and italic. A device with a mouse gets a hint on a
 *   second line: an enabled arrow's key, Play/Pause's key and the
 *   Previous Track button's chord.
 * - Throws on a `kind` it does not know.
 * @param action The Play/Pause button's action, `"play"` or `"pause"`.
 * @param isDisabled Whether the button is disabled.
 * @param isEatenAtEnd Whether the eaten slider is at its last step.
 * @param isEatenLocked Whether the eaten slider is locked, which
 *   disables Next: it says to drag the vertical slider to the top.
 * @param isPreviousTrackShown Whether the Previous Track button shows.
 * @param isRevealAtMax Whether the reveal slider is at its maximum.
 * @param isRevealNeeded Whether the page is a quiz cake not yet revealed.
 * @param isTouch Whether the device is a touch screen, which says "Tap"
 *   where a keyboard says "press [p]", and shows no key hint.
 * @param kind `"previous-track"`, `"next"`, `"previous"` or `"play-pause"`.
 * @param pageKind The page's kind: `"welcome"`, `"guess"`,
 *   `"presentation"` or `"interlude"`.
 * @param targetKind The kind of the page an arrow or the Previous Track
 *   button walks to, in the same words as `pageKind`, or `null` where
 *   there is none.
 * @returns The tooltip's lines of parts.
 */
export const tooltipTextOf = ({
  action,
  isDisabled,
  isEatenAtEnd,
  isEatenLocked,
  isPreviousTrackShown,
  isRevealAtMax,
  isRevealNeeded,
  isTouch,
  kind,
  pageKind,
  targetKind,
}) => {
  switch (kind) {
    case "previous-track":
      return withHint(
        [previousTrackTextOf(targetKind)],
        shiftLeftHint(),
        isTouch,
      );
    case "next":
      if (isDisabled) {
        if (isEatenLocked) {
          return [["Drag the vertical slider"], ["to the top, to proceed"]];
        }
        if (isRevealNeeded) {
          return [
            ["To reach the next cake"],
            [isRevealAtMax ? "Reveal the cake" : "build up the cake"],
          ];
        }
        return [["Use the dialog’s button to go on"]];
      }
      return withKeyHint(
        isEatenAtEnd ? `Next ${walkWordOf(targetKind)}` : "Bite more",
        "right",
        RIGHT_KEY_CAP,
        isTouch,
      );
    case "play-pause": {
      if (isDisabled) return [["This cake’s presentation has ended"]];
      const state = action === "pause" ? "playing" : "paused";
      const first = [`Presentation ${state}:`];
      if (isTouch) return [first, [`Tap to ${action}`]];
      return [
        first,
        [{ hint: ["press ", { key: "p" }, ` to ${action}`] }],
      ];
    }
    case "previous": {
      if (isDisabled && pageKind === "welcome") {
        return [["No previous page: this is the start"]];
      }
      if (isDisabled) {
        const reach =
          targetKind === "welcome"
            ? "To reach the start"
            : `To reach the previous ${walkWordOf(targetKind)}`;
        if (isPreviousTrackShown) {
          const verb = isTouch ? "tap " : "press ";
          return [[reach], [verb, PREVIOUS_TRACK_ICON_PART]];
        }
        if (isTouch) return [[reach], ["move the slider, then back"]];
        return [[reach], [{ hint: shiftLeftHint() }]];
      }
      const withLeft = (text) =>
        withKeyHint(text, "left", LEFT_KEY_CAP, isTouch);
      return withLeft(pageKind === "interlude" ? "Previous page" : "Bite less");
    }
    default:
      throw new Error(`No tooltip text for the button kind: ${kind}`);
  }
};

/** Gives what an arrow walks to, as the word after "Next" or "Previous":
 * "page" for an interlude, otherwise "cake". */
const walkWordOf = (targetKind) =>
  targetKind === "interlude" ? "page" : "cake";

/** Gives the Previous Track button's first line: "Back to start" for the
 * welcome page, otherwise "Previous page" or "Previous cake". */
const previousTrackTextOf = (targetKind) =>
  targetKind === "welcome"
    ? "Back to start"
    : `Previous ${walkWordOf(targetKind)}`;

/** Gives the parts of the hint that names the Shift + Left chord, "shift +
 * left arrow key [⇧] + [⬅]". */
const shiftLeftHint = () => [
  "shift + left arrow key ",
  { key: SHIFT_KEY_CAP },
  " + ",
  { key: LEFT_KEY_CAP },
];

/** Gives a line of text and, on a device with a mouse, a second line
 * holding a hint of parts, grey and italic. */
const withHint = (line, hintParts, isTouch) =>
  isTouch ? [line] : [line, [{ hint: hintParts }]];

/** Gives a line of text and, unless the device is a touch screen, a second
 * line holding a grey italic hint such as "left arrow key [⬅]", with the
 * key's direction and the glyph on its cap. */
const withKeyHint = (text, direction, glyph, isTouch) => {
  const lines = [[text]];
  if (!isTouch) {
    lines.push([{ hint: [`${direction} arrow key `, { key: glyph }] }]);
  }
  return lines;
};
