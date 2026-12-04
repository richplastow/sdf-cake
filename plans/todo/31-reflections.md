---
title: Reflections on the plates and candle-lit toppings
description: Marches one reflected ray from a plate or a candle-lit topping and blends what it hits into the shading, faded per material, plus the plate's colour bounced onto the cake.
type: plan
---

## Context

- Delivers real reflections where the cake is glossiest: the metal plates
  mirror the cake above them, distorted by their wear; the china plates
  show a fainter reflection that fades with distance; the ganache of `#4`
  and the silver icing of `#artemis-offering` reflect the wax and the
  flames of the candles standing on them; and the lowest layer picks up
  the plate's colour as bounced light.
- Why: the icing and the plates already shade as glossy, but nothing
  reflects anything, so a candle's wax meeting shiny icing looks odd, and
  a gold plate under a cake shows sky where the cake should be.
- Picks up the reflections half of the retired backlog item
  [Reflections, plate colour bounce and depth of field](../done/backlog/20261128-reflections-and-depth-of-field.md);
  its depth-of-field half waits in
  [Depth of field](./backlog/20261128-depth-of-field.md).
- Builds on main()'s two-pass loop in
  [fragment.js](../../app/src/raymarch/fragment.js), which
  [Plan 23](../done/23-mobile-compile.md) shaped so the march, the normal
  and the shading each have one call site, and on
  [Plan 20](../done/20-lighting.md)'s environment sheen, which this plan's
  reflections replace along the rays that hit the cake. Bound by
  [Plan 21](../done/21-uniform-budget.md)'s uniform budget and measured by
  [Plan 22](../done/22-frame-cost.md)'s methods.
- Rests on Three.js r187's
  [lights_physical_pars_fragment.glsl.js](https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js):
  RE_IndirectSpecular_Physical() adds `radiance * singleScattering` to
  the indirect specular, where `singleScattering` mixes the dielectric
  and metallic terms of computeMultiscattering() by the metalness
  (lines 701 to 725, verified 2026-12-04), so the light a reflection adds
  is linear in the radiance the reflected ray brings back. The soft
  shadow and normal techniques are Inigo Quilez's, as the shader already
  cites them.

## Decisions

1. **The reflected ray is pass 1 of main()'s loop.** Pass 1 today marches
   the refracted ray beneath a translucent part. After a pass 0 hit on a
   part whose reflection fade is above 0 (Decision 3), pass 1 marches the
   reflected ray instead: from the hit point moved
   `SHADOW_NORMAL_OFFSET_METERS` along the geometric normal, for the reason
   that constant's comment gives, in the direction
   `reflect(rayDirection, shadingNormal)`, with nothing hidden, the
   camera march's step factor and `REFLECTION_MARCH_STEPS` at most, ending
   where the ray leaves the bound or at `REFLECTION_FADE_CUTOFF` times the
   part's fade distance, whichever is nearer. The march, the normal and
   the shading keep one call site each, so the shader's size barely grows,
   which Plan 23 found is what phone compilers mind.
   - The shading normal is the one shadeAt() lights with: a worn metal
     plate's, bent by plateBumpNormal(), so its scratches and dents distort
     the reflection for free. A direction the bump turns into the surface
     (`dot(direction, normal) < 0`) marches nothing, and adds nothing.
   - A translucent part never reflects: pass 1 is a refraction or a
     reflection, chosen by the pass 0 hit, and validateRecipe() rejects a
     palette material that has both a `translucency` and a
     `reflectionFadeMeters`.
   - A reflection of a reflection is never marched, and a reflected ray
     that runs out of steps counts as a miss.
2. **What the reflection adds.** shadeAt() calls RE_IndirectSpecular()
   once, as today, but with a radiance of `vec3(1.0)` into a scratch
   ReflectedLight, and takes its `indirectSpecular` as the single
   scattering, `specularWeight`. It then adds `specularWeight` times the
   environment radiance it computes today (`rimFilter * sheenShare *
   grazingShare * environmentRadianceAt(...)`) to its result: the same
   product, so the look is unchanged. It returns both through `out`
   parameters, `environmentRadiance` and `specularWeight`. main() then
   adds, where the reflected ray hits at a distance `d`:
   `fade * specularWeight * (hitLight - environmentRadiance)`, with
   `fade = exp(-d / fadeMeters)`. The hit replaces the sheen's sky along
   that ray by the fade, so nothing is counted twice, and the total never
   drops below 0, as the sheen term is `specularWeight *
   environmentRadiance` and `fade` is at most 1. `hitLight` is
   totalOf() of the hit's own shadeAt(), key-light shadow and all, or
   flameRadianceAt() for a flame, which is neither shaded nor reads a
   normal, as pass 0 treats a seen flame.
3. **One number per material, `reflectionFadeMeters`.** A palette entry
   may give a `reflectionFadeMeters`: the distance, in metres, over which
   its reflection falls to 1/e; left out, or 0, it does not reflect. One
   ray cannot blur, so a shorter fade stands in for a rougher surface's
   blur as well as for a dimmer one. Only the plate and the topping read
   it: two new uniforms, `plateReflectionFadeMeters` and
   `toppingReflectionFadeMeters`, written from the resolved parts and
   sprung as lengths (on `PLATE_LENGTH_KEYS` and `TOPPING_LENGTH_KEYS` in
   `cake-motion.js`), so a reflection fades in with its cake. A missing
   plate or topping resolves to 0. Layers and decorations never reflect.
   First guesses, to tune by eye:

   | Material | `reflectionFadeMeters` | Why |
   | --- | --- | --- |
   | `foil` | `0.15` | a metal, roughness 0.3 |
   | `brushedGold`, `brushedCopper` | `0.06` | metals, roughness 0.45, distorted by wear |
   | `china` | `0.08` | glossy, dielectric, so Fresnel already dims it face-on |
   | `redChina`, `brazilYellowChina` | `0.04` | dropping off quickly |
   | `ganache`, `silverIcing` | `0.03` | the candles' wax and flames, a few centimetres |
   | every other entry | left out | paper, stone, earthenware and the rest are matt |

   The resolved plate and topping each gain the field, as a JSON example
   of the resolved topping of `#artemis-offering` shows, every other field
   as resolveRecipe() gives it today:

   ```json
   {
     "baseMeters": 0.036,
     "radiusMeters": 0.085,
     "coverage": 1,
     "thicknessMeters": 0.004,
     "roundingMeters": 0.004,
     "pileMeters": 0,
     "dripMeters": 0.012,
     "dripWaves": 13,
     "color": "#e4e7ed",
     "reflectionFadeMeters": 0.03,
     "rimMagenta": 0,
     "roughness": 0.25,
     "translucency": 0,
     "invisible": 0
   }
   ```

4. **The reflection march's constants**, in `fragment.js`, first guesses:

   | Constant | Value | Unit |
   | --- | --- | --- |
   | `REFLECTION_MARCH_STEPS` | `128` | steps |
   | `REFLECTION_FADE_CUTOFF` | `3.0` | fade distances; the weight there is e⁻³, about 5% |

   The camera march needs its 1024 steps only for a ray crawling along a
   face; a reflected ray crosses at most the bound, about 0.3 m, and one
   that crawls is a miss, which costs a faint gap in a reflection, never
   a hole in the cake.
5. **The plate's colour bounced onto the cake.** In shadeAt(), every
   non-plate hit adds to its diffuse irradiance, before
   RE_IndirectDiffuse(), the plate's linear colour times
   `PLATE_BOUNCE_IRRADIANCE`, times the hemisphere's ground weight for the
   normal (`0.5 - 0.5 * normal.y`, as r187's getHemisphereLightIrradiance()
   weights its ground colour, verified 2026-12-04, so a side takes half
   and an underside all of it), times `exp(-max(point.y, 0.0) / PLATE_BOUNCE_HEIGHT_METERS)`, since
   the stack stands at `y = 0` on the plate. A cake with no plate
   (`plateBoundRadiusMeters` 0) adds nothing. The fake stands in for the
   diffuse bounce a single reflected ray cannot see. Not scaled by the
   colour scheme: tuned by eye in both modes at Manual QA. First guesses:

   | Constant | Value | Unit |
   | --- | --- | --- |
   | `PLATE_BOUNCE_IRRADIANCE` | `0.5` | unitless, on the plate's linear albedo |
   | `PLATE_BOUNCE_HEIGHT_METERS` | `0.03` | metres above the plate, 1/e |

6. **Uniform budget.** Two new `float` uniforms, 2 vectors, against the
   count the start-up `Fragment uniforms` line logs; Plan 21 left about
   29 to spare, and Plans 22 and 30 took 3. No other uniform is added: the
   bounce reads `plateColor` and `plateBoundRadiusMeters`, which exist.
7. **Performance is measured, not gated.** Every reflecting pixel marches
   a second ray and shades a second hit, with its own shadow march, so the
   frame cost rises on every plate and on two toppings. Manual QA 12 and
   13 record the frame time on the M4 and the compile time and frame time
   on the Galaxy Z Flip4 against the live site, by Plan 22's methods.
   Plan 22's adaptive render scale turns the cost into a softer image on a
   slow device. A phone compile time more than about a quarter over Plan
   23's 2.2 to 2.4 s is raised with the Lead Developer before `done-plan`,
   as a decision, not a gate.

## Steps

### Step 1: The `reflectionFadeMeters` field, from the palette to the uniforms

- `app/src/cake/materials.js`: the doc comment above `MATERIALS` describes
  `reflectionFadeMeters`; the entries of Decision 3's table gain it.
- `app/src/cake/resolve.js`: resolvePlate() and resolveTopping() return
  `reflectionFadeMeters`, the material's or 0, 0 for a missing part; their
  doc comments and resolveRecipe()'s say so; validateRecipe() pushes a
  problem for a material with both a `translucency` and a
  `reflectionFadeMeters` above 0.
- `app/src/motion/cake-motion.js`: `reflectionFadeMeters` joins
  `PLATE_LENGTH_KEYS` and `TOPPING_LENGTH_KEYS`.
- `app/src/sdf/plate.js` and `app/src/sdf/topping.js`: declare
  `uniform float plateReflectionFadeMeters;` and
  `uniform float toppingReflectionFadeMeters;` beside their siblings, with
  a comment giving the unit.
- `app/src/sdf/cake.js`: the two uniforms in createCakeUniforms(), written
  by writeCakeUniforms() from the parts, clamped at 0 or above.
- It should resolve `#artemis-offering`'s plate and topping with fades of
  0.06 and 0.03, and `#pancake`'s plate with 0 (Agent QA).
- It should keep every recipe valid (Agent QA).

**Agent QA**

- Do: `node --input-type=module -e 'import { resolveRecipe, validateRecipe } from "./app/src/cake/resolve.js"; import { RECIPES } from "./app/src/cake/recipes.js"; const a = resolveRecipe(RECIPES[7]); const p = resolveRecipe(RECIPES[5]); console.log(a.plate.reflectionFadeMeters, a.topping.reflectionFadeMeters, p.plate.reflectionFadeMeters, RECIPES.flatMap((r) => validateRecipe(r)).length);'`
  Expect: `0.06 0.03 0 0`. Today the first three print `undefined`;
  `RECIPES[7]` is `#artemis-offering` and `RECIPES[5]` is `#pancake`.
- Do: `grep -c "reflectionFadeMeters" app/src/cake/materials.js app/src/cake/resolve.js app/src/motion/cake-motion.js app/src/sdf/cake.js`
  Expect: a count above 0 for each file; today each is `0`.
- Do: `grep -c "ReflectionFadeMeters" app/src/sdf/plate.js app/src/sdf/topping.js`
  Expect: `1` and `1`.
- Do: `for f in app/src/cake/materials.js app/src/cake/resolve.js app/src/motion/cake-motion.js app/src/sdf/cake.js app/src/sdf/plate.js app/src/sdf/topping.js; do node --check "$f"; done`
  Expect: no output.

### Step 2: shadeAt() returns its environment radiance and specular weight

- `app/src/raymarch/fragment.js`: shadeAt() gains
  `out vec3 environmentRadiance` and `out vec3 specularWeight` after its
  existing parameters, and its doc comment names them. Its
  RE_IndirectSpecular() call takes a radiance of `vec3(1.0)` into a scratch
  ReflectedLight; `specularWeight` is that scratch's `indirectSpecular`;
  `environmentRadiance` is today's tinted radiance; the product of the two
  is added to `reflectedLight.indirectSpecular`, before the cavity
  occlusion scales it, as today. main() passes two locals it ignores for
  now.
- It should leave every cake looking as on the live site (Manual QA 7).
  _(the only observable behaviour is no change)_

**Agent QA**

- Do: `grep -c "RE_IndirectSpecular(" app/src/raymarch/fragment.js`
  Expect: `1`.
- Do: `grep -c "vec3(1.0),$" app/src/raymarch/fragment.js`
  Expect: a count one higher than before the change.
- Do: `node --check app/src/raymarch/fragment.js`
  Expect: no output.

### Step 3: The reflected ray

- `app/src/raymarch/fragment.js`:
  - the constants of Decision 4, commented as the march's are;
  - main()'s loop, per Decision 1: after a pass 0 hit, the pass 1 set-up
    chooses refraction, as today, or reflection, by the hit material's
    fade (`plateReflectionFadeMeters` for the plate,
    `toppingReflectionFadeMeters` for the topping, 0 for all else); a
    reflection sets `origin`, `direction`, `startMeters` 0, `endMeters`,
    `hidden` `HIDE_NONE`, the camera march's `stepFactor` and
    `maxSteps` `REFLECTION_MARCH_STEPS`;
  - the flame branch keeps pass 0's early return and, in a reflection
    pass, sets the hit's light to flameRadianceAt() instead, so normalAt()
    and shadeAt() keep one call site each;
  - a reflection pass's hit adds Decision 2's term to `outgoingLight`,
    and a translucent pass still calls throughTranslucent();
  - the file's doc comment gains a bullet on the reflection.
- It should mirror the cake's underside, the drips and the cut face in
  the gold and copper plates, wavering with their scratches and dents
  (Manual QA 1, 4, 8).
- It should show candle wax and flames reflected in the ganache and the
  silver icing, fading within a few centimetres (Manual QA 2, 3).
- It should show a fainter reflection in the china plates, strongest at a
  grazing view and fading quickly on the red and yellow ones
  (Manual QA 3, 5).
- It should leave the honey and the jam refracting as before, and matt
  plates as before (Manual QA 4, 6).
- It should add no console error, warning or shader log, and keep the
  uniform count under 224 (Manual QA 1).
- It should fade a reflection in with its plate on a cake change
  (Manual QA 9).

**Agent QA**

- Do: `grep -c "REFLECTION_MARCH_STEPS\|REFLECTION_FADE_CUTOFF" app/src/raymarch/fragment.js`
  Expect: `4` or more: each constant's definition and at least one use.
- Do: `grep -n "Hit hit = march(\|vec3 normal = normalAt(\|ReflectedLight light = shadeAt(\|flameRadianceAt(" app/src/raymarch/fragment.js | wc -l`
  Expect: `5`: one march, one normal, one shade and two flame radiance
  calls, as pass 0's early return and the reflection's hit each take one.
- Do: `node --check app/src/raymarch/fragment.js`
  Expect: no output.
- Do: CLAUDE.md [Agent checks](../../CLAUDE.md#agent-checks) 2 and 3 over
  the changed files.
  Expect: as CLAUDE.md says.

### Step 4: The plate's colour bounced onto the cake [P]

- `app/src/raymarch/fragment.js`: the constants of Decision 5, and the
  bounce term added to `irradiance` in shadeAt() before
  RE_IndirectDiffuse(), under a comment saying it is a fake.
- It should warm the lowest centimetres of `#4`'s sponge red and
  `#bolo-formigueiro`'s yellow, fading upwards, in both colour schemes
  (Manual QA 10).
- It should add nothing on `#5`, which has no plate (Manual QA 10).

**Agent QA**

- Do: `grep -c "PLATE_BOUNCE_IRRADIANCE\|PLATE_BOUNCE_HEIGHT_METERS" app/src/raymarch/fragment.js`
  Expect: `4`: two definitions and two uses.
- Do: `node --check app/src/raymarch/fragment.js`
  Expect: no output.

### Step 5: Build

- Run `npm run build` and keep `docs/` with the work, per CLAUDE.md's
  [Rollup build](../../CLAUDE.md#rollup-build).
- It should give a deterministic build with unchanged vendored files
  (Agent QA).

**Agent QA**

- Do: CLAUDE.md [Agent checks](../../CLAUDE.md#agent-checks) 1 and 4 to 6.
  Expect: as CLAUDE.md says; the only Rollup warning is the existing
  circular dependency.
- Do: `grep -c "REFLECTION_FADE_CUTOFF" docs/shaders.js docs/main.js`
  (a count only, never the text).
  Expect: `docs/shaders.js:1` and `docs/main.js:0`.

## Done when

Every Agent QA block and the CLAUDE.md agent checks pass, and the browser
shows the cake mirrored in the gold plate of `#artemis-offering`, with the
candles' wax and flames reflected in its icing, at no cost to any other
cake's look.

## Manual QA

Preconditions: from the repo root, run `npx serve app -p 2222`. Open
`http://localhost:2222/#artemis-offering` in Chrome on the M4 MacBook with
the dev tools console open, and hard-reload. Keep the live site,
`https://richplastow.com/sdf-cake/`, open at the same hash in a second
window of the same size, to compare. Turn off any extension that rewrites
page colours, such as Dark Reader. Steps 12 and 13 use
[Plan 03's frame-time snippet](../done/03-frame-budget.md#manual-qa).

1. **Do:** Press Up until the cake is whole, double-click to reset the
   view, and read the console.
   - **Expect:** The gold plate mirrors the cake's lowest layers and the
     icing's drips, upside down, wavering where the plate is scratched and
     dented, strongest where the cake meets the plate and fading outwards.
     The console shows the `Fragment uniforms` line under 224 and no
     error, warning or shader log.
2. **Do:** Zoom in on a candle until its foot fills a quarter of the
   window, then drag to look at it from several sides.
   - **Expect:** Its white wax is reflected in the silver icing beneath
     it, fading within a few centimetres, and its flame glints in the
     icing as it flickers. No speckle or dark pit at the candle's foot.
3. **Do:** Reload at `#4`, press Up until it is whole, and look at the
   candles, then drag the view low, until the red plate is seen almost
   edge-on.
   - **Expect:** The blue wax and the flames show in the ganache; the red
     plate shows a faint reflection of the chocolate cake's foot, clearer
     as the view drops towards the plate, and gone a few centimetres from
     the cake.
4. **Do:** Reload at `#pepionkh-honey-cake`, whole, and compare with the
   live window.
   - **Expect:** The copper plate mirrors the flatbread above it; the
     honey layer refracts the flatbread beneath exactly as the live site
     shows it.
5. **Do:** Reload at `#sachertorte`, whole, and look at the china plate
   from the view at load and from low down.
   - **Expect:** A soft reflection of the dark glaze near the cake's foot,
     stronger from low down; the glaze itself as on the live site.
6. **Do:** Reload at `#pancake`, `#banh-bo`, `#2` and `#custard-pie` in
   turn, whole.
   - **Expect:** Each identical to the live window: the stone, earthenware
     and paper plates reflect nothing.
7. **Do:** Reload at `#1`, `#3` and `#5` in turn, whole, and compare each
   with the live window.
   - **Expect:** Identical but for the china plates' faint reflections on
     `#1` and `#3`, and the foil of `#5` mirroring the marzipan.
   - **Why:** Step 2 reworks the sheen's maths; a change here is a defect.
8. **Do:** On `#artemis-offering`, press Right through every eaten step,
   and drag to look at the cut face from low down.
   - **Expect:** The cut face and the plate's floor inside the cut are
     mirrored in the gold; nothing flickers as a slice disappears.
9. **Do:** On `#sachertorte`, press Down, then at `#artemis-offering`
   watch the change.
   - **Expect:** The gold plate's reflection arrives with the plate,
     fading in over the transition, with no pop.
10. **Do:** Reload at `#4`, whole, and at `#bolo-formigueiro`, whole, then
    at `#5`; repeat in Dark Mode (the colour-scheme cycle).
    - **Expect:** The lowest centimetre or two of the sponge warms red on
      `#4` and yellow on `#bolo-formigueiro`, fading upwards, in both
      modes and not glaring in Dark Mode; `#5`, with no plate, is
      unchanged.
11. **Do:** In device mode, set a phone viewport in portrait, then
    landscape, then drag-resize a desktop window, on `#artemis-offering`.
    - **Expect:** Reflections keep their place on the plate at every
      size; nothing stretches.
12. **Do:** Set `IS_RENDER_SCALE_ADAPTIVE` to `false` in `app/src/main.js`
    and hard-reload at `#artemis-offering`, whole, at the view at load;
    run the frame-time snippet; repeat at `#sachertorte`; then on the
    live site at both hashes. Restore the value.
    - **Expect:** Four figures, noted in the `implemented` Audit entry.
      This informs and does not gate.
13. **Do:** On the Galaxy Z Flip4, served as
    [Plan 23's Manual QA](../done/23-mobile-compile.md#manual-qa) sets
    out, hard-reload `#artemis-offering` five times, then run the
    frame-time snippet and read the render scale.
    - **Expect:** The cake each time; the console's
      `compiled and linked in … ms` noted against Plan 23's 2.2 to 2.4 s,
      and the frame time and scale noted against the live site's. A
      compile time more than about a quarter longer is raised with the
      Lead Developer (Decision 7).

**Looks wrong, but isn't:** a reflection stops dead a short way from the
cake, where the fade's cutoff ends the march; a shorter fade makes the
edge softer, a longer one costs more steps. And a rough metal reflects
the cake as sharply as a mirror would: one ray cannot blur, so only the
fade softens it (Decision 3).

## Audit

- **2026-12-04T21:10:00Z** — **drafted**: one reflected ray as main()'s
  pass 1, blended by Three.js's single scattering and faded per material
  through a new `reflectionFadeMeters` palette field; the plate's colour
  bounced onto the cake as a fake irradiance; split out of the backlog
  item of 28 November 2026, whose depth-of-field half became its own
  item. Fade distances, step limit and bounce values proposed by the
  agent as first guesses.
