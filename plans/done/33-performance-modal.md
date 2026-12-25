---
title: The Performance popup and Auto
description: Adds a Performance popup, opened from Help, whose Auto mode holds the highest shadows, occlusion, reflections and resolution that keep about 30 fps, and whose Manual mode sets each by hand.
type: plan
---

## Context

- Delivers a Performance popup, opened by a button at the foot of the
  Help and Settings modal, or by the unlisted key `q`. It is not modal:
  the cake, the sliders, the buttons and the shortcuts all work while it
  is open. In Auto, the app lowers and raises four levers, the shadows,
  the occlusion, the reflections and the resolution, to hold the highest
  levels that keep about 30 frames a second on the pages that show a
  cake, and the popup shows each lever's level as it changes, disabled.
  In Manual, the visitor sets each.
- Why: [Plan 32](./32-frame-passes.md) gives the levers but only a query
  string to pull them, and today's adaptive render scale has one lever,
  which on a slow phone ends at a badly pixellated canvas. Auto spreads
  the loss across the soft terms first, and keeps the worst pixellation
  as the last resort.
- Depends on Plan 32, whose levels, `renderScaleOf()`,
  `isSplitSupported()` and second program variant it uses. Replaces the
  controller of [Plan 22](./22-frame-cost.md) in
  [render-scale.js](../../app/src/scene/render-scale.js), and extends
  the modal of [Plan 29](./29-help-and-settings.md) in
  [help-dialog.js](../../app/src/ui/help-dialog.js). A later WebGPU
  renderer's level of detail is meant to join the same popup as a fifth
  lever.
- Aimed also at the backlog item
  [Render scale under a frame-rate cap](../todo/backlog/20261129-render-scale-frame-cap.md):
  Decision 3's thresholds keep a browser's 30 fps cap from reading as
  slowness. The item stays in the backlog until its own measurement, on
  the M4 MacBook on low battery, confirms it.
- Help rests on the `<dialog>` element's
  [showModal()](https://developer.mozilla.org/en-US/docs/Web/API/HTMLDialogElement/showModal),
  as Plan 29 does. The popup is not a `<dialog>`: the HTML spec's
  [show()](https://html.spec.whatwg.org/multipage/interactive-elements.html#dom-dialog-show)
  runs the dialog focusing steps, which would take focus. It keeps focus
  where it was by cancelling `mousedown`, which
  [moves focus by default](https://developer.mozilla.org/en-US/docs/Web/API/HTMLElement/focus#notes).

## Decisions

1. **The quality gains a mode, and the resolution loses `auto`.** The
   mode is `auto` or `manual`. The resolution's levels are `max`, `full`,
   `four-fifths`, `two-thirds`, `half` and `third`: Plan 32's, with two
   between `full` and `half`, at render scales 0.8 and 2/3 (64 % and 44 %
   of `full`'s pixels). Plan 32's `auto` level goes, as the mode now says
   it. The app starts in Auto, high but not at
   the maximum: the resolution at `full` and the terms at `half`, so the
   first cake drawn is never at the maximum. Where `isSplitSupported()`
   gives false, `half` would draw as `max`, so the terms start at `max`.
   A query string that names any lever starts the app in Manual with
   those levels, a lever it leaves out at `max`, or `full` for the
   resolution, so Plan 32's links keep working. Only a lever's key with a
   value it knows counts: `split=on` alone, `?resolution=auto` or
   `?shadows=x` starts in Auto. Nothing is saved: every load starts
   afresh.

   The quality as Auto leaves it two lowerings from where it starts:

   ```json
   {
     "forceSplit": false,
     "mode": "auto",
     "occlusion": "half",
     "reflections": "quarter",
     "resolution": "half",
     "shadows": "half"
   }
   ```

2. **Auto lowers one lever one notch at a time, in turn.** The order is
   reflections, occlusion, shadows, resolution, then round again. A
   lowering takes the next lever in that order, after that of the latest
   lowering not yet undone, that can still go down. The resolution stops
   at `half` until the three terms are `off`, and only then takes
   `third`. A lever at a notch that changes nothing, as `max` above
   `full` on a screen of one device pixel per CSS pixel, is passed over.
   Where `isSplitSupported()` gives false, a term has two notches, `max`
   and `off`. With no lowering left to undo and the resolution drawing
   above `full`, the next lowering takes the resolution first, undoing
   the last raise, so Auto passes through the same levels on the way down
   as on the way up: its **ladder**.
3. **When Auto judges**, in seconds, each constant named in the module:
   - It judges only on a page with a cake, once the loading screen has
     gone: `main.js` steps it nowhere else, so off a cake page the levels
     hold. On arrival at a cake page from one without, settleAuto() keeps
     the levels but starts settling and measuring afresh, so nothing
     measured before is judged. A raise still on trial stays on trial.
   - After any change of level, at the start and on such an arrival, it
     ignores every frame for a **settle** of 0.25 s, `SETTLE_SECONDS`.
   - It then measures a **window** of at least 0.25 s and at least 2
     frames. When the window closes, it judges once, on the mean of the
     window's frames with the single longest left out, and starts another
     if nothing changed. So one late frame, however long, never lowers a
     level nor fails a raise, a long frame needs no clamp, and a phone at
     5 frames a second is still judged within a second of a change.
   - **Keep** is 1/29 s or under, `KEEP_FRAME_SECONDS`. Auto raises as a
     trial whenever a window's mean keeps and raising is not paused, by
     undoing the last lowering, or with none left, taking the resolution
     from `full` to `max`. The next window judges the trial: past 1/29 s,
     it reverts; else it stands, and that window may raise again. It is
     29 frames a second, not 30, because a browser that caps the page at
     30 fps gives 1/30 s with jitter either side.
   - **Slow** is a mean over 1/24 s, `SLOW_FRAME_SECONDS`: it lowers one
     lever. An occasional 25 fps is fine for a cake. The gap between keep
     and slow stops noise lowering a raise that has just passed.
   - **Very slow** is over 2/24 s, `URGENT_FRAME_SECONDS`: every lever
     that can go down goes down a notch at once, as a phone drawing 12
     frames a second or fewer may stop answering touches
     ([Plan 22](./22-frame-cost.md)'s Galaxy Z Flip4). Whether the
     resolution may take `third` is judged on the levels before the
     round, so it never comes in the round that turns the last term off.
   - **A failed raise** pauses raising for 2 s, and each further failure
     in a row doubles the pause, up to 16 s. A raise that passes its
     trial resets it to 2 s. The failed raise remembers the mean of the
     window that prompted it, and while raising is paused, a window at
     most 0.8 times that, `RECOVERY_FACTOR`, ends the pause at once and
     resets the next to 2 s. So when the scene gets lighter, Auto climbs
     straight away. A device whose display caps the frame rate shows no
     such fall, and waits the pause out.
   - **A lowering** is one notch, so a round makes several, and they are
     undone one at a time, latest first. Each switch to Auto starts
     afresh, and counts the levels it starts from as lowerings already
     made, in the order Decision 2 would have made them from the terms at
     `max` and the resolution at `full`. So they are undone in reverse,
     and Auto can always climb back to Max. From its start that is
     shadows, occlusion, reflections, then the resolution to `max`: four
     raises, in about 2 s at 60 fps. It also means that a slow device's
     first lowering takes the resolution to `four-fifths`, that being the
     lever next in turn.

   **The intended property:** for a steady scene, from Auto's own start,
   Auto settles at the highest rung of its ladder that holds 29 fps,
   whatever the scene was before. Two exceptions: trial raises of about
   half a second, and a rung reached from above that runs between 24 and
   29 fps, where it stays.

   These are first values, to tune on the phone after the build.
4. **Auto is a pure module**, `app/src/scene/auto-quality.js`, which
   imports only `quality.js` and `render-scale.js`, neither of which
   imports anything, touches no renderer and allocates nothing per step,
   so Node can run it. stepRenderScale(), createRenderScaleState() and
   their constants leave `render-scale.js`, replaced by it, and
   `START_RENDER_SCALE` goes with them, as the start is now the `full`
   level. The zoom state, the ceiling, drawnPixelRatioOf(),
   renderScaleOf() and `MIN_RENDER_SCALE` stay. The render scale is now
   worked out from the resolution's level each frame, so `main.js` no
   longer stores a scale or rescales one on a browser zoom, and
   stepLowestRatio() returns nothing.
5. **The second program variant compiles under the loading screen on
   every load**, as Auto starts with a split frame and may ask for one at
   any moment, and a compile in mid-frame would stall the page. Where
   `isSplitSupported()` gives false, it is neither compiled nor drawn.
   Plan 32 never timed it on a phone, so a Manual QA step reads both
   compile times there.
6. **Performance is a popup, not modal, and pauses nothing.** It is a
   plain element with `role="dialog"` and `aria-labelledby`, shown and
   hidden by `hidden`. Opening it moves no focus and blocks nothing:
   nothing is inert, there is no backdrop, and dragging and zooming the
   cake, the sliders, the buttons, autoplay and every shortcut work as
   with nothing open. It fades in and out as Help does, and only fades
   under reduced motion. It draws above the canvas, the controls, the
   caption and the tour's dialogs, and below Help and the tooltip, which
   are in the top layer.
   - **Place:** its top-left corner is at the upper left of the viewport,
     `--dialog-gutter` (16px) or the safe-area inset from the left, and
     `--controls-gap` below the Previous Track button's slot, whether or
     not that button shows.
   - **Width:** that of its widest row of buttons and no more, capped at
     the viewport less a gutter each side. A scrollbar that takes space
     keeps its room (`scrollbar-gutter: stable`), so it squeezes no row.
   - **Height:** its content's, up to the space above the caption's place
     at the foot of the viewport, kept on every page. Its body scrolls
     only past that, under a heading and dismiss button that stay put.
     The mouse wheel over it scrolls it and never zooms the cake.
   - **A short view**, such as a phone in landscape, leaves too little
     between the two. There the top rises, as far as the gutter, only as
     much as leaves `--performance-min-block-size`, room for the heading
     and about two rows. It then covers the Menu and Previous Track
     buttons.
7. **Opening and closing.** The Performance button, set 1.5rem below
   Help's settings, ends Help at once and opens the popup. `q` or `Q`
   opens it when it is closed or closing, from Help too, and closes it
   when it is open; a held key acts once. That shortcut is secret: no
   tooltip, hint, Help text or README tells a visitor of it. The popup
   closes by its dismiss button, `x`, `q`, or by Help opening, which ends
   it at once. A click outside does not close it, and Escape hides and
   shows the controls as ever. The two are never on screen together. The
   Menu button stays enabled while the popup is open; only Help disables
   it. The popup's own settings have no shortcut.
8. **Keys and focus.** Only Help is modal to `keys.js`: with the popup
   open, the arrows, `p`, Shift + Left and Space do what they do with
   nothing open, and only Help pauses the app. One exception, for
   keyboard access: while focus is on a control inside the popup, the
   arrows are left to the browser, so a focused group of radios steps.
   A pointer never leaves focus inside: a `mousedown` on the popup is
   cancelled, a press on its scrollbar apart, focus that Tab brought in
   is dropped, and a click on a label is cancelled and its radio clicked
   instead, as the label would focus it. So after a click or a tap the
   arrows move the sliders, and focus enters only by Tab. On close, focus moves to the Menu button
   only if it was inside the popup.
9. **The shared code is in `app/src/ui/modal.js`**: the fades, hidden once
   the animation ends, the dismiss button with its tooltip, `x`, and keeping
   the two apart, opening one first ending the other, open or still closing,
   at once. connectModal() adds what only Help needs: showModal(), the
   outside click, the cancelled Escape and the disabled Menu button.
   connectPopup() adds what only the popup needs: `hidden`, the cancelled
   `mousedown`, the label's click and where focus goes. `help-dialog.js`
   uses the first, `performance-dialog.js` the second; a dialog that is not
   modal is still a dialog, so the file and class names stay.
10. **The popup's rows**, each a `fieldset.setting` with a `.segmented`
    group of radios, as in Help:
    - Mode: Auto, Manual.
    - Shadows, Occlusion, Reflections: Max, Half, Quarter, Eighth, Off.
    - Resolution: Max, Full, 4/5, 2/3, Half, Third.
    - A line of text, "FPS: N": the frames drawn in the last half second
      over the time they took, rounded. `main.js` counts them every frame
      in both modes and on every page, apart from Auto's windows. It
      writes the line at the end of each half second while the popup is
      open, so after a change the last figure stays until the next. The
      line is not announced to screen readers.

    In Auto the four lever rows are disabled and show Auto's levels,
    updated when a level changes, not every frame. A switch to Manual
    keeps the levels Auto had reached; a switch to Auto starts from the
    levels Manual had set, as Decision 3 says. Where `isSplitSupported()`
    gives false, Half, Quarter and Eighth are disabled in both modes.
11. **The soft occlusion is accepted.** Below `max`, the sponge's pinhole
    cavities become fewer, larger soft spots
    ([Plan 32's Audit](./32-frame-passes.md#audit)), and Auto now
    shows this to visitors. The upsampling filter stays as it is, and
    Manual QA 10 judges the look by eye.

## Steps

### Step 1: Auto, as a pure module

- `app/src/scene/auto-quality.js`, new:
  - createAutoState(), taking the levels to start from.
  - stepAuto(), taking the ceiling, the frame's seconds, whether the
    split frame is supported and the state, and returning whether a level
    changed.
  - settleAuto(), starting settling and measuring afresh.
  - qualityOfAuto(), giving the four levels, A to Z.

- It should climb from Auto's start to Max in four raises, two seconds at
  60 fps, and in one where there is no split frame (Agent QA 1).
- It should ignore a settle, and judge a window without its longest
  frame, however slow the device (Agent QA 2).
- It should lower one lever a notch at a time in Decision 2's order, the
  resolution reaching `third` last, with two notches to a term where
  there is no split frame, and a whole round at once when very slow
  (Agent QA 2, 3, 4).
- It should hold its levels between 24 and 29 fps, raise at 29 fps or
  better, a 30 fps cap's jitter included, climb back to Max from any
  levels it starts from, passing over a notch that changes nothing, and
  judge each window and each trial once (Agent QA 3, 4, 5).
- It should revert a raise that fails, and pause raising for 2 s, the
  pause doubling to 16 s and reset by a raise that passes (Agent QA 6, 8).
- It should end a pause at once, and reset it, when frames take 0.8 times
  as long as those that prompted the failed raise, or less, and wait it
  out otherwise (Agent QA 7, 8).
- It should keep its levels and any raise on trial through settleAuto(),
  and judge nothing measured before it (Agent QA 9).
- It should settle at the highest rung that holds 29 fps, whatever the
  scene was before, but for a rung reached from above at 24 to 29 fps
  (Agent QA 10, 11, Manual QA 12).

**Agent QA**

Each line runs
`node --input-type=module -e 'import { qualityOfQuery } from "./app/src/scene/quality.js"; import { createAutoState, qualityOfAuto, settleAuto, stepAuto } from "./app/src/scene/auto-quality.js"; const run = (frame, seconds, { ceiling = 2, isSupported = true, levels = qualityOfQuery(isSupported, ""), state = createAutoState(levels) } = {}) => { let changes = 0; for (let t = 0; t < seconds; ) { const s = typeof frame === "function" ? frame(qualityOfAuto(state), t) : frame; if (stepAuto(ceiling, s, isSupported, state)) changes++; t += s; } console.log(Object.values(qualityOfAuto(state)).join(" "), changes); }; const max = { occlusion: "max", reflections: "max", resolution: "max", shadows: "max" }; const low = { occlusion: "off", reflections: "off", resolution: "third", shadows: "off" }; const slowMax = (quality) => (quality.resolution === "max" ? 1 / 16 : 1 / 64); const busyMax = (quality) => (quality.resolution === "max" ? 1 / 16 : 1 / 32); const until = (frame, state) => { let t = 0; while (qualityOfAuto(state).resolution !== "max" && t < 60) { const s = frame(qualityOfAuto(state)); stepAuto(2, s, true, state); t += s; } console.log(t.toFixed(1)); }; const start = () => createAutoState(qualityOfQuery(true, "")); <calls>'`
with the calls given. A call of run() prints the levels of the occlusion,
the reflections, the resolution and the shadows, then the number of
changes; until() prints the seconds until the resolution is `max`.

Agent QA 10 and 11 also declare, before their calls, this model device,
whose frame time grows with the pixels drawn and with each term's level:

```js
const TERM_MS = { eighth: 0.5, half: 2, max: 4, off: 0, quarter: 1 };
const PIXELS = {
  "four-fifths": 0.64, full: 1, half: 0.25,
  max: 4, third: 0.1225, "two-thirds": 4 / 9,
};
// Seconds a frame: 8 ms of pixels at full, plus each term, times the
// scene's weight, and never under a display's 1/60 s.
const device = (scene) => (q) =>
  Math.max(1 / 60, scene * (8 * PIXELS[q.resolution] + TERM_MS[q.occlusion] +
    TERM_MS[q.reflections] + TERM_MS[q.shadows]) / 1000);
const text = (quality) => Object.values(quality).join(" ");
const drive = (state, scene, seconds, seen) => {
  for (let t = 0; t < seconds; ) {
    const quality = qualityOfAuto(state);
    const s = device(scene)(quality);
    stepAuto(2, s, true, state);
    t += s;
    seen?.(quality, s, t);
  }
};
// Auto from its start through the scenes, 30 s on each but the last and
// 96 s on that: the levels held longest in its last 64 s.
const rest = (scenes) => {
  const state = start();
  const shares = new Map();
  for (const scene of scenes.slice(0, -1)) drive(state, scene, 30);
  drive(state, scenes.at(-1), 96, (quality, s, t) => {
    if (t <= 32) return;
    const [sum] = shares.get(text(quality)) ?? [0];
    shares.set(text(quality), [sum + s, quality]);
  });
  const [seconds, quality] = [...shares.values()].sort((a, b) => b[0] - a[0])[0];
  return { away: Math.max(0, 64 - seconds), quality };
};
const say = (scenes) => {
  const { away, quality } = rest(scenes);
  console.log(scenes.join(">"), "|", text(quality), "|",
    Math.round(1 / device(scenes.at(-1))(quality)), "fps |", away.toFixed(1));
};
// Seconds from the end of `before` to the levels `after` rests at.
const back = (before, after) => {
  const goal = text(rest([after]).quality);
  const state = start();
  drive(state, before, 60);
  let seconds = 0;
  drive(state, after, 30, (_, s) => {
    if (text(qualityOfAuto(state)) !== goal && seconds >= 0) seconds += s;
    else if (seconds > 0) seconds = -seconds;
  });
  console.log(text(qualityOfAuto(state)), "|", Math.abs(seconds).toFixed(1));
};
// Every scene after every history, against the ladder Auto lowers through.
const sweep = () => {
  const ladder = [max];
  const state = createAutoState(max);
  for (let n = 0; n < 4000; n++) {
    if (stepAuto(2, 1 / 16, true, state)) ladder.push(qualityOfAuto(state));
  }
  const histories = [[], [8], [0.3], [0.3, 8], [8, 0.3], [2], [1]];
  let wrong = 0, above = 0, runs = 0;
  for (const scene of [0.3, 0.5, 0.7, 1, 1.4, 2, 2.8, 4, 5.5, 8]) {
    const top = ladder.find((q) => device(scene)(q) <= 1 / 29) ?? ladder.at(-1);
    for (const before of histories) {
      const { quality } = rest([...before, scene]);
      const frame = device(scene)(quality);
      runs++;
      if (text(quality) === text(top)) continue;
      if (frame > 1 / 29 && frame <= 1 / 24) above++;
      else wrong++;
    }
  }
  console.log(ladder.length, "rungs", runs, "runs", wrong, "wrong", above);
};
```

1. Do: `run(1 / 64, 0.4); run(1 / 64, 0.5); run(1 / 64, 2); run(1 / 64, 2, { isSupported: false });`
   Expect: `half half full half 0`, `half half full max 1`,
   `max max max max 4`, then `max max max max 1`.
2. Do: `let n = 0; run(() => (n++ < 2 ? 1 / 8 : 1 / 64), 0.5); run(0.5, 1.5);`
   Expect: `half half full max 1`, then
   `quarter quarter four-fifths quarter 1`.
   Do: `let a = 0; run(() => (++a === 17 ? 1 : 1 / 64), 1.5, { levels: max }); let b = 0; run(() => (++b === 49 ? 1 : 1 / 64), 2.2);`
   Expect: `max max max max 0`, then `max half full max 2`: one late
   frame lowers nothing and fails no raise.
3. Do: `run(1 / 8, 0.5, { levels: { ...low, resolution: "half", shadows: "eighth" } }); run(1 / 8, 1.5); run(1 / 8, 2);`
   Expect: `off off half off 1`, `off off half off 3`, then
   `off off third off 4`: `third` waits for the round after the last term
   goes off.
   Do: `run(1 / 16, 4, { levels: max }); run(1 / 16, 60, { levels: max }); run(1 / 16, 2, { isSupported: false }); run(1 / 64, 5, { ceiling: 1 }); run(1 / 16, 0.6, { ceiling: 1, levels: max });`
   Expect: `quarter quarter four-fifths quarter 8`, `off off third off 17`,
   `off off four-fifths off 4`, `max max full max 3`, then
   `max half max max 1`.
4. Do: `run(1 / 27, 60); run(1 / 25, 60); run(1 / 24, 60); run(1 / 23, 0.6); run(1 / 12.5, 0.6); run(1 / 11.5, 0.6);`
   Expect: `half half full half 0` three times,
   `half half four-fifths half 1` twice, then
   `quarter quarter four-fifths quarter 1`.
5. Do: `run(1 / 29.5, 5); let n = 0; run(() => (n++ % 2 ? 1 / 27 : 1 / 33), 5); let e = 0; run(() => (e++ % 6 % 5 ? 1 / 29 : 0.25), 3);`
   Expect: `max max max max 4` three times: a 30 fps cap's jitter raises,
   and a mean of exactly 1/29 s keeps.
   Do: `run(1 / 64, 1.2, { levels: low }); run(1 / 64, 10, { levels: low }); run(1 / 64, 1, { levels: { ...low, resolution: "full" }, isSupported: false }); const s = createAutoState(max); run(1 / 8, 20, { state: s }); run(1 / 64, 12, { state: s });`
   Expect: `off off half eighth 2`, `max max max max 17`,
   `max off full max 2`, `off off third off 5`, then
   `max max max max 17`.
   Do: `let d = 0; run(() => (d++ < 320 ? 1 / 32 : 1 / 16), 10.5, { levels: max }); let f = 0; run(() => (f++ < 64 ? 1 / 64 : 1 / 27), 2, { levels: { ...max, shadows: "half" } });`
   Expect: `max max full max 1`, then `max max max max 1`.
6. Do: `run(slowMax, 35); run(slowMax, 52); run((quality, t) => (t < 6 ? slowMax(quality) : t >= 10 && quality.reflections === "max" ? 1 / 16 : 1 / 64), 13);`
   Expect: `max max full max 13`, `max max full max 15`, then
   `max half full max 12`.
7. Do: `const s = start(); run(busyMax, 40, { state: s }); until(() => 1 / 64, s); const u = start(); run(slowMax, 40, { state: u }); until(() => 1 / 64, u);`
   Expect: `max max full max 13`, `0.3`, `max max full max 13`, then
   `10.5`: a fall in frame time ends the pause at once, and a display-capped
   device waits it out.
   Do: `const s = start(); const p = 5 / 256; run((quality) => (quality.resolution === "max" ? 1 / 16 : p), 40, { state: s }); until(() => 1 / 64, s);`
   Expect: `max max full max 13`, then `0.3`: a fall to exactly 0.8 times
   counts.
8. Do: `const s = start(); run(busyMax, 40, { state: s }); run(slowMax, 8, { state: s });`
   Expect: `max max full max 13`, then `max max full max 6`: the next pause
   is 2 s again.
   Do: `const s = start(); run(busyMax, 3, { state: s }); run(1 / 27, 3, { state: s }); settleAuto(s); run(slowMax, 1.2, { state: s }); run(slowMax, 2.8, { state: s });`
   Expect: `max max full max 5`, `max max full max 0`,
   `max max full max 2`, then `max max full max 0`: a fall after the pause
   has run out resets nothing.
   Do: `const s = start(); run(slowMax, 3, { state: s }); run(1 / 64, 3, { state: s }); settleAuto(s); run(1 / 16, 0.6, { state: s }); settleAuto(s); run(slowMax, 1.2, { state: s }); run(slowMax, 2.8, { state: s });`
   Expect: `max max full max 5`, `max max max max 1`,
   `max max full max 1`, then `max max full max 2` twice: a passed raise
   resets the pause.
9. Do: `const s = start(); run(1 / 16, 0.4375, { state: s }); settleAuto(s); run(1 / 64, 0.45, { state: s }); run(1 / 64, 0.05, { state: s });`
   Expect: `half half full half 0` twice, then `half half full max 1`.
   Do: `const u = start(); run(1 / 64, 0.5, { state: u }); settleAuto(u); run(1 / 8, 0.5, { state: u });`
   Expect: `half half full max 1`, then `half half full half 1`: the trial
   is still judged, and reverted.
10. Do: `say([1]); say([4, 1]); say([1, 4, 1]); back(4, 1);`
    Expect: `1 | max max full max | 50 fps | 2.1`,
    `4>1 | max max full max | 50 fps | 2.1`,
    `1>4>1 | max max full max | 50 fps | 2.1`, then
    `max max full max | 2.4`: the same scene settles at the same levels,
    and a heavy scene turned light is back in seconds.
11. Do: `sweep();`
    Expect: `18 rungs 70 runs 0 wrong 23`: no run rests anywhere but the
    highest rung holding 29 fps, save 23 at 24 to 29 fps, come from above.

### Step 2: Auto drives the frame

- `app/src/main.js`:
  - `quality` and `framePasses`, constants today, become variables,
    replaced at each change of mode or level. drawFrame() goes on writing
    the term modes.
  - Steps Auto each frame while the mode is `auto`, `isLoading` is false
    and isCakePage() holds; on a change, takes qualityOfAuto()'s levels
    and works the passes out again.
  - In goToPage(), calls settleAuto() on arrival at a cake page from one
    without (Decision 3).
  - Takes the render scale from renderScaleOf(), each frame and in
    resize(), and drops the stored scale, holdPinnedScale() and the zoom
    rescaling (Decision 4).
  - compileShader() compiles the second variant where
    `isSplitSupported(renderer)` is true, not where
    `framePasses.length > 1` (Decision 5).
  - Rewrites the comments this makes stale: the `@fileoverview`'s list of
    query-string values, `MAX_PIXEL_RATIO`'s on the adaptive render
    scale, compileShader()'s, and those on the quality, the passes and
    the render scale.
- `app/src/scene/quality.js`: `qualityOfQuery()` takes whether the split
  frame is supported, gives the mode and Auto's start, and the
  resolution's `auto` level goes, and `four-fifths` and `two-thirds` come
  (Decision 1), its comments with it.
- `app/src/scene/render-scale.js`: loses what Decision 4 lists; gains the
  two scales as named constants; its `@fileoverview` and renderScaleOf()'s
  comment lose the controller and `auto`.

- It should start high but not at the maximum with no query string, adapt
  on its own on a cake page only, and hold what a query string sets
  (Manual QA 1, 2, 15).
- It should draw `4/5` and `2/3` at 0.8 and 2/3 of Full's scale
  (Manual QA 9).
- It should compile both program variants under the loading screen, and
  log both times (Manual QA 17).

**Agent QA**

- Do: `node --input-type=module -e 'import { qualityOfQuery } from "./app/src/scene/quality.js"; for (const [isSupported, search] of [[true, ""], [false, ""], [true, "?shadows=off"], [false, "?split=on&resolution=auto&shadows=x"], [true, "?resolution=half"]]) console.log(JSON.stringify(qualityOfQuery(isSupported, search)));'`
  Expect, a line each:
  `{"forceSplit":false,"mode":"auto","occlusion":"half","reflections":"half","resolution":"full","shadows":"half"}`,
  `{"forceSplit":false,"mode":"auto","occlusion":"max","reflections":"max","resolution":"full","shadows":"max"}`,
  `{"forceSplit":false,"mode":"manual","occlusion":"max","reflections":"max","resolution":"full","shadows":"off"}`,
  `{"forceSplit":true,"mode":"auto","occlusion":"max","reflections":"max","resolution":"full","shadows":"max"}`
  and
  `{"forceSplit":false,"mode":"manual","occlusion":"max","reflections":"max","resolution":"half","shadows":"max"}`
- Do: `node --input-type=module -e 'import { qualityOfQuery, RESOLUTION_LEVELS } from "./app/src/scene/quality.js"; import { renderScaleOf } from "./app/src/scene/render-scale.js"; for (const ceiling of [2, 1]) console.log(RESOLUTION_LEVELS.map((level) => +renderScaleOf(ceiling, level).toFixed(3)).join(" ")); for (const level of ["four-fifths", "two-thirds"]) { const { mode, resolution } = qualityOfQuery(true, "?resolution=" + level); console.log(mode, resolution); }'`
  Expect: `2 1 0.8 0.667 0.5 0.35`, `1 1 0.8 0.667 0.5 0.35`,
  `manual four-fifths`, then `manual two-thirds`.
- Do: `grep -c "stepRenderScale\|createRenderScaleState\|START_RENDER_SCALE" app/src/main.js app/src/scene/render-scale.js`
  Expect: `0` for each file.
- Do: `node --check app/src/main.js && node --check app/src/scene/render-scale.js`
  Expect: no output.

### Step 3: The shared dialog code [P]

- `app/src/ui/modal.js`, new, as Decision 9 says: connectModal() and
  connectPopup() over what they share.
- `app/src/ui/help-dialog.js`: uses connectModal(), and keeps only what is
  Help's own: the Menu button, the radios and their handlers.

- It should leave Help opening, closing and pausing as before (Manual
  QA 6, 13).
- It should open the popup moving no focus, cancel every press on it but
  one on its scrollbar, focus no radio at a click on its label, drop focus
  that Tab had brought in, and on close move focus to the Menu button only
  from inside (Agent QA, Manual QA 3, 4, 5, 7).

**Agent QA**

- Do: `grep -c "\.showModal(" app/src/ui/modal.js app/src/ui/help-dialog.js`
  Expect: `1` or more for `modal.js`, and `0` for `help-dialog.js`.
- Do: `node --input-type=module -e 'const make = () => { const on = {}; return { on, dataset: {}, hidden: true, addEventListener: (type, f) => (on[type] = f), setAttribute() {}, removeAttribute() {}, getAnimations: () => [] }; }; const body = { clientWidth: 100 }; const button = make(); const outside = {}; const inside = { blur: () => (document.activeElement = outside) }; const menu = { ...make(), focus: () => (document.activeElement = menu) }; const element = { ...make(), contains: (node) => node === inside, querySelector: (s) => (s === ".modal-body" ? body : button) }; globalThis.window = make(); globalThis.document = { activeElement: outside }; const { connectPopup } = await import("./app/src/ui/modal.js"); const popup = connectPopup({ element, isTouch: () => false, menuButton: menu, onClose() {}, onOpen() {}, tooltip: { attach() {} } }); const press = (target, offsetX) => { let cancelled = 0; element.on.mousedown({ target, offsetX, preventDefault: () => cancelled++ }); return cancelled; }; const at = () => (document.activeElement === menu ? "menu" : document.activeElement === inside ? "inside" : "outside"); popup.open(); console.log(at(), element.hidden); document.activeElement = inside; console.log(press(button, 1), at(), press(body, 99), press(body, 101)); let clicks = 0; const radio = { click: () => clicks++ }; const label = { control: radio }; radio.closest = () => label; const click = (target) => { let cancelled = 0; element.on.click?.({ target, preventDefault: () => cancelled++ }); return cancelled; }; console.log(click({ closest: () => label }), click(radio), click({ closest: () => null }), clicks); for (const from of [inside, outside]) { popup.open(); document.activeElement = from; popup.close(); console.log(at()); await new Promise(setImmediate); console.log(at(), element.hidden); }'`
  Expect: `outside false`, `1 outside 1 0`, `1 0 0 1`, `menu`,
  `menu true`, `outside`, then `outside true`.
- Do: `node --check app/src/ui/modal.js && node --check app/src/ui/help-dialog.js`
  Expect: no output.

### Step 4: The Performance popup

- `app/index.html`: a Performance button, a `.bouncy.text-button`, after
  Help's last setting, and a `<div class="performance-dialog"
  role="dialog">`, `hidden`, with its heading, its dismiss button and
  Decision 10's rows.
- `app/styles/main.css`: the popup shares Help's rules, and differs in its
  lack of a backdrop, its `--popup-layer` and its place and size
  (Decision 6), all from custom properties. The Previous Track button's
  top becomes one, `--previous-track-top`, that both read. The caption's
  height is allowed for as `--performance-caption-height`: its padding, its
  title's line and `--performance-caption-lines` lines of 1.5rem, 4 in a
  narrow view and 2 in a wide one. Those are the most that any beat in
  `src/tour/scripts.js` took when its text was laid out in the vendored
  font through CoreText: 4 from 320px wide (5 at 300px), 2 from 700px, or
  from 520px on a short view with its smaller text. Help's Performance
  button takes `--performance-button-gap` above it. A disabled option is
  drawn at `--disabled-opacity`, as its radio is invisible and would
  otherwise look no different.
- `app/src/ui/performance-dialog.js`, new: connects the popup through
  `modal.js`, calls a handler when a radio changes, and gives a `sync`
  that checks and disables the radios, and a `hasFocus`.
- `app/src/ui/help-dialog.js`: connects the Performance button, which
  calls a handler.
- `app/src/ui/keys.js` and `app/src/main.js`: Decisions 7 and 8, `q`
  included.

- It should open from Help's button, set well apart from the settings,
  with Help closed, the cake in view and nothing dimmed or paused
  (Manual QA 6, 13).
- It should open and close by `q`, which no visitor is told of
  (Agent QA, Manual QA 1, 6).
- It should never show both, should close by `x`, its button, `q` or
  Help, and stay open at a click outside (Manual QA 3, 6, 7).
- It should leave every control and key of the page working while open,
  the arrows apart while focus is inside it (Agent QA, Manual QA 3, 5).
- It should be worked by keyboard alone, each group stepping with the
  arrow keys and the cake's sliders staying still (Manual QA 5).
- It should stand at the upper left, as wide as its rows and as high as
  its content, above the controls, clear of the caption, scroll by wheel,
  scrollbar and touch, and fit a phone held either way with no sideways
  scroll (Manual QA 4, 8, 14, 18).

**Agent QA**

- Do: `grep -c 'class="performance-dialog"' app/index.html; grep -c '<dialog class="performance-dialog"' app/index.html`
  Expect: `1`, then `0`.
- Do: `grep -c 'name="shadows"\|name="occlusion"\|name="reflections"' app/index.html`
  Expect: `15`: five levels for each of three terms.
- Do: `grep -c 'name="resolution"\|name="quality-mode"' app/index.html`
  Expect: `8`: six resolutions and two modes.
- Do: `node --check app/src/ui/performance-dialog.js && node --check app/src/ui/keys.js`
  Expect: no output.
- Do: `node --input-type=module -e 'import { shortcutOf } from "./app/src/ui/keys.js"; for (const [key, ctrlKey] of [["q", false], ["Q", false], ["q", true]]) console.log(shortcutOf({ altKey: false, ctrlKey, key, metaKey: false, shiftKey: false }));'`
  Expect: `performance`, `performance`, then `null`.
- Do: `node --input-type=module -e 'const on = []; globalThis.window = { addEventListener: (_, f) => on.push(f) }; const { connectKeys } = await import("./app/src/ui/keys.js"); let isHelp = false, isInside = false, toggles = 0; const noop = () => {}; connectKeys({ isModalOpen: () => isHelp, isPopupFocused: () => isInside, onDismiss: noop, onDown: noop, onHelp: noop, onLeft: noop, onPerformanceToggle: () => toggles++, onPlayPause: noop, onPreviousPage: noop, onRight: noop, onSchemeCycle: noop, onSpace: noop, onUp: noop }); const taken = (key, shiftKey = false) => { let n = 0; on[0]({ altKey: false, ctrlKey: false, key, metaKey: false, preventDefault: () => n++, repeat: false, shiftKey, stopPropagation: noop }); return n; }; const all = () => [taken("ArrowUp"), taken("ArrowDown"), taken("ArrowLeft"), taken("ArrowRight"), taken("ArrowLeft", true), taken("p"), taken(" ")].join(""); console.log(all()); isInside = true; console.log(all()); isInside = false; isHelp = true; console.log(all()); for (const repeat of [false, true]) on[0]({ altKey: false, ctrlKey: false, key: "q", metaKey: false, preventDefault: noop, repeat, shiftKey: false, stopPropagation: noop }); console.log(toggles);'`
  Expect: `1111111`, `0000111`, `0000001`, then `1`: a `1` in the first
  three is a key the app takes, and a held `q` acts once.
- Do: `grep -ci '>q</kbd>\|press q\b' app/index.html README.md`
  Expect: `0` for each file.
- Do: `grep -c "50dvh\|performance-max-block-size\|performance-backdrop" app/styles/main.css`
  Expect: `0`

### Step 5: The popup shows and sets the quality

- `app/src/main.js`: a radio's change sets the mode or, in Manual, a
  lever; a switch to Auto makes a fresh state from the current levels;
  any change of level, Auto's included, syncs the popup; the frame-rate
  line is counted and written as Decision 10 says.

- It should show Auto's levels, disabled, and change them as Auto does
  (Manual QA 2, 11, 18).
- It should set each lever at once in Manual, the picture and the
  canvas's drawn size both following (Manual QA 9, 10).
- It should show the frame rate in both modes, as `FPS: ` and a whole
  number (Manual QA 1, 19).

**Agent QA**

- Do: `node --check app/src/main.js`
  Expect: no output.

### Step 6: The record, and the build

- `app/src/main.js`: its `@fileoverview` names the Performance popup,
  Auto and Manual.
- `npm run build`, and `docs/` with it.

- It should build, and serve the built site with the same behaviour
  (Manual QA 16).

**Agent QA**

- Do: CLAUDE.md [Agent checks](../../CLAUDE.md#agent-checks) 1 to 6.
  Expect: as CLAUDE.md says, Rollup's only warning being the known
  circular dependency.

## Done when

Every Agent QA block passes, CLAUDE.md's agent checks pass, and on the
phone the Performance popup shows Auto stepping the levers down until
the frame rate holds, with the cake's outline sharper than today's floor.
The figures of Manual QA 17 to 19 are in the Audit.

## Manual QA

Preconditions: from the repo root, run `npx serve app -p 2222`. On the M4
MacBook, open `http://localhost:2222/` in the Ecosia Browser with the dev
tools console open, the window about 960 by 850, and hard-reload. Turn
off any extension that rewrites page colours, such as Dark Reader. Steps
17 to 19 need the phone, on the same network, its console reached through
`chrome://inspect`.

Since the last walk, steps 3, 4 and 12 are new, and steps 1, 2, 5 to 9, 11,
13 to 16, 18 and 19 are changed. Steps 10 and 17 are as they were.

1. **Do:** On the welcome page, press Q. Wait five seconds, then press Q
   twice more.
   - **Expect:** The Performance popup fades and grows in at the upper
     left, 16px from the edge, just below where the Previous Track button
     sits, and nothing is dimmed. Mode shows Auto; Shadows, Occlusion and
     Reflections Half, and Resolution Full out of Max, Full, 4/5, 2/3,
     Half and Third, all four rows faint, as disabled, and they stay so. A
     line at the foot reads "FPS: 60", or the screen's refresh rate. Q
     closes it with a fade, and Q opens it again. No console noise.
2. **Do:** Change the address to `http://localhost:2222/#3`, hard-reload,
   and press Q as the loading spinner fades.
   - **Expect:** From Half, Half, Half and Full, Shadows, then Occlusion,
     then Reflections, then Resolution go to Max, about half a second
     apart, all within about two seconds of the cake appearing. Resolution
     stays at Max as long as the line reads 29 or more. If the M4 cannot
     hold that, it returns to Full, and tries Max again for half a second
     after 2 s, 4 s, 8 s, then every 16 s.
3. **Do:** Load `http://localhost:2222/#pancake` and, once its captions
   are changing by themselves, press Q. With the popup open: drag the
   cake, scroll over it, Shift + drag, double-click it, click the canvas
   beside the popup, move both sliders with the mouse, click Play/Pause,
   then use the arrows, P, Space, T and Shift + Left.
   - **Expect:** Everything works as with the popup closed. No click
     outside closes it, the captions run on, and no focus ring appears in
     the popup.
4. **Do:** In the dev tools' device mode, set a responsive view 1440 wide
   and 600 high, or shrink the window. Choose Manual. Scroll with the
   pointer over the popup's rows, drag its scrollbar (to have one always,
   set macOS's "Show scroll bars" to "Always"), then click a radio and
   press the arrows.
   - **Expect:** The rows scroll by wheel and by scrollbar, and the cake
     never zooms. The click chooses the radio, and the arrows move the
     cake's sliders, not the popup's groups.
5. **Do:** Load `#3`, open the popup with Q, and press Tab until a ring
   shows on its dismiss button (the page's buttons and sliders come
   first). Tab into Mode and press Right to choose Manual. Then Tab into
   each group, use the arrows, Space twice and T. Then click a radio with
   the mouse, and press the arrows. Tab back to the dismiss button and
   press Enter, then Enter again.
   - **Expect:** While a ring is inside the popup, the arrows step its
     focused group and the cake's sliders do not move; Space and T work as
     ever. After the click the ring is gone and the arrows move the
     sliders. The first Enter closes the popup, leaving focus on the Menu
     button, so the second opens Help.
6. **Do:** Close Help, press Q to open the popup, then H, scroll to the
   foot of Help, and click Performance. Press H again, then Q. Close with
   Q, open the popup, and click the Menu button.
   - **Expect:** H ends the popup at once and opens Help; its button and Q
     end Help at once and open the popup; never both. The Menu button
     stays bright and works while the popup is open. The Performance button
     stands clearly further below "Rendering engine" than the settings
     stand from one another. While Help is open, the arrows work its
     radios and not the sliders.
7. **Do:** Reload the page. Press Q to open the popup, then press X. Open
   it and click its dismiss button. Open it and press Escape twice. Then
   press Enter.
   - **Expect:** X and the button each close it. Escape leaves it open,
     and hides then shows the sliders and buttons. Enter does not open
     Help, as focus never went to the Menu button.
8. **Do:** Load `http://localhost:2222/#pancake`, open the popup, and let
   the captions run. In the dev tools' device mode, set a responsive view
   1440 wide, and in turn 1000, 800 and 400 high.
   - **Expect:** The popup is as wide as its longest row of buttons, no
     wider. At 1000 high all of it shows with no scrollbar. At 800 it ends
     above the captions, covering none, and its rows scroll under a
     heading and dismiss button that stay put. At 400 it has risen over
     the Menu and Previous Track buttons, which it covers, and it still
     shows its heading and about two rows.
9. **Do:** Back at the usual window, on `#3`, open the popup, choose
   Manual, then Shadows: Off, then Shadows: Quarter. Choose each
   Resolution in turn, from Max to Third, and after each run
   `(c => c.width / c.clientWidth)(document.querySelector("canvas.scene"))`
   in the console.
   - **Expect:** The four rows enable, keeping their levels. The cake's
     shadows vanish at once, then return, a little soft. The figures are
     about 2, 1, 0.8, 0.67, 0.5 and 0.35, the cake softer at each step.
   - **Why:** Full looked fine and Half bad: judge whether 4/5 and 2/3
     are a good middle ground.
10. **Do:** Press X. Press Up until no more layers arrive, then Right
    once, then Up once more. Press Space to stop the turntable. Drag,
    scroll and Shift + drag until the cut sponge fills the right half of
    the window. Press Q, and choose Occlusion: Max, Half, Quarter, Eighth,
    then Off.
    - **Expect:** Fine pinholes at Max. Below it, fewer and larger soft
      spots, with no hard squares and the cut's edges still sharp. At Off
      the holes are a little lighter inside.
    - **Why:** Auto shows these levels to visitors: judge whether they
      look good enough.
11. **Do:** Press Space again. Choose Shadows: Off and Reflections: Off,
    then Auto.
    - **Expect:** The rows disable, and climb a notch about every half
      second, back to Max, or to where the line would read under 29.
12. **Do:** Reload `#3`, open the popup and let Auto settle. Press Up
    until every layer and topping is on, and scroll until the cake fills
    the window. Watch ten seconds and note the levels and the frame rate.
    Scroll back out to the starting size and watch again. Zoom in and out
    once more.
    - **Expect:** Auto lowers only while the line reads under 24, an
      occasional 25 included. Zoomed out, it climbs back within a few
      seconds, not a minute, to the levels it had at that size, a level
      apart only if it then reads between 24 and 29. An occasional half
      second at a lower rate, a trial, comes every 16 s at most.
13. **Do:** Load `http://localhost:2222/#pancake`, and once its captions
    are changing by themselves, press H, and change Theme, Turntable and
    "Sliders and buttons" by click, then by T, Space and Escape. Then
    click Performance.
    - **Expect:** The captions and the cake stop behind Help, which still
      dims the page, and move again with the popup. Each setting works as
      before.
14. **Do:** In the dev tools' device mode, pick a phone 360 CSS pixels
    wide and about 740 high, in portrait, then landscape, and open the
    popup by tapping. With it open, press T through all three schemes.
    - **Expect:** In portrait it sits below the Previous Track button's
      place and all of it shows. In landscape it starts near the top,
      over the Menu button, shows its heading and about two rows, and
      scrolls inside. Either way it ends above the caption's place; every
      row fits with no sideways scroll, "Off" whole in each term's row and
      all six of Max, Full, 4/5, 2/3, Half and Third whole in Resolution's;
      no row passes under the dismiss button; no keyboard hint shows; it
      reads well in light and dark.
15. **Do:** Load `http://localhost:2222/?shadows=off#3`, and press Q.
    Then load `http://localhost:2222/?resolution=two-thirds#3`.
    - **Expect:** Mode shows Manual, Shadows Off, the other terms Max
      and Resolution Full, and the cake casts no shadow. Then Resolution
      2/3, and every term Max.
16. **Do:** Run `npx serve docs -p 2223`, load
    `http://localhost:2223/#3`, and repeat steps 1 to 3 and 5 there.
    - **Expect:** As on port 2222.

### On the phone

17. **Do:** In a new private tab, so no cached compile flatters the
    figure, load `#pepionkh-honey-cake` from the network address that
    `npx serve` printed for port 2222, and read its console.
    - **Expect:** One log line giving both times, "compiled and linked
      in … ms, and the variant for targets in … ms", the uniform count
      under 224, and no error. Both times go into this plan's Audit; if
      the wait is too long, the second compile is to be ruled on again.
18. **Do:** Open the popup from Help, and watch for 30 seconds. Note the
    levels Auto settles at and the frame rate shown. With it open, drag
    and pinch the cake, move the sliders, tap beside the popup, swipe its
    rows and tap its dismiss button.
    - **Expect:** Auto lowers levels as it needs to, some perhaps before
      the popup opened, and several at once while frames are very slow,
      or raises them if the phone has room. The phone answers touches
      throughout. The rows settle, but for a brief try of the next level
      now and then, with the line at 23 or more, unless every lever is at
      its lowest, and Resolution at Half or better unless the three terms
      are Off. The cake and sliders answer with the popup open, a tap
      beside it closes nothing, a swipe scrolls its rows, and the button
      closes it.
19. **Do:** Bring the whole cake up with the slider on the right, and turn
    Turntable off in Help. Open the popup, choose Manual and Resolution:
    Full, and note the frame rate with the three terms all at Max, all at
    Quarter and all at Off, then with each term alone at Off and the other
    two at Max. Then, all three at Max, note it at Resolution: 4/5, 2/3,
    Half and Third.
    - **Expect:** Each Off and each lower level is no slower than all
      Max. The figures go into this plan's Audit; if they all read the
      screen's refresh rate, repeat at Resolution: Max.
    - **Why:** They say what each term costs and what the passes win,
      which Plan 32 never measured. Third is today's floor, a render
      scale of 0.35 with every term at full cost, to set beside step 18.

### Looks wrong, but isn't

- Auto spends frame rate on levels: a laptop that draws 60 fps at Full may
  read 30 to 45 at Max.
- On a screen of one device pixel per CSS pixel, Max and Full are the
  same resolution, and Auto stays at Full.
- In Auto, a level may rise and fall back within half a second: a raise
  that failed, tried again after 2 s, then 4, 8, and every 16 s, or
  sooner once frames get much quicker.
- The same heavy view may rest at different levels, as Auto came to it
  from above or below, while either runs between 24 and 29 fps.
- On a phone that is slow but not very slow, the first thing Auto lowers
  from its start is the resolution, Full to 4/5.
- On the welcome page and the other pages with no cake, the levels do not
  change, and one stutter anywhere changes nothing.
- Under a browser's 30 fps battery cap, Auto raises for as long as 30
  holds, and the line reads 30.
- A pinch on the trackpad over the popup zooms the page, as over any
  button, and not the cake.
- "Rendering engine" in Help still changes nothing.

## Audit

- **2026-12-24T09:38:25Z** — **drafted**: the Performance dialog and Auto, from the Lead Developer’s rulings of 24 December 2026: a button at the foot of Help, Auto and Manual, no scrim and no pause, no shortcut but `x`, the render scale kept as a lever with slight pixellation acceptable and the worst kept as the last resort, and Auto lowering each lever a notch in turn. Proposed by the agent, not discussed: the resolution’s four named levels; the order of the round; the 1/27 s margin; the whole-round drop when very slow; the frame-rate line; the dialog’s place at the foot of the viewport; one dialog at a time; the shared `modal.js`; no saving; the second variant compiled on every load.
- **2026-12-24T14:00:26Z** — **ruled**: by the Lead Developer. Decision 5 stands, the second variant compiled on every load, its wording corrected as Plan 32 never timed it on a phone; the phone’s two compile times are the first phone step, and if too slow the Lead Developer rules then. Decision 3’s thresholds stand as first values, to tune on the phone after the build. Below `max`, the sponge’s pinholes becoming fewer, larger soft spots is accepted for this plan, the upsampling filter left alone, with a Manual QA step to judge it by eye. Plan 32’s missing timings may join the phone step if the walk stays short.
- **2026-12-24T14:00:26Z** — **ruled**: by the orchestrator, by default, the Lead Developer away: on entering Auto, the levels it starts from count as lowerings already made, undone one at a time in the reverse of Decision 2’s order, so Auto can always climb back to Max (Decision 3, Step 1, Agent QA 4).
- **2026-12-24T14:00:26Z** — **reviewed**: round 1, no Major findings. Fixed against Plan 32’s built code: `drawFrame()` writes the term modes, `isSplitSupported()` is a function, `quality` and `framePasses` become variables, the second compile moves off `framePasses.length`, `IS_RENDER_SCALE_ADAPTIVE` is long gone, `START_RENDER_SCALE` and stepLowestRatio()’s return would be dead, and the module imports the two pure modules rather than nothing. Settled: the frame-rate line counts its own frames; modal.js ends one dialog at once before opening the other; only a known lever and value starts Manual; the JSON sample is a reachable state; `third` never comes in the round that turns the last term off; lowerings are a notch each. Added: a disabled look, `help-dialog.js` in Step 4, criteria for the failed raise and the two compiles, one dropped for the old controller, Agent QA lines that catch twelve mutants of a throwaway Auto and three of `qualityOfQuery()`. Manual QA recast at 15: the tour check moved from `#3`, a guess page with no autoplay, to `#pancake`; Space, the climb to Max and the settled frame rate (27, not 30) corrected; the sponge step and two phone steps added, three others merged away. No browser run.
- **2026-12-24T14:09:19Z** — **implemented**: Steps 1 to 6, by one agent. New `app/src/scene/auto-quality.js`, `app/src/ui/modal.js` and `app/src/ui/performance-dialog.js`; changed `main.js`, `quality.js`, `render-scale.js`, `help-dialog.js`, `keys.js`, `index.html`, `main.css`, and `docs/` by the build. Every Agent QA block passes as written, the Step 1 to 4 checks having failed first for the expected reasons; no criterion or Agent QA line changed. Beyond the plan’s lines: Auto works out the lowerings behind its starting levels at its first step, as only stepAuto() is told whether there is a split frame; the Help classes and keyframes the two dialogs share are renamed `modal-*`; the Performance heading sits outside the scrolling body, so no row passes under the dismiss button; its options have narrower padding, to fit a narrow phone (estimated, not measured); its frame-rate line is blanked on each open. Manual QA 1, 2, 4, 6, 10 and 14 reworded to match the build, still 15 steps. ADR 004’s first consequence, that the second variant compiles when the quality at load is split, is now stale and left unedited.
- **2026-12-24T14:09:51Z** — **verified**: agent checks pass: every module parses; no line over 80 columns but the favicon’s `data:` URL; files served 200 from `app/` on 2222 and `docs/` on 2223; vendored Three.js and font checksums match; two builds give the same `docs/main.js` and `docs/shaders.js`, with only the known circular-dependency warning. No GLSL changed, so none compiled. A throwaway Node run of `main.js`, with Three.js and the DOM stubbed, drove Auto, both dialogs and the keys with no error. The browser was not run, so layout, focus, the animations and the picture are unchecked.
- **2026-12-24T14:18:07Z** — **quality-checked**: Fixed: no fault in behaviour found. Corrected ADR 004’s stale consequence on when the second variant compiles; auto-quality.js comments claiming one long frame cannot spike the average and that the first step allocates nothing; main.css comments placing both dialogs’ grow origin near the Menu button; two thrown messages naming too few elements. Agent QA lines 2 to 5 of Step 1 each gained calls, catching eight mutants that survived them (third taken in the round that turns the last term off, no 0.25 s clamp, average not restarted, no smoothing, hold not reset, a failed lowering’s history dropped, a raise judged twice, five notches with no split frame); no criterion changed. Manual QA 2 reworded: one late frame can fail a raise. Deferred, all following Decision 3’s “as today” and first values, to tune on the phone: a single frame of about 0.11 s lowers one lever and of 0.18 s or more all four; a first frame after a raise of 22 ms or more, one missed refresh at 60 Hz, fails it and pauses raising for 30 s; Auto also climbs on pages with no cake. Deferred, older than this plan: .modal-body > :last-child never wins over the :not() rule, so a panel keeps a 0.75rem gap at its foot. Verified fine: the per-frame path (only a level change and the half-second rate text allocate); render targets and resize; dialog swapping, a close interrupted by an open and focus calls, by stubbed Node run; keys; CSS rules and the unchanged Help look, by reading; dialog row widths at weight 500 from CoreText advances, the widest (terms) 227 px of 246 at a 300 px viewport, 227 of 306 at 360, 302 of 368 at 440; every Agent QA line and agent check 1 to 6 after the last code edit. No browser run, so layout, focus, animations and the picture are unchecked.
- **2026-12-24T16:22:10Z** — **ruled**: by the Lead Developer, after seeing the built plan. Auto runs only on pages with a cake, and settles afresh on arrival at one. With no lever named it starts high but not at the maximum (Resolution Full, the terms at Half, or Max with no split frame), climbs to Max in about 2 s, falls fast, and ignores one late frame; a settle and a window replace the average and the 3 s hold, and a failed raise pauses raising for 2 s doubling to 16 s, not 30 s. A switch to Auto starting from Manual’s levels, counted as lowerings, is approved. The dialog is pinned at the upper left, below the Previous Track button’s slot, as wide as its rows and as high as its content up to the caption’s place. The frame-rate line reads “FPS: N”; the Performance button gets a larger gap above it; a secret `q` toggles the dialog, superseding the drafted “no shortcut but `x`”.
- **2026-12-24T16:22:10Z** — **implemented**: the rulings above. Changed `auto-quality.js` (settle, window, backoff, settleAuto(); the average, hold, clamp and default start gone), `quality.js` (qualityOfQuery() takes `isSplitSupported`), `main.js`, `performance-dialog.js`, `keys.js`, `main.css`, and `docs/` by the build; no GLSL, HTML or ADR. Context, Decisions 1, 3, 5, 6, 7, 8, 10 and 11, Steps 1 to 6, Done when and Manual QA (15 steps to 16) rewritten. Step 1’s Agent QA is new and failed against the old module first; Steps 2, 4 gained or changed lines. Its lines fail 21 mutants of the module and of qualityOfQuery(), one of them only after a line was added. A modelled device giving 40 fps at Resolution Max, over five minutes: 44 level changes, 21 tries of Max, 11.2 s spent there. Beyond the rulings: the caption allowance is two line counts, 4 narrow and 2 wide, picked by a media query, measured through CoreText (5 lines at 300px wide, so there it may overlap by one). On a phone in landscape the dialog’s top reaches the gutter and its height may fall a little short of the 15.5rem minimum.
- **2026-12-24T16:22:10Z** — **verified**: agent checks pass: 62 files parse; no line over 80 columns but the favicon’s `data:` URL; files served 200 from `app/` on 2222 and `docs/` on 2223; vendored Three.js and font checksums match; two builds give the same `docs/main.js` and `docs/shaders.js`, with only the known circular-dependency warning. Every Agent QA line passes. No GLSL changed, so none compiled. A throwaway Node run of `main.js`, with Three.js and the DOM stubbed, showed the levels holding on the welcome page, reaching all Max within 2.2 s of `#3`, and `q`, `h` and `x` swapping and closing the dialogs. The browser was not run, so the dialog’s place and size, the scrollbar gutter, the gap, focus, the animations and the picture are unchecked.
- **2026-12-24T16:26:03Z** — **quality-checked**: Fixed: none; the second check, of the rulings’ changes, found no fault to correct, and no code, `docs/` or QA line changed. Deferred: below about 440px wide or 500px high the left margin is the app’s scaled `--dialog-gutter`, 13.6px or 12px, not 16px; on a view too short for the gutter, the caption’s allowance and `--performance-min-block-size` together (about 350 to 390px) the dialog is shorter than two rows, and under about 260px, as on a desktop zoomed far in, none of its rows may show, as keeping clear of the caption wins (a minimum would reach into the caption’s place: the Lead Developer’s to rule); a scrollbar that takes space adds its width at the right whether or not the rows scroll, as Decision 6 says; `main.js`’s settle on arrival has no Manual QA step that could show it missing. Verified fine: the order of pause, settle, window and trial in `auto-quality.js`, eight further mutants all failing Step 1’s Agent QA; `main.js`’s gate and settle, and `q`, by reading; from the CSS, the `[open]` flex column stretches the body to the dialog’s width with its scrollbar gutter inside the `max-content` width, the dialog’s rules and the `.performance-button` margin win over the shared ones, and `100dvh` and `env()` held in `:root` properties resolve where used, their other lengths being `rem`; no line over 80 characters but the favicon’s `data:` URL (`keys.js`’s curly quotes count only as bytes); every Agent QA line and agent check 1 to 6. No browser run, so the dialog’s place, size and scrolling are unchecked.
- **2026-12-24T18:45:32Z** — **ruled**: by the Lead Developer, after starting Manual QA. Auto had held Max at a little over 30 fps, then kept low levels at 60 fps for about a minute, and identical scenes ended at different levels. Full looks fine and Half bad, so the resolution gains `four-fifths` and `two-thirds` between them. Auto holds the highest levels that keep about 30 fps whatever came before: keep 1/29 s replaces fast 1/55 s, slow moves to 1/24 s and very slow to 2/24 s, and a pause on raising ends early once frames take 0.8 times as long. An occasional 25 fps is fine. Performance becomes a popup that is not modal: it moves no focus, blocks nothing, and every control and key works while it is open.
- **2026-12-24T18:45:32Z** — **implemented**: the rulings above. Changed `auto-quality.js`, `quality.js`, `render-scale.js`, `modal.js` (connectModal() and connectPopup() over a shared core), `performance-dialog.js`, `keys.js`, `main.js`, `index.html`, `main.css`, and `docs/` by the build; no GLSL or ADR. Description, Context, Decisions 1 to 3 and 6 to 10, Steps 1 to 6, Done when and Manual QA (16 steps to 19) rewritten. Beyond the rulings: with no lowering left and the resolution above `full`, the next lowering now takes the resolution first, without which Auto had two ladders and the intended property failed; the check in the seeding that held `third` back is removed, as with six levels it never fires (1500 starting levels give the same history without it). Step 1’s Agent QA is new and failed against the old module first; the popup’s and keys’ lines were written after the code. Its lines fail 24 mutants of the module, the levels and the scales, and the popup and keys lines fail 8 more. Model numbers: a light scene rests at full resolution and every term `max`, 50 fps, away 2.1 s in 64 s; a heavy scene turned light is back in 2.4 s, or in 10.5 s where the display caps it; of 70 runs of 10 scenes after 7 histories, none rests wrongly and 23 rest at 24 to 29 fps, come from above, so one heavy scene can still end at either of two levels. Row widths from the CSS and CoreText advances: Resolution’s six options 262px of 299px at a 360px view, so no padding changed; at 300px with a scrollbar that takes room it is about 1px over.
- **2026-12-24T18:45:33Z** — **verified**: agent checks pass: 62 files parse; no line over 80 characters but the favicon’s `data:` URL and two URL comments in files this round did not change; files served 200 from `app/` on 2222 and `docs/` on 2223, both servers started and stopped by the check; vendored Three.js and font checksums match; two builds give the same `docs/main.js` and `docs/shaders.js`, with only the known circular-dependency warning, and `app/vendor` and `app/styles` match `docs/`. Every Agent QA line passes. No GLSL changed, so none compiled. A throwaway Node run of `main.js`, with Three.js and the DOM stubbed, held the levels on the welcome page, reached all Max 2 s after `#3`, and passed assertions on the popup’s focus, keys and swapping with Help. The browser was not run, so the popup’s place, scrolling, stacking, focus on a click or tap, scrollbar dragging, the animations and the picture are unchecked.
- **2026-12-24T18:53:52Z** — **quality-checked**: Fixed: a click or tap on a popup option focused its radio in Chromium and WebKit, whose label activation focuses the control whether or not `mousedown` was cancelled (read in both engines’ source; the radio keeps its own small size, so most of an option is label, which is unverified in a browser), so the arrows then stepped that group and not the cake’s sliders, and after a click on Manual could flick back to Auto. `modal.js` now cancels a click on a label and clicks its radio instead, and `docs/` is rebuilt. Step 3’s criterion, Decisions 8 and 9 and Step 3’s Agent QA say so, the new output failing first. Step 4’s keys line now proves a held `q` acts once, a mutant it had missed. Manual QA 5 asked for Tab into groups that Auto disables, and 7 expected Enter not to open Help just after closing Help, which leaves focus on the Menu button; both reworded. Deferred: a press on the canvas, which cancels its own `mousedown`, leaves Tab-brought focus in the popup, so the arrows step its group until something else takes focus, the ring showing it (the Lead Developer’s to rule whether that counts as a pointer leaving focus inside); one heavy scene may rest at two rungs, both inside the 24 to 29 fps band, which raising `SLOW_FRAME_SECONDS` towards `KEEP_FRAME_SECONDS` would narrow (a ruling’s value); `main.css`’s comment that each radio is stretched over its label is likely wrong, older than this plan. Verified fine: in 1660 model runs of 166 scenes after 10 histories, with and without 3 % jitter, none left the ladder and every rest below the highest rung holding 29 fps was in the 24 to 29 band; both departures (resolution first from the top, the seeding check removed); `stepAuto()` allocating nothing after its first call; Blink starts a scrollbar drag though `mousedown` is cancelled (source); the dismiss press animation runs on pointer events, which the cancel leaves alone; focus between Help and the popup, and `keys.js`, by reading; at 300px with a wide scrollbar `.segmented` shrinks and clips about 1px of Third’s padding, with no sideways scroll (from the CSS); every Agent QA line and agent check 1 to 6, the servers on 2222 and 2223 started and stopped. No browser run.
- **2026-12-25T11:39:16Z** — **done**: the Lead Developer reports that all Manual QA passed, after three rounds of rulings. The phone’s compile times and frame rates, which steps 17 and 19 send here, were not passed on. Moved to `plans/done/`.
