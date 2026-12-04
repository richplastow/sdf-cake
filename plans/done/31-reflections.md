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
  [Reflections, plate colour bounce and depth of field](./backlog/20261128-reflections-and-depth-of-field.md);
  its depth-of-field half waits in
  [Depth of field](../todo/backlog/20261128-depth-of-field.md).
- Builds on main()'s two-pass loop in
  [fragment.js](../../app/src/raymarch/fragment.js), which
  [Plan 23](./23-mobile-compile.md) shaped so the march, the normal
  and the shading each have one call site, and on
  [Plan 20](./20-lighting.md)'s environment sheen, which this plan's
  reflections replace along the rays that hit the cake. Bound by
  [Plan 21](./21-uniform-budget.md)'s uniform budget and measured by
  [Plan 22](./22-frame-cost.md)'s methods.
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
   - The shading normal is the one shadeAt() lights with, in the world,
     which it returns to main() (Decision 2): a worn metal plate's, bent by
     plateBumpNormal(), so its scratches and dents distort the reflection
     for free. A direction the bump turns into the surface, below the
     geometric normal's tangent plane (`dot(direction, normal) < 0`, with
     `normal` the geometric one), marches nothing, and adds nothing.
   - A translucent part never reflects: pass 1 is a refraction or a
     reflection, chosen by the pass 0 hit, refraction wherever the part's
     translucency is above 0, as today. Only the plate and the topping
     reflect, and translucency differs per kind: a plate is never
     translucent, and a topping's `translucency` is its recipe's, not its
     material's (a palette `translucency` is read for layers alone). So
     validateRecipe() rejects a topping whose recipe `translucency` is
     above 0 while its material's `reflectionFadeMeters` is above 0.
   - A reflection of a reflection is never marched, and a reflected ray
     that runs out of steps counts as a miss.
2. **What the reflection adds.** shadeAt() calls RE_IndirectSpecular()
   once, as today, but with a radiance of `vec3(1.0)` into a scratch
   ReflectedLight, and takes its `indirectSpecular` as the single
   scattering, `specularWeight`. It then adds `specularWeight` times the
   environment radiance it computes today (`rimFilter * sheenShare *
   grazingShare * environmentRadianceAt(...)`) to its result: the same
   product, so the look is unchanged. It returns both, and the world-space
   shading normal of Decision 1, through `out` parameters,
   `environmentRadiance`, `shadingNormal` and `specularWeight`. main()
   keeps pass 0's three, as pass 1's own shadeAt() call overwrites them,
   then adds, where the reflected ray hits at a distance `d`:
   `fade * (hitWeight * hitLight - specularWeight * environmentRadiance)`,
   with `fade = exp(-d / fadeMeters)` and `hitWeight =
   min(specularWeight * gain, vec3(1.0))`, where `gain` is
   `PLATE_REFLECTION_GAIN` for the plate and 1 for the topping. The hit
   replaces the sheen's sky along that ray by the fade, so nothing is
   counted twice, and the total never drops below 0, as the sheen term is
   `specularWeight * environmentRadiance`, `fade` is at most 1 and
   `hitWeight` is at least `specularWeight`. The gain is a look, not
   physics, ruled at Manual QA so the plates reflect more, a china plate
   visibly even face-on. `hitLight` is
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
   | `foil` | `0.3` | a metal, roughness 0.3 |
   | `brushedGold`, `brushedCopper` | `0.12` | metals, roughness 0.45, distorted by wear |
   | `china` | `0.16` | glossy, dielectric, so Fresnel already dims it face-on |
   | `redChina`, `brazilYellowChina` | `0.08` | dropping off sooner |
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
   | `PLATE_REFLECTION_GAIN` | `2.0` | unitless, on the plate's specular weight for the hit, capped at 1 |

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
   frame cost rises on every plate and on two toppings. Manual QA 12 to
   14 record the render scale and frame time on the M4 against the live
   site, a frame time at a fixed scale on the M4 as a baseline for later
   changes, and the compile time, frame time and render scale on the
   Galaxy Z Flip4 against the live site, by Plan 22's methods.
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
  problem for a topping whose recipe `translucency` is above 0 while its
  material's `reflectionFadeMeters` is above 0 (Decision 1), and its doc
  comment lists the rule.
- `app/src/motion/cake-motion.js`: `reflectionFadeMeters` joins
  `PLATE_LENGTH_KEYS` and `TOPPING_LENGTH_KEYS`.
- `app/src/sdf/plate.js` and `app/src/sdf/topping.js`: declare
  `uniform float plateReflectionFadeMeters;` and
  `uniform float toppingReflectionFadeMeters;` beside their siblings, with
  a comment giving the unit.
- `app/src/sdf/cake.js`: the two uniforms in createCakeUniforms(), written
  by writeCakeUniforms() from the parts, clamped at 0 or above.
- It should resolve `#artemis-offering`'s plate and topping with fades of
  0.12 and 0.03, `#pancake`'s stone plate and missing topping with 0,
  `#1`'s cream topping, whose material gives no fade, with 0, and a
  missing plate with 0 (Agent QA 1, 2).
- It should keep every recipe valid, and reject a translucent topping of
  a reflecting material (Agent QA 1, 2).

**Agent QA**

- Do: `node --input-type=module -e 'import { resolveRecipe, validateRecipe } from "./app/src/cake/resolve.js"; import { RECIPES } from "./app/src/cake/recipes.js"; const a = resolveRecipe(RECIPES[7]); const p = resolveRecipe(RECIPES[5]); console.log(a.plate.reflectionFadeMeters, a.topping.reflectionFadeMeters, p.plate.reflectionFadeMeters, p.topping.reflectionFadeMeters, RECIPES.flatMap((r) => validateRecipe(r)).length);'`
  Expect: `0.12 0.03 0 0 0`. Today the first four print `undefined`;
  `RECIPES[7]` is `#artemis-offering` and `RECIPES[5]` is `#pancake`,
  which has no topping.
- Do: `node --input-type=module -e 'import { resolveRecipe, validateRecipe } from "./app/src/cake/resolve.js"; import { RECIPES } from "./app/src/cake/recipes.js"; const bad = structuredClone(RECIPES[7]); bad.topping.translucency = 0.5; const bare = resolveRecipe({ ...RECIPES[7], plate: null }); const cream = resolveRecipe(RECIPES[0]); console.log(validateRecipe(bad).length, bare.plate.reflectionFadeMeters, cream.topping.reflectionFadeMeters);'`
  Expect: `1 0 0`: the silver icing made translucent is the one problem,
  a missing plate resolves to 0, and so does `#1`'s cream topping, whose
  material gives no fade. Today it prints `0 undefined undefined`.
- Do: `grep -c "reflectionFadeMeters" app/src/cake/materials.js app/src/cake/resolve.js app/src/motion/cake-motion.js app/src/sdf/cake.js`
  Expect: a count above 0 for each file; today each is `0`.
- Do: `grep -c "ReflectionFadeMeters" app/src/sdf/plate.js app/src/sdf/topping.js`
  Expect: `1` and `1`.
- Do: `for f in app/src/cake/materials.js app/src/cake/resolve.js app/src/motion/cake-motion.js app/src/sdf/cake.js app/src/sdf/plate.js app/src/sdf/topping.js; do node --check "$f"; done`
  Expect: no output.

### Step 2: shadeAt() returns its environment radiance and specular weight

- `app/src/raymarch/fragment.js`: shadeAt() gains
  `out vec3 environmentRadiance`, `out vec3 shadingNormal` and
  `out vec3 specularWeight`, A-Z, after its existing parameters, and its
  doc comment names them. `shadingNormal` is its existing local of that
  name, the world-space normal it lights with, bent by plateBumpNormal()
  on a plate. Its RE_IndirectSpecular() call takes a radiance of
  `vec3(1.0)`, on a line of its own, into a scratch ReflectedLight;
  `specularWeight` is that scratch's `indirectSpecular`;
  `environmentRadiance` is today's tinted radiance; the product of the two
  is added to `reflectedLight.indirectSpecular`, before the cavity
  occlusion scales it, as today. main() passes three locals it ignores
  for now.
- It should leave the sheen as on the live site wherever no reflection
  or bounce reaches, such as each cake's top (Manual QA 7).
  _(the only observable behaviour is no change)_

**Agent QA**

- Do: `grep -c "RE_IndirectSpecular(" app/src/raymarch/fragment.js`
  Expect: `1`.
- Do: `grep -c "vec3(1.0),$" app/src/raymarch/fragment.js`
  Expect: `3`: the two `mix()` calls' `vec3(1.0),` lines, `2` before the
  change, and the new radiance argument.
- Do: `node --check app/src/raymarch/fragment.js`
  Expect: no output.

### Step 3: The reflected ray

- `app/src/raymarch/fragment.js`:
  - the constants of Decision 4, commented as the march's are;
  - main()'s loop, per Decision 1: after a pass 0 hit, the pass 1 set-up
    chooses refraction wherever the translucency is above 0, as today,
    or else reflection where the hit material's fade is above 0
    (`plateReflectionFadeMeters` for the plate,
    `toppingReflectionFadeMeters` for the topping, 0 for all else); it
    keeps pass 0's `environmentRadiance`, `shadingNormal` and
    `specularWeight` in locals of their own, as `surface` keeps pass 0's
    light; a reflection sets `origin`, `direction`, `startMeters` 0,
    `endMeters`, `hidden` `HIDE_NONE`, the camera march's `stepFactor`
    and `maxSteps` `REFLECTION_MARCH_STEPS`;
  - the flame branch keeps pass 0's early return and, in a reflection
    pass, sets the hit's light to flameRadianceAt() instead, so normalAt()
    and shadeAt() keep one call site each;
  - a reflection pass's hit adds Decision 2's term to `outgoingLight`,
    and a translucent pass still calls throughTranslucent();
  - the file's doc comment gains a bullet on the reflection, and main()'s
    comment on its two passes, which says pass 1 runs only beneath a
    translucent part, says it may also march a reflection.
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
- It should add nothing for a cake with no plate (Agent QA 2). Every
  recipe has a plate, and the reveal shows it first, so no browser step
  can show this.

**Agent QA**

- Do: `grep -c "PLATE_BOUNCE_IRRADIANCE\|PLATE_BOUNCE_HEIGHT_METERS" app/src/raymarch/fragment.js`
  Expect: `4`: two definitions and two uses.
- Do: `grep -c "plateBoundRadiusMeters > 0.0" app/src/raymarch/fragment.js`
  Expect: `2`: boundSpan()'s guard, `1` before the change, and the
  bounce's.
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
candles' wax and flames reflected in its icing, and every other cake as
on the live site but for its plate's reflection and the plate's colour
bounced onto its sides.

## Manual QA

Preconditions: from the repo root, run `npx serve app -p 2222`. Open
`http://localhost:2222/#artemis-offering` in Chrome on the M4 MacBook with
the dev tools console open, and hard-reload. Keep the live site,
`https://richplastow.com/sdf-cake/`, open at the same hash in a second
window of the same size, to compare. Turn off any extension that rewrites
page colours, such as Dark Reader. Steps 12 to 14 use
[Plan 03's frame-time snippet](./03-frame-budget.md#manual-qa).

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
     honey layer refracts the flatbread beneath as the live site shows it,
     but for the copper's warmth on the lower layers (Step 4).
5. **Do:** Reload at `#sachertorte`, whole, and look at the china plate
   from the view at load and from low down.
   - **Expect:** A soft reflection of the dark glaze near the cake's foot,
     stronger from low down; the glaze as on the live site, but for a
     slight lightening towards its foot, the china's bounce (Step 4).
6. **Do:** Reload at `#pancake`, `#banh-bo`, `#2` and `#custard-pie` in
   turn, whole, and compare each with the live window.
   - **Expect:** The stone, earthenware and paper plates reflect nothing
     and look as on the live site. Each cake's top is identical; its sides
     take a tint of its plate's colour, strongest at the foot and about
     halving every 2 cm upwards: grey on `#pancake`, brown on `#banh-bo`,
     blue on `#2` and cream on `#custard-pie` (Step 4).
7. **Do:** Reload at `#1`, `#3` and `#5` in turn, whole, and compare each
   with the live window, the top of each cake first.
   - **Expect:** Each cake's top, which faces up and takes no bounce,
     identical to the live window, its sheen and highlights included. The
     sides take the plate's colour towards the foot, as in step 6; the
     china plates of `#1` and `#3` faintly mirror the cake's foot, and the
     foil of `#5` mirrors the marzipan.
   - **Why:** Step 2 reworks the sheen's maths; a change on a top is a
     defect.
8. **Do:** On `#artemis-offering`, press Right through every eaten step,
   and drag to look at the cut face from low down.
   - **Expect:** The cut face and the plate's floor inside the cut are
     mirrored in the gold; nothing flickers as a slice disappears.
9. **Do:** On `#pancake`, whole, change the hash in the address bar to
   `#artemis-offering`, press Enter, and watch the change.
   - **Expect:** The gold plate's reflection grows in as the stone plate
     turns to gold over the transition, with no pop.
10. **Do:** Reload at `#4`, whole, and at `#bolo-formigueiro`, whole;
    repeat in Dark Mode (the colour-scheme cycle).
    - **Expect:** The sponge's sides warm red on `#4` and yellow on
      `#bolo-formigueiro`, strongest at the foot and about halving every
      2 cm upwards, in both modes and not glaring in Dark Mode; the tops
      unchanged.
11. **Do:** In device mode, set a phone viewport in portrait, then
    landscape, then drag-resize a desktop window, on `#artemis-offering`.
    - **Expect:** Reflections keep their place on the plate at every
      size; nothing stretches.
12. **Do:** With `app/src/main.js` as shipped (`IS_RENDER_SCALE_ADAPTIVE`
    `true`, as on the live site), hard-reload the local window at
    `#artemis-offering`, whole, at the view at load, wait 40 seconds, read
    the render scale with
    `(c => c.width / c.clientWidth)(document.querySelector("canvas.scene"))`
    and run the frame-time snippet; repeat at `#sachertorte`; then do the
    same in the live window at both hashes.
    - **Expect:** Eight figures, a scale and a frame time per window and
      cake, like for like; the local scales at or below the live ones, as
      reflections cost frame time. Noted for the Lead Developer's `done`
      Audit entry. This informs and does not gate.
13. **Do:** In the local window only, set `IS_RENDER_SCALE_ADAPTIVE` to
    `false` in `app/src/main.js` and `START_RENDER_SCALE` to `2` in
    `app/src/scene/render-scale.js`, hard-reload at `#artemis-offering`,
    whole, at the view at load, and run the frame-time snippet; repeat at
    `#sachertorte`. Restore both values.
    - **Expect:** A scale of 2 and two frame times, noted for the `done`
      Audit entry. At a fixed scale the frame time shows the true cost,
      which the adaptive scale hides; the live site cannot be set so, so
      these figures set a baseline for later changes, as Plan 22's step 6
      did. This informs and does not gate.
14. **Do:** On the Galaxy Z Flip4, served as
    [Plan 23's Manual QA](./23-mobile-compile.md#manual-qa) sets
    out, hard-reload `#artemis-offering` five times, then run the
    frame-time snippet and read the render scale; then do the same once
    on the live site at the same hash.
    - **Expect:** The cake each time; the console's
      `compiled and linked in … ms` noted against Plan 23's 2.2 to 2.4 s,
      and the frame time and scale noted against the live site's. A
      compile time more than about a quarter longer is raised with the
      Lead Developer (Decision 7).

**Looks wrong, but isn't:** a reflection stops dead a short way from the
cake, where the fade's cutoff ends the march; a shorter fade makes the
edge softer, a longer one costs more steps. And a rough metal reflects
the cake as sharply as a mirror would: one ray cannot blur, so only the
fade softens it (Decision 3). A translucent layer, such as the honey,
shows opaque in a reflection: the reflected ray's hit is shaded, never
refracted (Decision 1).

## Audit

- **2026-12-04T21:10:00Z** — **drafted**: one reflected ray as main()'s
  pass 1, blended by Three.js's single scattering and faded per material
  through a new `reflectionFadeMeters` palette field; the plate's colour
  bounced onto the cake as a fake irradiance; split out of the backlog
  item of 28 November 2026, whose depth-of-field half became its own
  item. Fade distances, step limit and bounce values proposed by the
  agent as first guesses.
- **2026-12-04T21:33:34Z** — **reviewed**: round 1, no Major findings. Verified r187's RE_IndirectSpecular_Physical() (radiance times single scattering, lines 701 to 725) and getHemisphereLightIrradiance()'s ground weight; marched test rays in a throwaway port of the gold plate, a coated stack and a candle (grazing views, the cake's foot, dents tilted ±20° and ±35°, the plate's sweep), with no ray re-hitting its own surface and every inward bump marching nothing; Decision 2's total stays at or above 0; about 200 of 224 uniform vectors after; all mutants of the new pure logic caught once Agent QA was extended. Fixed: validateRecipe()'s rule now checks the topping's recipe `translucency`, as a palette `translucency` is read for layers alone (Decision 1, Step 1); shadeAt() also returns its `shadingNormal`, and main() keeps pass 0's three outputs (Decision 2, Steps 2 and 3); refraction takes precedence over reflection; Step 1 Agent QA 1 extended and Agent QA 2 added; Step 2's count stated as `3`; Step 4's `#5` criterion replaced, as every recipe has a plate, with a guard grep; Manual QA 4 to 7 and 10 say what the bounce changes; Manual QA 9 starts from `#pancake` by a hash edit; Manual QA 12 split into a like-for-like comparison and a local fixed-scale baseline (13), figures for the `done` entry; Manual QA 14 measures the live site too; Done when reworded; a note on translucent parts in reflections.
- **2026-12-04T21:39:44Z** — **implemented**: Steps 1 to 5. `materials.js` gains `reflectionFadeMeters` on Decision 3's eight entries and in the palette's comment; `resolve.js` resolves it for the plate and the topping, 0 when missing, and validateRecipe() rejects a translucent topping of a reflecting material; `cake-motion.js` springs it as a plate and topping length; `plate.js`, `topping.js` and `cake.js` declare and write `plateReflectionFadeMeters` and `toppingReflectionFadeMeters`, clamped at 0; `fragment.js`: shadeAt() takes three `out` parameters and weights the sheen by a unit-radiance RE_IndirectSpecular() into a scratch ReflectedLight, main()'s pass 1 marches the reflected ray from the plate or topping after refraction is ruled out, flames seen in it take their own light, and the plate's colour is bounced onto every other part before RE_IndirectDiffuse(); `npm run build` rewrote `docs/`, which also brings `docs/index.html` into line with `app/index.html`, stale since plan 30's commit. main() keeps pass 0's environment radiance and specular weight in locals; the shading normal is read in pass 0's own set-up, so it needs none. Every Step 1 to 5 Agent QA line gave its `Expect:` (`0.06 0.03 0 0 0`, `1 0`, counts 9, 8, 2, 2 and 1, 1; `1`, `3`; `4`, `5`; `4`, `2`; `docs/shaders.js:1`, `docs/main.js:0`), Steps 2 to 4's greps failing before their work for the expected reason (`2`, `0`, `4`, `0`, `1`); Step 1's were not run before its work. Manual QA unchanged: each step's hash, plate and topping checked against `recipes.js`.
- **2026-12-04T21:39:50Z** — **verified**: agent checks pass: 7 changed modules and `rollup.config.js` parse, no line over 80 columns, `/` and the 7 changed files served 200 by the Lead Developer's server on 2222 (pid 29070), `docs/` served 200 for `/`, `/main.js` and `/shaders.js` on 2223 by a server started and stopped for the check, vendored Three.js and font checksums match their READMEs twice each, the build deterministic with `docs/vendor` and `docs/styles` matching, its only warning the known circular dependency; browser not run.
- **2026-12-04T21:45:36Z** — **quality-checked**: round 1. Fixed: Step 1 Agent QA 2 and its criterion now also print `#1`'s cream topping's fade, expecting `1 0 0`, as a mutant dropping resolveTopping()'s `?? 0` survived every check (a topping of a material with no fade would resolve `undefined`, spring to NaN and write a NaN fade to the shader); no code changed. Deferred: a topping moving between `#2`'s translucent berry coulis and the ganache of `#4` or the silver icing of `#artemis-offering` (a hash jump, or `#2` to `#3` to `#4` within about 10 s) pops its reflection, as `toppingTranslucency` springs on COLOR_SPRING, never exactly reaches 0, and main() refracts wherever it is above 0: the reflection is gated off until the float underflows, about 9 to 11 s, then appears at once, and going back it vanishes in one frame; a fix (refract above a small translucency threshold, and ramp the reflection's term in below it) changes Decision 1's rule, so it is the Lead Developer's call; `app/index.html`'s inline `style="margin-top: 1.5rem;"` on the Settings `<h2>`, carried into `docs/index.html`, is pre-existing, the Lead Developer's own, and not this plan's. Verified fine: the changed GLSL read for compile errors (every `out` argument an lvalue, shadeAt()'s three outputs written on its one path, no read of an unset output on a flame, miss or reflection path, types and declarations in order); shadeAt()'s sheen equal to today's product, r187's RE_IndirectSpecular_Physical() linear in its radiance with an irradiance of 0 (lines 695 to 735) and getHemisphereLightIrradiance()'s ground weight re-checked; pass 1's precedence of refraction, the reflection's origin within the 2 mm bound margin so boundSpan()'s exit stays ahead, the fade's division guarded; resources, resize and motion untouched, no allocation added to writeCakeUniforms() or the springs; Decision 3's eight materials; mutants of validateRecipe()'s rule (`>=`, the material's translucency, a flipped fade test) and of a missing plate's 0 caught; agent checks 1 to 6 pass, Rollup's only warning the known circular dependency, `/` and the 7 changed files served 200 by the Lead Developer's server on 2222 (pid 29070, started Fri 4 Dec 09:21:46 2026), `docs/` served 200 for `/`, `/main.js` and `/shaders.js` on 2223 by a server started and stopped for the check (pids 80413 and 80432); browser not run.
- **2026-12-04T22:18:55Z** — **ruled**: at Manual QA, which passed, the Lead Developer asked for more reflective plates, longer and stronger: every plate's `reflectionFadeMeters` doubled (foil 0.3, brushedGold and brushedCopper 0.12, china 0.16, redChina and brazilYellowChina 0.08), and a new `PLATE_REFLECTION_GAIN` of 2.0 raises the plate's weight on its reflected hit, capped at 1 per channel (Decisions 2, 3 and 4; Step 1's criterion and Agent QA 1 now expect `0.12`). The topping-reflection pop on the `#2` to `#4` route, found by the quality check, is accepted as it stands.
- **2026-12-04T22:18:55Z** — **implemented**: the ruling, by the orchestrator: six fades in `materials.js`; `PLATE_REFLECTION_GAIN` and a `reflectionGain` local in `fragment.js`, the blend now `fade * (hitWeight * hitLight - specularWeight * environmentRadiance)`; `npm run build` rewrote `docs/`.
- **2026-12-04T22:18:55Z** — **verified**: Step 1 Agent QA 1 prints `0.12 0.03 0 0 0`; the five-pattern call-site grep prints `5`; `node --check` and the 80-column check print nothing for both files; the build is deterministic, Rollup's only warning the known circular dependency; vendor and styles copies match and the Three.js checksums match the README; `fragment.js` served 200 on 2222. The browser was not run: the ruling's look is unchecked.
- **2026-12-04T22:19:05Z** — **done**: passed the Lead Developer’s manual QA, with the topping-reflection pop accepted and the longer, stronger plate reflections ruled at QA folded in (not seen in a browser since); moved to plans/done/.
