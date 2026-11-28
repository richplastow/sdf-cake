---
title: Artemis plate glow
description: Gives the Artemis Offering's gold plate a subtle glow, to match the supernatural light it already seems to give off.
type: backlog
---

## Idea

After [Plan 20](../../done/20-lighting.md)'s plate light, the Artemis Offering's
gold plate (`#artemis-offering`) looks as if it glows with a
supernatural light. The Lead Developer is tempted to make that literal
with a subtle glow (28 November 2026).

## Open questions

- What the glow is: an emissive term on the plate's material in the
  fragment shader, a soft halo in screen space around the plate's
  silhouette, or both. A halo needs the march's miss distance near the
  plate, which the shader does not keep today.
- Whether it belongs to this plate alone, as a recipe field, or to any
  plate a recipe marks.
- Whether it pulses, and if so how it behaves under reduced motion.
- Its cost per pixel, given that
  [the uniform budget](../../done/21-uniform-budget.md) is already over
  WebGL 2's guaranteed minimum.
