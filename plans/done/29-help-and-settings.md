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
- Builds on [Plan 24](./24-more-controls.md) (shortcuts, the scheme
  cycle, the Previous Track button), [Plan 25](./25-bouncy-buttons.md)
  (bouncy buttons) and [Plan 28](./28-rollup-build.md) (the `app/` source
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
   always `null`. `shortcutOf()` then takes the event alone, with no
   second argument: `keys.js` drops its `IS_APPLE_PLATFORM` import, while
   `app/src/input/platform.js` stays, since `app/src/input/drag.js` still
   imports it. ‘?’ needs Shift on most layouts, and Shift is ignored, as
   for ‘P’.
2. **Keys while the modal is open.** ‘t’, Space and Escape keep working
   and the modal’s toggles follow them; ‘x’ closes it; ‘h’ and ‘?’ do
   nothing; every other shortcut (arrows, ‘p’, Shift + Left) does nothing
   to the cake, since the app is paused. Those presses are also left
   uncancelled, so a focused radio’s own arrow-key navigation works:
   connectKeys() takes an `isModalOpen` function for this, and Space, ‘t’,
   ‘h’ and ‘x’ are unaffected. Escape keeps its controls-toggle meaning,
   so the modal’s “Press [escape]” hint stays true and Escape never closes
   the modal: a `keydown` listener on `window`, in the capture phase,
   cancels an Escape press while the modal is open, and the dialog’s
   `cancel` event is cancelled as a backstop. The `cancel` event alone is
   not enough, because a browser stops letting it be cancelled when it
   repeats with no user activation between, and Escape does not count as
   activation _(reference material: HTML’s close watchers, not verified
   here)_.
3. **One modal `<dialog>`**, `.help-dialog` in `app/index.html`, opened
   with `showModal()`, so the page behind is inert and focus stays inside.
   Its `::backdrop` is a half-opaque scrim, the page’s own `--page-color` at 70%
   (`--help-scrim-color`), so the panel reads clearly over the page;
   a theme or controls change still shows live through it, and a click or tap
   on the scrim closes the modal, as the dismiss button does (a click
   inside the panel’s own padding does not). Focus starts
   on the dismiss button (`autofocus`), so a stray arrow key moves no
   radio. On close, once `close()` has run, the Menu button is enabled
   again and focused by script.
4. **The Menu button lives outside `.controls`**, so Escape and the
   controls setting never hide it: otherwise a touch screen that hid the
   controls from the modal could never reopen it. It is a round bouncy
   button at the top left, where the Previous Track button sits today,
   with `aria-label="Help and settings"`. Its icon is a hamburger, three
   equal horizontal bars, drawn once as three `<path>`s in a `<symbol>` in
   the sprite sheet, which the button and the welcome tip both draw with
   `<use>`, as the Previous Track button does, in the same stroke style,
   size and `.cake-arrow bouncy` markup as the Left and Right buttons (no
   icon font or library). It is
   disabled while the modal is open, and never otherwise, with
   `aria-disabled` through setButtonDisabled() in `bouncy-button.js`, as
   every other disabled button in the app is: the `.cake-arrow` styles
   already grey it, and a native `disabled` button could not take focus
   back on close. It is a connectBouncyButton() button like the others.
5. **The Previous Track button moves down** to sit directly below the Menu
   button, one button size plus the controls’ gap lower. It still shows
   and hides as [Plan 24](./24-more-controls.md) set out.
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
   so it enters the top layer above it. The popover’s default styles must
   be reset on `.tooltip` (`inset: auto`, `margin: 0`, `border: 0`,
   `overflow: visible`): otherwise its `inset: 0` and auto margins
   stretch or centre the box, and `overflow: auto` clips its pointer
   triangle. hide() calls `hidePopover()` where it sets `hidden`, and
   show() calls `showPopover()` only when `:popover-open` does not match.
   connectTooltip() also returns `hide`, called as the modal opens, after
   `showModal()`, and as it starts to close, so a tooltip shown earlier
   never stays below the modal. It is
   widened so that the Menu button’s and the dismiss button’s tooltips
   are not hidden while the controls are: `attach()` takes an
   `ignoresHiddenControls` option, which show() and the `data-hidden`
   observer both honour. The Lead Developer checks the stacking across
   browsers in Manual QA.
8. **Animation**, as CSS keyframes keyed on `data-state`, following
   `dialogs.js`’s show and hide pattern (close only once the animation
   has finished), with these custom properties:
   - `--help-open-duration: 0.4s`, fading in and scaling from 0.7 to 1
     with an ease-out curve that never overshoots;
   - `--help-close-duration: 0.2s`, fading out and scaling from 1 to 0.7;
   - `--help-scrim-open-duration: 0.8s` and `--help-scrim-close-duration:
     0.4s`, for the scrim, which only fades, even under reduced motion;
     `close()` waits for it, through `getAnimations({ subtree: true })`;
   - `--help-start-scale: 0.7`;
   - `transform-origin: 15% 14%` (left, top), so it seems to grow from the
     Menu button.
   - Under `prefers-reduced-motion: reduce`, the fade stays and the scale
     goes _(inferred)_.
9. **Layout.** The panel follows the tour dialogs’ look, with no
   `backdrop-filter`, fits any viewport down to 300 px wide, and scrolls
   vertically inside itself (a `.help-body` with `overflow-y: auto` inside
   the panel, whose block size is capped at the dynamic viewport height
   less a margin) when the viewport is too short, its scrollbar at the
   panel’s edge. The panel has no padding of its own: `.help-body` pads,
   and its right padding leaves a column, as wide as the dismiss button plus a gap,
   that no text enters. Below 300 px it may break. The existing small and tiny
   `font-size` queries in `main.css` still apply.
10. **The dismiss button** is a round “×” bouncy button in the panel’s
    top-right corner, pinned there: it does not scroll with the text.
    `aria-label="Dismiss"`, level with the small “Help”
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
    | Theme               | Auto, Light, Dark     | Press [t]         |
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
    connectHelpDialog(), taking `isTouch`, `onClose`, `onControlsChange`,
    `onOpen`, `onSchemeChange`, `onTurntableChange` and `tooltip`, and
    returning `close`, `isOpen`, `open` and `sync`, which takes the current
    state and checks the matching radios. It finds the Menu and dismiss
    buttons itself, makes both bouncy buttons, and attaches their tooltips
    through the `tooltip` it is given, as cake-arrows.js does:

    ```json
    { "controlsShown": true, "schemeMode": "system", "turntableOn": true }
    ```

    `connectControlsToggle()` gains a setter and getter for the controls’
    visibility, so the modal and Escape share one source of truth, and an
    `onChange` hook, called after Escape toggles them, so `sync()` follows
    Escape too.
16. **No performance step.** The per-frame change is one boolean test,
    and the modal adds no shader work. The scrim is a flat, unfiltered
    colour, so it costs one cheap composite.

## Steps

### Step 1: Plain ‘t’, ‘h’, ‘?’ and ‘x’ shortcuts

- `app/src/ui/keys.js`: `shortcutOf()` per Decision 1; connectKeys()
  takes `onDismiss` and `onHelp`, each first-press only, like
  `onSchemeCycle`, and `isModalOpen` (Decision 2). Doc comments updated.
- `app/src/main.js`: passes the new handlers (no-ops until Step 3) and
  `isModalOpen: () => false`; its header comment drops the old chord.
- It should cycle the colour scheme on a plain ‘t’, and not on the old
  chord (Agent QA 1, 2 and 4; Manual QA 12).

**Agent QA**

1. Do: `node --input-type=module -e 'import { shortcutOf as s } from "./app/src/ui/keys.js"; console.log(s({key:"t"}), s({key:"T",shiftKey:true}), s({key:"t",metaKey:true,ctrlKey:true}), s({key:"t",ctrlKey:true,altKey:true}));'`
   Expect: `scheme-cycle scheme-cycle null null`
2. Do: `node --input-type=module -e 'import { shortcutOf as s } from "./app/src/ui/keys.js"; console.log(s({key:"h"}), s({key:"?",shiftKey:true}), s({key:"x"}), s({key:"x",metaKey:true}));'`
   Expect: `help help dismiss null`
3. Do: `grep -rn "Ctrl + T\|Ctrl + Alt + T\|Command + Ctrl" app/src app/index.html README.md`
   Expect: no output.
4. Do: `node --input-type=module -e 'import { shortcutOf as s } from "./app/src/ui/keys.js"; const r = []; for (const m of ["altKey","ctrlKey","metaKey"]) for (const key of ["t","h","x","?","p"]) r.push(s({key,[m]:true})); console.log(r.every((v) => v === null), s({key:"H"}), s({key:"X",shiftKey:true}), s({key:"?"}), s({key:"Escape"}), s({key:"ArrowLeft",shiftKey:true}), s({key:" "}), s({key:"P"}));'`
   Expect: `true help dismiss help null previous-page space play-pause`

### Step 2: The Menu button and the modal’s markup and styles

- `app/index.html`: the Menu button outside `.controls` (Decision 4); the
  `.help-dialog` with its dismiss button, Help and Settings sections
  (Decisions 10, 12, 13); the welcome dialog’s tip (Decision 14).
- `app/styles/main.css`: the Menu button and the moved Previous Track
  button (Decision 5); the panel, its scrolling, the segmented toggles,
  the hints and the animations (Decisions 8, 9); the `.tooltip` popover
  resets (Decision 7); custom properties for every size, colour and
  timing.
- It should place the Menu button top left, with Previous Track directly
  below it (Manual QA 1, 11).
- It should fit a 300 px wide viewport and scroll inside itself when
  short (Manual QA 9).
- It should show the welcome tip for the device’s mode (Manual QA 1).

**Agent QA**

1. Do: `grep -c 'class="help-dialog"\|aria-label="Help and settings"\|aria-label="Dismiss"' app/index.html`
   Expect: `3`.
2. Do: `grep -c 'type="radio"' app/index.html`
   Expect: `7`.
3. Do: `awk 'length > 80 { print FILENAME ":" FNR }' app/index.html app/styles/main.css`
   Expect: only the favicon `data:` URL line, as today.

### Step 3: Opening, closing, settings and tooltips

- New `app/src/ui/help-dialog.js` (Decision 15).
- `app/src/ui/controls-toggle.js`: the visibility setter and getter.
- `app/src/ui/tooltip.js`: the popover tooltip, `hide` and the widened
  scope (Decision 7).
- `app/src/main.js`: wires the Menu button, ‘h’, ‘?’ and ‘x’ to open and
  close, hiding any tooltip as it does; blocks the other shortcuts while
  open, with `isModalOpen` (Decision 2); passes `isTouch` and `tooltip`
  to connectHelpDialog(); the radios
  to cycleColorScheme()’s logic (refactored to set a given mode),
  `isTurntableOn` and the controls; `sync()` after each key press.
- It should open from the button, ‘h’ and ‘?’, and close from the
  dismiss button and ‘x’, with the open and close animations (Manual QA
  2–4).
- It should keep each toggle and its key in step, both ways, and let a
  focused radio take the arrow keys (Manual QA 5–6, 13).
- It should show both buttons’ tooltips, with the hint line only in
  mouse mode, above the modal (Manual QA 7).
- It should leave Escape toggling the controls, never closing the modal,
  and the Menu button visible whatever the controls setting
  (Manual QA 6, 8).

**Agent QA**

1. Do: `for f in app/src/ui/*.js app/src/main.js; do node --check "$f"; done`
   Expect: no output.
2. Do: `grep -c 'showModal()\|"cancel"\|"Escape"' app/src/ui/help-dialog.js`
   Expect: at least 3.
3. Do: `grep -c "popover" app/src/ui/tooltip.js app/index.html`
   Expect: both counts at least 1.
4. Do: `grep -c "showPopover\|hidePopover" app/src/ui/tooltip.js`
   Expect: at least 2.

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
   - **Expect:** the scrim fades in over about 0.8 s, and the modal fades in over
     about 0.4 s, growing from the
     Menu button’s direction with no overshoot; “Help” at top left, a round
     “×” at top right; the Menu button is disabled behind it.
3. **Do:** press ‘x’. Then press ‘h’, and click “×”. Then press Shift +
   ‘/’ (‘?’).
   - **Expect:** each close shrinks and fades the modal over about 0.2 s
     towards the top left, and the scrim fades out over about 0.4 s; each open works; focus returns to the Menu
     button after a close.
4. **Do:** with the modal open, read the Help section on desktop, then
   in device mode.
   - **Expect:** desktop: one sentence and a bulleted list with key caps,
     no mention of Space, Escape or ‘t’. Phone: the touch paragraph, and
     no key hints anywhere in the modal.
5. **Do:** on desktop, with the modal open, click Light, then Dark, then
   Auto (shown in the order Auto, Light, Dark); Turntable Off then On.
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
     only on desktop; the “×” tooltip shows above the modal, not behind,
     sized to its text and with its pointer triangle visible. It still
     shows after hiding the sliders and buttons in the modal.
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
    - **Expect:** nothing moves while open, and no radio changes, since
      focus starts on “×”; Tab to a radio group and press an arrow key,
      and its checked radio moves; after close, the Menu button is
      reachable by Tab with a visible focus ring.
14. **Do:** check the console after all of the above.
    - **Expect:** no errors or warnings.

**Looks wrong, but isn’t:** a keyboard close returns focus to the Menu
button, so its tooltip shows 0.8 s later, as keyboard focus held that long
shows every tooltip. A keyboard open focuses “×”, whose tooltip shows 0.8 s
later too.

## Audit

- **2026-11-29T00:00:00Z** — **drafted**: Help and Settings modal, Menu
  button, pause while open, plain ‘t’ theme shortcut.
- **2026-11-29T17:07:29Z** — **reviewed**: no Major findings; Minor fixes:
  `shortcutOf()` takes the event alone (Decision 1); Escape must be
  cancelled on `keydown`, not by `cancel` alone, and arrows stay
  uncancelled for radios (Decision 2); initial focus, focus return and
  `aria-disabled` Menu button (Decisions 3, 4); popover style resets,
  `hide`, `ignoresHiddenControls` (Decision 7); `isTouch` and `tooltip`
  inputs (Decision 15); Agent QA 1.1, 1.2 and 3.2 reworded, 1.4, 3.4 added,
  2.1 made exact; Manual QA 7 and 13 extended.
- **2026-11-29T17:14:55Z** — **implemented**: Steps 1 to 4 built; new `app/src/ui/help-dialog.js`; changed `keys.js`, `controls-toggle.js` (setter, getter, `onChange`), `tooltip.js`, `main.js`, `index.html`, `main.css`; `docs/` rebuilt. Agent QA 1.1 to 1.4 failed before the work for the expected reason and pass now; 2.1 to 2.3, 3.1 to 3.4 and 4.1 to 4.2 pass. Plan body corrected to match the build: Decision 4 (the Menu button draws its icon with `<use>` from one `<symbol>`), Decision 7 (`hide` runs after `showModal()`), Decision 15 (`onChange` hook). Manual QA: one line added to "Looks wrong, but isn’t" (keyboard open shows no tooltip on “×”); 1 to 14 unchanged.
- **2026-11-29T17:14:56Z** — **verified**: agent checks 1 to 6 pass: all `app/src` modules and `rollup.config.js` parse, no `app/` line over 80 (only the favicon `data:` line), `app/` on 2222 and `docs/` on 2223 serve every changed file with 200, vendored Three.js and font checksums match their READMEs twice each, two builds give identical `docs/main.js` and `docs/shaders.js` hashes with one Circular warning, `diff -rq` of vendor and styles is empty; browser not run.
- **2026-11-29T17:17:53Z** — **quality-checked**: Fixed: none; Deferred: (1) Space is cancelled and toggles the turntable even with focus on “×” or a radio, so Space never presses a focused button or radio in the modal (Decision 2 as written; Enter, arrows and ‘x’ still work), (2) an open during a close restarts the show animation from scale 0.7, a cosmetic jump, (3) a popover tooltip still fading out when a modal opens stays beneath it, harmless since `onOpen` hides it and the hover delay (1.5 s) exceeds the hide animation (0.2 s); Verified fine: per-frame path (one boolean call, no allocation; colour blend, favicon, render scale and `stepLoading` keep real `deltaSeconds`; every other mover takes `pausedDeltaSeconds`), `connectKeys` `isModalOpen` gating, Escape (window capture listener cancels without stopping propagation, so the controls still toggle; tooltip's own Escape stops propagation only while a tooltip shows), `showPopover()`/`hidePopover()` pairing against `hidden` and the hide animation, `ignoresHiddenControls` in `show()` and the observer, `place()` after the popover opens, dialog lifecycle (`changeNumber` race, `inert`, focus return, `aria-disabled`), radio names and values against `sync()`, CSS popover resets, 300 px layout, reduced motion, Previous Track offset (`--cake-arrow-size` and `--controls-gap` exist); no Three.js scene change, so no resource sweep; Agent QA 1.1 to 1.4, 2.1 to 2.3, 3.1 to 3.4, 4.1, 4.2 and agent checks 1 to 6 re-run and pass, browser not run.
- **2026-11-29T19:20:00Z** — **ruled**: the Lead Developer asked for a half-opaque scrim (white in light, black in dark) behind the modal, fading in over 0.8 s and out over 0.4 s, and the modal itself faster, 0.4 s in and 0.2 s out. Built as `::backdrop`, not an extra element; Decisions 3, 8 and 16 and Manual QA 2 and 3 amended.
- **2026-11-29T19:40:00Z** — **ruled**: the Lead Developer asked that the dismiss button stay pinned to the panel’s top-right corner while the text scrolls, with a right-hand column no text enters; that a click or tap on the scrim closes the modal; and that the Theme toggle read Auto, Light, Dark. Built as a `.help-body` scroller beside an absolutely placed button; Decisions 3, 9, 10 and 13 and Manual QA 5 amended.
- **2026-11-29T19:50:00Z** — **ruled**: the Lead Developer asked that the scrollbar sit at the panel’s edge (padding moved from the panel to `.help-body`) and that the scrim be the page’s background colour at 50% opacity, not black or white. Decisions 3 and 9 amended.
- **2026-11-29T20:10:00Z** — **ruled**: the Lead Developer asked for the scrim at 70% opacity, and for every tooltip in the app to reverse its colours: `--tooltip-background` (`#181818` in Light, `#eeeeee` in Dark) with white or black text, and its own hint grey. Decision 3 amended; Decision 7’s tooltip restyled app-wide.
- **2026-11-29T20:30:00Z** — **ruled**: the Lead Developer asked that every tooltip’s text be bold except the grey italic hint, that its border radius be half the panel’s (`--tooltip-radius`), and that keyboard focus show a tooltip only after 0.8 s of unbroken focus (`TOOLTIP_FOCUS_DELAY_MILLISECONDS`; losing and regaining focus restarts the count). Applies app-wide; the “Looks wrong, but isn’t” note amended.
- **2026-11-29T20:21:19Z** — **done**: passed the Lead Developer’s manual QA, including six rounds of rulings made during it.
