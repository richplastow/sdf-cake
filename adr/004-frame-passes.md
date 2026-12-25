# ADR 004: Draw the soft terms in passes of their own

- **Status:** accepted, 24 December 2026
- **Decided by:** the Lead Developer, who ruled that the shadows, the sponge
  occlusion and the reflections each take their own resolution, or `off`
  (Plan 32)

## Context

On a mid-range Android phone the adaptive render scale holds the frame rate
only by falling to its floor, 0.35, where the canvas is badly pixellated.
The key light’s shadow (48 march steps at most), the sponge’s occlusion (4
samples) and the reflections (128 steps and a second shading) are soft, so
they survive a lower resolution far better than the cake’s outline does.
What a lower resolution saves is bounded by each term’s whole cost, and is
not yet measured.

## Decision

Each term’s level is `max`, `half`, `quarter`, `eighth` or `off`. With no
level between `max` and `off`, a frame is one draw, as before. Otherwise a
`surface` pass keeps each pixel’s hit and normal, a pass for each such term
shades one pixel a block, and a `composite` shades every pixel, reading
them. One shader and one material draw every pass, told which by a uniform,
so the march, the normal and the shading keep one call site each, which is
what keeps the shader compiling on Android.

- The surface target is 32-bit float: a half float resolves about 0.5 mm at
  0.6 m, coarser than the march. A device without `EXT_color_buffer_float`
  draws every level between as `max`.
- A term is read back from the four nearest texels, keeping those on the
  pixel’s plane, with the pixel on theirs. A test of ray distance drops most
  texels on a face seen at a shallow angle; one plane alone takes the plate
  behind a silhouette. Where none is kept, the term is computed in place.

So the quad, still the only geometry, is drawn several times a frame, and
the fragment shader runs once per pixel per pass. A pass may read what an
earlier pass of the same frame computed: the one exception to preferring a
formula to a texture.

## Alternatives considered

- **A low-resolution prepass that only shortens the camera march.** The two
  bounding cylinders already keep that march short.
- **Marching a fraction of the pixels.** Lowers the outline’s resolution
  with everything else, as the render scale already does.
- **Meshing the field.** A far larger change, which gives up the field’s
  live bites and blends.

## Consequences

- A split frame needs a second program variant, with no tone mapping and a
  linear colour space, compiled under the loading screen on every load where
  the split frame is supported, so that Auto can ask for it at any moment:
  it may double the compile wait on a phone.
- Up to four render targets the size of the frame or less, made on first use
  and kept.
- Each switch of canvas and target rebuilds a small uniform list inside
  Three.js.
