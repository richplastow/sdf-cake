---
title: Render scale under a frame-rate cap
description: Stops the adaptive render scale ratcheting down to its blockiest when the browser caps the frame rate to save battery, rather than because frames are slow to render.
type: backlog
---

## Idea

On the Lead Developer’s M4 MacBook, on battery below about 15 %, the app
runs at exactly 30 fps (33.3 ms a frame), and the adaptive render scale
from [Plan 22](../../done/22-frame-cost.md) falls to its blockiest. The
Lead Developer is fairly sure the M4 still renders each frame in under
17 ms, so the frame rate is capped, not the GPU overloaded, and asks
whether the downgrade can follow the time a frame takes to render rather
than the frame rate (29 November 2026).

## What the code does today

Verified in the code on 29 November 2026:

- [render-scale.js](../../../docs/src/scene/render-scale.js) judges a
  smoothed `deltaSeconds`, the time between frames, which `main.js`
  passes to stepRenderScale() each frame.
- `SLOW_FRAME_SECONDS` is `1 / 30`, exactly a 30 fps cap’s frame time. A
  capped frame time jitters either side of it, so the smoothed average
  can cross it.
- Each drop multiplies the scale by
  `sqrt(SLOW_FRAME_SECONDS / smoothed) × RENDER_SCALE_MARGIN` (0.9), so
  every drop is at least a tenth. Under a cap, a drop never shortens the
  frame time, so the controller keeps dropping until it reaches
  `MIN_RENDER_SCALE`, 0.35. This ratchet, not the cap itself, is what
  makes the picture blocky.
- A raise is already a trial that is reverted if it fails, with
  `RAISE_BACKOFF_SECONDS`. A drop has no such check.
- The comment on `MAX_PIXEL_RATIO` in `main.js` records the Black Forest
  at 24.0 ms a frame on the M4 at ratio 2, against 16.7 ms at ratio 1.
  So “under 17 ms” may hold at ratio 1 but not at ratio 2, and 16.7 ms is
  itself the 60 Hz vsync interval, so it is an upper bound, not a
  measurement of the GPU’s time.

## Not yet verified

The following came from the orchestrating agent’s own knowledge, not
from sources checked in that session. Each needs research before a plan
relies on it, as CLAUDE.md’s “Research before diagnosing” and “Verify
before asserting” require:

- That the cap comes from the browser’s battery saving: Chrome’s Energy
  Saver, said to turn on at 20 % battery by default and to limit the
  frame rate to 30 fps, or Safari’s 30 fps `requestAnimationFrame()`
  limit in macOS Low Power Mode. Neither the browser in use nor its
  settings were checked.
- That WebGL 2’s `EXT_disjoint_timer_query_webgl2` extension reports a
  frame’s GPU time, a few frames late, and that desktop Chrome, macOS
  included, exposes it while Safari and Firefox do not.
- What, if anything, the pinned Three.js release offers for GPU timing
  with `WebGLRenderer`. Check against the release’s unminified source,
  never the vendored files (CLAUDE.md,
  [Never read minified Three.js code](../../../CLAUDE.md#critical-never-read-minified-threejs-code)).

## Options

1. **A failed drop stops the ratchet.** Treat a drop as a trial, as a
   raise already is: if the smoothed frame time does not shorten after
   a drop, revert or hold, and back off. This needs no new API and works
   in every browser. A device that really is slow sees its frame time
   fall after a drop, so it still drops. A capped device stays sharp at
   30 fps. On the code above, this looks the smallest, surest fix.
2. **Measure GPU time where the browser can.** Use the timer-query
   extension where it exists, and fall back to frame intervals
   elsewhere. It measures exactly what the Lead Developer asked for, but
   it covers only some browsers, its results arrive late, and the
   extension adds code to the per-frame path, which must still allocate
   nothing.
3. **Treat a steady whole multiple of the refresh interval as a cap.**
   This is cheap, but a device that really renders in about 33 ms looks
   the same under vsync, so this option guesses where options 1 and 2
   measure.

Options 1 and 2 can combine: 2 where available, 1 everywhere.

## Measurement needed first

- Reproduce the cap and identify its source: the browser, its battery
  saving setting, the battery level, and what
  `requestAnimationFrame()` intervals show with the setting on and off.
- Record the render scale’s path over time under the cap, to confirm
  the ratchet down to 0.35.
- If option 2 is pursued: the GPU time per frame on the M4 at render
  scales 1 and 2, on the Black Forest and the cheapest cake, from the
  timer query, if the browser exposes it.
- Afterwards: show that a slow device (a phone, or the M4 at ratio 2 on
  the Black Forest) still drops, and that the capped M4 stays sharp.

## Open questions

- Whether a capped 30 fps should keep the scale, or whether low battery
  is a reason to stay lower and save energy.
- Whether option 1 alone is enough, or whether the Lead Developer wants
  GPU timing for its own sake.
