---
title: Occlusion below the maximum resolution
description: Makes Auto switch the WebGL renderer’s occlusion off, rather than to Quarter or Eighth, whenever the resolution is below Max, because those levels sparkle on a turning cake.
type: backlog
---

## Problem

The WebGL renderer computes the crumb’s occlusion at one of five levels,
`max`, `half`, `quarter`, `eighth` or `off`
([quality.js](../../../app/src/scene/quality.js)). On the Lead Developer’s
Galaxy Z Flip4 (25 December 2026), `half` looks fine, `quarter` sparkles
on a turning cake, and `eighth` looks bad. A resolution below `max` makes
the sparkle far worse, because each occlusion pixel then covers a larger
block of an already coarser picture.

## Current position

Auto ([auto-quality.js](../../../app/src/scene/auto-quality.js)) lowers
each lever a notch in turn, so on a slow device the occlusion passes
through `quarter` and `eighth` on its way down, and on that phone it
settles at `eighth` with the resolution at `half`. Nothing stops Auto or
Manual choosing the two levels that sparkle. The position has lasted
because the WebGL renderer is becoming the fallback: the WebGPU renderer
of [batch 34](../batch-34-webgpu-mesh-brief.md) bakes its occlusion into
the mesh, where it cannot sparkle.

## Recommended fix: Auto steps the occlusion Max, Half, Off below Max resolution

Whenever the resolution’s level is anything but `max`, Auto treats
`quarter` and `eighth` as unavailable for the occlusion: a lowering from
`half` lands on `off`, and a raise from `off` lands on `half`. Manual
stays free to choose any level, since it exists to let a tester see each
one. About three acceptance criteria, all in `auto-quality.js`, whose
logic is pure and can be run by Node. Not verified: whether skipping two
notches upsets the order in which Auto raises the levers again.

## Other options

- **Bind Manual too.** Disable Manual’s Quarter and Eighth radios below
  `max` resolution, and move a stored `quarter` or `eighth` to `off`.
  Costs about three more criteria, and hides the levels from a tester.
- **Remove the two levels for the occlusion altogether**, at any
  resolution. Simpler, but `quarter` at `max` resolution has not been
  judged on its own.
- **Do nothing**, if the WebGPU renderer becomes the default on every
  device that struggled.

## When to pick it up

- When Manual QA of batch 34 shows that a device still falls back to the
  WebGL renderer and draws the sparkle.
- Or when any other plan changes Auto’s order of levers, which is the
  cheap moment to fold this in.

## Audit

- **2026-12-25T22:27:02Z** — **raised**: from the Lead Developer’s phone
  report of 25 December 2026; ruled to wait in the backlog during the
  question sweep of batch 34. The fix’s scope, Auto only, is the agent’s
  proposal.
