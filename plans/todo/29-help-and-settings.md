---
title: Help and Settings modal
description: Adds a Menu button that opens a pausing Help and Settings modal, with touch-friendly toggles for theme, turntable and controls, and makes plain ‘t’ cycle the theme.
type: plan
---

## Context

- Delivers a Help and Settings modal, opened by a new round Menu button at
  the top left, by ‘h’ or by ‘?’. It holds the instructions now in the
  welcome dialog, and three settings a touch screen cannot reach today:
  the colour scheme, the turntable and the controls’ visibility.
- Also replaces the Cmd + Ctrl + T (Ctrl + Alt + T) colour scheme chord
  with a plain ‘t’, which the modal’s hints then name.
- Builds on [Plan 24](../done/24-more-controls.md) (shortcuts, the scheme
  cycle, the Previous Track button), [Plan 25](../done/25-bouncy-buttons.md)
  (bouncy buttons) and [Plan 28](../done/28-rollup-build.md) (the `app/` source
  site and the build, which this plan’s paths and checks assume).
- Why: touch screens have no Space, Escape or ‘t’, so a third of the app’s
  settings are out of their reach, and the welcome dialog’s wall of
  instructions is better kept somewhere the visitor can return to.
- Rests on the HTML `<dialog>` element’s
  [`showModal()`](https://developer.mozilla.org/en-US/docs/Web/API/HTMLDialogElement/showModal),
  its [`cancel` event](https://developer.mozilla.org/en-US/docs/Web/API/HTMLDialogElement/cancel_event),
  and the [Popover API](https://developer.mozilla.org/en-US/docs/Web/API/Popover_API)’s
  [top layer](https://developer.mozilla.org/en-US/docs/Glossary/Top_layer).

## Decisions

1. **Shortcuts.** `shortcutOf()` in `app/src/ui/keys.js` returns
   `"scheme-cycle"` for ‘t’ or ‘T’ with no Alt, Ctrl or Cmd, `"help"` for
   ‘h’, ‘H’ or ‘?’, and `"dismiss"` for ‘x’ or ‘X’. The Cmd + Ctrl + T and
   Ctrl + Alt + T chords go, so a press with Alt, Ctrl or Cmd held is
   always `null`, and `IS_APPLE_PLATFORM` is no longer needed there. ‘?’
   needs Shift on most layouts, and Shift is ignored, as for ‘P’.
2. **Keys while the modal is open.** ‘t’, Space and Escape keep working
   and the modal’s toggles follow them; ‘x’ closes it; ‘h’ and ‘?’ do
   nothing; every other shortcut (arrows, ‘p’, Shift + Left) does nothing,
   since the app is paused. Escape keeps its controls-toggle meaning, so
   the modal’s “Press [escape]” hint stays true: the dialog’s `cancel`
   event is cancelled, and Escape never closes the modal.
3. **One modal `<dialog>`**, `.help-dialog` in `app/index.html`, opened
   with `showModal()`, so the page behind is inert and focus stays inside.
   Its `::backdrop` is transparent, so a theme or controls change shows
   live behind it, and a click on the backdrop does nothing. On close,
   focus returns to the Menu button.
4. **The Menu button lives outside `.controls`**, so Escape and the
   controls setting never hide it: otherwise a touch screen that hid the
   controls from the modal could never reopen it. It is a round bouncy
   button at the top left, where the Previous Track button sits today,
   with `aria-label="Help and settings"`. Its icon is a hamburger, three
   equal horizontal bars drawn as an inline SVG of three `<path>`s in the
   same stroke style, size and `.cake-arrow bouncy` markup as the Left and
   Right buttons (no icon font or library), and as a `<symbol>` in the
   sprite sheet so the welcome tip and tooltips can reuse it. It is
   `disabled` while the modal is open, and never otherwise.
5. **The Previous Track button moves down** to sit directly below the Menu
   button, one button size plus the controls’ gap lower. It still shows
   and hides as [Plan 24](../done/24-more-controls.md) set out.
6. **Tooltips.** The Menu button: line 1 “Help and settings”; line 2, only
   in mouse mode, the hint “Press [h] to open”. The dismiss button: line
   1 “Dismiss”; line 2, mouse mode only, the hint “Press [x] to close”.
   Both use renderRichText()’s existing `{ hint }` and `{ key }` parts.
   “Mouse mode” is the existing test, `(hover: none) and (pointer:
   coarse)` not matching, which the `data-input` CSS and `touchScreen` in
   `main.js` already use.
7. **The tooltip must show above the modal.** A modal dialog sits in the
   top layer, above the `.tooltip` element. The tooltip becomes
   `popover="manual"`, shown with `showPopover()` after the modal opens,
   so it enters the top layer above it. connectTooltip() is widened so
   that the Menu button’s tooltip is not hidden while the controls are.
   The Lead Developer checks the stacking across browsers in Manual QA.
8. **Animation**, as CSS keyframes keyed on `data-state`, following
   `dialogs.js`’s show and hide pattern (close only once the animation
   has finished), with these custom properties:
   - `--help-open-duration: 0.8s`, fading in and scaling from 0.7 to 1
     with an ease-out curve that never overshoots;
   - `--help-close-duration: 0.5s`, fading out and scaling from 1 to 0.7;
   - `--help-start-scale: 0.7`;
   - `transform-origin: 15% 14%` (left, top), so it seems to grow from the
     Menu button.
   - Under `prefers-reduced-motion: reduce`, the fade stays and the scale
     goes _(inferred)_.
9. **Layout.** The panel follows the tour dialogs’ look, with no
   `backdrop-filter`, fits any viewport down to 300 px wide, and scrolls
   vertically inside itself (`overflow-y: auto`, its block size capped at
   the dynamic viewport height less a margin) when the viewport is too
   short. Below 300 px it may break. The existing small and tiny
   `font-size` queries in `main.css` still apply.
10. **The dismiss button** is a round “×” bouncy button in the panel’s
    top-right corner, `aria-label="Dismiss"`, level with the small “Help”
    heading at the top left.
11. **Pause.** While the modal is open, `renderFrame()` in `main.js`
    passes 0 instead of the frame’s `deltaSeconds` to everything the
    visitor would see move on its own: the turntable’s ease and turn, the
    flame clock, the guess flow, autoplay (and so the caption timeline and
    the progress ring), the cake motion, the camera fit, the view reset
    and the pan snapback. The colour scheme blend, the favicon, the render
    scale and the loading screen keep real time, so a theme change made in
    the modal fades in behind it. Halting and resuming are instant, and
    resume carries on exactly where it stopped.
12. **Help content.** A small heading “Help”, then:
    - Mouse mode: the sentence “Use the keyboard and mouse to explore the
      cakes.”, then a list: Up ↑ and Down ↓ build the cake layer by
      layer; Left ← and Right → eat it, and Right walks on to the next
      cake at the end; Shift + Left ← goes back a cake from any step; P
      plays and pauses the presentation; drag to orbit, Shift + drag to
      pan, scroll or pinch to zoom, double-click to reset the view. Keys
      shown as key caps.
    - Touch mode: the welcome dialog’s current touch paragraph, unchanged.
    - Space, Escape and ‘t’ are not mentioned here; the Settings section
      names them.
13. **Settings content.** A small heading “Settings”, then three groups,
    each a `<fieldset>` with a `<legend>` and native radio inputs, styled
    as a horizontal segmented toggle:

    | Legend              | Options               | Mouse-mode hint   |
    | ------------------- | --------------------- | ----------------- |
    | Theme               | Dark, Light, Auto     | Press [t]         |
    | Turntable           | On, Off               | Press [space]     |
    | Sliders and buttons | Show, Hide            | Press [escape]    |

    Auto is the existing `"system"` colour scheme mode. ‘t’ keeps its
    System, Light, Dark cycle. A radio change calls the same code as its
    key, so the setting, its storage (the scheme only) and the toggle can
    never disagree; a key press while the modal is open updates the
    checked radio.
14. **Welcome dialog.** Its two instruction paragraphs are replaced by a
    tip: mouse mode “For help and settings, press [h], or click the
    [menu] button at the top left.”; touch mode “For help and settings,
    tap the [menu] button at the top left.”, where [menu] is a small
    inline round button holding the hamburger icon, drawn like the
    tooltips’ `.inline-button`.
15. **Module seam.** A new `app/src/ui/help-dialog.js` exports
    connectHelpDialog(), taking `onClose`, `onControlsChange`,
    `onOpen`, `onSchemeChange` and `onTurntableChange`, and returning
    `close`, `isOpen`, `open` and `sync`, which takes the current state
    and checks the matching radios:

    ```json
    { "controlsShown": true, "schemeMode": "system", "turntableOn": true }
    ```

    `connectControlsToggle()` gains a setter and getter for the controls’
    visibility, so the modal and Escape share one source of truth.
16. **No performance step.** The per-frame change is one boolean test,
    and the modal adds no shader work. The backdrop stays transparent and
    unfiltered so it costs nothing to composite.

## Steps

### Step 1: Plain ‘t’, ‘h’, ‘?’ and ‘x’ shortcuts

- `app/src/ui/keys.js`: `shortcutOf()` per Decision 1; connectKeys()
  takes `onDismiss` and `onHelp`, each first-press only, like
  `onSchemeCycle`. Doc comments updated.
- `app/src/main.js`: passes the new handlers (no-ops until Step 3).
- It should cycle the colour scheme on a plain ‘t’, and not on the old
  chord (Agent QA 1–2; Manual QA 12).

**Agent QA**

1. Do: `node --input-type=module -e 'import { shortcutOf as s } from "./app/src/ui/keys.js"; console.log(s({key:"t"},true), s({key:"T",shiftKey:true},false), s({key:"t",metaKey:true,ctrlKey:true},true), s({key:"t",ctrlKey:true,altKey:true},false));'`
   Expect: `scheme-cycle scheme-cycle null null`
2. Do: `node --input-type=module -e 'import { shortcutOf as s } from "./app/src/ui/keys.js"; console.log(s({key:"h"},true), s({key:"?",shiftKey:true},true), s({key:"x"},true), s({key:"x",metaKey:true},true));'`
   Expect: `help help dismiss null`
3. Do: `grep -rn "Ctrl + T\|Ctrl + Alt + T\|Command + Ctrl" app/src app/index.html README.md`
   Expect: no output.

### Step 2: The Menu button and the modal’s markup and styles

- `app/index.html`: the Menu button outside `.controls` (Decision 4); the
  `.help-dialog` with its dismiss button, Help and Settings sections
  (Decisions 10, 12, 13); the welcome dialog’s tip (Decision 14).
- `app/styles/main.css`: the Menu button and the moved Previous Track
  button (Decision 5); the panel, its scrolling, the segmented toggles,
  the hints and the animations (Decisions 8, 9); custom properties for
  every size, colour and timing.
- It should place the Menu button top left, with Previous Track directly
  below it (Manual QA 1, 11).
- It should fit a 300 px wide viewport and scroll inside itself when
  short (Manual QA 9).
- It should show the welcome tip for the device’s mode (Manual QA 1).

**Agent QA**

1. Do: `grep -c "help-dialog\|data-help" app/index.html`
   Expect: at least 2.
2. Do: `grep -c 'type="radio"' app/index.html`
   Expect: `7`.
3. Do: `awk 'length > 80 { print FILENAME ":" FNR }' app/index.html app/styles/main.css`
   Expect: only the favicon `data:` URL line, as today.

### Step 3: Opening, closing, settings and tooltips

- New `app/src/ui/help-dialog.js` (Decision 15).
- `app/src/ui/controls-toggle.js`: the visibility setter and getter.
- `app/src/ui/tooltip.js`: the popover tooltip and the widened scope
  (Decision 7).
- `app/src/main.js`: wires the Menu button, ‘h’, ‘?’ and ‘x’ to open and
  close; blocks the other shortcuts while open (Decision 2); the radios
  to cycleColorScheme()’s logic (refactored to set a given mode),
  `isTurntableOn` and the controls; `sync()` after each key press.
- It should open from the button, ‘h’ and ‘?’, and close from the
  dismiss button and ‘x’, with the open and close animations (Manual QA
  2–4).
- It should keep each toggle and its key in step, both ways (Manual QA
  5–6).
- It should show both buttons’ tooltips, with the hint line only in
  mouse mode, above the modal (Manual QA 7).
- It should leave Escape toggling the controls, never closing the modal,
  and the Menu button visible whatever the controls setting
  (Manual QA 6, 8).

**Agent QA**

1. Do: `for f in app/src/ui/*.js app/src/main.js; do node --check "$f"; done`
   Expect: no output.
2. Do: `grep -c "showModal\|cancel" app/src/ui/help-dialog.js`
   Expect: at least 2.
3. Do: `grep -c "popover" app/src/ui/tooltip.js app/index.html`
   Expect: both counts at least 1.

### Step 4: Pause while open, and the build

- `app/src/main.js`: the paused delta per Decision 11.
- `docs/`: rebuilt with `npm run build`.
- It should halt the turntable, flames, captions and autoplay while open,
  and resume each exactly where it stopped (Manual QA 10).

**Agent QA**

1. Do: `node --check app/src/main.js`
   Expect: no output.
2. Do: `npm run build 2>&1 | grep -c "Circular"`
   Expect: `1` (only the known `place.js`/`wonky.js` warning).
3. Do: the agent checks in CLAUDE.md’s
   [Agent checks](../../CLAUDE.md#agent-checks), 1 to 6.
   Expect: each passes as described there.

## Done when

Every Agent QA block passes, CLAUDE.md’s agent checks pass, and in the
browser the Menu button opens a pausing Help and Settings modal whose
toggles work by touch, mouse and key alike.

## Manual QA

**Preconditions:** from the repo root, run `npx serve app -p 2222`, open
`http://localhost:2222/` in Chrome with the dev tools console open, and
hard-reload. Phone steps use the dev tools’ device mode (iPhone 12 Pro,
touch emulation on), reloaded after switching.

1. **Do:** wait for the welcome dialog, on desktop.
   - **Expect:** a round Menu button (a hamburger icon in the Left and Right buttons’ style) at the top left; the welcome dialog
     shows the mouse-mode tip, “press [h], or click the [menu] button”, and
     none of the old instructions. In device mode, after reload, the
     touch tip instead.
2. **Do:** click the Menu button.
   - **Expect:** the modal fades in over about 0.8 s, growing from the
     Menu button’s direction with no overshoot; “Help” at top left, a round
     “×” at top right; the Menu button is disabled behind it.
3. **Do:** press ‘x’. Then press ‘h’, and click “×”. Then press Shift +
   ‘/’ (‘?’).
   - **Expect:** each close shrinks and fades the modal over about 0.5 s
     towards the top left; each open works; focus returns to the Menu
     button after a close.
4. **Do:** with the modal open, read the Help section on desktop, then
   in device mode.
   - **Expect:** desktop: one sentence and a bulleted list with key caps,
     no mention of Space, Escape or ‘t’. Phone: the touch paragraph, and
     no key hints anywhere in the modal.
5. **Do:** on desktop, with the modal open, click Light, then Dark, then
   Auto; Turntable Off then On.
   - **Expect:** the scene’s colours fade behind the modal at each
     change; each hint reads “Press [t]”, “Press [space]”, “Press
     [escape]” in grey italic. After a reload, the last theme stays.
6. **Do:** with the modal open, press ‘t’ three times, Space twice and
   Escape twice.
   - **Expect:** the checked radio moves each time; the controls behind
     fade out and back; the modal stays open throughout.
     **Why:** Escape must not close a modal it is the controls’ shortcut
     in.
7. **Do:** hover the Menu button (modal closed), then open the modal and
   hover “×”. Repeat with a long-press in device mode.
   - **Expect:** “Help and settings” / “Press [h] to open” and
     “Dismiss” / “Press [x] to close”, the second line grey italic and
     only on desktop; the “×” tooltip shows above the modal, not behind.
8. **Do:** in device mode, open the modal, tap Hide under “Sliders and
   buttons”, tap “×”.
   - **Expect:** the sliders and arrows are gone, the Menu button still
     shows; reopening and tapping Show brings them back.
     **Why:** a touch screen has no Escape to recover hidden controls.
9. **Do:** in device mode, set a 300 × 500 px responsive viewport and
   open the modal; then 300 × 300 px.
   - **Expect:** nothing overflows sideways at 300 px wide; at 300 px
     tall, the panel scrolls with its own scrollbar.
10. **Do:** on desktop, press ‘p’ to play the presentation, wait for a
    caption, open the modal for ten seconds, then close it.
    - **Expect:** while open, the turntable, the candle flames, the
      progress ring and the caption all freeze at once; on close, each
      carries on from that point, with no jump or skipped beat.
11. **Do:** walk to a page where the Previous Track (“<<”) button shows.
    - **Expect:** it sits directly below the Menu button, not overlapping.
12. **Do:** with the modal closed, press ‘t’, then Cmd + Ctrl + T.
    - **Expect:** ‘t’ cycles Auto, Light, Dark; the chord does nothing.
13. **Do:** with the modal open, press the arrow keys, ‘p’ and Shift +
    Left; then close it and press Tab through the page.
    - **Expect:** nothing moves while open; after close, the Menu button
      is reachable by Tab with a visible focus ring.
14. **Do:** check the console after all of the above.
    - **Expect:** no errors or warnings.

**Looks wrong, but isn’t:** a keyboard close returns focus to the Menu
button, so its tooltip may show at once, as keyboard focus shows every
tooltip.

## Audit

- **2026-11-29T00:00:00Z** — **drafted**: Help and Settings modal, Menu
  button, pause while open, plain ‘t’ theme shortcut.
