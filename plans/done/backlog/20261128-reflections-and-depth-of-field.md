# Reflections, plate colour bounce and depth of field

> **Superseded** on 2026-12-04: the reflections and the plate colour
> bounce became [Plan 31](../../todo/31-reflections.md), and the depth of field
> its own item,
> [Depth of field](../../todo/backlog/20261128-depth-of-field.md).

Raised on 28 November 2026 by the Lead Developer, during Plan 25’s
orchestrated run. **Not yet researched or measured.** Every cost below is
a first impression, and every approach is a sketch to test, not a
decision. Plan 22’s adaptive render scale would turn most of the cost
into a softer image rather than a lower frame rate.

## Background

The cake is a signed distance field, raymarched once per pixel in one
fragment shader on one full-screen quad (CLAUDE.md,
[SDF raymarching, not triangles](../../../CLAUDE.md#sdf-raymarching-not-triangles)).
The icing and the plates already shade as glossy, but nothing reflects
anything: there is no second ray. Two earlier plans bound what can be
added. [Plan 21](../21-uniform-budget.md) packed the shader into
WebGL 2’s 224 uniform vectors, and
[Plan 23](../23-mobile-compile.md) fought phone compile times.

## The wish, and first impressions

| Effect | Practical? | Guessed cost | Sketch |
| --- | --- | --- | --- |
| Candle wax in the #4 birthday topping | Yes | Small | A short reflection ray from the topping, marched against the candles’ field alone, over a few centimetres |
| Candle flames in the same topping | Very | Close to free | Each flame as a small light that adds only a specular glint on the topping; no march |
| Plate colour on the bottom layer (yellow, and most of all red) | Very | Close to free | Fake bounce light: add the plate’s colour, fading with height above the plate and with how far the surface faces it |
| Metal plates: strong, clear, distorted | Yes | About 20–40% | A second march along the reflection, shading what it hits; distortion by wobbling the normal with noise |
| China plates: less clear, fading with distance | Yes, done cheaply | Small, on top of the metal plates’ cost | The same single ray, faded towards the plate’s colour as the reflected distance grows |
| Red and yellow plastic plates: dropping off quickly | Yes, done cheaply | Small, on top of the metal plates’ cost | The same, with a steeper fade |
| Narrow depth of field: rear rim, back of the cake and near rim soft | Yes, with a ruling | About 5–15% on desktop, more on a phone | A blur pass afterwards, by each pixel’s distance from focus |

Notes:

- **Candles first.** The wax meeting the shiny icing looks odd today,
  because the icing reflects nothing. Once the wax reflects, a missing
  flame reflection would look odd too, so the two belong together. The
  Artemis topping is white and does not need either.
- **Shader size is the real risk of plate reflections, more than frame
  rate.** Shading a reflected hit roughly doubles the shader’s code, so
  phone compiles would likely slow again, unless both rays share one loop
  so the field is written into the shader once. Gate it on a phone
  compile-time check.
- **Blurred reflections stay faked.** True glossy blur needs many rays per
  pixel; a fade with distance stands in for it.
- **Depth of field needs a ruling.** True lens blur in a raymarcher fires
  many rays per pixel, which is far too slow. A blur pass afterwards fits
  well, since the march knows each pixel’s exact distance. But it needs a
  render target and a second draw, against CLAUDE.md’s one-quad ruling
  (and Three.js’s `EffectComposer` is an addon), so it needs an ADR first.
  A cheaper trick, loosening the march’s precision away from focus, softens
  only silhouettes. It is unknown whether that reads as depth of field or
  as a glitch.

## To decide

1. Which effects to take, and in what order. Suggested order: candles and
   plate colour first (cheap, visible), then plate reflections as their
   own plan, then depth of field after an ADR.
2. For each one taken: research the approach, then measure frame time
   and phone compile time before and after.

## Audit

- **2026-12-04T21:10:00Z** — **superseded**: split in two, so the
  reflections could be planned without the depth of field's ADR: the
  reflections and the plate colour bounce as
  [Plan 31](../../todo/31-reflections.md), the depth of field as
  [its own backlog item](../../todo/backlog/20261128-depth-of-field.md).
