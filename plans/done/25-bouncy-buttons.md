---
title: Bouncy buttons and accessible tooltips
description: Gives every button springy hover and press animations, removes Android’s tap highlight, and adds custom tooltips on hover, focus and long-press that explain disabled buttons.
type: plan
---

## Context

- The second of five launch-polish plans; follows
  [24](./24-more-controls.md), whose ‘p’ key the play/pause tooltip names.
- Three kinds of button, all in [index.html](../../docs/index.html):
  - the **circular icon buttons**: the cake arrows
    ([cake-arrows.js](../../docs/src/ui/cake-arrows.js)) and the play button
    ([play-button.js](../../docs/src/ui/play-button.js)) and the Previous
    Track button, `|<`
    ([previous-track.js](../../docs/src/ui/previous-track.js), Decision 10),
    each 3rem (48 px) across, with an `aria-label` and no visible text;
  - the **reveal button**, `Reveal…`, in the prompt
    ([prompt.js](../../docs/src/ui/prompt.js));
  - the **tour dialogs’ text buttons**, one per dialog
    ([dialogs.js](../../docs/src/ui/dialogs.js)).
  The reveal and dialog buttons have no CSS today, so they wear the
  browser’s own button face, about 21 px high. The sliders in
  [sliders.js](../../docs/src/ui/sliders.js) are range inputs, not buttons,
  and stay out of this plan.
- Only the arrows and the play button are ever disabled: the reveal, dialog
  and Previous Track buttons never are. Only the arrows and the play button sit against
  the viewport’s edges, in `.controls` and `.play-button`.
- On Android a tap flashes a light-blue square over a button, the
  browser’s default
  [`-webkit-tap-highlight-color`](https://developer.mozilla.org/en-US/docs/Web/CSS/-webkit-tap-highlight-color).
- [keys.js](../../docs/src/ui/keys.js) takes Space, ‘p’ and the arrow keys on
  `window` in the capture phase and cancels them, so a focused button is
  never pressed by Space: Space stops and starts the turntable. Only Enter
  activates a focused button from the keyboard. Escape is
  [controls-toggle.js](../../docs/src/ui/controls-toggle.js)’s, which hides
  the controls.

## Decisions

1. **Two nested elements per button**: the outer one is the `<button>`, which
   animates hover; an inner element holds the button’s visible face and
   animates press, so the two scales multiply and never fight.
   - Circular icon buttons: the disc’s background, radius and icon move to
     the inner element.
   - Reveal and dialog buttons: the browser’s face scales badly in two
     parts, so the face moves to the inner element too, as a plain CSS
     capsule: fully rounded ends (`--text-button-radius`, `100vmax`, never
     `50%`, which makes an ellipse), at least 3rem high like a round button
     (`--text-button-min-height`, from `--cake-arrow-size`), no border, and
     the `<body>`’s colour as its background (`--page-color`, light and
     dark alike, except `#222222` in dark mode, for both, through one token,
     `--text-button-background`), with the text in `--cake-arrow-color`. Its
     keyboard focus ring is the round buttons’ own. The Reveal button and a
     dialog’s button look identical, with the same padding each side
     (`--text-button-padding-inline`). This is a visible change, and the
     hand-over says so.
2. **Scales**, as fractions of the button’s size, each a named CSS custom
   property:

   | State          | Target | Overshoot | Settles at |
   | -------------- | ------ | --------- | ---------- |
   | Hover          | 1.10   | 1.15      | 1.10       |
   | Unhover        | 1.00   | 0.95      | 1.00       |
   | Press          | 1.20   | 1.30      | 1.20       |
   | Release        | 1.00   | 0.95      | 1.00       |

   - Durations, each a CSS custom property: hover and unhover 300 ms
     (`--bounce-hover-duration`), press and release 200 ms
     (`--bounce-press-duration`), and the plain transition under
     `prefers-reduced-motion: reduce` 100 ms (`--bounce-reduced-duration`).
     They are animated by CSS keyframes, so one `prefers-reduced-motion`
     query can replace them with transitions to each state’s settled scale.
   - A keyframe cannot run on leaving `:hover`, so JavaScript sets a
     `data-hover` or `data-press` attribute from `pointerenter`,
     `pointerleave`, `pointerdown` and `pointerup`, and the keyframes read
     it. A button shows no animation until it is first touched. A bounce
     cut short by the next one restarts from its first keyframe: an
     accepted glitch.
   - The hover bounce runs only under `@media (hover: hover)`, so a tap on a
     touch screen leaves no stuck hover.
   - A disabled button (`aria-disabled="true"`, Decision 5) runs no hover or
     press animation, on a click, tap, Enter or shortcut key: the CSS
     excludes it, and the shared button module sets no `data-hover` or
     `data-press` on it and clears both when it becomes disabled, so
     enabling it later plays none.
3. **A pointer press activates only on a quick release over the button.**
   Held for the long-press time, 500 ms (`LONG_PRESS_MILLISECONDS`), or
   released off the button, it plays the release animation but does not
   activate. A `pointercancel` does the same.
   - The rule lives in one pure function, `pressActivates()`.
   - Activation is decided in the `click` handler: a click that follows a
     `pointerdown` on the button is a pointer click, and `pressActivates()`
     rules on it; a click with no pointer press before it is a keyboard
     click, and always activates, so Enter is never blocked. Enter plays the
     press animation on `keydown`, ignoring repeats, and the release on
     `keyup` or `blur`.
   - One small module, shared by every button, adds all this, so each
     button module calls it instead of repeating it.
4. **One tooltip element**, built in plain DOM and positioned beside the
   button with a triangular pointer, linked by `aria-describedby`. Never
   the native `title` tooltip.
   - Only the four circular icon buttons get a tooltip: their visible text
     is nothing, so it names them. The reveal and dialog buttons name
     themselves in words and get none.
   - It shows on hover only after 1.5 s of continued hovering without a
     click (`TOOLTIP_HOVER_DELAY_MILLISECONDS`), as a native tooltip waits;
     a click or leaving the button cancels the wait and hides a showing
     tooltip. It shows at once on keyboard focus (only when
     `:focus-visible` matches, so a mouse click does not leave it open),
     on a touch long-press, at the 500 ms above, and on a mouse or pen
     long-click, after 1.5 s (`TOOLTIP_LONG_CLICK_MILLISECONDS`). It hides
     on unhover, click, blur, release and Escape. A long-click released
     still does not activate (Decision 3).
   - A click dismisses it, Enter on a focused button included, which fires
     `click`. With a mouse it returns only after the pointer leaves the
     button and hovers the full 1.5 s again; hovering on never brings it
     back. After Enter it returns on the next focus. ‘p’, Left and Right
     dismiss their button’s tooltip too (Decision 7), even while a finger
     still long-presses that button.
   - **It shows with a fade and a bounce**, 0.3 s
     (`--tooltip-show-duration`): hidden it sits at 70 %
     (`--tooltip-hidden-scale`), overshoots to 110 %
     (`--tooltip-overshoot-scale`) and settles at 100 %. **It hides with a
     fade and a shrink together**, to 0 % opacity and 70 %, 0.2 s
     (`--tooltip-hide-duration`), and only then is `hidden`. Both scale
     from the tip of the pointer’s triangle, whichever side of the button
     it is on. Under `prefers-reduced-motion: reduce` it only fades.
   - The hide ends when its animation does (`getAnimations()`, so no
     animation ends it at once), never on a timeout. `aria-describedby`
     goes and `aria-hidden` is set when the hide starts. A show that
     interrupts a hide, or a hide a show, wins: each hide carries a number
     and only the latest may set `hidden`. A cut-short animation jumps to
     the next one’s first keyframe: an accepted glitch.
   - Its content is plain data: `tooltipTextOf()` gives lines of parts (a
     string, a key cap or a grey italic hint), which `renderRichText()` in
     [rich-text.js](../../docs/src/ui/rich-text.js) turns into one `<div>`
     per line with `createElement()` and `textContent`, so no HTML is built
     from strings.
   - It is drawn above everything, including the caption, by
     `z-index: var(--tooltip-layer)`, a custom property beside the other
     tokens in `main.css`.
   - Escape hides a showing tooltip and is then spent: with a tooltip
     showing, it does not also hide the controls. With none showing,
     Escape hides the controls as before. The tooltip listens on `window`
     in the capture phase and stops propagation only when it hides one.
   - The tooltip hides while `.controls` is hidden, and refreshes its text
     when the button’s state changes while it shows.
   - It sits above the bottom arrows and below the top-right play button,
     and stays within the viewport’s sides. Its gap, pointer size and
     padding are named custom properties, reusing `--panel-*` tokens where
     they fit.
5. **Disabled buttons use `aria-disabled="true"`**, not `disabled`, so
   they stay focusable and their tooltip can explain why. Next is also
   disabled on a quiz cake (#1 to #4) at the eaten slider’s maximum until
   the cake’s name is revealed; a click on it does nothing, and the Right
   key still answers with its hint popup. Previous is also disabled on a
   cake page while the eaten slider is at its minimum (Decision 10). The
   browser no longer blocks a click on them, so:
   - the shared button module ignores a click on a button whose
     `aria-disabled` is `"true"`, before any handler runs, so the guard
     does not depend on `main.js`;
   - the handlers keep their own guards (verified: `goRight()`,
     `goLeft()` and `togglePlayPause()` already return on the states
     below), and the keyboard shortcuts in `keys.js` never read a button’s
     state, so `keys.js` is unchanged (Decision 7 adds the animation in
     `main.js`);
   - the CSS selectors `.cake-arrow:disabled` and `.play-button:disabled`
     become `[aria-disabled="true"]`, and the setters’ doc comments, which
     say a disabled arrow leaves the tab order, are corrected.
6. **Tooltip texts**, chosen by the pure function `tooltipTextOf()` from the
   button, whether it is disabled, the page’s kind, whether it is the first
   cake, whether a quiz cake still needs revealing, whether the eaten slider
   is at its first or last step, and whether the device is touch. Each text
   says what the button does now. An arrow steps a bite within a cake: Next
   takes one (“Bite more”) and Previous puts one back (“Bite less”). 
   Next walks to another page only from the slider’s end, which `goRight()`
   and `stepEaten()` do; Previous never does, being disabled at the start
   (Decision 10). Each names the page it walks to, or Previous the page to
   reach, by that page’s kind (`nextPageIndex()` and `previousPageIndex()`,
   passed to `tooltipTextOf()` as `targetKind`): an interlude (`fun-facts`,
   `thanks`) is “page”, any other cake “cake”.
   Next says “Next page” at #4 (to `fun-facts`), at #5 (the off-tour cake,
   to `fun-facts`) and at the custard pie (to `thanks`), and “Next cake”
   elsewhere. The Previous Track button says “Previous page” at the pancake
   (from `fun-facts`) and “Previous cake” elsewhere; where the target is the
   welcome page (cake #1) it says “Back to start”. On an interlude Previous
   says “Previous page”. `showSliders()` tells the arrows the eaten
   step and the reveal stop, so a showing tooltip refreshes as they
   change. Touch devices, `(hover: none) and (pointer: coarse)` as the CSS
   already tests, get “Tap” for “press [p]” and no key hint; any other
   device gets a grey italic hint on a second line, with no brackets,
   naming the key with a key cap (Decision 9). The disabled Previous, at a
   cake’s first step, names the page to reach and the way there instead:
   “To reach the previous cake”, “To reach the previous page” or “To reach
   the start”, over “press (|<)”, or “tap (|<)” on a touch device, while the
   Previous Track button shows, with `(|<)` a small inline circle (Decision
   10); else, on a mouse device, the grey italic hint “shift + left arrow
   key [⇧] + [◀]” (⇧ is U+21E7, which has no emoji form), and, on a touch
   device, plain “move the slider, then back”.

   | Button     | State                                         | Text (a line break is `/`; `[x]` a key cap; _italic_ is the grey hint) |
   | ---------- | --------------------------------------------- | ---------------------------------------------------------------------- |
   | Previous   | enabled, above the first step                 | Bite less / _left arrow key [◀]_                                       |
   | Previous   | enabled, on an interlude                      | Previous page / _left arrow key [◀]_                                   |
   | Previous   | disabled: cake page, first step, `\|<` hidden | To reach the previous cake / _shift + left arrow key [⇧] + [◀]_       |
   | Previous   | disabled: cake page, first step, `\|<` showing | To reach the previous cake / press (\|<)                             |
   | Previous   | disabled: the welcome page                    | No previous page: this is the start                                    |
   | Previous Track | shown, going to a cake                    | Previous cake / _shift + left arrow key [⇧] + [◀]_                    |
   | Previous Track | shown, going to the welcome page          | Back to start / _shift + left arrow key [⇧] + [◀]_                    |
   | Previous Track | shown, going to an interlude              | Previous page / _shift + left arrow key [⇧] + [◀]_                    |
   | Next       | enabled, below the last step                  | Bite more / _right arrow key [▶]_                                      |
   | Next       | enabled, last step, going to a cake           | Next cake / _right arrow key [▶]_                                      |
   | Next       | enabled, last step, going to an interlude     | Next page / _right arrow key [▶]_                                      |
   | Next       | disabled: quiz cake, last step, reveal below max | To reach the next cake / build up the cake                          |
   | Next       | disabled: quiz cake, last step, reveal at max | To reach the next cake / Reveal the cake                               |
   | Next       | disabled: welcome page, interlude             | Use the dialog’s button to go on                                       |
   | Play/Pause | playing                                       | Presentation playing: / _press [p] to pause_                           |
   | Play/Pause | paused                                        | Presentation paused: / _press [p] to play_                             |
   | Play/Pause | disabled: a cake’s end                        | This cake’s presentation has ended                                     |

   The disabled Previous says “To reach the previous page” or “To reach the
   start” as its target says. On a touch device the arrows’ and the Previous
   Track button’s hint lines go (“Bite more”, “Bite less”, “Next cake”,
   “Back to start”, …), the disabled Previous reads “tap (\|<)” or “move the
   slider, then back” as above, the blocked Next keeps its two plain
   lines, and Play/Pause’s second line reads “Tap to pause” or “Tap to
   play”, plain. The blocked Next’s tooltip refreshes when the reveal
   slider changes, as `showSliders()` tells the arrows its stop, and only
   when it passes between below-max and max.

   These are every disabled state the code has: Next is disabled by
   `setNextDisabled(!isCake)` and, on a quiz cake, by `setRevealNeeded()`
   with the eaten slider at its maximum, and Previous by
   `setPreviousDisabled(page.kind === "welcome")` and, on a cake page, by
   `setEaten()` at the eaten slider’s first step, all in
   `showPageControls()`, `showSliders()` or the frame loop; the play button by
   `showPlayButton`’s second argument, true once autoplay `isAtEnd`; and
   the play button is hidden, with no tooltip, while there is no autoplay.
   Next is not disabled on a presentation cake, or on a quiz cake short of
   the slider’s end or once revealed: it is enabled and, at a quiz cake’s
   end, the Right key answers with the `blocked-up` hint popup.
7. **A keyboard shortcut plays its button’s press cycle.** ‘p’, Left and
   Right, in `main.js`’s handlers for `connectKeys()`, dismiss the button’s
   tooltip if it shows (through `dismiss()`, which `connectTooltip()`’s
   `attach` returns), call `playPressCycle()` from `bouncy-button.js` for
   the Play/Pause, Previous and Next button, then act once as before. The
   cycle sets `data-press` to
   `down`, waits until the animations running on the face have finished
   (`Animation.finished`, so reduced motion’s transitions count), then sets
   `up`. A disabled button plays nothing (Decision 2), though the tooltip
   still dismisses; a call while one cycle plays does nothing, so a held
   key plays one at a time.
   Shift + Left, the previous-page chord, does not. At a cake’s first step
   Left plays nothing, as Previous is then disabled (Decision 10).
8. **Reveal and dialog buttons act after their bounce.** Their press and
   release is waited for the same way (`waitsForAnimation`), so the dialog’s
   transition or the reveal starts only once the bounce has been seen; a
   second click while one waits is ignored. With no animation running, such
   as a click with no pointer press, nothing waits. The round buttons act
   at once.

9. **Key caps and hints.** A key is drawn as a key cap, a
   `<kbd class="key-cap">` with one CSS class shared by the tooltips and the prompts’ popups, a
   slightly rounded square sized in `em` so it follows the text, with a 1 px border
   on three sides and 2 px at the bottom, in the text’s colour, and upright
   inside an italic hint. Its border widths, radius, size and spacing, and
   the hint’s grey (`--hint-color`, a `light-dark()` pair, `#787878` in the
   light scheme and `#909090` in the dark, which read on the tooltip’s
   panel), and the 2 px the ‘p’ key cap’s letter is raised so its
   descender clears the bottom border (`--key-cap-p-raise`, on
   `.key-cap[data-key="p"]` only), are named custom properties in
   `main.css`. The tooltip’s line height is `--tooltip-line-height`, 1.4. The arrow keys’ glyphs are U+25B6 and
   U+25C0 (triangles) and U+2B06 and U+2B07 (arrows), each followed by
   U+FE0E, so they render as text, not as emoji.
   - **Tooltip hints**, on a mouse device only: a second line in a grey
     italic hint, with no brackets, such as “right arrow key [▶]” or “press
     [p] to play”.
   - **Prompt popups** name a key plainly, with no grey, italic or
     brackets: “Right arrow key [▶] for the next cake”. Changed, keyboard
     wording only (touch wording and `blocked-reveal` name no key, so stay):
     `up` “Up arrow key [⬆] for more layers…”; `bite` “Right arrow key [▶]
     to take a bite…”; `name` and `end` “Right arrow key [▶] for the next
     cake”; `name-next` “Right arrow key [▶] to reach the next cake”;
     `name-deeper` “Right arrow key [▶] to delve deeper”; `end-last` “That
     was the last cake, crumbs and all! Right arrow key [▶] to loosen your
     belt.”; `next-up` “Next, up arrow key [⬆]”; `next-right` “Next, right
     arrow key [▶]”; `back-down` “To go back, down arrow key [⬇]”;
     `back-left` “To go back, left arrow key [◀]”; `back-previous` “To go
     back, Shift + left arrow key [◀]”. `blocked-up` is on two lines: “No
     next cake until this one is revealed” and “Up arrow key [⬆] for more
     layers”.

10. **The Previous Track button, `|<`, walks back a page where Left cannot.**
    Left’s walk back from a cake’s first eaten step was too easy to trigger:
    the key already did nothing there, yet hammering the button, or Enter on
    it, still jumped back a page nobody meant to.
    - **Left is disabled** (`aria-disabled="true"`, Decision 5, so still
      focusable) on a cake page while the eaten slider is at its minimum: a
      click, tap or Enter does nothing, with no animation (Decision 2).
      Its tooltip is in Decision 6. An interlude and the welcome page keep
      Left as it was.
    - **A new round button**, the same size and style,
      `data-walk="previous-track"`, in a `.previous-track` slot fixed
      directly above Left, clear of the safe-area insets as the arrows are,
      and keyboard focusable. Its icon is the Previous Track icon, Left’s
      chevron and a bar touching its point, drawn the same way, as one
      `<symbol>` in `index.html` that the button and the tooltips’ inline
      copy both draw, so the copy is exact. It bounces and obeys the
      quick-release rule like every round button, and goes to the previous
      page as Shift + Left does (`goPreviousPage()`, which
      `gatedDeltaOf()` never blocks, so a press always walks).
    - **It appears** when the eaten slider returns to its minimum after
      holding a higher step on that page; or when the page was reached by
      Shift + Left; or when it was reached by pressing `|<` itself, so it
      stays, with no fade out and in, across repeated presses, and Enter on
      it can walk back several pages. It may show on `fun-facts`, reached
      from the pancake. **It never appears** in plain forward use, on the
      welcome page or where no previous page exists. **It disappears** on
      any other arrival, forward use first (conservative reading: a walk
      back with Left on an interlude, a hash change and a dialog’s button
      hide it too); moving the slider off its minimum again does not hide
      it. If it hides while it has focus, focus moves to Left.
    - The rules are the pure `previousTrackOnArrival()` and
      `previousTrackOnEaten()`, and `main.js` passes `goToPage()` how the
      page was reached (`"chord"`, `"previous-track"` or `"other"`). It
      tells the arrows the page before the sliders’ values, since the
      button’s state starts afresh on each page.
    - **Animation**, on the slot, as the button’s own `scale` is the hover
      bounce’s: appearing, 0.5 s (`--previous-track-show-duration`), fading
      in while growing from 70 % (`--previous-track-hidden-scale`),
      bouncing to 110 % (`--previous-track-overshoot-scale`) and settling at
      100 %, from its centre; disappearing, 0.3 s
      (`--previous-track-hide-duration`), fading out while shrinking to
      70 %, and only then `hidden`, which takes it out of the layout and
      the accessibility tree. The end is the animation’s (`getAnimations()`,
      so none running ends it at once), never a timeout, and each change
      carries a number so a show that interrupts a hide wins. Under
      `prefers-reduced-motion: reduce` it only fades.
    - **Tooltip**: the shared one, with the same hover delay, long-press,
      dismissal and pointer. Its first line is “Back to start”, “Previous
      cake” or “Previous page”, by the target’s kind; on a mouse device its
      second is the grey italic hint “shift + left arrow key [⇧] + [◀]”;
      on a touch device it has the first line alone. The `(|<)` in Left’s
      tooltip is the part `{ icon: "previous-track" }`, which
      `renderRichText()` draws as a `<span class="inline-button">`, a circle
      with a 1 px border, a little bigger than a key cap
      (`--inline-button-size`), holding the same `<symbol>` smaller.

## Steps

### Step 1: Tap targets, the tap highlight and the safe areas

- Changes `docs/styles/main.css` and `docs/index.html`.
- It should show no blue square on tapping any button on Android (Manual
  QA 1).
- It should give the reveal and dialog buttons a capsule face at least
  3rem (48 px) high, in the `<body>`’s colour with no border, so it is also
  a tap target above 44 × 44 CSS pixels, a dialog’s button 1em wider each
  side, both `#222222` in dark mode; the circular icon buttons are already
  48 px, and keep that size (Manual QA 2, 13).
- It should keep the circular icon buttons clear of notches and home
  indicators, using `env(safe-area-inset-*)`, which needs
  `viewport-fit=cover` in the viewport `<meta>`, since without it the
  insets are always 0 (Manual QA 2).

**Agent QA**

- Do: `grep -c "tap-highlight-color: transparent\|safe-area-inset" docs/styles/main.css`.
  Expect: 2 or more.
- Do: `grep -c "viewport-fit=cover" docs/index.html`.
  Expect: 1.
- Do: `grep -n "text-button-radius\|text-button-background\|text-button-min-height" docs/styles/main.css`.
  Expect: each token set once in `:root` and used once in
  `.text-button > .bouncy-face`.
- Do: `grep -c "text-button-background\|text-button-padding-inline\|#222222" docs/styles/main.css`.
  Expect: 4 (the two tokens’ setting lines, one holding `#222222`, and
  their two uses).

### Step 2: Hover and press animations

- Adds `docs/src/ui/button-rules.js`, with `pressActivates()`, and the
  shared button module of Decision 3; changes `docs/index.html` (inner
  element per button), `docs/styles/main.css`, and the button modules
  under `docs/src/ui/`.
- It should grow, overshoot and settle on hover, and shrink back with an
  undershoot on unhover, per Decision 2, only where hover exists (Manual
  QA 3).
- It should play the press and release animations on mouse, touch and
  Enter alike (Manual QA 4, 5).
- It should not activate on a slow press or a press dragged off the
  button, yet still play the release animation, and never block Enter
  (Manual QA 5, 6).
- It should replace the bounces with short plain transitions under
  `prefers-reduced-motion: reduce` (Manual QA 11).
- It should play the same press and release on ‘p’, Left and Right, once
  per press, with the action happening once, and dismiss their button’s
  tooltip, while a disabled button runs no hover or press animation by
  any route (Manual QA 5, 9, 10).
- It should make Reveal… and the dialogs’ buttons act only after their
  bounce has played, reduced motion included, and the round buttons act at
  once (Manual QA 11, 13).
- It should keep the activation rule in the pure `pressActivates()`
  (Agent QA).

**Agent QA**

- Do: `node --check` each changed file under `docs/src/ui/`.
  Expect: no output.
- Do: `node --input-type=module -e 'import * as b from "./docs/src/ui/bouncy-button.js"; console.log(typeof b.playPressCycle)'`.
  Expect: `function`.
- Do: `grep -c "waitsForAnimation" docs/src/ui/dialogs.js docs/src/ui/prompt.js`.
  Expect: 1 or more in each.
- Do: `grep -n "pressNext\|pressPrevious\|pressPlayButton" docs/src/main.js`.
  Expect: one call each, inside the `onRight`, `onLeft` and `onPlayPause`
  handlers.
- Do: `grep -c "dismiss()" docs/src/ui/cake-arrows.js docs/src/ui/play-button.js`.
  Expect: `cake-arrows.js:2` and `play-button.js:1`.
- Do: `grep -c "prefers-reduced-motion" docs/styles/main.css`.
  Expect: 1 or more.
- Do: `grep -c ":not(\[aria-disabled=\"true\"\])\[data-" docs/styles/main.css`.
  Expect: 6 (the hover and press rules, reduced motion’s included).
- Do: run `pressActivates()` with Node, with a long-press time of 500:

  ```sh
  node --input-type=module -e '
  import { pressActivates as p } from "./docs/src/ui/button-rules.js";
  const o = (h, v, l = 500) =>
    p({ heldMilliseconds: h, isOverButton: v, longPressMilliseconds: l });
  console.log(o(0, true), o(499, true), o(500, true), o(2000, true),
    o(100, false), o(700, true, 1000));'
  ```

  Expect: `true true false false false true`.

### Step 3: Tooltips

- Adds `docs/src/ui/tooltip.js` and `tooltipTextOf()` in
  `docs/src/ui/button-rules.js`; changes the three circular icon buttons’
  modules, `docs/index.html`, `docs/styles/main.css` and `docs/src/main.js`
  (which passes the page’s kind and the touch test, and keeps its setters’
  calls).
- It should show the texts in Decision 6 after 1.5 s of hovering, on
  keyboard focus, on a touch long-press and after 1.5 s of a held mouse
  button, above the caption, with a fade and
  bounce in and a fade and shrink out from the pointer’s tip (fade only
  under reduced motion), and hide them on a click (Enter included),
  unhover, blur, release or Escape, with Escape then not hiding the
  controls (Manual QA 7, 8, 9, 11).
- It should make each text say what its button does now, on two lines
  where Decision 6 says, with a grey italic key-cap hint, no brackets, on a
  mouse device, naming a page as “page” where the arrow walks to an
  interlude, refreshing as the eaten step changes, and word the prompts’
  popups with the same key cap (Decision 9; Manual QA 7, 14).
- It should explain why a disabled button is disabled, Next at a quiz
  cake’s last step included, where it says how far to reveal and refreshes
  as the reveal slider changes, keep that button focusable, and ignore a
  click on it (Manual QA 10, 12, 14).
- It should not open the browser’s context menu or select text on a
  long-press (Manual QA 9).
- It should choose each text in the pure `tooltipTextOf()`, as plain data
  drawn by `renderRichText()` (Agent QA).

**Agent QA**

- Do: `grep -c "aria-describedby" docs/src/ui/tooltip.js`.
  Expect: 1 or more.
- Do: `grep -c "TOOLTIP_HOVER_DELAY_MILLISECONDS = 1500\|TOOLTIP_LONG_CLICK_MILLISECONDS = 1500" docs/src/ui/tooltip.js`.
  Expect: 2.
- Do: `grep -rn "innerHTML\|insertAdjacentHTML" docs/src docs/index.html`.
  Expect: no output.
- Do: `grep -c "key-cap-\|hint-color\|tooltip-line-height" docs/styles/main.css`.
  Expect: 19 or more.
- Do: `grep -c "Press the\|press the\|pressing" docs/index.html`.
  Expect: 0.
- Do: `grep -c "z-index: var(--tooltip-layer)\|--tooltip-layer: " docs/styles/main.css`.
  Expect: 2.
- Do: `grep -c "^  --tooltip-\(show-duration: 0.3s\|hide-duration: 0.2s\|hidden-scale: 0.7\|overshoot-scale: 1.1\)" docs/styles/main.css`.
  Expect: 4.
- Do: `grep -c "getAnimations\|\"click\", cancelHover" docs/src/ui/tooltip.js`.
  Expect: 2 or more, and `grep -c "setTimeout" docs/src/ui/tooltip.js`
  names only the hover and long-press timers (2 calls).
- Do: `grep -rn " title=" docs/index.html`.
  Expect: no button has a `title` attribute.
- Do: `grep -rn "\.disabled\|:disabled" docs/src/ui docs/styles/main.css`.
  Expect: only the sliders’ lines in `sliders.js`.
- Do: run `tooltipTextOf()` with Node, flattening each result to a string
  in which `/` breaks a line, `[x]` is a key cap, `(|<)` the inline Previous
  Track icon and `{…}` a hint:

  ```sh
  node --input-type=module -e '
  import { tooltipTextOf as t } from "./docs/src/ui/button-rules.js";
  const o = (x) => t({ action: "pause", isDisabled: false,
    isEatenAtEnd: false, isPreviousTrackShown: false, isRevealAtMax: false,
    isRevealNeeded: false, isTouch: false, pageKind: "guess",
    targetKind: "guess", ...x });
  const f = (p) => typeof p === "string" ? p : "key" in p ? `[${p.key}]`
    : "icon" in p ? `(|<)` : `{${p.hint.map(f).join("")}}`;
  for (const x of [
    { kind: "next" },
    { kind: "next", isEatenAtEnd: true },
    { kind: "next", isEatenAtEnd: true, targetKind: "interlude" },
    { kind: "next", isTouch: true },
    { kind: "next", isDisabled: true, pageKind: "interlude" },
    { kind: "next", isDisabled: true, pageKind: "welcome" },
    { kind: "next", isDisabled: true, isRevealNeeded: true },
    { kind: "next", isDisabled: true, isRevealNeeded: true,
      isRevealAtMax: true },
    { kind: "next", isDisabled: true, isRevealNeeded: true, isTouch: true },
    { kind: "previous" },
    { kind: "previous", pageKind: "interlude" },
    { kind: "previous", isTouch: true },
    { kind: "previous", isDisabled: true, pageKind: "welcome" },
    { kind: "previous", isDisabled: true },
    { kind: "previous", isDisabled: true, targetKind: "interlude" },
    { kind: "previous", isDisabled: true, targetKind: "welcome" },
    { kind: "previous", isDisabled: true, isPreviousTrackShown: true },
    { kind: "previous", isDisabled: true, isPreviousTrackShown: true,
      isTouch: true },
    { kind: "previous", isDisabled: true, isTouch: true },
    { kind: "previous-track" },
    { kind: "previous-track", targetKind: "interlude" },
    { kind: "previous-track", targetKind: "welcome" },
    { kind: "previous-track", isTouch: true },
    { kind: "play-pause" },
    { kind: "play-pause", action: "play" },
    { kind: "play-pause", isTouch: true },
    { kind: "play-pause", action: "play", isTouch: true },
    { kind: "play-pause", isDisabled: true, action: "play" },
  ]) console.log(o(x).map((l) => l.map(f).join("")).join("/"));'
  ```

  Expect, one per line, each U+FE0E after a glyph invisible: “Bite
  more/{right arrow key [▶]}”; “Next cake/{right arrow key [▶]}”; “Next
  page/{right arrow key [▶]}”; “Bite more”; “Use the dialog’s button to go
  on” twice; “To reach the next cake/build up the cake”; “To reach the next
  cake/Reveal the cake”; “To reach the next cake/build up the cake”; “Bite
  less/{left arrow key [◀]}”; “Previous page/{left arrow key [◀]}”; “Bite
  less”; “No previous page: this is the start”; “To reach the previous
  cake/{shift + left arrow key [⇧] + [◀]}”; “To reach the previous
  page/{…}”; “To reach the start/{…}” (each with the same hint); “To reach
  the previous cake/press (|<)”; “To reach the previous cake/tap (|<)”; “To
  reach the previous cake/move the slider, then back”; “Previous
  cake/{shift + left arrow key [⇧] + [◀]}”; “Previous page/{…}”; “Back to
  start/{…}”; “Previous cake”; “Presentation
  playing:/{press [p] to pause}”; “Presentation paused:/{press [p] to
  play}”; “Presentation playing:/Tap to pause”; “Presentation paused:/Tap
  to play”; “This cake’s presentation has ended”.
- Do: print each page’s kind and the kinds `nextPageIndex()` and
  `previousPageIndex()` reach from it, from `docs/src/tour/pages.js`.
  Expect: Next reaches an interlude from `4`, `5` and `custard-pie` only,
  and Previous from `pancake` only (an interlude’s own Previous is
  “page” already); Previous from `1` reaches the welcome page.
- Do: call `tooltipTextOf({ kind: "x" })`.
  Expect: it throws.

### Step 4: The Previous Track button

- Adds `docs/src/ui/previous-track.js`, `previousTrackOnArrival()` and
  `previousTrackOnEaten()` in `docs/src/ui/button-rules.js`, and the
  `{ icon }` part in `docs/src/ui/rich-text.js`; changes `cake-arrows.js`
  (disables Previous at the first step), `tooltip.js` (a button in a hidden
  slot is hidden), `docs/index.html`, `docs/styles/main.css` and
  `docs/src/main.js` (`goToPage()` takes how the page was reached).
- It should disable Previous while the eaten slider is at its minimum on a
  cake page, with a tooltip that names the page to reach and the way there,
  and keep an interlude’s Left as it was (Manual QA 15).
- It should show the Previous Track button when the slider returns to its
  minimum, or a Shift + Left or `|<` press has walked back, keep it across
  repeated `|<` presses, and hide it on any other arrival, with the
  tooltip, bounce and focus rules of Decision 10 (Manual QA 16).
- It should fade and scale it in and out, and only fade under reduced
  motion (Manual QA 16).

**Agent QA**

- Do: `grep -c "previous-track" docs/index.html docs/src/main.js docs/src/ui/cake-arrows.js`.
  Expect: 1 or more in each.
- Do: `grep -c "^  --previous-track-\(show-duration: 0.5s\|hide-duration: 0.3s\|hidden-scale: 0.7\|overshoot-scale: 1.1\)" docs/styles/main.css`.
  Expect: 4.
- Do: `grep -c "getAnimations" docs/src/ui/previous-track.js; grep -c "setTimeout" docs/src/ui/previous-track.js`.
  Expect: 1 or more, then 0.
- Do: run the Previous and Previous Track lines of the `tooltipTextOf()`
  block above, and the two state functions with Node:

  ```sh
  node --input-type=module -e '
  import { previousTrackOnArrival as a, previousTrackOnEaten as e }
    from "./docs/src/ui/button-rules.js";
  const A = (arrival, hasPrevious = true) => a({ arrival, hasPrevious });
  const E = (state, isAtStart, x = {}) => e({ hasEatenSlider: true,
    hasPrevious: true, isAtStart, state, ...x });
  const v = (x) => x.isShown;
  const up = E(A("other"), false);
  console.log(
    [A("other"), A("chord"), A("previous-track"), A("chord", false)]
      .map(v).join(" "),
    [E(A("other"), true), up, E(up, true), E(E(up, true), false),
      E(up, true, { hasEatenSlider: false }),
      E(up, true, { hasPrevious: false }), E(A("chord"), true)]
      .map(v).join(" "));'
  ```

  Expect: `false true true false false false true true false false true`.
- Do: change each rule in a throwaway copy, one at a time (an arrival
  value, `hasPrevious`, `hasEatenSlider`, each `isShown` and
  `hasLeftStart` term, each tooltip line), and rerun both blocks.
  Expect: every change alters an output.

## Done when

Every Agent QA block passes, the agent checks in CLAUDE.md pass, every
button bounces on desktop and on an Android phone, the keyboard shortcuts
bounce their buttons, the dialogs’ buttons let their bounce show before they
act, the four circular icon buttons explain themselves, after a
native-style delay, on top of everything, and a cake’s first step walks back
a page only through the Previous Track button.

## Manual QA

Preconditions: `npx serve docs -p 2222`, desktop Chrome at
`http://localhost:2222/` with the console open, hard-reloaded; and an
Android phone on the same network.

1. **Do:** on the phone, tap each kind of button: a cake arrow, the play
   button, Reveal…, and a dialog’s button.
   - **Expect:** no blue square.
2. **Do:** on the phone, tap just outside the capsule of the Reveal… button
   and of a dialog’s button, within its box; turn to landscape.
   - **Expect:** those taps still land; no arrow or play button hides
     under a notch or the home bar.
3. **Do:** hover a cake arrow, then leave it.
   - **Expect:** grows past 110 %, settles at 110 %; shrinks past 100 %,
     settles at 100 %. On the phone, a tap leaves no button stuck grown.
4. **Do:** press and quickly release a button with the mouse, then with a
   tap.
   - **Expect:** it grows to 120 % with an overshoot, springs back, and
     activates once. A round button acts at once.
5. **Do:** Tab to a button and press Enter, then Space; then press ‘p’,
   Left and Right, with focus anywhere.
   - **Expect:** Enter plays the same press animation and activates once;
     Space does not activate the button and stops or starts the
     turntable, as before. Each of ‘p’, Left and Right plays its button’s
     press and release once, except on a greyed button, which does not move
     at all, and the action happens once, as before; if that button’s
     tooltip shows (hover it for 1.5 s, or Tab to it, first), the key hides
     it, greyed or not.
6. **Do:** press a button, drag off and release; then press and hold past
   500 ms and release.
   - **Expect:** release animation plays; no activation either time.
7. **Do:** hover the play/pause button while playing, then paused, keeping
   still; then hover it until it shows and click, keep hovering, then
   leave and hover again for 1.5 s; leave before 1.5 s once; then press
   and hold the mouse on it for 1.5 s, and release.
   - **Expect:** nothing shows for about 1.5 s, then a custom tooltip with
     a pointer, on two lines: “Presentation playing:” and, grey and
     italic, “press [p] to pause”, then “Presentation paused:” and
     “press [p] to play”, with no brackets and a little more line height
     than before, the hint a lighter grey than before in the light scheme
     and a slightly darker one in the dark, both easy to read; the [p] a
     small rounded square key cap, upright, with a thin border and a
     thicker bottom edge, its letter raised so its tail clears the bottom
     border. It fades
     in over 0.3 s from 70 %, overshoots to 110 % and settles, growing
     from its pointer’s tip. A click shrinks it to 70 % and fades it out
     in 0.2 s; it does not return while you hover on, only after you leave
     and hover the full 1.5 s again; leaving before 1.5 s shows none. Held with the mouse
     for 1.5 s it shows, hides on release and does not activate the button.
     Hide it and hover again mid-fade: it shows again, never stuck
     half-faded or gone.
8. **Do:** Tab onto each cake arrow; press Escape; press Escape again;
   then Tab onto an arrow, press Enter, and Tab away and back.
   - **Expect:** its tooltip shows on focus at once, with a visible focus
     ring; the first Escape hides the tooltip only; the second hides the
     controls. Enter hides the tooltip with the shrink and fade; it shows
     again on the next focus. The arrows’ tooltips sit above them and the
     play button’s below it, each scaling from its triangle’s tip.
9. **Do:** on the phone, long-press a cake arrow; then the play button.
   - **Expect:** its tooltip shows, the play button’s with plain “Tap to
     pause” or “Tap to play” and the arrow’s with no hint line; no context
     menu or text selection. With a keyboard attached, ‘p’, Left or Right
     hides that button’s tooltip at once, finger still down.
10. **Do:** on the welcome page, hover (wait 1.5 s) and Tab to each arrow,
    and click the disabled ones; press Right and Left.
    - **Expect:** both focusable; Next reads “Use the dialog’s button to
      go on” and Previous “No previous page: this is the start”, each on
      one line; a click does nothing; neither grows on hover, bounces on a
      click, a press of Right or Left, or an Enter, and the tooltip still
      shows. When one is enabled again it plays no stray bounce.
11. **Do:** turn on reduced motion (macOS: Accessibility → Display) and
    repeat 3, 4 and 7, then click a dialog’s button and Reveal….
    - **Expect:** no overshoots; short plain changes; each of those two
      acts only after its short change, and still acts. A tooltip only
      fades in and out, with no change of size.
12. **Do:** let a presentation cake play to its end; hover the play button
    and click it.
    - **Expect:** it is greyed, focusable, reads “This cake’s presentation
      has ended” on one line, a click does nothing, and it does not grow on
      hover or bounce on a click or the ‘p’ key.
13. **Do:** look at the Reveal… button and a dialog’s button, on a light
    and a dark page; Tab to one; click each in turn.
    - **Expect:** a borderless capsule, fully rounded at both ends and 3rem
      high, the same colour as the page behind in both modes, in the page’s
      font size; on Tab, the browser’s own focus ring follows the capsule,
      as it does the round buttons, and shows against the page in both
      modes except dark, where both are `#222222`, lighter than the page; a
      dialog’s button is wider than Reveal… by 1em each side. After a click the
      capsule’s bounce plays in full before the dialog changes or the
      reveal starts.
14. **Do:** on a cake page, on a desktop, hover (wait 1.5 s) Previous and
    Next at the eaten slider’s middle and end, and Next at its start, with
    the caption showing over the tooltip’s place; on an interlude hover
    Previous; on #4 revealed and the
    custard pie, at the eaten slider’s end, hover Next; on quiz cake #1, before pressing Reveal…,
    drag the eaten slider to its end and hover and click Next, move the
    reveal slider up to its top while it shows, then press the Right key;
    then on the phone long-press each.
    - **Expect:** Next reads “Bite more” then, at the end, “Next cake”, or
      “Next page” at #4 and the custard pie; Previous “Bite less” after the
      start and “Previous page” on an interlude (its text at the start is
      Manual QA 15); each enabled arrow’s second line is
      a grey italic hint, “right arrow key [▶]” or “left arrow key [◀]”,
      with no brackets and the key cap upright. At #1’s end, unrevealed,
      Next is greyed and focusable, reads “To reach the next cake” over
      plain “build up the cake” and, once the reveal slider is at its top,
      “Reveal the cake”, a click does nothing, and the Right key shows the
      popup “No next cake until this one is revealed” over “Up arrow key
      [⬆] for more layers”; pressing Reveal… enables Next at once, the
      tooltip refreshing if it shows. The popups name their keys the same
      way, such as “Right arrow key [▶] for the next cake”. The phone shows
      no hint lines; the text changes while it shows as the slider moves;
      the tooltip is drawn over the caption.
15. **Do:** on cake #2, at the eaten slider’s start, hover (wait 1.5 s) the
    greyed Previous, then click it, press Enter with it focused and press
    Left, hammering each; repeat on cake #1 and on the pancake, and on the
    phone long-press it; on an interlude hover Previous.
    - **Expect:** it is greyed and focusable, and never walks back a page,
      nor bounces or grows. The tooltip reads “To reach the previous cake”
      (“To reach the start” on #1, “To reach the previous page” on the
      pancake) over, while `|<` is hidden, the grey italic “shift + left
      arrow key [⇧] + [◀]”, with the key caps upright, and while `|<`
      shows, “press (|<)”, the `(|<)` a small circle with a thin border,
      a little bigger than a key cap, holding a smaller copy of the `|<`
      button’s icon. On the phone: “tap (|<)” with `|<` showing, else
      “move the slider, then back”. An interlude’s Previous is enabled as
      before.
16. **Do:** on cake #3, move the eaten slider up, then back to its start;
    press `|<` with a click, a tap and Enter, hammering it, back through
    cake #1 to the welcome page, keeping focus on it for the Enter run; walk
    forward with Right; on a later cake, press Shift + Left; then walk
    forward from a cake without touching the slider; turn on reduced motion
    and repeat the first walk; hover `|<` for 1.5 s on #2 and on #1.
    - **Expect:** `|<` fades in over 0.5 s from 70 %, overshoots to 110 %
      and settles, directly above Previous, the same size and style, with a
      bar touching the point of its arrow, clear of any notch. It appears
      when the slider returns to its start and after Shift + Left, and
      after each `|<` press stays put, with no fade out and in; pressing it
      bounces it and walks back a page, and Enter keeps its focus ring. At
      the welcome page it fades out over 0.3 s, shrinking to 70 %, and
      focus moves to Previous. It fades out the same way when you walk
      forward, and never shows in plain forward use or on the welcome page.
      Moving the slider up again leaves it showing. With reduced motion it
      only fades. Its tooltip reads “Previous cake” (“Back to start” on #1)
      over the grey italic “shift + left arrow key [⇧] + [◀]”, one line on
      the phone.
17. **Do:** check the console after all the above.
    - **Expect:** no errors or warnings.

## Beyond the original plan

Plan 25 began as bouncy buttons and tooltips. During manual QA the Lead
Developer walked the result in the browser and directed a great deal more,
over many rounds. The Decisions, Steps and Manual QA above hold the rulings
up to the Previous Track button (Decisions 7 to 10); this section lists
everything else done afterwards in the same change set, grouped by area,
each with the reason, so a later developer or code agent knows why the
controls behave as they do. Where a Decision above still says `|<`, the
button is now drawn as `<<` and sits at the top left.

### The Previous Track button

- **`<<` icon, not `|<`** (the shared `<symbol>` in
  [index.html](../../docs/index.html)). A bar touching the arrow's point
  read as a letter K, and a bar set clear of it still looked like one, so
  the icon is the Left chevron twice.
- **Top left, opposite Play/Pause** ([main.css](../../docs/styles/main.css),
  `.previous-track`). Above the Left button, a narrow portrait view's
  caption covered it.
- **Shift + Left plays its press-and-release bounce**
  ([previous-track.js](../../docs/src/ui/previous-track.js),
  `press()`). Every other shortcut bounces its button; this one was left
  out.

### Popups, dialogs, captions and the reveal slider

- **Fades with no bounce, from a shared set of values.** Top-of-viewport
  popups ([prompt.js](../../docs/src/ui/prompt.js)), the tour's dialogs
  ([dialogs.js](../../docs/src/ui/dialogs.js)) and captions
  ([caption.js](../../docs/src/ui/caption.js)) fade in over 0.5 s from 80 %
  size and out over 0.3 s to 90 %, using the `--prompt-*` settings, so they
  feel like one family. Popups scale from 25 % below their top, captions
  from 25 % above their bottom, and dialogs from their centre, so each
  seems to come from, and return to, its own edge. Reduced motion fades
  only.
- **A leaving popup keeps the width it had**, copied from its computed
  style. Taken out of the flow for the cross-fade, it otherwise shrank to
  its longest word, and a rounded width made the text rewrap.
- **A caption already showing only swaps its text,** with no fade or
  resize, whichever caption comes next. Captions follow one another, run
  backwards on Left and Down, and jump when a slider is clicked, so only
  "was the box showing?" decides.
- **Dialogs keep a 1 rem margin on narrow screens** (`box-sizing:
  border-box` and the maximum width counting padding). The long dialogs
  butted against the edges.
- **The reveal slider fades in and out on the three dialog pages**
  ([sliders.js](../../docs/src/ui/sliders.js), 0.5 s in, 0.3 s out, no
  scaling), instead of sitting disabled on them.
- **Landscape popups run on one line** (`aspect-ratio > 1`): their `<br>`s
  are hidden, the popup may be as wide as its words, and its top and bottom
  padding halves. Every `<br>` in the markup must stay followed by a space
  or new line, which becomes the space between the lines. The `left: 50%`
  placement otherwise limits a popup to half the view's width.

### Autoplay on the captioned cake pages

- **They start paused and press Play by themselves after 1.5 s**
  ([autoplay.js](../../docs/src/tour/autoplay.js),
  `AUTOPLAY_START_DELAY_SECONDS`), so the button visibly toggles. Any
  pause, play or slider move by the visitor cancels it. Before, a page
  started playing and showed its first caption the moment it appeared.
- **No caption until then, and none while the end prompt shows**
  ([main.js](../../docs/src/main.js)), so the first caption arrives with
  playing and the end prompt is not crowded.
- **A progress ring round Play/Pause**
  ([play-button.js](../../docs/src/ui/play-button.js),
  `timelineOf()` and `progressOf()` in autoplay.js): a 4 px grey line that
  fills from the first caption to the end prompt, with a 2 px gap where each
  caption begins, shown only while playing and fading over 0.3 s. It is
  worked out from autoplay's own timing, so it never jumps or runs
  backwards, and resumes at the right angle. Its angle is written in half-
  degree steps from strings made once, since it changes every frame.
- **Locked sliders are disabled, and so is Right while the eaten slider is
  locked** ([path.js](../../docs/src/tour/path.js), `isSliderLocked()`),
  with the tooltip "Drag the vertical slider" / "to the top, to proceed".
  Autoplay's path allows one slider to move at a time, and a slider that
  cannot move now looks it.

### Tooltip and button polish

- **Wording and key caps.** Tooltips are lines of parts rendered to DOM
  nodes ([rich-text.js](../../docs/src/ui/rich-text.js)), never HTML
  strings, with grey italic key hints, a key cap drawn like a keyboard key,
  and the disabled-button texts, "Bite more", "Bite less", "Next page" and
  "Previous page" by the kind of page an arrow leads to. This is what
  [button-rules.js](../../docs/src/ui/button-rules.js) tests.
- **A disabled round button fades to 40 %, its icon to 50 % more, over
  0.3 s** (`--disabled-opacity`, `--disabled-icon-opacity`), so it reads as
  very faint, not just grey. Disabled buttons also run no hover or press
  animation.
- **The dialog and Reveal buttons look identical:** capsules in the page
  colour, `#222222` in dark mode, with the same padding.

### Framing and small screens

- **Captioned cakes keep a band clear along the bottom and sit centred
  above it** ([fit.js](../../docs/src/camera/fit.js),
  `distanceToFitSphereAbove()` and `reservedRaiseOf()`;
  `CAPTION_RESERVE_SHARE` in main.js). In a view square or wider than 2:3
  the caption covered the cake, which was too low with empty space above.
  Portrait framing is unchanged by design. Views 2:3 or squarer lift the
  cake a further `CAPTION_LIFT_SHARE`, eased.
- **Small and tiny devices scale every `rem` and `em` size**, to 85 % under
  500 px high or 440 px wide and to 75 % under 430 px high or 375 px wide,
  by the root font size, in one jump. Sizes in `px`, such as borders and
  the progress ring's line, keep their values.

### Known caveats

- On touch, a quiz cake's reveal slider stops one short of the top until a
  Right press, so a visitor who drags the eaten slider to its end meets a
  disabled Next they cannot enable by revealing fully. Unruled.
- "Previous cake" and "Back to start" show the Left key's hint, but the
  key does nothing at a cake's first step. Shown as the Lead Developer
  asked.
- The hint grey in light mode, `#787878`, is 4.4:1 on white, just under
  WCAG AA's 4.5:1.
- Cake #5, reached only by its link, now says "Next page", since its Next
  leads to the fun-facts page.
- The caption band is a share of the view's height, so on a short
  landscape window it may be too thin.
- Nothing in this section is in the Decisions, Steps or Manual QA above, so
  the plan's counts of 18 criteria and 17 Manual QA steps do not include
  it, and it has no Agent QA of its own.

## Audit

- **2026-11-28T21:11Z** — **drafted**: split from the launch-polish
  wishlist (tmp-delt.md) as the second of plans 24 to 28.
- **2026-11-28T22:57Z** — **ruled**: the Lead Developer, 28 November 2026 at 22:53
  UTC, settled the open question: hover and unhover bounce 300 ms, press and
  release bounce 200 ms, long-press time 500 ms, and the plain transition
  under reduced motion 100 ms; folded into Decisions 2 and 3.
- **2026-11-28T22:57Z** — **reviewed**: no Major finding. Fixed: Decision 6’s
  disabled list drafted from the code (Next is not disabled before reveal,
  so that reason went); Space never presses a button (keys.js), so Manual QA
  5 expects Enter only; the 44 px target, the circle wording and the safe
  areas named per button kind, with `viewport-fit=cover` added; the
  `aria-disabled` click guard, the Escape-versus-controls collision, the
  sticky touch hover and the keyboard-click rule added to the Decisions;
  pure `pressActivates()` and `tooltipTextOf()` added with Agent QA, checked
  against ten mutations; Manual QA 10 re-pointed, 12 added.
- **2026-11-28T23:03Z** — **implemented**: all three steps. Added `docs/src/ui/button-rules.js` (`pressActivates()`, `tooltipTextOf()`, `LONG_PRESS_MILLISECONDS`), `bouncy-button.js` (hover and press attributes, `aria-disabled` click guard, keyboard-click rule) and `tooltip.js`; changed `index.html` (`viewport-fit=cover`, a `.bouncy-face` in every button, the `.tooltip` element), `main.css` (tokens, keyframes, reduced-motion transitions, safe areas, tap highlight, pill, tooltip, `[aria-disabled]` selectors), the arrow, play, prompt and dialog modules, and `main.js` (tooltip, touch test, `setPageKind`). Agent QA: both Node blocks give the expected output, `tooltipTextOf({ kind: "x" })` throws, greps pass; check-first runs failed as expected before the work. Manual QA changed: 2 reworded to the 44 px box, 13 added for the pill’s look, console check now 14.
- **2026-11-28T23:03Z** — **verified**: agent checks pass: 11 modules parse, no line over 80 columns (the favicon aside), all changed files served with 200 from the Lead Developer’s server on 2222 (pid 59826, started Sat Nov 28 18:46:43 2026, left running), vendored checksums match; browser not run.
- **2026-11-28T23:05Z** — **quality-checked**: Fixed: a stale pointer ruling could block a keyboard click (a touch long-press released over the button, where the browser then sends no click, leaves `verdict` false, and a later Space click on the focused button is ignored; `bouncy-button.js` now clears `verdict` on every keydown); Deferred: a second touch on one button before the first lifts overwrites `longPressTimer` without clearing it, and an Enter keydown whose button is hidden without a `blur` leaves `data-press="down"` until the next key press (both negligible, no real path found); Verified fine: pointer listeners on `window` remove themselves on `pointerup` and `pointercancel`; Enter is never blocked (a keyboard click has `verdict` null) and the `aria-disabled` guard runs after `verdict` is consumed; `keyup` and `blur` release a pressed Enter; the Escape capture listener stops propagation only when it hides a tooltip, so `controls-toggle.js` sees the second Escape; `aria-describedby` is set and removed with the tooltip; `.tooltip` is `max-content`, so the measured width does not depend on `left`; `showPlayButton()` refreshes the tooltip only on a change, so the per-frame path is unchanged; the reduced-motion, hover-media and `[aria-disabled]` selectors and the play icons’ descendant selectors; no Three.js scene, resource or loop change, so no Three.js sweep; `pressActivates()` and `tooltipTextOf()` Agent QA outputs cover every branch and the `<` boundary at 500 ms; browser not run, so `getBoundingClientRect()` containment, `clamp()` placement, Android `contextmenu` and `:focus-visible` on `focus` stay unverified.
- **2026-11-28T23:38Z** — **ruled**: the Lead Developer, after walking the first implementation in the browser, settled nine points: arrow tooltips follow what the arrow does (Bite more, Bite less, Next cake, Previous cake) and refresh with the eaten step; a 1.5 s hover delay; Play/Pause on two lines; arrow key hints on a second line where a mouse is present; tooltips above everything by a named layer; ‘p’, Left and Right play their button’s press cycle; Reveal… and the dialogs’ buttons act after their bounce; those buttons lose the white border and take the page’s colour with the round buttons’ focus ring; and become 3rem capsules. Folded into Decisions 1, 4, 5, 6, 7 and 8, Steps 1 to 3 and Manual QA.
- **2026-11-28T23:38Z** — **implemented**: the nine rulings. Changed `button-rules.js` (`tooltipTextOf()` takes `isEatenAtEnd` and `isEatenAtStart`, returns newline-separated lines and key hints), `bouncy-button.js` (exported `playPressCycle()`; `waitsForAnimation` option, waiting on `getAnimations()` `finished`), `tooltip.js` (`TOOLTIP_HOVER_DELAY_MILLISECONDS`, click cancels), `cake-arrows.js` (`isTouch`, `setEaten()`, `pressNext()`, `pressPrevious()`), `play-button.js` (`pressPlayButton()`), `prompt.js` and `dialogs.js` (`waitsForAnimation`), `main.js` (`showSliders()` tells the arrows the eaten step; shortcut handlers press their button; `isTouch` for the arrows) and `main.css` (`--tooltip-layer`, `white-space: pre-line`, capsule tokens; the tap-size, border-width and block-padding tokens went, as the 3rem capsule is the tap target). `keys.js` unchanged. Check-first: the `playPressCycle` type, the delay and layer greps failed before the work. Agent QA: the new `tooltipTextOf()` block gives the 15 expected lines and still throws on an unknown kind; greps pass. Criteria: Step 1 second reworded (capsule, 3rem); Step 2 two added (shortcuts, dialog wait); Step 3 first reworded (delay, above caption, hide on click) and one added (texts follow the arrow); 15 criteria in all. Manual QA reworded 2, 4, 5, 7, 8, 9, 10, 11, 12, 13; 14 added (arrow texts); console check now 15.
- **2026-11-28T23:38Z** — **verified**: agent checks pass: every module under `docs/src/` parses, no line over 80 columns (the favicon aside), `/` and every changed file served with 200 from the Lead Developer’s server on 2222 (pid 59826, left running), vendored checksums match; browser not run.
- **2026-11-28T23:41Z** — **quality-checked**: Fixed: none in code; Manual QA 13 reworded, as `outline: auto` is the browser’s own ring, not a set white, and the round buttons use the same shared `.bouncy:focus-visible > .bouncy-face` rule, so the capsule and the discs match; Deferred: a pending 1.5 s hover timer survives Escape and a resize, so a tooltip could show once after a focus-tooltip’s Escape while the mouse has hovered under 1.5 s (a pending timer after Escape with none showing is ignored by `show()`, which refuses while `data-hidden`; negligible); the Left key at a cake’s first step plays Previous’s press although it then does nothing, as ruled; Enter on an arrow leaves its focus tooltip open, as only a pointer press cancels it; Verified fine: round 1’s settled items untouched; `isWaiting` and `cyclingButtons` reset on every path, as `finishedAnimationsOf()` uses `Promise.allSettled` and cannot reject, and the face is in the markup; hidden or unrendered faces have no animation and resolve at once; a cancelled animation resolves early, so a re-press during a wait acts early (accepted); held-key repeats are ignored by both guards; Enter on a dialog button waits for the press only, and a stale dialog action goes to its own absolute target, so is harmless; reduced-motion transitions are in `getAnimations()`, and a click with no scale change acts at once; `verdict` still cleared on every keydown; `arrows.setEaten()` is reachable only from `showSliders()`, first called after `arrows` exists (goToPage and the slider handlers are event-driven); `tooltipTextOf()` hints match the code (Left on an interlude is `goPrevious()`; at a cake’s first step it does nothing); `--tooltip-layer` is the only `z-index`, the loading screen and caption keep their DOM-order stacking; no Three.js scene, resource or loop change, and `showPlayButton()` still refreshes the tooltip only on a change; browser not run, so `getAnimations()` timing at click time, the ring’s colour on the capsule, `100vmax` as a capsule and the tooltip over the caption stay unverified.
- **2026-11-28T23:41Z** — **verified**: agent checks pass: every module under `docs/src/` parses, no line over 80 columns (the favicon aside), `/` and every changed file served with 200 from the Lead Developer’s server on 2222 (pid 59826, started Sat Nov 28 18:46:43 2026, left running), vendored checksums match; the 15-line `tooltipTextOf()` block, the unknown-kind throw and the `pressActivates()` line give the expected output; browser not run.
- **2026-11-28T23:44Z** — **ruled**: the Lead Developer, after a second walk in the browser, settled four points on the tooltip: it shows with a 0.3 s fade and bounce (70 %, overshoot 110 %, settle 100 %); hides with a 0.2 s fade and shrink to 70 % and 0 % opacity, then leaves the layout; scales from the tip of its pointer’s triangle; and a click, Enter included, dismisses it, a mouse bringing it back only after leaving and a full 1.5 s hover. Folded into Decision 4, Step 3 and Manual QA 7, 8 and 11.
- **2026-11-28T23:44Z** — **implemented**: the four rulings. Changed `tooltip.js` (`data-state` `showing`/`hiding`; `hidden` set when `getAnimations()` settles, at once when none run, guarded by `hideNumber` so an interrupting show or hide wins; `aria-describedby` removed and `aria-hidden` set when a hide starts; a refresh keeps its animation; `place()` reads `offsetLeft`, as a bounding rectangle would include the scale; a `click` listener cancels the hover and hides, which also closes the deferred “Enter on an arrow leaves its focus tooltip open”) and `main.css` (tokens `--tooltip-show-duration`, `--tooltip-hide-duration`, `--tooltip-hidden-scale`, `--tooltip-overshoot-scale`; keyframes; per-placement `transform-origin` at the triangle’s tip; fade-only keyframes under reduced motion). Criteria: Step 3 first reworded; still 15. Agent QA: two Step 3 lines added (tokens, `getAnimations` and click listener), every block passes; no check-first run, as the new checks were written with the work. Manual QA reworded 7, 8, 11; still 15.
- **2026-11-28T23:44Z** — **verified**: agent checks pass: every module under `docs/src/` parses, no changed line over 80 columns, `/` and changed files served with 200 from the Lead Developer’s server on 2222 (pid 59826, started Sat Nov 28 18:46:43 2026, left running), vendored checksums match, every Agent QA block gives the expected output; browser not run.
- **2026-11-29T00:23Z** — **ruled**: the Lead Developer, after a third walk in the browser, settled nine points: a mouse long-click of 1.5 s shows the tooltip; ‘p’, Left and Right dismiss their button’s tooltip; key-cap hints in grey italic on the arrows’ and Play/Pause’s second lines, “Previous cake” included; the prompts’ popups name their keys with the same key cap, and “blocked-up” sits on two lines; dialog buttons take `#222222` in dark mode and 1em more padding each side; Previous says “Back to start” at cake #1’s start; and Next is disabled with “Reveal all layers” at a quiz cake’s last step until revealed. Folded into Decisions 1, 4, 5, 6, 7 and a new 9, Steps 1 to 3 and Manual QA 5, 7, 9, 13, 14; this reverses the review’s note that Next is never disabled before a reveal.
- **2026-11-29T00:23Z** — **implemented**: the nine rulings. Added `docs/src/ui/rich-text.js` (`renderRichText()`); changed `button-rules.js` (`tooltipTextOf()` returns lines of parts: strings, `{ key }` and `{ hint }`; new `isFirstCake` and `isRevealNeeded`), `tooltip.js` (`TOOLTIP_LONG_CLICK_MILLISECONDS`, rich rendering, `attach` returns `{ dismiss, refresh }`, one long-press timer cleared on each press), `cake-arrows.js` (`setPage()`, `setRevealNeeded()`, Next disabled at a quiz cake’s end, `dismiss()` before each press cycle), `play-button.js`, `main.js` (first-cake test, per-frame `setRevealNeeded()`), `index.html` (key caps in every keyboard popup, `blocked-up` on two lines) and `main.css` (hint and key-cap tokens, `.key-cap`, `.hint`, dialog-button tokens, `white-space: pre-line` gone). Criteria reworded, none added: Step 1 second, Step 2 fifth, Step 3 first, second, third and fifth; still 15. Agent QA: Step 1 one grep added, Step 2 one added, Step 3 four added, its `tooltipTextOf()` block rewritten to flatten parts; every block passes. Manual QA reworded 5, 7, 9, 13 and 14; still 15. No check-first run, as the new checks were written with the work.
- **2026-11-29T00:23Z** — **verified**: agent checks pass: every module under `docs/src/` parses, no line over 80 columns (the favicon aside), `/` and every changed or new file served with 200 from the Lead Developer’s server on 2222 (pid 59826, started Sat Nov 28 18:46:43 2026, left running), vendored checksums match, every Agent QA block gives the expected output; browser not run, so key-cap sizing, `U+FE0E` rendering, the hint’s grey and the mouse long-click are unverified.
- **2026-11-29T00:48Z** — **ruled**: the Lead Developer, after a fourth walk in the browser, settled ten points (rulings 23 to 32): the blocked Next’s tooltip is two plain lines, “To reach the next cake” then “build up the cake” below the reveal slider’s maximum or “Reveal the cake” at it, refreshing as the slider changes; the grey hints lose their brackets; the tooltip’s line height grows; the hint grey is lighter in the light scheme and slightly darker in the dark; a disabled button runs no hover or press animation by any route; the Reveal… button takes `#222222` in dark mode through the dialog buttons’ token; Next says “Next page” and Previous “Previous page” where the arrow walks to an interlude; the ‘p’ key cap’s letter rises 2 px. Folded into Decisions 1, 2, 6, 7 and 9, Steps 1 to 3 and Manual QA 5, 7, 10, 12, 13 and 14.
- **2026-11-29T00:48Z** — **implemented**: the ten rulings. Changed `button-rules.js` (`tooltipTextOf()` drops `isFirstCake` and the up-arrow hint, takes `targetKind` and `isRevealAtMax`; no brackets; “Next page” and “Previous page” follow the target page’s kind; the blocked Next’s two lines), `bouncy-button.js` (exports `isButtonDisabled()` and `setButtonDisabled()`, which clears `data-hover` and `data-press`; a disabled button sets none, a leave shrinks only after a grow, `playPressCycle()` skips it), `cake-arrows.js` and `play-button.js` (use them; `setPage()` takes `nextKind` and `previousKind`; new `setReveal()`), `main.js` (`showPageControls()` passes the target kinds, `showSliders()` the reveal stop), `rich-text.js` (`data-key` on a key cap) and `main.css` (`:not([aria-disabled="true"])` on every hover and press rule; `--tooltip-line-height` 1.4; `--hint-color` from `#6b6b6b`/`#a0a0a0` to `#787878`/`#909090`; `--key-cap-p-raise` 2px; `--text-button-background` is now the light-dark pair and `--dialog-button-background` is gone). The general rule for “Next page” and “Previous page” gives #4, the custard pie and the pancake, and also #5, the off-tour cake, whose Next goes to `fun-facts`. Criteria: none added or removed; Step 1 first, Step 2 sixth and Step 3 fifth and sixth reworded; still 15. Agent QA: Step 2 one grep added, Step 1, Step 3 greps updated, the `tooltipTextOf()` block rewritten, a page-kind block added; every block passes. Manual QA reworded 5, 7, 10, 12, 13, 14; still 15. No check-first run, as the new checks were written with the work.
- **2026-11-29T00:48Z** — **verified**: agent checks pass: every module under `docs/src/` parses, no changed line over 80 columns (the favicon aside), `/` and every changed or new file served from the Lead Developer’s server on 2222 (pid 59826, started Sat Nov 28 18:46:43 2026, left running), vendored checksums match, every Agent QA block gives the expected output; browser not run, so the animations’ absence on a disabled button, the raised ‘p’, the line height and the greys’ look are unverified.
- **2026-11-29T00:48Z** — **ruled**: the Reveal button takes the dialog buttons’ padding, so the two look identical; `--dialog-button-padding-inline` and its `.tour-dialog` rule folded into `--text-button-padding-inline`, `calc(1rem + 1em)`; Decision 1 and the Step 1 token grep updated. Browser not run.
- **2026-11-29T01:46Z** — **ruled**: the Lead Developer, after a fifth walk in the browser, settled three points (rulings 34 to 36): Previous is disabled at a cake’s first eaten step, with a tooltip naming the page to reach and the way there; a new Previous Track button, `|<`, above it walks back a page, appearing when the slider returns to its start or after a Shift + Left or `|<` walk back, and disappearing when the app walks on; and it fades and scales in over 0.5 s and out over 0.3 s. Folded into Decisions 5 and 6, a new Decision 10, a new Step 4 and Manual QA 14, 15 and 16.
- **2026-11-29T01:46Z** — **implemented**: the three rulings. Added `docs/src/ui/previous-track.js` (`connectPreviousTrack()`: the slot’s show and hide, ended by `getAnimations()` with a change number, focus to Left on a hide), `previousTrackOnArrival()`, `previousTrackOnEaten()` and the `"previous-track"` tooltip kind in `button-rules.js` (`tooltipTextOf()` drops `isEatenAtStart`, takes `isPreviousTrackShown`; the disabled Previous names the page to reach), the `{ icon }` part in `rich-text.js`; changed `cake-arrows.js` (Previous disabled at a cake’s first step; `setPage()` takes `arrival` and `isCake`), `tooltip.js` (a button inside a `hidden` ancestor counts as hidden), `main.js` (`goToPage()` takes how the page was reached; `showPageControls()` now runs before `showSliders()`, so the button’s state starts afresh before the eaten step adds to it; `goPreviousPage()` serves Shift + Left and `|<`), `index.html` (the `<symbol>`, the slot and button; one touch span re-wrapped under 80 columns) and `main.css` (four `--previous-track-*` and four `--inline-button-*` tokens, the slot, its keyframes, reduced-motion fades, `.inline-button`). Criteria: three added in Step 4, none changed; 18 in all. Manual QA: 14 reworded (the start-of-cake Previous texts moved to 15), 15 and 16 added, the console check is now 17. Agent QA: Step 3’s `tooltipTextOf()` block rewritten for the new Previous and `|<` lines (still throws on an unknown kind), Step 4’s four checks added; every block in Steps 1 to 4 gives the expected output. The two state functions and the new texts were checked against 25 mutations in a throwaway script, after two survivors (a missing `state.isShown ||` case, and a mutation that hit a comment) were closed. Conservative readings: every arrival that is not a chord or `|<` hides it, a walk back with Left on an interlude included; `|<` on `fun-facts` says “Previous cake”, its target’s kind, where Left there says “Previous page”; `|<` walks by `goPreviousPage()`, which `gatedDeltaOf()` cannot block. Left at a cake’s first step now plays no press, as it is disabled.
- **2026-11-29T01:46Z** — **verified**: agent checks pass: every module under `docs/src/` parses (49), no changed line over 80 columns (the favicon aside), `/` and every changed or new file served with 200 from the Lead Developer’s server on 2222 (pid 59826, started Sat Nov 28 18:46:43 2026, left running), vendored checksums match; browser not run, so the slot’s position above Left, the keyframes, the focus move, the inline circle’s size, `<use>` inheriting the stroke and the tooltip over the slot are unverified.
- **2026-11-29T11:20Z** — **done**: the Lead Developer’s manual QA passed, after many rounds of rulings; the plan’s work and its summary of everything beyond the original specs (“Beyond the original plan”) are in one change set.
