---
title: Depth of field
description: Softens the rear rim, the back of the cake and the near rim with a narrow depth of field, once an ADR settles how a second pass fits the one-quad ruling.
type: backlog
---

## Problem

The cake is drawn pin-sharp from front to back, as a raymarched field is,
where a photograph of a cake at this distance would hold only a band of
it in focus: the rear rim, the back of the cake and the near rim would be
soft. The Lead Developer wants that narrow depth of field.

## Current position

Nothing softens by depth. The march knows each pixel's exact distance,
`hit.distanceMeters` in main() in
[fragment.js](../../../app/src/raymarch/fragment.js), but writes only a
colour, so no later pass could read it; and there is no later pass: the
whole image is one draw of one full-screen quad, which CLAUDE.md's
[SDF raymarching, not triangles](../../../CLAUDE.md#sdf-raymarching-not-triangles)
rules. Raised on 28 November 2026 in the joint item
[Reflections, plate colour bounce and depth of field](../../done/backlog/20261128-reflections-and-depth-of-field.md),
whose reflections half became [Plan 31](../../done/31-reflections.md). **Not yet
researched or measured**: every cost below is a first impression.

## Recommended fix: a blur pass afterwards, by each pixel's distance from focus, after an ADR

The march's distance per pixel makes a post-process blur the natural fit:
the first draw writes colour and distance to a render target, and a
second draw of a quad blurs each pixel by its circle of confusion, taken
from its distance against a focus distance and an aperture. Guessed cost
about 5 to 15% on desktop, more on a phone, which
[Plan 22](../../done/22-frame-cost.md)'s adaptive render scale would turn
into a softer image rather than a lower frame rate. It needs an ADR
first, because it adds a render target and a second draw against the
one-quad ruling. Three.js's `BokehPass` and `BokehShader` under
`examples/jsm/postprocessing/` and `examples/jsm/shaders/` are reference
reading, not a dependency: they lean on `EffectComposer`, an addon the
app would have to vendor, and read a depth texture a mesh scene writes,
which this quad does not. Nothing here is verified against the r187
source yet.

## Other options

- **Loosen the march's precision away from focus**, so silhouettes soften
  with distance from the focus plane, in the one draw. Cheapest, and
  needs no ADR, but it softens edges alone, never a surface's texture,
  and it is unknown whether that reads as depth of field or as a glitch.
  Worth a half-day spike before the ADR, since it may settle the question.
- **True lens blur in the march**, firing several rays per pixel across
  the aperture. Far too slow for a field that already costs a frame per
  pixel; ruled out.

## When to pick it up

- After [Plan 31](../../done/31-reflections.md) is done and its frame times are
  recorded, so the two per-pixel costs are measured one at a time.
- After an ADR on the second pass, unless the precision spike above
  proves good enough.
- Measure before and after on the M4 MacBook and the Galaxy Z Flip4, by
  Plan 22's methods, and read the r187 source for render targets and
  depth textures before relying on either, per CLAUDE.md's
  [Three.js](../../../CLAUDE.md#threejs) rules.

## Audit

- **2026-11-28T00:00:00Z** — **raised**: as the depth-of-field row of the
  joint reflections item, during Plan 25's orchestrated run.
- **2026-12-04T21:10:00Z** — **split**: into its own item, when the
  reflections became Plan 31.
