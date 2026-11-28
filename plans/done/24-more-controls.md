---
title: More keyboard and touch controls
description: Adds panning, a play/pause key, a previous-cake shortcut and a colour scheme cycle, and words every prompt and the welcome dialog for touch or keyboard as fits.
type: plan
---

## Context

- The first of five launch-polish plans, split from one wishlist:
  this plan, [25](../todo/25-bouncy-buttons.md) (buttons and tooltips),
  [26](../todo/26-zoom-favicon.md) (browser zoom and favicon),
  [27](../todo/27-quicksand-font.md) (font) and [28](../todo/28-rollup-build.md) (build).
- Keyboard handling lives in [keys.js](../../docs/src/ui/keys.js),
  [zoom.js](../../docs/src/input/zoom.js) and
  [controls-toggle.js](../../docs/src/ui/controls-toggle.js); dragging in
  [drag.js](../../docs/src/input/drag.js); the view's maths in
  [view.js](../../docs/src/input/view.js); springs in
  [spring.js](../../docs/src/motion/spring.js); the camera's fit in
  [fit.js](../../docs/src/camera/fit.js); the colour scheme in
  [main.js](../../docs/src/main.js) (`isLightScheme`) and
  [color-scheme.js](../../docs/src/scene/color-scheme.js).
- Prompts such as "Press the ‘Right’ key →" are hard-coded in
  [index.html](../../docs/index.html), which reads wrongly on a phone.
- Feeds [25](../todo/25-bouncy-buttons.md), whose play/pause tooltip names the
  ‘p’ key.
- Adds no fragment uniform and no Three.js API: a pan moves the camera,
  whose matrices are already uniforms, and the colour scheme blend writes
  the light uniforms that exist.

## Decisions

1. **Touch or keyboard wording is chosen in CSS**, by
   `@media (hover: none) and (pointer: coarse)`: each prompt holds a
   `<span data-input="keyboard">` and a `<span data-input="touch">`, and
   CSS shows one. CSS-first, per CLAUDE.md; no user-agent sniffing. The
   touch span names what a phone has: the right and left arrow buttons for
   the Right and Left keys (“Tap the right arrow”), the Reveal slider for
   the Up and Down keys (“Drag the Reveal slider up”), and “Reveal…” as a
   button to tap.
2. **Panning moves the view, not the cake.**
   - The pan is the camera's offset in its own plane, in metres at the
     cake's depth, held in `view` beside the turn, tilt and zoom:

     ```json
     {
       "pitchRadians": 0,
       "yawRadians": 0,
       "zoomLog": 0,
       "panXMeters": 0.08,
       "panYMeters": -0.03
     }
     ```

     `panXMeters` is the offset to the camera's right, `panYMeters` up.
     A drag moves the cake with the pointer, so it moves the offset the
     other way: right lowers `panXMeters`, down raises `panYMeters`. One
     CSS pixel is `panMetersPerPixel()` metres,
     2 × distance × tan(½ × field of view) ÷ canvas height, with the
     zoomed camera distance, so the cake follows the pointer at any zoom.
   - The limit is `PAN_LIMIT_RATIO = 1`, unitless, in `main.js` beside the
     zoom ratios, times `sphere.radiusMeters`, the radius of the sphere
     the camera fits round the cake, so the view's centre never passes the
     cake's edge on any cake. It is a disc: `clampPan()` scales the offset
     to the disc's edge.
   - The offset may pass the limit while a hold lasts. Whenever nothing
     holds and no reset runs, every frame a spring pulls it to the clamped
     offset, using the existing `CAMERA_SPRING` (critically damped, 1 Hz),
     with no new spring constant. The limit follows the live sphere, so a
     pan beyond a shrinking cake's limit eases in, and a page that shows no
     cake, whose sphere has radius 0, eases the pan to the centre.
   - When both are held, Shift (pan) wins over the Cmd or Ctrl zoom
     modifier.
3. **Shortcuts.** The previous cake or page is Shift + LeftArrow on every
   platform, because Chrome on macOS takes Command + Left for Back and a
   page cannot reliably cancel it; Command or Ctrl + Left are left to the
   browser. The scheme cycle is by platform: Command + Ctrl + T on an
   Apple device, Ctrl + Alt + T elsewhere.
   - Platform detection is `drag.js`'s `IS_APPLE_PLATFORM`, moved to
     `docs/src/input/platform.js` so `drag.js` and `keys.js` share one
     detector. It reads `navigator.userAgentData?.platform ??
     navigator.platform` and tests `/Mac|iPhone|iPad|iPod/`, which fits:
     an iPad with a keyboard uses Command too.
   - Ctrl + Alt + T opens a terminal on Ubuntu and some other Linux
     desktops, which take it before the browser sees it; the chord is kept
     regardless.
   - A plain LeftArrow never walks to another cake from a cake page's
     first eaten step, and the Previous arrow button still does, since a
     phone has no other way back. A fun-facts page, which has no eaten
     slider, keeps its Left walking back, and the welcome page keeps
     ignoring Left.
   - Shortcut matching is a pure function, `shortcutOf(event, isApple)` in
     `keys.js`, so Node can check it: `event` is a key event's `altKey`,
     `ctrlKey`, `key`, `metaKey` and `shiftKey`, and the answer is `"down"`,
     `"left"`, `"play-pause"`, `"previous-page"`, `"right"`,
     `"scheme-cycle"`, `"space"` or `"up"`, or `null` for a press to leave
     alone. `connectKeys()` maps the answer to handlers.
4. **The scheme cycle** runs System → Light → Dark → System, as a mode
   `"system"`, `"light"` or `"dark"`. System follows
   `prefers-color-scheme`, as today; Light and Dark override it. The
   existing blend animates the lights, and `main.js` writes the mode as a
   `data-color-scheme` attribute on `<html>`, which CSS rules in
   `main.css` turn into `color-scheme: light` or `color-scheme: dark`, so
   every `light-dark()` colour and `CanvasText` follows; System writes no
   rule and keeps `color-scheme: light dark`.
5. **The mode survives a reload**, in `localStorage`:

   ```json
   { "sdf-cake-color-scheme": "dark" }
   ```

   - `main.js` reads the key before the shader compiles, through
     `loadColorSchemeMode()`, and applies the mode with no fade, as the
     blend already starts at its scheme; it writes the key on each cycle
     through `saveColorSchemeMode()`.
   - Both take a function that returns the storage, `() => localStorage`,
     so a storage that throws on access, as a browser blocking site data
     does, is reached inside their `try`. The read falls back to
     `"system"` when storage is unavailable, throws, holds nothing or holds
     any other value. A failed write returns false and the cycle carries
     on for the session; neither logs, as an unavailable store is a
     designed case.

## Steps

### Step 1: Pan with Shift + drag and two-finger drag

- Changes `docs/src/input/view.js` (the pan maths: `clampPan()`,
  `panMetersPerPixel()` and `panView()`, and the reset easing the pan too,
  through `fromPanXMeters` and `fromPanYMeters`), `docs/src/input/drag.js`
  (`onDrag` gains a fourth argument, whether Shift is held, read afresh on
  every move; `onPinch` gains the fingers' midpoint's change since the last
  event, right and down in CSS pixels, so a two-finger drag reports
  alongside a pinch; both doc comments change) and `docs/src/main.js`
  (the pan state, `placeView()` offsetting the camera, the snapback, and
  the `PAN_LIMIT_RATIO` constant).
- `placeView()` sets the camera at `(panX, d·sin e + panY·cos e,
  d·cos e − panY·sin e)`, for distance `d` and elevation `e`: the camera's
  right and up axes in the rig's frame (derived from its `rotation.x` of
  −e, not yet run). The rig carries the offset round with the turn, so a
  pan survives an orbit. The canvas already has `touch-action: none`.
- The signatures, each A-Z: `clampPan(clamped, limitMeters, view)`, which
  writes the clamped offset to `clamped`, so the per-frame path allocates
  nothing; `panMetersPerPixel(distanceMeters, fovDegrees, heightPixels)`;
  and `panView(deltaXPixels, deltaYPixels, metersPerPixel, view)`.
- It should pan the view while Shift is held during a mouse drag (Manual
  QA 1).
- It should pan the view with a two-finger drag on a touch screen, beside
  its pinch zoom, and never scroll or zoom the page (Manual QA 2).
- It should let the view pass the pan limit only while held, and spring
  back to the limit on release (Agent QA; Manual QA 3).
- It should ease the pan back to the centre on a double-click, with the
  turn, tilt and zoom (Agent QA; Manual QA 3).
- It should be frame-rate independent and allocate nothing per frame
  (inferred, per CLAUDE.md; Agent QA).

**Agent QA**

- Do: `node --check` each changed file under `docs/src/`.
  Expect: no output.
- Do: run the pure maths with Node:

  ```sh
  node --input-type=module -e '
  import { clampPan, panMetersPerPixel, panView, startViewReset, stepViewReset } from "./docs/src/input/view.js";
  const c = {};
  const f = (l, x, y) => { clampPan(c, l, { panXMeters: x, panYMeters: y }); return `${c.panXMeters.toFixed(3)},${c.panYMeters.toFixed(3)}`; };
  console.log(f(1, 3, 4), f(1, 0.3, 0.4), f(0, 3, 4));
  const v = { panXMeters: 0, panYMeters: 0 };
  panView(10, 20, 0.001, v);
  console.log(v.panXMeters.toFixed(3), v.panYMeters.toFixed(3), panMetersPerPixel(1, 90, 100).toFixed(4));
  const w = { pitchRadians: 0, yawRadians: 0, zoomLog: 0, panXMeters: 0.2, panYMeters: -0.1 };
  const r = { progress: 1 };
  startViewReset(r, w);
  const started = r.progress;
  stepViewReset(0.15, r, w);
  const mid = w.panXMeters > 0 && w.panXMeters < 0.2;
  stepViewReset(0.2, r, w);
  console.log(started, mid, `${w.panXMeters} ${w.panYMeters}`);
  '
  ```

  Expect: three lines: `0.600,0.800 0.300,0.400 0.000,0.000`, then
  `-0.010 0.020 0.0200`, then `0 true 0 0`.
- Do: run the camera's spring through one second at 60 Hz and 30 Hz:
  `node --input-type=module -e 'import { CAMERA_SPRING as P, createSpring as c, stepSpring as s } from "./docs/src/motion/spring.js"; const f = (n) => { const x = c(0.5); x.target = 0.3; for (let i = 0; i < n; i++) s(x, P, 1 / n); return x.value; }; console.log(Math.abs(f(60) - f(30)) < 1e-9);'`.
  Expect: `true`.
- Do: `grep -c "_SPRING = " docs/src/motion/spring.js` (4 before), and
  `grep -n "PAN_LIMIT_RATIO = 1;" docs/src/main.js`.
  Expect: `4`, then one line.
- Do: `grep -n "new " docs/src/input/view.js` (no line before).
  Expect: no output.

### Step 2: The ‘p’ key and the arrow shortcuts

- Adds `docs/src/input/platform.js`, which exports `IS_APPLE_PLATFORM`
  with `drag.js`'s comment on it, and changes `docs/src/input/drag.js` to
  import it. Changes `docs/src/ui/keys.js`: its early return on any press
  with Alt, Ctrl or Cmd held, and its doc comment, which promises those
  presses are left alone, give way to `shortcutOf()`, which still leaves
  alone every press with Alt, Ctrl or Cmd held but the scheme chord, so
  the browser's own shortcuts, such as Alt-Left and Cmd-Left for back, and
  Ctrl-P, keep working.
  `connectKeys()` gains `onPlayPause` and `onPreviousPage`, and a held
  ‘p’ fires once, as Space does. Changes `docs/src/main.js`: a shared
  play/pause toggle for the button and the key, and a Left handler that
  walks no further than the first eaten step. Changes
  `docs/src/ui/cake-arrows.js`, whose doc comment says each button does
  what its arrow key does, which stops being true of Previous.
- ‘p’ and Left, without modifiers, go through `shortcutOf()` as the arrow
  keys do. Shift + LeftArrow, on every platform, calls `goToPage()` for
  the previous page with `BACK_WALK_TIME_SCALE`, after pausing autoplay,
  from any eaten step and without the autoplay path's gate. `shortcutOf()`
  reads Shift first, so Shift + Left never steps the slider; Shift with
  Right, Up, Down, Space or ‘p’ means what it does without Shift. Command
  + Left and Ctrl + Left give `null`, left to the browser, which takes
  Command + Left for Back in Chrome on macOS.
- It should toggle play/pause on ‘p’ whenever the Play/Pause button is
  shown and enabled, and do nothing otherwise, as at the end of a cake,
  where the button is disabled (Manual QA 4).
- It should do nothing on LeftArrow at a cake page's first eaten step,
  instead of going to the previous cake or page, while the Previous arrow
  button still goes (Manual QA 5).
- It should go to the previous cake or page on Shift + LeftArrow on every
  platform, whatever the slider’s position, and leave Command + Left and
  Ctrl + Left to the browser (Agent QA; Manual QA 6).

**Agent QA**

- Do: `node --check` each changed file under `docs/src/`.
  Expect: no output.
- Do: run `shortcutOf()` (the module imports `platform.js`, which reads
  `navigator`, present in Node 21 and later):

  ```sh
  node --input-type=module -e '
  import { shortcutOf as s } from "./docs/src/ui/keys.js";
  const e = (key, flags, apple) => s({ altKey: false, ctrlKey: false, key, metaKey: false, shiftKey: false, ...flags }, apple) ?? "-";
  console.log(e("ArrowLeft", {}, true), e("ArrowLeft", { shiftKey: true }, true), e("ArrowLeft", { shiftKey: true }, false), e("ArrowLeft", { metaKey: true }, true), e("ArrowLeft", { ctrlKey: true }, false), e("ArrowLeft", { altKey: true }, true), e("ArrowLeft", { metaKey: true, shiftKey: true }, true), e("ArrowLeft", { ctrlKey: true, shiftKey: true }, false), e("ArrowRight", { shiftKey: true }, true), e("p", {}, false), e("P", { shiftKey: true }, true), e("p", { ctrlKey: true }, false), e(" ", {}, false));
  '
  ```

  Expect: `left previous-page previous-page - - - - - right play-pause play-pause - space`:
  plain Left is `left`; Shift + Left is `previous-page` on both
  platforms; Cmd + Left (Apple), Ctrl + Left (elsewhere), Alt + Left and
  the Shift-plus-Cmd or Ctrl variants are `-`; Shift + Right is `right`.
- Do: `grep -rl "userAgentData" docs/src` (`docs/src/input/drag.js`
  before).
  Expect: only `docs/src/input/platform.js`.

### Step 3: Cycle Light Mode, Dark Mode and System Mode

- Changes `docs/src/scene/color-scheme.js` (the pure helpers
  `nextColorSchemeMode()`, `isLightSchemeOf()`, `loadColorSchemeMode()`
  and `saveColorSchemeMode()`, with the key as a named constant),
  `docs/src/ui/keys.js` (the scheme chord in `shortcutOf()`, and
  `onSchemeCycle`; a held chord fires once), `docs/src/main.js` (the mode,
  the `data-color-scheme` attribute, the lights, and its file overview) and
  `docs/styles/main.css` (the two attribute rules, and the header comment
  that says the page needs no media query).
- It should cycle System → Light → Dark → System on Command + Ctrl + T
  (Apple) or Ctrl + Alt + T (elsewhere), blending the lights smoothly and
  switching the page’s CSS colours with them (Agent QA; Manual QA 7).
- It should follow the operating system’s scheme live while in System
  Mode, and ignore it in Light or Dark Mode (Agent QA; Manual QA 8).
- It should keep the mode over a reload, and fall back to System Mode when
  storage is unavailable, throws or holds an unknown value (Agent QA;
  Manual QA 7).

**Agent QA**

- Do: `node --check` each changed file under `docs/src/`.
  Expect: no output.
- Do: run the pure helpers with Node:

  ```sh
  node --input-type=module -e '
  import { isLightSchemeOf as l, loadColorSchemeMode as load, nextColorSchemeMode as n, saveColorSchemeMode as save } from "./docs/src/scene/color-scheme.js";
  const t = () => { throw new Error("blocked"); };
  const g = (v) => () => ({ getItem: () => v });
  console.log(n("system"), n("light"), n("dark"));
  console.log(l("system", true), l("system", false), l("light", true), l("dark", false));
  console.log([g("dark"), g("light"), g("system"), g("bogus"), g(null), () => ({ getItem: t }), t].map((x) => load(x)).join(" "));
  const s = {};
  console.log(save(() => ({ setItem: (k, v) => { s[k] = v; } }), "dark"), JSON.stringify(s), save(t, "dark"));
  '
  ```

  Expect: four lines: `light dark system`, then `false true true false`,
  then `dark light system system system system system`, then
  `true {"sdf-cake-color-scheme":"dark"} false`.
- Do: run `shortcutOf()` on the scheme chord:

  ```sh
  node --input-type=module -e '
  import { shortcutOf as s } from "./docs/src/ui/keys.js";
  const e = (key, flags, apple) => s({ altKey: false, ctrlKey: false, key, metaKey: false, shiftKey: false, ...flags }, apple) ?? "-";
  console.log(e("t", { ctrlKey: true, metaKey: true }, true), e("T", { altKey: true, ctrlKey: true }, false), e("t", { altKey: true, ctrlKey: true }, true), e("t", { ctrlKey: true, metaKey: true }, false), e("t", {}, false), e("t", { ctrlKey: true }, false));
  '
  ```

  Expect: `scheme-cycle scheme-cycle - - - -`.

### Step 4: Words for touch and keyboard

- Changes `docs/index.html` (every prompt, and the welcome and fun-facts
  dialogs) and `docs/styles/main.css`. A blocked Down at a script's first
  position hints at the way back, which is no longer the Left key at eaten
  step 0, so `hintOf()` in `docs/src/tour/path.js` gives a new kind,
  `"back-previous"`, there, worded “press Shift + Left ←” on a keyboard
  and “tap the left arrow” on touch;
  `docs/src/ui/prompt.js`'s doc comment names it.
- It should say “Tap the right arrow” rather than “Press the ‘Right’ key
  →” on a touch device, and likewise for every prompt, as Decision 1 sets
  out (Manual QA 9).
- It should list every control in the welcome dialog, naming Command + Ctrl
  + T or Ctrl + Alt + T by platform in words: Shift + drag, ‘p’, Shift +
  Left for the previous cake and the scheme cycle on a
  keyboard device; two-finger drag and pinch on a touch device, hiding
  shortcuts with no touch equivalent, and a double-tap to reset only if
  Manual QA 10 shows it works (Manual QA 10). The fun-facts dialog’s “take
  over with the arrow keys” gets a touch wording too.

**Agent QA**

- Do: `grep -o "Press the" docs/index.html | wc -l` (5 before).
  Expect: `5`: every keyboard wording stays.
- Do: `for k in keyboard touch; do grep -o "data-input=\"$k\"" docs/index.html | wc -l; done`.
  Expect: two equal numbers, each at least 16: a pair for each of the 13
  prompts (those holding “ress” today), the `back-previous` hint, and each
  of the two dialogs.
- Do: run `hintOf()` along a path that starts at eaten step 0:
  `node --input-type=module -e 'import { hintOf as h, pathOf } from "./docs/src/tour/path.js"; const p = pathOf([{ eaten: 0, reveal: 0 }, { eaten: 0, reveal: 2 }, { eaten: 2, reveal: 2 }]); console.log(p.map((q) => h(-1, q.eaten, p, q.reveal)).join(" "));'`.
  Expect: `back-previous back-down back-down back-left back-left`.
- Do: `awk 'length > 80 { print FILENAME ":" FNR }' docs/index.html docs/styles/main.css`.
  Expect: only the favicon’s `data:` line.

## Done when

Every Agent QA block passes, the agent checks in CLAUDE.md pass, and the
view pans, springs back, and responds to every new shortcut on desktop,
with touch wording on a phone and the colour scheme kept over a reload.

## Manual QA

Preconditions: run `npx serve docs -p 2222` from the repo root, open
`http://localhost:2222/` in desktop Chrome with the console open, and
hard-reload. For touch steps, use an Android phone on the same network, or
Chrome’s device mode with touch emulation.

1. **Do:** zoom in, then hold Shift and drag the canvas.
   - **Expect:** the view pans with the pointer; without Shift, the drag
     behaves as before.
2. **Do:** on the phone, drag with two fingers, then pinch.
   - **Expect:** the view pans, and a pinch still zooms; the page neither
     scrolls nor zooms.
3. **Do:** pan as far as possible in each direction, release, then
   double-click.
   - **Expect:** while held, the view follows the pointer past the limit;
     on release it springs smoothly back to the limit, and the cake’s
     edge never passes the view’s centre; the double-click eases the pan
     back to the centre with any turn, tilt and zoom.
4. **Do:** press ‘p’ during a presentation, then again; then let a cake
   reach its end and press ‘p’.
   - **Expect:** it pauses, then plays; the button’s icon follows. At the
     end, where the button is disabled, and where it is hidden, ‘p’ does
     nothing.
5. **Do:** drag the horizontal slider to its minimum and press LeftArrow,
   then click the Previous arrow button.
   - **Expect:** LeftArrow does nothing; the button goes to the previous
     cake or page.
6. **Do:** with the slider anywhere, press Shift + LeftArrow; then press
   Command + LeftArrow (Ctrl + LeftArrow on Windows or Linux).
   - **Expect:** Shift + LeftArrow shows the previous cake or page, and the
     slider does not step; Command or Ctrl + LeftArrow does nothing in the
     app, and the browser may go back in its history, as it does on any
     page.
7. **Do:** press Command + Ctrl + T three times (Ctrl + Alt + T
   elsewhere), then reload after each press.
   - **Expect:** Light, Dark, then System, each blending smoothly, with
     the page colours matching; each reload keeps the mode, with no
     fade. With site data blocked for localhost, cycling still works, the
     reload shows System, and the console stays clean.
8. **Do:** in System Mode, switch macOS between Light and Dark; then
   repeat in Light Mode.
   - **Expect:** the app follows in System Mode only.
9. **Do:** on the phone, step through the prompts, including the hint
   after Down at a presentation cake's first stop; then on desktop.
   - **Expect:** on the phone each says to tap an arrow or ‘Reveal…’, or to
     drag the Reveal slider, never “Press the ‘Right’ key”; on desktop the
     keyboard wording is unchanged, but for that hint, which reads “To go
     back, press Shift + Left ←”.
10. **Do:** open the welcome dialog on desktop, then on the phone, and
    double-tap the cake there.
    - **Expect:** desktop lists every shortcut; the phone lists gestures
      only; the view resets on the double-tap, or the dialog does not
      claim it does.
11. **Do:** press the existing arrow keys and zoom keys, and Left on a
    fun-facts page.
    - **Expect:** they behave as before, but for Left at a cake page’s
      first eaten step (QA 5); Left on a fun-facts page still goes back.
12. **Do:** check the console after all the above.
    - **Expect:** no errors or warnings.
13. **Do:** pan while the presentation plays.
    - **Expect:** no stutter; the tour carries on and the pan stays until
      the limit shrinks.
14. **Do:** record 10 s of panning in the Performance panel.
    - **Expect:** frame times match an idle 10 s recording (baseline);
      this informs and does not gate.

## Audit

- **2026-11-28T21:11Z** — **drafted**: split from the launch-polish
  wishlist (tmp-delt.md) as the first of plans 24 to 28.
- **2026-11-28T21:35:35Z** — **ruled**: the Lead Developer ruled the pan limit at 1 × the fitted sphere's radius (`PAN_LIMIT_RATIO = 1`) with the existing `CAMERA_SPRING` for the snapback; the colour scheme kept over a reload in `localStorage`; Ctrl + Alt + T kept off Apple devices; and a double-click easing the pan back to centre.
- **2026-11-28T21:35:36Z** — **reviewed**: folded the four rulings into Decisions 2 to 5 and Steps 1 to 3; removed the open questions; dropped the stale canvas `touch-action` change (already in `main.css`) and the premature long-press (plan 25's); added the pan maths, two-finger midpoint, snapback, scheme CSS and storage designs; made `shortcutOf()` and the scheme helpers pure with Agent QA that fails under every mutation tried; kept the Previous button walking back; shared `IS_APPLE_PLATFORM` through `platform.js`; recorded the "before" counts (`Press the` 5, `_SPRING = ` 4); 13 criteria, 14 Manual QA steps.
- **2026-11-28T21:41:53Z** — **implemented**: Steps 1 to 4 built check-first (each Agent QA call failed first for its missing export, or its counts, then passed). Added `docs/src/input/platform.js`; changed `view.js` (pan maths, reset easing the pan), `drag.js` (Shift flag, pinch midpoint, imports `platform.js`), `keys.js` (`shortcutOf()`, new handlers; a held ‘p’, Space or chord fires once, Cmd/Ctrl + Left included), `cake-arrows.js` (doc comment), `color-scheme.js` (mode helpers), `main.js` (pan, snapback, `goLeft()`/`goPrevious()`/`goPreviousPage()`, `togglePlayPause()`, `cycleColorScheme()`), `index.html` (13 prompts and two dialogs in keyboard and touch spans; no double-tap claim in the welcome dialog) and `main.css` (scheme rules, `data-input` rules, header comment). `placeView()`'s offset checked numerically: perpendicular to the line of sight at pitches 0, ±0.5, ±1.2; the camera has a fixed rotation and no look-at, so the pan translates the view. Agent QA: every block passes, with the expected output; `_SPRING = ` 4, `Press the` 5, `data-input` 15 and 15. Manual QA edited: 9 (also checks desktop) and 11 (Left at a first eaten step excepted); the rest unchanged. Not in the plan: the `back-left` hint, “To go back, press the ‘Left’ key ←”, shows for Down at a script’s first path position, where plain Left now does nothing; left as written, for the Lead Developer.
- **2026-11-28T21:41:53Z** — **verified**: agent checks pass: every `.js` under `docs/src/` parses; no line passes 80 columns but the favicon’s `data:` line and an existing URL line in `view.js`; `/` and each changed file served (the Lead Developer’s server on 2222, left running); vendored checksums match; browser not run.
- **2026-11-28T21:45:19Z** — **quality-checked**: Fixed: the `back-left` hint told a keyboard visitor to press Left at a script's first path position (eaten step 0, after a blocked Down), where plain Left now does nothing — `hintOf()` in `docs/src/tour/path.js` now gives a new kind `"back-previous"` at eaten step 0, with its `<p data-prompt="back-previous">` in `docs/index.html` (“press Command + Left ← (Ctrl + Left ← on Windows and Linux)”; touch “tap the left arrow”) and `docs/src/ui/prompt.js`'s doc comment; plan edits: Step 4 changes bullet, Step 4 Agent QA (data-input counts now at least 16, new `hintOf()` line) and Manual QA 9 reworded; a mis-wrapped doc comment in `docs/src/input/drag.js`; Deferred: the stored Light or Dark may show System page colours behind the loading screen until the module runs (accepted by the orchestrator, no inline script); whether `preventDefault()` stops Cmd + Left Back in Chrome or Safari and double-tap on touch (Manual QA 6 and 10, human-only); Verified fine: `stepPanSnapback()` (allocates nothing, closed-form spring so frame-rate independent, exactly at rest when within the limit so no jitter, velocity zeroed while held or resetting, target radial), `panBy()` and `camera.view.fullHeight` (set by `resize()` through `offsetView()` before any pointer event), `placeView()` offset axes (camera `rotation.x` = −elevation), drag.js pinch midpoint state and Shift read per move, held ‘p’, Space and chords firing once including Cmd or Ctrl + Left, storage access inside each `try`, no new Three.js resource so nothing to dispose, resize and pixel-ratio path unchanged, no `new` or `.clone()` added, agent checks 1 to 4 pass; browser not run.
- **2026-11-28T22:24:11Z** — **ruled**: after manual QA found that Command + Left in Chrome on macOS goes back in the browser’s history, which the page cannot reliably cancel, the Lead Developer ruled the previous-page shortcut to be Shift + LeftArrow on every platform, replacing Command + Left (Apple) and Ctrl + Left (elsewhere), which are left to the browser; the scheme chord is unchanged.
- **2026-11-28T22:24:12Z** — **implemented**: the Shift + Left ruling, check-first (the new Step 2 `shortcutOf()` call first printed `left left left previous-page previous-page - previous-page previous-page …`, then passed). Changed `docs/src/ui/keys.js` (`shortcutOf()` reads Shift first: Shift + Left is `previous-page` with no Alt, Ctrl or Cmd, plain Left is `left`, Cmd or Ctrl + Left, with or without Shift, is `null`; Shift with Right, Up, Down, Space and ‘p’ unchanged; both doc comments), `docs/src/main.js` (file overview, `goPreviousPage()` comment), `docs/src/tour/path.js` (comment) and `docs/index.html` (`back-previous` hint and the welcome dialog name Shift + Left; touch wording unchanged). Plan edited: Decision 3, Step 2 text, criterion and Agent QA (call and Expect), Step 4 hint wording and welcome-dialog criterion, Manual QA 6 (now also checks Cmd or Ctrl + Left does nothing in the app) and 9. Every other Agent QA block re-run and passes.
- **2026-11-28T22:24:13Z** — **verified**: agent checks pass: every `.js` under `docs/src/` parses; no line passes 80 columns but the favicon’s `data:` line and the existing URL line in `view.js`; `/` and each changed file served (the Lead Developer’s server on 2222, pid 59826, left running); vendored checksums match; browser not run.
- **2026-11-28T22:38:54Z** — **fixed**: manual QA found Command + Ctrl + T did nothing in Chrome on macOS; the Lead Developer's console log showed `t true true`, so the chord reached the page. Cause: Chromium's `navigator.userAgentData.platform` is "macOS", which the case-sensitive `/Mac|iPhone|iPad|iPod/` in `docs/src/input/platform.js` missed (a bug inherited from `drag.js`, there since 24 November), so Chrome on a Mac took the non-Apple chords and Ctrl-drag zoom. The test now ignores case; browser not run.
- **2026-11-28T22:49:36Z** — **done**: passed the Lead Developer’s manual QA, with Shift + Left for the previous page and the case-insensitive Apple detector folded in.
