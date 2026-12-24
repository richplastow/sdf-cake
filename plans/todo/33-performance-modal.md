---
title: The Performance modal and Auto
description: Adds a Performance dialog, opened from Help, whose Auto mode lowers the shadows, occlusion, reflections and resolution a notch at a time to hold 30 fps, and whose Manual mode sets each by hand.
type: plan
---

## Context

- Delivers a Performance dialog, opened by a button at the foot of the
  Help and Settings modal. In Auto, the app lowers and raises four
  levers, the shadows, the occlusion, the reflections and the
  resolution, to hold 30 frames a second, and the dialog shows each
  lever's level as it changes, disabled. In Manual, the visitor sets
  each. The cake stays in view and in motion behind it.
- Why: [Plan 32](../done/32-frame-passes.md) gives the levers but only a query
  string to pull them, and today's adaptive render scale has one lever,
  which on a slow phone ends at a badly pixellated canvas. Auto spreads
  the loss across the soft terms first, and keeps the worst pixellation
  as the last resort.
- Depends on Plan 32, whose levels, `renderScaleOf()`,
  `isSplitSupported` and second program variant it uses. Replaces the
  controller of [Plan 22](../done/22-frame-cost.md) in
  [render-scale.js](../../app/src/scene/render-scale.js), and extends
  the modal of [Plan 29](../done/29-help-and-settings.md) in
  [help-dialog.js](../../app/src/ui/help-dialog.js). A later WebGPU
  renderer's level of detail is meant to join the same dialog as a fifth
  lever.
- Aimed also at the backlog item
  [Render scale under a frame-rate cap](./backlog/20261129-render-scale-frame-cap.md):
  Decision 3's margin keeps a browser's 30 fps cap from reading as
  slowness. The item stays in the backlog until its own measurement, on
  the M4 MacBook on low battery, confirms it.
- Rests on the `<dialog>` element's
  [showModal()](https://developer.mozilla.org/en-US/docs/Web/API/HTMLDialogElement/showModal)
  and its
  [`::backdrop`](https://developer.mozilla.org/en-US/docs/Web/CSS/::backdrop),
  as Plan 29 does.

## Decisions

1. **The quality gains a mode, and the resolution loses `auto`.** The
   mode is `auto` or `manual`. The resolution's levels are `max`, `full`,
   `half` and `third`, as Plan 32 defines them; Plan 32's `auto` level
   goes, as the mode now says it. The app starts in Auto with the terms
   at `max` and the resolution at `full`, the render scale it starts at
   today. A query string that names any lever starts the app in Manual
   with those levels, a lever it leaves out at `max`, or `full` for the
   resolution, so Plan 32's links keep working. Nothing is saved: every
   load starts afresh.

   ```json
   {
     "forceSplit": false,
     "mode": "auto",
     "occlusion": "max",
     "reflections": "quarter",
     "resolution": "full",
     "shadows": "half"
   }
   ```

2. **Auto lowers one lever one notch at a time, in turn.** The order is
   reflections, occlusion, shadows, resolution, then round again. A
   lowering takes the next lever in that order, after the one lowered
   last, that can still go down. The resolution stops at `half` until
   the three terms are `off`, and only then takes `third`. A lever at a
   notch that changes nothing, as `max` above `full` on a screen of one
   device pixel per CSS pixel, is passed over. On a device where
   `isSplitSupported` is false, a term has two notches, `max` and `off`.
3. **When Auto judges**, in seconds, each constant named in the module:
   - It smooths the frame time as today: an exponential average over
     0.5 s, no frame counting for more than 0.25 s, and no judgement for
     0.5 s after any change, at the start, or while the loading screen
     shows.
   - **Slow** is a smoothed frame time over 1/27 s, `SLOW_FRAME_SECONDS`,
     where today's is 1/30: a browser that caps the page at 30 fps gives
     1/30 s with jitter either side, which must not read as slowness.
     Slow lowers one lever.
   - **Very slow** is over 2/27 s, `URGENT_FRAME_SECONDS`: every lever
     that can go down goes down a notch at once, as a phone drawing 13
     frames a second or fewer may stop answering touches
     ([Plan 22](../done/22-frame-cost.md)'s Galaxy Z Flip4).
   - **Fast** is 1/55 s or under, held for 3 s: Auto undoes the last
     lowering, as a trial. If the smoothed time then passes 1/55 s, it
     reverts, and tries no raise for 30 s. With no lowering left to undo,
     the trial raises the resolution from `full` to `max`.

   These are first values, to tune on the phone.
4. **Auto is a pure module**, `app/src/scene/auto-quality.js`, which
   imports nothing, touches no renderer and allocates nothing per step,
   so Node can run it. stepRenderScale(), createRenderScaleState() and
   their constants leave `render-scale.js`, replaced by it; the zoom
   state, the ceiling, drawnPixelRatioOf(), renderScaleOf(),
   `MIN_RENDER_SCALE` and `START_RENDER_SCALE` stay. The render scale is
   now worked out from the resolution's level each frame, so `main.js` no
   longer stores a scale or rescales one on a browser zoom.
5. **The second program variant compiles under the loading screen on
   every load**, as Auto may ask for a split frame at any moment and a
   compile in mid-frame would stall the page. Its cost on the phone is
   the figure Plan 32's Manual QA 14 recorded.
6. **The dialog is modal, with no scrim, and pauses nothing.** It opens
   with showModal(), so focus stays inside and the page behind is inert,
   but its `::backdrop` is clear, and the turntable, the tour and
   autoplay carry on, so a change is seen on the cake at once. It sits at
   the foot of the viewport, at most half the viewport's height and
   scrolling inside, with the cake in view above it.
7. **One dialog at a time.** The Performance button closes Help and
   opens Performance. `h` or `?` closes Performance and opens Help. `x`,
   the dismiss button or a click outside closes whichever is open, and
   focus returns to the Menu button, which is disabled while either is
   open. Escape closes neither, and hides and shows the controls as ever.
   The Performance dialog's own settings have no shortcut.
8. **Arrow keys belong to the open dialog.** While either dialog is open,
   the arrows, `p` and Shift + Left are left to the browser, as they are
   in Help today, so a focused group of radios steps with the arrow keys.
   Only Help pauses the app.
9. **The shared dialog code moves to `app/src/ui/modal.js`**: opening,
   closing once the animation ends, the outside click, the cancelled
   Escape and the dismiss button with its tooltip. `help-dialog.js` and
   the new `performance-dialog.js` both use it.
10. **The dialog's rows**, each a `fieldset.setting` with a `.segmented`
    group of radios, as in Help:
    - Mode: Auto, Manual.
    - Shadows, Occlusion, Reflections: Max, Half, Quarter, Eighth, Off.
    - Resolution: Max, Full, Half, Third.
    - A line of text, "N frames a second", from Auto's smoothed frame
      time, rewritten twice a second and not announced to screen readers.

    In Auto the four lever rows are disabled and show Auto's levels,
    updated when a level changes, not every frame. A switch to Manual
    keeps the levels Auto had reached; a switch to Auto starts from the
    levels Manual had set. Where `isSplitSupported` is false, Half,
    Quarter and Eighth are disabled in both modes.

## Steps

### Step 1: Auto, as a pure module

- `app/src/scene/auto-quality.js`, new: createAutoState(), stepAuto(),
  taking the ceiling, the frame's seconds, whether the split frame is
  supported and the state, and qualityOfAuto(), giving the four levels.

- It should lower every lever to its lowest under frames that stay slow,
  the resolution reaching `third` last (Agent QA 1).
- It should lower a whole round at once when very slow (Agent QA 2).
- It should hold its levels at a steady 30 fps (Agent QA 3).
- It should raise the resolution to `max` when fast, and skip the notch
  where the ceiling makes it change nothing (Agent QA 4).

**Agent QA**

Each line runs
`node --input-type=module -e 'import { createAutoState, qualityOfAuto, stepAuto } from "./app/src/scene/auto-quality.js"; const run = (frameSeconds, seconds, ceiling) => { const state = createAutoState(); for (let t = 0; t < seconds; t += frameSeconds) stepAuto(ceiling, frameSeconds, true, state); console.log(JSON.stringify(qualityOfAuto(state))); }; <call>'`
with the call given.

- Do: `run(0.05, 60, 2);`
  Expect: `{"occlusion":"off","reflections":"off","resolution":"third","shadows":"off"}`
- Do: `run(0.1, 5, 2);`
  Expect: the same line, reached in 5 s where one notch at a time could
  not.
- Do: `run(1 / 30, 60, 2);`
  Expect: `{"occlusion":"max","reflections":"max","resolution":"full","shadows":"max"}`
- Do: `run(1 / 60, 10, 2); run(1 / 60, 10, 1);`
  Expect: `resolution` is `"max"` in the first line and `"full"` in the
  second, the terms `"max"` in both.

### Step 2: Auto drives the frame

- `app/src/main.js`: steps Auto each frame while the mode is `auto`, and
  on a change writes the term modes, recomputes Plan 32's passes and sets
  the render scale. Drops the stored render scale and its zoom
  rescaling. Compiles the second variant on every load (Decision 5).
- `app/src/scene/quality.js`: `qualityOfQuery()` gives the mode, and the
  resolution's `auto` level goes (Decision 1).
- `app/src/scene/render-scale.js`: loses what Decision 4 lists.

- It should adapt on its own with no query string, and hold what a query
  string sets (Manual QA 12, 14).
- It should leave no trace of the old controller (Agent QA 2).

**Agent QA**

- Do: `node --input-type=module -e 'import { qualityOfQuery } from "./app/src/scene/quality.js"; console.log(JSON.stringify(qualityOfQuery("")), JSON.stringify(qualityOfQuery("?shadows=off")));'`
  Expect: `{"forceSplit":false,"mode":"auto","occlusion":"max","reflections":"max","resolution":"full","shadows":"max"} {"forceSplit":false,"mode":"manual","occlusion":"max","reflections":"max","resolution":"full","shadows":"off"}`
- Do: `grep -c "stepRenderScale\|createRenderScaleState\|IS_RENDER_SCALE_ADAPTIVE" app/src/main.js app/src/scene/render-scale.js`
  Expect: `0` for each file.
- Do: `node --check app/src/main.js && node --check app/src/scene/render-scale.js`
  Expect: no output.

### Step 3: The shared modal code [P]

- `app/src/ui/modal.js`, new, as Decision 9 says.
- `app/src/ui/help-dialog.js`: uses it, and keeps only what is Help's
  own: the Menu button, the radios and their handlers.

- _(no observable behaviour: Help opens, closes and pauses as before,
  which Manual QA 15 checks)_

**Agent QA**

- Do: `grep -c "showModal()" app/src/ui/modal.js app/src/ui/help-dialog.js`
  Expect: `1` or more for `modal.js`, and `0` for `help-dialog.js`.
- Do: `node --check app/src/ui/modal.js && node --check app/src/ui/help-dialog.js`
  Expect: no output.

### Step 4: The Performance dialog

- `app/index.html`: a Performance button, a `.bouncy.text-button`, after
  Help's last setting, and a `<dialog class="performance-dialog">` with
  its heading, its dismiss button and Decision 10's rows.
- `app/styles/main.css`: the dialog shares Help's rules, and differs in
  its clear backdrop and its place at the foot of the viewport, both as
  custom properties.
- `app/src/ui/performance-dialog.js`, new: connects the dialog through
  `modal.js`, calls a handler when a radio changes, and gives a `sync`
  that checks and disables the radios.
- `app/src/ui/keys.js` and `app/src/main.js`: Decisions 7 and 8.

- It should open from Help's button, with Help closed, the cake in view
  and nothing dimmed or paused (Manual QA 1, 2, 9).
- It should never show both dialogs, and should close by `x`, its
  button or a click outside, returning focus to the Menu button
  (Manual QA 6, 8).
- It should be worked by keyboard alone, each group stepping with the
  arrow keys and the cake's sliders staying still (Manual QA 7).
- It should fit a phone held either way, with no sideways scroll
  (Manual QA 10).

**Agent QA**

- Do: `grep -c 'class="performance-dialog"' app/index.html`
  Expect: `1`
- Do: `grep -c 'name="shadows"\|name="occlusion"\|name="reflections"' app/index.html`
  Expect: `15`: five levels for each of three terms.
- Do: `grep -c 'name="resolution"\|name="quality-mode"' app/index.html`
  Expect: `6`: four resolutions and two modes.
- Do: `node --check app/src/ui/performance-dialog.js && node --check app/src/ui/keys.js`
  Expect: no output.

### Step 5: The dialog shows and sets the quality

- `app/src/main.js`: a radio's change sets the mode or, in Manual, a
  lever; any change of level, Auto's included, syncs the dialog; the
  frame-rate line is rewritten twice a second while the dialog is open.

- It should show Auto's levels, disabled, and change them as Auto does
  (Manual QA 2, 5, 14).
- It should set each lever at once in Manual, the picture and the stored
  render scale both following (Manual QA 3, 4).
- It should show the frame rate (Manual QA 2).

**Agent QA**

- Do: `node --check app/src/main.js`
  Expect: no output.

### Step 6: The record, and the build

- `app/src/main.js`: its `@fileoverview` names the Performance dialog,
  Auto and Manual.
- `npm run build`, and `docs/` with it.

- It should build, and serve the built site with the same behaviour
  (Manual QA 13).

**Agent QA**

- Do: CLAUDE.md [Agent checks](../../CLAUDE.md#agent-checks) 1 to 6.
  Expect: as CLAUDE.md says, Rollup's only warning being the known
  circular dependency.

## Done when

Every Agent QA block passes, CLAUDE.md's agent checks pass, and on the
phone the Performance dialog shows Auto stepping the levers down until
the frame rate holds, with the cake's outline sharper than today's floor.
The figures of Manual QA 14 are in the Audit.

## Manual QA

Preconditions: from the repo root, run `npx serve app -p 2222`. Open
`http://localhost:2222/#3` in Chrome on the M4 MacBook with the dev tools
console open, and hard-reload. Turn off any extension that rewrites page
colours, such as Dark Reader. Step 14 needs the phone, on the same
network.

1. **Do:** Press H, and scroll to the foot of Help.
   - **Expect:** A Performance button below "Rendering engine", styled
     as the tour's buttons are.
2. **Do:** Click it.
   - **Expect:** Help closes and the Performance dialog opens at the
     foot of the window. Nothing is dimmed, and the cake keeps turning
     above it. Mode shows Auto; Shadows, Occlusion and Reflections show
     Max and Resolution Full, all four disabled; within a few seconds
     Resolution moves to Max. A line reads about "60 frames a second".
     No console noise.
3. **Do:** Choose Manual, then Shadows: Off, then Shadows: Quarter.
   - **Expect:** The four rows enable, keeping their levels. The cake's
     shadows vanish at once, then return, a little soft.
4. **Do:** Choose Resolution: Third, and run
   `(c => c.width / c.clientWidth)(document.querySelector("canvas.scene"))`
   in the console; then Resolution: Full, and run it again.
   - **Expect:** A pixellated cake and `0.35`; then a sharp one and `1`.
   - **Why:** The stored scale must agree with the button shown.
5. **Do:** Choose Auto.
   - **Expect:** The rows disable, and climb back to Max a notch every
     few seconds.
6. **Do:** Press X. Open the dialog again, and click the canvas outside
   it. Open it once more, and press Escape twice.
   - **Expect:** X and the outside click each close it, focus returning
     to the Menu button. Escape leaves it open, and hides then shows the
     sliders and buttons.
7. **Do:** Open the dialog, choose Manual, and use only Tab, Shift + Tab,
   the arrow keys and Space.
   - **Expect:** Focus reaches the dismiss button and each group, with a
     visible ring, and never leaves the dialog. The arrow keys step the
     focused group, and the cake's sliders do not move.
8. **Do:** With the dialog open, press H.
   - **Expect:** Performance closes and Help opens, never both.
9. **Do:** On `#3`, press P so the tour plays, then open the Performance
   dialog; then open Help instead.
   - **Expect:** The captions and the cake keep moving behind
     Performance, and stop behind Help.
10. **Do:** In the dev tools' device mode, pick a phone 360 CSS pixels
    wide, in portrait, then landscape, and open the dialog by tapping.
    - **Expect:** The dialog takes at most half the height, the cake in
      view above it; every row fits with no sideways scroll; no keyboard
      hint shows.
11. **Do:** Press T with the dialog open, through all three schemes.
    - **Expect:** The dialog reads well in light and dark.
12. **Do:** Load `http://localhost:2222/?shadows=off#3`, and open the
    dialog.
    - **Expect:** Mode shows Manual, Shadows Off, the other terms Max
      and Resolution Full, and the cake casts no shadow.
13. **Do:** Run `npx serve docs -p 2223`, load
    `http://localhost:2223/#3`, and repeat steps 1 to 3.
    - **Expect:** As on port 2222.
14. **Do:** On the phone, load `#pepionkh-honey-cake` from the M4's
    address, open the Performance dialog, and watch for 30 seconds.
    Note the levels Auto settles at and the frame rate shown. Then
    choose Manual and Resolution: Third, and note the frame rate.
    - **Expect:** The rows step down in turn, the phone answering
      touches throughout, and the frame rate settles at 30 or more with
      the Resolution at Half or better unless the three terms are Off.
      The figures go into this plan's Audit, beside Plan 32's.
    - **Why:** It measures Auto against today's floor, a render scale of
      0.35 with every term at full cost.
15. **Do:** Open Help, and change Theme, Turntable and "Sliders and
    buttons" by click, then by T, Space and Escape.
    - **Expect:** Each works as before, and Help still dims the page and
      pauses the tour.

### Looks wrong, but isn't

- On a screen of one device pixel per CSS pixel, Max and Full are the
  same resolution, and Auto stays at Full.
- Under a browser's 30 fps battery cap, the line reads 30 and Auto holds
  its levels.
- "Rendering engine" in Help still changes nothing.

## Audit

- **2026-12-24T09:38:25Z** — **drafted**: the Performance dialog and Auto, from the Lead Developer’s rulings of 24 December 2026: a button at the foot of Help, Auto and Manual, no scrim and no pause, no shortcut but `x`, the render scale kept as a lever with slight pixellation acceptable and the worst kept as the last resort, and Auto lowering each lever a notch in turn. Proposed by the agent, not discussed: the resolution’s four named levels; the order of the round; the 1/27 s margin; the whole-round drop when very slow; the frame-rate line; the dialog’s place at the foot of the viewport; one dialog at a time; the shared `modal.js`; no saving; the second variant compiled on every load.
