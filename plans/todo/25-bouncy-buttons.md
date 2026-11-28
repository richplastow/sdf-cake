---
title: Bouncy buttons and accessible tooltips
description: Gives every button springy hover and press animations, removes Android’s tap highlight, and adds custom tooltips on hover, focus and long-press that explain disabled buttons.
type: plan
---

## Context

- The second of five launch-polish plans; follows
  [24](../done/24-more-controls.md), whose ‘p’ key the play/pause tooltip names.
- Buttons: the cake arrows ([cake-arrows.js](../../docs/src/ui/cake-arrows.js)),
  the play button ([play-button.js](../../docs/src/ui/play-button.js)),
  the reveal button and the tour dialogs’ buttons
  ([dialogs.js](../../docs/src/ui/dialogs.js)), all in
  [index.html](../../docs/index.html).
- On Android a tap flashes a light-blue square over a button, the
  browser’s default
  [`-webkit-tap-highlight-color`](https://developer.mozilla.org/en-US/docs/Web/CSS/-webkit-tap-highlight-color).

## Decisions

1. **Two nested elements per button**: the outer one animates hover, the
   inner one animates press, so the two scales multiply and never fight.
2. **Scales**, as fractions of the button’s size:

   | State          | Target | Overshoot | Settles at |
   | -------------- | ------ | --------- | ---------- |
   | Hover          | 1.10   | 1.15      | 1.10       |
   | Unhover        | 1.00   | 0.95      | 1.00       |
   | Press          | 1.20   | 1.30      | 1.20       |
   | Release        | 1.00   | 0.95      | 1.00       |

   Durations are `_TBD_`. They are CSS custom properties, animated by CSS
   keyframes, so one `prefers-reduced-motion` query can replace them.
3. **A press activates only on a quick release over the button.** A
   release after the long-press time, or after dragging off the button,
   plays the release animation but does not activate it. The long-press
   time is `_TBD_`.
4. **One tooltip element**, built in plain DOM and positioned beside the
   button with a triangular pointer, linked by `aria-describedby`. Never
   the native `title` tooltip.
5. **Disabled buttons use `aria-disabled="true"`**, not `disabled`, so
   they stay focusable and their tooltip can explain why.
6. **Tooltip texts**: previous, “Previous cake/page”; next, “Next
   cake/page”; play/pause, “Presentation paused: Press ‘p’ to play” and
   “Presentation playing: Press ‘p’ to pause”; disabled reasons such as
   “Reveal the cake’s name first” and “No previous cake/page available”.
   The full list of disabled states and reasons is drafted in Step 3.

## Steps

### Step 1: Tap targets and the tap highlight

- Changes `docs/styles/main.css`.
- It should show no blue square on tapping any button on Android (Manual
  QA 1).
- It should give every button a tap target of at least 44 × 44 CSS
  pixels, even where the visible circle is smaller (Manual QA 2).
- It should keep buttons clear of notches and home indicators, using
  `env(safe-area-inset-*)` (Manual QA 2).

**Agent QA**

- Do: `grep -c "tap-highlight-color: transparent\|safe-area-inset" docs/styles/main.css`.
  Expect: 2 or more.

### Step 2: Hover and press animations

- Changes `docs/index.html` (inner wrapper per button),
  `docs/styles/main.css`, and the button modules under `docs/src/ui/`.
- It should grow, overshoot and settle on hover, and shrink back with an
  undershoot on unhover, per Decision 2 (Manual QA 3).
- It should play the press and release animations on mouse, touch and
  keyboard activation alike (Manual QA 4, 5).
- It should not activate on a slow press or a press dragged off the
  button, yet still play the release animation (Manual QA 6).
- It should replace the bounces with short plain transitions under
  `prefers-reduced-motion: reduce` (Manual QA 11).

**Agent QA**

- Do: `node --check` each changed file under `docs/src/ui/`.
  Expect: no output.
- Do: `grep -c "prefers-reduced-motion" docs/styles/main.css`.
  Expect: 1 or more.

### Step 3: Tooltips

- Adds `docs/src/ui/tooltip.js`; changes the button modules,
  `docs/index.html` and `docs/styles/main.css`.
- It should show the texts in Decision 6 on hover, on keyboard focus and
  on long-press, and hide them on unhover, blur, release or Escape
  (Manual QA 7, 8, 9).
- It should explain why a disabled button is disabled, and that button
  should stay focusable (Manual QA 10).
- It should not open the browser’s context menu or select text on a
  long-press (Manual QA 9).

**Agent QA**

- Do: `grep -c "aria-describedby" docs/src/ui/tooltip.js`.
  Expect: 1 or more.
- Do: `grep -rn " title=" docs/index.html`.
  Expect: no button has a `title` attribute.

## Open questions

- **Animation durations (seconds) and the long-press time
  (milliseconds).** Owner: the Lead Developer, raised 2026-11-28.

## Done when

Every Agent QA block passes, the agent checks in CLAUDE.md pass, and every
button bounces and explains itself on desktop and on an Android phone.

## Manual QA

Preconditions: `npx serve docs -p 2222`, desktop Chrome at
`http://localhost:2222/` with the console open, hard-reloaded; and an
Android phone on the same network.

1. **Do:** on the phone, tap each button.
   - **Expect:** no blue square.
2. **Do:** on the phone, tap just outside each small circle; turn to
   landscape.
   - **Expect:** taps within 44 px still land; no button hides under a
     notch or the home bar.
3. **Do:** hover a cake arrow, then leave it.
   - **Expect:** grows past 110 %, settles at 110 %; shrinks past 100 %,
     settles at 100 %.
4. **Do:** press and quickly release a button with the mouse, then with a
   tap.
   - **Expect:** it grows to 120 % with an overshoot, springs back, and
     activates once.
5. **Do:** Tab to a button and press Enter, then Space.
   - **Expect:** the same press animation, and one activation each.
6. **Do:** press a button, drag off and release; then press and hold past
   the long-press time and release.
   - **Expect:** release animation plays; no activation either time.
7. **Do:** hover the play/pause button while playing, then paused.
   - **Expect:** a custom tooltip with a pointer reads “Presentation
     playing: Press ‘p’ to pause”, then “…paused: Press ‘p’ to play”.
8. **Do:** Tab onto each cake arrow; press Escape.
   - **Expect:** its tooltip shows on focus, with a visible focus ring;
     Escape hides it.
9. **Do:** on the phone, long-press a cake arrow.
   - **Expect:** its tooltip shows; no context menu or text selection.
10. **Do:** before revealing a cake, hover and Tab to the disabled next
    arrow.
    - **Expect:** focusable, tooltip reads “Reveal the cake’s name first”.
11. **Do:** turn on reduced motion (macOS: Accessibility → Display) and
    repeat 3 and 4.
    - **Expect:** no overshoots; short plain changes.
12. **Do:** check the console after all the above.
    - **Expect:** no errors or warnings.

## Audit

- **2026-11-28T21:11Z** — **drafted**: split from the launch-polish
  wishlist (tmp-delt.md) as the second of plans 24 to 28.
