---
title: Edge vignette
description: Adds a subtle squircle vignette in the fragment shader, a photographic darkening in Light Mode and a red glow in Dark Mode, dithered, under the UI.
type: plan
---

## Context

- Delivers a subtle vignette over the canvas and under every UI element,
  so the corner buttons stand out: a darker fall-off in Light Mode, a
  reddish glow in Dark Mode.
- In Dark Mode the buttons, captions and popups have opaque `#000000`
  backgrounds, so a glow lighter than the `#181818` page raises their
  contrast.
- Builds on the raymarch shader in
  [fragment.js](../../app/src/raymarch/fragment.js) and the quad material in
  [quad.js](../../app/src/scene/quad.js), per CLAUDE.md's
  [SDF raymarching, not triangles](../../CLAUDE.md#sdf-raymarching-not-triangles).
- Touches `app/src/main.js` and `app/styles/main.css`, which
  [plan 29](./29-help-and-settings.md) also changed; that plan is done.
- Shape: Inigo Quilez's 2D rounded box,
  [distfunctions2d](https://iquilezles.org/articles/distfunctions2d/).
  Dither: Three.js r187's
  [dithering_pars_fragment](https://github.com/mrdoob/three.js/blob/r187/src/renderers/shaders/ShaderChunk/dithering_pars_fragment.glsl.js).

## Decisions

1. **In the shader, not CSS.** CSS has no squircle gradient, blends
   gamma-encoded values rather than light, and does not dither gradients
   reliably. The canvas already lies under all the UI.
2. **The canvas stays transparent.** Pixels where the ray misses still let
   the page show through. Where the vignette weight is 0, they output
   `vec4(0.0)`, just as they look now. Inside the band, they output a
   premultiplied colour that, composited over the assumed page colour,
   gives the vignetted page:
   - Assumed page colour, sRGB: `P = mix(DARK_PAGE_COLOR_SRGB,
     LIGHT_PAGE_COLOR_SRGB, colorSchemeBlend)`, using `#181818` and
     `#eeeeee`.
   - Target, linear: `T = sRGBTransferEOTF(P) * exposure + glow`, with
     `exposure` and `glow` from Decision 4. Encode it with
     `sRGBTransferOETF()`, then dither it to get `Te`.
   - Output: the smallest alpha that keeps the premultiplied colour within
     it, over the channels `c` of `Te` and `P`:
     `a = clamp(max over c of max(1 - Te/P, (Te - P)/(1 - P)), 0, 1)`;
     `rgb = clamp(Te - (1 - a) * P, 0, a)`. The clamp only absorbs rounding:
     `0 <= rgb <= a` already holds, and the composite `rgb + (1 - a) * P`
     equals `Te`. `P` never reaches 1 (`#eeeeee` is 0.933), so `1 - P` is
     safe to divide by; a comment in the chunk says so.
   - Why not `a = 0` for a glow: with `premultipliedAlpha: true` (the
     r187 default), the
     [WebGL spec](https://registry.khronos.org/webgl/specs/latest/1.0/#2.2)
     leaves the composite undefined for a pixel whose colour exceeds its
     alpha, so every pixel keeps `rgb <= a`.
   - Light Mode reduces to black at alpha `1 - Te/P`, an exact multiply.
     Dark Mode becomes a red at alpha about 0.12 at the edge, over the
     `#181818` page.
   - Both transfer functions come from `colorspace_pars_fragment`, which
     r187 prepends to every non-raw ShaderMaterial (checked against the
     r187 source, 2026-11-29). These paths skip `<tonemapping_fragment>`,
     because the page colour is already a display colour.
   - Inferred, not verified: the browser composites the premultiplied
     canvas over the page in encoded sRGB.
3. **The cake gets the photographic blend.** Every exit that writes a cake
   colour (the shaded surface and the flame) applies, in linear light and
   before `<tonemapping_fragment>`:
   `colour = colour * exposure + glow`, where `colour` is the linear
   `outgoingLight` at the final exit, and the linear flame radiance, which
   has no `outgoingLight`, at the flame's exit.
   - Light Mode lowers the exposure, as a real lens vignettes, and
     `NeutralToneMapping` then rolls off highlights.
   - Dark Mode adds veiling glow. It matches the background through the
     same `exposure` and `glow`.
4. **Strengths follow the colour-scheme blend.** With `t` the vignette
   weight:
   - `exposure = mix(1.0, LIGHT_MODE_VIGNETTE_EDGE_EXPOSURE, t * blend)`
   - `glow = DARK_MODE_VIGNETTE_GLOW * t * (1.0 - blend)`

   So the vignette fades with the lights over
   `COLOR_SCHEME_TRANSITION_SECONDS`. The assumed page colour fades too,
   while the CSS page colour switches at once, so the band's tint is
   slightly off for those 0.3 s. That is accepted.
5. **The squircle is a rounded-box distance in half-short-side units.**
   - `p = abs(vNdc) * h / min(h.x, h.y)` with `h = vec2(viewportAspect,
     1.0)`.
   - `d` is the rounded-box distance from `p` to an inner box of half-size
     `h' - VIGNETTE_WIDTH`, where `h'` is the normalised `h`. Its corner
     radius is `min(VIGNETTE_CORNER_RADIUS, min of the inner half-size)`.
   - `t = smoothstep(0.0, VIGNETTE_WIDTH, d)`.
   - The band is the same width in pixels along every edge, and reaches 1
     at the middle of each edge, so it hugs the sides. Corners stay at 1.
     `vNdc` is the viewport's own clip position, so the camera's
     `setViewOffset()` does not move the band.
6. **Starting values, to tune at Manual QA:**

   | Constant | Value | Unit |
   | --- | --- | --- |
   | `VIGNETTE_WIDTH` | `0.45` | half the viewport's short side |
   | `VIGNETTE_CORNER_RADIUS` | `0.6` | half the viewport's short side |
   | `LIGHT_MODE_VIGNETTE_EDGE_EXPOSURE` | `0.75` | linear multiplier, at `t = 1` |
   | `DARK_MODE_VIGNETTE_GLOW` | `vec3(0.025, 0.004, 0.002)` | linear radiance added at `t = 1` |

   - Light Mode: `#eeeeee` falls to about `#d1d1d1` at the edge.
   - Dark Mode: `#181818` rises to about `#331e1b`.
7. **Dither, no visible grain.** Set `dithering: true` on the
   ShaderMaterial. r187 then adds `#define DITHERING` for any non-raw
   ShaderMaterial (checked against the r187 source, 2026-11-29).
   - r187 defines `dithering()` in `<dithering_pars_fragment>`, which a
     ShaderMaterial must include itself (it needs `rand()` from `<common>`,
     already included): the shader includes it before `vignetteChunk`.
   - Cake exits `#include <dithering_fragment>` after
     `<colorspace_fragment>`.
   - The backdrop calls `dithering()` on `Te` under `#ifdef DITHERING`,
     before the premultiply, so the transparent area outside the band gets
     no noise.
8. **The page colours are written twice, and the copies point at each
   other.** CSS cannot read a GLSL constant, so `vignette.js` and
   `--page-color` in `main.css` each carry a comment naming the other.
9. **New uniforms:**
   - `colorSchemeBlend` (0 Dark Mode to 1 Light Mode), written by
     `setLightsForColorScheme()`, the existing writer of scheme uniforms.
   - `viewportAspect` (width over height), written in `resize()` in
     `main.js`.

## Steps

### Step 1: The vignette chunk

- Add `app/src/raymarch/vignette.js`, exporting `vignetteChunk`, a GLSL
  string tagged `/* glsl */` that holds:
  - the constants from Decisions 6 and 8;
  - `vignetteWeight()`, from Decision 5, which cites distfunctions2d;
  - `vignetteExposure()` and `vignetteGlow()`, from Decision 4;
  - `vignetteBackdrop()`, which returns the premultiplied `vec4` from
    Decisions 2 and 7. r187's `sRGBTransferEOTF()` and `sRGBTransferOETF()`
    take and return a `vec4`, so the colour goes in as `vec4(c, 1.0)` and
    comes out through `.rgb`.
- It should parse, with lines within 80 columns.
  _(no observable behaviour; Agent QA)_

**Agent QA**

- Do: `node --check app/src/raymarch/vignette.js`
  Expect: no output.
- Do: `awk 'length > 80 { print FILENAME ":" FNR }' app/src/raymarch/vignette.js`
  Expect: no output.

### Step 2: Wire it into the shader and the material

- `app/src/raymarch/fragment.js`:
  - import `vignetteChunk` from `./vignette.js`, declare `colorSchemeBlend`
    and `viewportAspect`, add `#include <dithering_pars_fragment>`, and
    interpolate `vignetteChunk` after it;
  - update the file's doc comment (the bullet saying a miss is discarded) to
    describe the backdrop;
  - replace both miss `discard`s (the bound miss, and pass 0's march
    miss) with `gl_FragColor = vignetteBackdrop(...); return;`;
  - apply Decision 3 before both `<tonemapping_fragment>` includes;
  - add `<dithering_fragment>` after both `<colorspace_fragment>`
    includes.
- `app/src/scene/quad.js`: `dithering: true`, plus the two uniforms, which
  its doc comment names.
- `app/src/scene/lights.js`: `setLightsForColorScheme()` writes
  `colorSchemeBlend`, and its doc comment says so.
- `app/src/main.js`: `resize()` writes `viewportAspect`.
- `app/styles/main.css`: the `--page-color` comment names
  `raymarch/vignette.js` (Decision 8).

It should:

- darken the page towards every edge in Light Mode, as a squircle band,
  with transparent pixels only beyond the band (Manual QA 1, 3);
- show a reddish glow towards the edges in Dark Mode (Manual QA 4);
- darken the cake photographically where it reaches an edge in Light Mode,
  with highlights holding up better than mid-tones (Manual QA 2);
- lift the cake with the red glow where it reaches an edge in Dark Mode
  (Manual QA 5);
- show no banding in either mode (Manual QA 6);
- fade the vignette with the lights on a scheme switch (Manual QA 7);
- keep the same band width in pixels on every edge, in portrait and
  landscape (Manual QA 8);
- add no console errors or warnings (Manual QA 1).

**Agent QA**

- Do: `for f in app/src/raymarch/fragment.js app/src/scene/quad.js app/src/scene/lights.js app/src/main.js; do node --check $f; done`
  Expect: no output.
- Do: `grep -c "discard;" app/src/raymarch/fragment.js`
  Expect: `0`. Before the change it is `2`, the bound miss and pass 0's
  miss; the word also appears in two comments, which `discard;` skips.
- Do: `grep -c "dithering_fragment" app/src/raymarch/fragment.js`
  Expect: `2`.
- Do: the CLAUDE.md [Agent checks](../../CLAUDE.md#agent-checks) 2 and 3
  over the changed files.
  Expect: as CLAUDE.md says.

### Step 3: Build

- Run `npm run build` and keep `docs/` with the work, per CLAUDE.md's
  [Rollup build](../../CLAUDE.md#rollup-build).
- It should give a deterministic build with unchanged vendored files
  (Agent QA).

**Agent QA**

- Do: CLAUDE.md [Agent checks](../../CLAUDE.md#agent-checks) 4 to 6.
  Expect: as CLAUDE.md says. The only Rollup warning is the existing
  circular dependency.
- Do: `grep -c "vignetteBackdrop" docs/shaders.js docs/main.js` (a count
  only, never the text).
  Expect: `docs/shaders.js:1` and `docs/main.js:0`, so the new module
  landed in the shaders chunk. `rollup.config.js` needs no edit: its
  `isShaderModule` lists only `fragment.js`, `vertex.js` and `sdf/`, and
  Rollup pulls in `vignette.js`, which only `fragment.js` imports.

## Done when

Every Agent QA block and the CLAUDE.md agent checks pass, and the browser
shows a subtle, unbanded squircle vignette under the UI in both modes, one
that darkens or glows on the cake as well as on the page.

## Manual QA

Preconditions: from the repo root, run `npx serve app -p 2222`. Open
`http://localhost:2222/` in Chrome with the dev tools console open, and
hard-reload. Use a desktop window first. Turn off any extension that
rewrites page colours, such as Dark Reader.

1. **Do:** Pick Light Mode from the colour-scheme cycle. Look at the
   page's edges and corners, away from the cake.
   - **Expect:** a gentle darkening towards every edge, strongest at the
     very edge and corners. It reaches well along each side, as a squircle
     band rather than an oval. The middle is plain `#eeeeee`. The console
     has no errors or warnings.
2. **Do:** Zoom in until the cake fills the window and runs off its edges.
   - **Expect:** where the cake crosses the band it darkens like an
     under-exposed photo: colours stay rich and highlights stay bright,
     with no flat grey wash. The cake and the page around it darken
     together.
3. **Do:** In the Elements panel, select the canvas and check the
   computed `background-color` of the canvas and the page.
   - **Expect:** the canvas is still transparent, and the page is still
     `#eeeeee`. The band comes from the canvas's pixels only.
4. **Do:** Switch to Dark Mode, zoomed out.
   - **Expect:** a soft reddish glow towards the edges, lighter than
     `#181818`, around about `#331e1b` at the very edge. The black-backed
     corner buttons stand out more against it.
5. **Do:** Zoom in so the cake crosses the edges in Dark Mode.
   - **Expect:** the cake picks up a faint red lift towards the edges, like
     glare, and joins the background's glow smoothly.
6. **Do:** In each mode, look closely at the band on a large monitor at
   full brightness.
   - **Expect:** no visible steps or rings. A very fine, unmoving noise is
     acceptable only up close.
   - **Why:** catches dithering that is missing or not reaching the
     backdrop.
7. **Do:** Cycle the colour scheme several times.
   - **Expect:** the vignette fades between darkening and glow along with
     the cake's lights, in about 0.3 s.
8. **Do:** In device mode, set a phone viewport in portrait, then in
   landscape, then drag-resize a desktop window from wide to tall.
   - **Expect:** the band is about the same thickness on every edge in
     each shape, and follows the resize with no stretching.
9. **Do:** Open the Help and Settings modal, a tooltip and the captions,
   in both modes.
   - **Expect:** every UI element sits above the vignette, unchanged.
10. **Do:** Performance panel, Chrome on the Lead Developer’s Mac: record
    5 s of drag-turning the cake, zoomed in to fill the window, on the live
    site (`https://richplastow.com/sdf-cake/`, built from the previous
    commit) for before, and on this plan’s build (`npx serve docs -p 2223`,
    then `http://localhost:2223/`) for after.
    - **Expect:** a record of the mean frame time for each run. This
      informs and does not gate. The change adds a few operations per
      pixel and turns discarded misses into written pixels.

**Looks wrong, but isn't:** for the 0.3 s of a scheme switch, the band's
tint is briefly a little off, because the CSS page colour switches at once
and the shader's assumed colour fades (Decision 4).

**Also, in Dark Mode:** the cake's glow can differ from the background's at
low radiance, because `NeutralToneMapping`'s toe compresses small values on
the cake while the backdrop skips tone mapping. Tune
`DARK_MODE_VIGNETTE_GLOW` by eye if the join shows (Manual QA 5).

## Audit

- **2026-11-29T20:17:57Z** — **drafted**: shader squircle vignette;
  Light Mode exposure darkening and Dark Mode additive red glow, composited
  as premultiplied alpha over an assumed `#eeeeee` or `#181818` page;
  dithered with the r187 chunk; starting values proposed by the agent.
- **2026-11-29T20:28:02Z** — **reviewed**: Major finding, not fixed:
  Decision 2's Dark Mode output (`a = 0`, `rgb > a`) is undefined under the
  WebGL spec's premultipliedAlpha rule, and the plan needs a ruling. Minor
  fixes: Context note on plan 29; Decision 3 reworded for the flame exit
  (no `outgoingLight`); Decision 7 and Step 2 gained
  `<dithering_pars_fragment>`; Step 1 notes the `vec4` transfer functions;
  Step 2 gained the fragment.js import, the doc-comment updates and
  `grep -c "discard;"`; Step 3 gained a chunk-placement count; Manual QA 10
  takes its before from the live site.
- **2026-11-29T20:29:18Z** — **ruled** (by the
  orchestrator, by default; the Lead Developer can overturn it):
  Decision 2's output takes the minimal alpha that keeps premultiplied
  colour within alpha, as the WebGL spec requires, replacing `a = 0` for
  Dark Mode. The composite, and so the visuals, are unchanged.
- **2026-11-29T20:32:00Z** — **implemented**: Steps 1 to 3 done. New
  `app/src/raymarch/vignette.js` (`vignetteChunk`: `vignetteWeight()`,
  `vignetteExposure()`, `vignetteGlow()`, `vignetteBackdrop()`); edited
  `raymarch/fragment.js` (import, uniforms, `<dithering_pars_fragment>`,
  both miss `discard`s now the backdrop, exposure and glow before both
  tone-mapping includes, `<dithering_fragment>` after both colour-space
  includes, doc comment), `scene/quad.js`, `scene/lights.js`, `main.js`
  (`resize()`), `styles/main.css` (comment); `docs/` rebuilt. Agent QA:
  all pass (`discard;` 2 before, 0 after; `dithering_fragment` 0 before, 2
  after; `vignetteBackdrop` 1 in `docs/shaders.js`, 0 in `docs/main.js`). A
  Node port of the weight gave 0 at the centre and 1 at each edge middle and
  corner for aspects 0.46, 1 and 2.2, and of the backdrop gave `#341e1b` and
  `#d2d2d2` at the edge with alpha 0.12 in both modes. Manual QA: one note
  added under "Looks wrong, but isn't" (Dark Mode tone-map toe); no
  numbered line changed.
- **2026-11-29T20:32:00Z** — **verified**: agent checks pass: every `.js` under `app/src/`
  and `rollup.config.js` parse, no long lines (only the favicon `data:` URL
  in `app/index.html`), all changed files served 200 on 2222 and `/`,
  `/main.js` and `/shaders.js` on 2223, vendored Three.js and font checksums
  match twice each, the build is deterministic with `diff -rq` clean and the
  one existing circular-dependency warning; browser not run.
- **2026-11-29T20:33:57Z** — **quality-checked**: Fixed: none; Deferred: the vignette's
  maths has no repeatable check in the repo (the Node port was a one-off),
  so a change to a constant or the squircle goes unproved until the browser
  (report tier, GLSL cannot be run by an agent); Manual QA 4 says about
  `#331e1b` where the port gave `#341e1b`, within "about", left as it is;
  Verified fine: both exits (the flame's has no `outgoingLight`, so it
  applies exposure and glow to `flameRadianceAt()` itself, then
  tone-map, colour-space and dithering, and returns, matching the cake exit
  step for step); chunk order (after `<common>`, `<dithering_pars_fragment>`
  and both uniforms, before `main()`); r187 `sRGBTransferEOTF()`,
  `sRGBTransferOETF()`, `dithering()` and `dithering_fragment` read from
  source, `DITHERING` defined by `dithering: true` in the fragment prefix
  only; `vignetteBackdrop()` algebra (alpha is the least with colour in
  0..alpha, composite equals the target); page colours 24/255 and 238/255
  match `--page-color`; no new identifier collides; `viewportAspect` NaN
  on a zero-size canvas matches the camera's own, which `setViewOffset()`
  gives the same size, and the next resize heals both;
  `setLightsForColorScheme()` still allocates nothing; the uniform count
  is logged at start-up and the two scalars add at most 2 vectors; no
  geometry, material or texture was added or removed, so no new dispose
  path; Agent QA re-run: `discard;` 0, `dithering_fragment` 2,
  `vignetteBackdrop` 1 and 0.
- **2026-11-29T21:09:38Z** — **done**: Manual QA passed; Light Mode vignette approved, Dark Mode glow tuned by the Lead Developer, with an added per-scheme outset lever.
