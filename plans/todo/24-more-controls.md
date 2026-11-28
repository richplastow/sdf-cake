---
title: More keyboard and touch controls
description: Adds panning, a play/pause key, a previous-cake shortcut and a colour scheme cycle, and words every prompt and the welcome dialog for touch or keyboard as fits.
type: plan
---

## Context

- The first of five launch-polish plans, split from one wishlist:
  this plan, [25](25-bouncy-buttons.md) (buttons and tooltips),
  [26](26-zoom-favicon.md) (browser zoom and favicon),
  [27](27-quicksand-font.md) (font) and [28](28-rollup-build.md) (build).
- Keyboard handling lives in [keys.js](../../docs/src/ui/keys.js),
  [zoom.js](../../docs/src/input/zoom.js) and
  [controls-toggle.js](../../docs/src/ui/controls-toggle.js); dragging in
  [drag.js](../../docs/src/input/drag.js); springs in
  [spring.js](../../docs/src/motion/spring.js); the colour scheme in
  [main.js](../../docs/src/main.js) (`isLightScheme`) and
  [color-scheme.js](../../docs/src/scene/color-scheme.js).
- Prompts such as "Press the ‘Right’ key →" are hard-coded in
  [index.html](../../docs/index.html), which reads wrongly on a phone.
- Feeds [25](25-bouncy-buttons.md), whose play/pause tooltip names the
  ‘p’ key.

## Decisions

1. **Touch or keyboard wording is chosen in CSS**, by
   `@media (hover: none) and (pointer: coarse)`: each prompt holds a
   keyboard span and a touch span, and CSS shows one. CSS-first, per
   CLAUDE.md; no user-agent sniffing.
2. **Panning moves the view, not the cake**, by offsetting the camera
   sideways and up/down in its own plane, clamped to a radius beyond which
   a spring pulls it back on release. Radius and spring constants are
   `_TBD_` (see [Open questions](#open-questions)).
3. **Shortcuts by platform**: on macOS, Command + LeftArrow (previous cake
   or page) and Command + Ctrl + T (scheme cycle); elsewhere, Ctrl +
   LeftArrow and Ctrl + Alt + T. Detect macOS once, from
   `navigator.userAgentData?.platform ?? navigator.platform`.
4. **The scheme cycle** runs System → Light → Dark → System. System
   follows `prefers-color-scheme`, as today; Light and Dark override it,
   and the existing blend animates the change.

## Steps

### Step 1: Pan with Shift + drag and two-finger drag

- Changes `docs/src/input/drag.js` (or a new `docs/src/input/pan.js`),
  `docs/src/main.js`, and `touch-action: none` on the canvas in
  `docs/styles/main.css`.
- It should pan the view while Shift is held during a mouse drag (Manual
  QA 1).
- It should pan the view with a two-finger drag on a touch screen, and
  never scroll or zoom the page (Manual QA 2).
- It should stop at the pan limit and spring back to it on release, so the
  cake never leaves the canvas (Manual QA 3).
- It should be frame-rate independent and allocate nothing per frame
  (inferred, per CLAUDE.md; Manual QA 14).

**Agent QA**

- Do: `node --check` each changed file under `docs/src/`.
  Expect: no output.

### Step 2: The ‘p’ key and the arrow shortcuts

- Changes `docs/src/ui/keys.js` and whatever owns the horizontal slider
  and cake navigation in `docs/src/main.js`.
- It should toggle play/pause on ‘p’ whenever the play button is shown,
  and do nothing otherwise (Manual QA 4).
- It should do nothing on LeftArrow when the horizontal slider is at its
  minimum, instead of going to the previous cake or page (Manual QA 5).
- It should go to the previous cake or page on Command + LeftArrow
  (macOS) or Ctrl + LeftArrow (elsewhere), whatever the slider’s position,
  and stop the browser’s own Back navigation (Manual QA 6).

**Agent QA**

- Do: `grep -n '"p"' docs/src/ui/keys.js`.
  Expect: at least one line.
- Do: `node --check docs/src/ui/keys.js`.
  Expect: no output.

### Step 3: Cycle Light Mode, Dark Mode and System Mode

- Changes `docs/src/main.js` and `docs/src/ui/keys.js`; may add a pure
  helper in `docs/src/scene/color-scheme.js`.
- It should cycle System → Light → Dark → System on Command + Ctrl + T
  (macOS) or Ctrl + Alt + T (elsewhere), blending the lights smoothly
  (Manual QA 7).
- It should follow the operating system’s scheme live while in System
  Mode, and ignore it in Light or Dark Mode (Manual QA 8).
- It should switch the page’s CSS colours with the lights (inferred;
  Manual QA 7).

**Agent QA**

- Do: run the pure cycle helper with Node, as
  `node --input-type=module -e 'import { nextColorSchemeMode as n } from "./docs/src/scene/color-scheme.js"; console.log(n("system"), n("light"), n("dark"));'`
  (rename to match the helper as built).
  Expect: `light dark system`.

### Step 4: Words for touch and keyboard

- Changes `docs/index.html` (every prompt and the welcome dialog) and
  `docs/styles/main.css`.
- It should say “Tap the right arrow [the button’s icon]” rather than
  “Press the ‘Right’ key →” on a touch device, and likewise for every
  prompt (Manual QA 9).
- It should list every control in the welcome dialog: Shift + drag, ‘p’,
  the previous-cake shortcut and the scheme cycle on a keyboard device;
  two-finger drag, pinch and long-press on a touch device, hiding
  shortcuts with no touch equivalent (Manual QA 10).

**Agent QA**

- Do: `grep -c "Press the" docs/index.html` before and after.
  Expect: the count is unchanged, and `grep -c "Tap the"` matches it.
- Do: `awk 'length > 80 { print FILENAME ":" FNR }' docs/index.html docs/styles/main.css`.
  Expect: only the favicon’s `data:` line.

## Open questions

- **Pan limit radius (metres) and snapback spring constants.** Owner: the
  Lead Developer, raised 2026-11-28.
- **Should the chosen scheme survive a reload** (in `localStorage`)?
  Owner: the Lead Developer, raised 2026-11-28.
- **Ctrl + Alt + T opens a terminal on Ubuntu and some other Linux
  desktops**, which take the key before the browser sees it. Keep it, or
  pick another chord for Linux and Windows? Owner: the Lead Developer,
  raised 2026-11-28.

## Done when

Every Agent QA block passes, the agent checks in CLAUDE.md pass, and the
view pans, springs back, and responds to every new shortcut on desktop,
with touch wording on a phone.

## Manual QA

Preconditions: run `npx serve docs -p 2222` from the repo root, open
`http://localhost:2222/` in desktop Chrome with the console open, and
hard-reload. For touch steps, use an Android phone on the same network, or
Chrome’s device mode with touch emulation.

1. **Do:** zoom in, then hold Shift and drag the canvas.
   - **Expect:** the view pans with the pointer; without Shift, the drag
     behaves as before.
2. **Do:** on the phone, drag with two fingers.
   - **Expect:** the view pans; the page neither scrolls nor zooms.
3. **Do:** pan as far as possible in each direction, then release.
   - **Expect:** panning stops short of losing the cake, and springs back
     smoothly to the limit on release.
4. **Do:** press ‘p’ during a presentation, then again.
   - **Expect:** it pauses, then plays; the button’s icon follows. Where
     the play button is hidden, ‘p’ does nothing.
5. **Do:** drag the horizontal slider to its minimum and press LeftArrow.
   - **Expect:** nothing happens.
6. **Do:** with the slider anywhere, press Command + LeftArrow (Ctrl +
   LeftArrow on Windows or Linux).
   - **Expect:** the previous cake or page shows; the browser does not go
     back in its history.
7. **Do:** press Command + Ctrl + T three times (Ctrl + Alt + T
   elsewhere).
   - **Expect:** Light, Dark, then System, each blending smoothly, with
     the page colours matching.
8. **Do:** in System Mode, switch macOS between Light and Dark; then
   repeat in Light Mode.
   - **Expect:** the app follows in System Mode only.
9. **Do:** on the phone, step through the prompts.
   - **Expect:** each says “Tap…” with the button’s icon, never “Press
     the ‘Right’ key”.
10. **Do:** open the welcome dialog on desktop, then on the phone.
    - **Expect:** desktop lists every shortcut; the phone lists gestures
      only.
11. **Do:** press the existing arrow keys and zoom keys.
    - **Expect:** they behave as before.
12. **Do:** check the console after all the above.
    - **Expect:** no errors or warnings.
13. **Do:** pan while the presentation plays.
    - **Expect:** no stutter; the pan and the tour do not fight.
14. **Do:** record 10 s of panning in the Performance panel.
    - **Expect:** frame times match an idle 10 s recording (baseline);
      this informs and does not gate.

## Audit

- **2026-11-28T21:11Z** — **drafted**: split from the launch-polish
  wishlist (tmp-delt.md) as the first of plans 24 to 28.
