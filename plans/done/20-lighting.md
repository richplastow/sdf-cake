---
title: Lighting for dark glazes and metal plates
description: Adds an environment sheen and an unshadowed back light, so dark chocolate reads on a light page and metal plates shine at the view at load.
type: plan
---

## Context

- Delivers lighting that lets a dark chocolate cake be read on the light
  page, and a metal plate shine from the view at load, not only when
  tipped towards the key light.
- The causes, read in shadeAt() in `docs/src/raymarch/fragment.js` and
  `docs/src/scene/lights.js` on 2026-11-26 and not yet confirmed in the
  browser: shadeAt() calls RE_Direct() for the key light and
  RE_IndirectDiffuse() for the hemisphere, and never
  RE_IndirectSpecular(), so a surface gets specular light from the key
  light's direction alone. A metal's diffuse is 0, its
  `diffuseContribution` being the albedo times 1 less the metalness, so
  a metal plate is black wherever the key light's highlight does not
  fall, and a glossy dark glaze shows one small highlight and no sheen.
  At the view at load, 22° above the table, a flat plate mirrors the
  space behind the cake at 22°, where no light is: the key light sits in
  front, 47° up.
- Builds on [Plan 02](./02-plate-and-layers.md)'s lights and
  [Plan 11](./11-cast-shadows.md)'s marched shadows; follows
  [Plan 19](./19-plate-textures.md), so the sheen is judged over the wear.
- Rests on Three.js r187's
  [lights_physical_pars_fragment.glsl.js](https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js),
  whose RE_IndirectSpecular_Physical(radiance, irradiance,
  clearcoatRadiance, geometryPosition, geometryNormal, geometryViewDir,
  geometryClearcoatNormal, material, reflectedLight) adds the radiance
  times the single scattering as indirect specular, and the diffuse times
  the irradiance over π as indirect diffuse (verified 2026-11-26); and on
  [WebGLLights.js](https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/webgl/WebGLLights.js),
  which sorts shadow-casting and textured lights first and otherwise
  keeps scene order (verified 2026-11-26).
- Light Mode and Dark Mode, added at the Lead Developer's request on
  2026-11-28: in Light Mode the scene is brighter and a little flatter,
  for a neutral, daytime feel; in Dark Mode it is moodier, so the
  specular highlights pop. The lighting follows a switch of scheme, as
  the page's CSS does, without a reload.

## Decisions

1. **A procedural environment, no texture.** environmentRadianceAt() in
   the fragment shader gives the light a reflected ray sees: the
   hemisphere's sky and ground colours mixed by the reflected direction's
   height along the hemisphere light's `direction`, blurred towards their
   mean by the roughness, plus a window: `ENVIRONMENT_WINDOW_RADIANCE`
   1.5 times `pow(max(dot(reflected, window), 0), sharpness)`, the
   sharpness `ENVIRONMENT_WINDOW_SHARPNESS`, 8, the window above and
   behind the viewer along the key light's `direction`. The reflected
   ray and both directions are in view space, where Three.js keeps its
   lights and where they ride the rig with the camera, so the cake's
   turn needs no conversion. A broad highlight metals and
   glazes show from most angles. No environment map, so no asset and no
   PMREM, per CLAUDE.md's
   [minimum dependencies](../../CLAUDE.md#critical-absolute-minimum-dependencies).
   First guesses, to tune by eye.
2. **It is handed to Three.js's own chunk.** shadeAt() calls
   RE_IndirectSpecular() with that radiance, an irradiance of
   `vec3(0.0)` and a clearcoat radiance of `vec3(0.0)`: the hemisphere's
   irradiance already goes to RE_IndirectDiffuse(), and passing it again
   would count the diffuse twice. With the irradiance 0, the chunk adds
   the radiance times the single scattering and nothing else (verified
   2026-11-28). The reflected direction is `reflect(-geometryViewDir,
   geometryNormal)`, both already in view space, and the hemisphere's
   and key light's directions are view-space uniforms
   (`hemisphereLights[0].direction`, `directionalLights[0].direction`),
   so no uniform or per-frame write is added.
3. **A back light.** A second DirectionalLight, its colour per scheme
   (Decision 7), `BACK_LIGHT_INTENSITY` 1.2, at `BACK_LIGHT_POSITION`
   `[-0.6, 0.45, -1]` in the rig: left, low and behind the cake, so a
   flat plate mirrors it towards the viewer at the view at load, and it
   rims a dark cake. Only the first directional light marches a shadow:
   the shadow call is guarded by `UNROLLED_LOOP_INDEX == 0`, which
   Three.js's loop unroller replaces with the index (r187
   WebGLProgram.js, verified 2026-11-26); the key light is added to the
   rig before the back light, and the sort in Context's WebGLLights.js
   line moves neither (neither light casts a shadow or carries a map,
   and the sort is stable), so the key is index 0.
4. **Tone mapping and exposure stay.** If the scene brightens too far,
   the fill's intensity is the lever, by eye.
5. **No performance step.** The environment adds a few operations at
   the hit, and the back light one RE_Direct() per hit with no shadow
   march. Nothing but the key light's march reads the field: the
   environment and the back light are analytic. The back light adds 2
   fragment uniform vectors to a shader already over WebGL 2's guaranteed
   224, so the packing stays with the
   [Uniform budget](../todo/backlog/20261127-uniform-budget.md) backlog item; the
   plate light (Decision 8) adds 2 more, the sponge shade tint 1, the plate
   fill light (Decision 9) 2 and the topping's rim magenta (Decision 9) 1.
6. **Light Mode lights the scene brighter and flatter.** The scene reads
   the scheme as the page does: `color-scheme: light dark` and
   light-dark() in `docs/styles/main.css` follow the preferred scheme,
   which `matchMedia("(prefers-color-scheme: dark)")` reports, and its
   `change` event switches the lighting without a reload. Dark Mode keeps
   the intensities of `docs/src/scene/lights.js` and Decision 3 as they
   stand. Light Mode multiplies the hemisphere fill's intensity by
   `LIGHT_MODE_FILL_SCALE` 1.4, and the key, back and plate lights' by
   `LIGHT_MODE_DIRECT_SCALE` 1.1, both unitless, so the ambient share
   rises most.
   environmentRadianceAt() reads the sky and ground from the hemisphere
   light's uniform, so its sheen follows the fill; the window's radiance
   stays. A switch blends the intensities linearly over
   `COLOR_SCHEME_TRANSITION_SECONDS` 0.3, scaled by the time elapsed in
   the animation loop, in every browser and under reduced motion alike,
   since it fades light and moves nothing; the page loads in its scheme
   with no blend. The blend's step, stepColorSchemeBlend(blend,
   deltaSeconds, isLight), is a pure function in a new
   `docs/src/scene/color-scheme.js`, which imports nothing from Three.js,
   so node can run it: it moves `blend` towards 1 for Light Mode, or 0
   for Dark Mode, by `deltaSeconds` over the transition's duration,
   clamped to 0 to 1. The scales are first guesses, to tune by eye.
7. **Each scheme tints the sheen and the back light; metals keep a
   share.** The sheen reflects a world, and a white one does not exist
   at night, so a new `vec3` uniform, `sheenTint`, multiplies
   environmentRadianceAt()'s whole result, sky, ground and window. Light
   Mode tints the sheen `LIGHT_MODE_SHEEN_TINT` `0xffe2c4`, a warm white,
   so the Sachertorte keeps its chocolatey warmth, and Dark Mode
   `DARK_MODE_SHEEN_TINT` `0x6e1c12`, a deep dull red, so the food glows
   by a warm night light. The back light's colour follows:
   `LIGHT_MODE_BACK_LIGHT_COLOR` `0xffcaa6`, a reddish white, and
   `DARK_MODE_BACK_LIGHT_COLOR` `0x6e1c12`, the same deep dull red; its
   intensities stand. The four colours are in `lights.js`; hex colours
   are sRGB, which `Color` converts to linear, and setLightsForColorScheme()
   blends them with `Color.lerpColors()` (r187, verified 2026-11-28) over
   the same blend and fade as the intensities, into scratch `Color`s
   made once, and the `sheenTint` uniform's own `Color`, so the
   per-frame path allocates nothing. The shader's `sheenTint` is a
   linear `vec3`. A metal plate keeps only `METAL_SHEEN_SHARE` 0.05
   (unitless) of the sheen and the back light, which flattened its
   metallic look: `sheenShare`, `mix(1.0, METAL_SHEEN_SHARE, metalness)`,
   scales the environment radiance, and the back light's direct light,
   every directional light but the first, so a china plate, with a
   metalness of 0, is unchanged and the key light is never scaled.
   `cakeMetalnessOf()` is 0 for every layer, topping and decoration,
   and the plate's metalness for the plate alone, so only a plate
   is scaled. Declared before the unrolled loop and assigned inside
   it, as `share` is. First guesses, to tune by eye.
8. **A plate light, a neutral fill sky and a tinted sponge shade.** The
   Lead Developer's second set of rulings: metal plates still suffered
   from the sheen, so `METAL_SHEEN_SHARE` falls to 0.05 (Decision 7).
   - **The plate light** is a third DirectionalLight, `PLATE_LIGHT_COLOR`
     `0xfff4e6` (the key's warm white, in both schemes),
     `PLATE_LIGHT_INTENSITY` 2, scaled by `LIGHT_MODE_DIRECT_SCALE`,
     at `PLATE_LIGHT_POSITION` `[0.25, 0.4, -1]` in the rig: behind the
     cake, about 21° up and a little right of centre, shining forwards,
     where a flat plate seen from the view at load, 22° above the table,
     mirrors it towards the viewer. (Its first position, behind the
     viewer, gave no shine on a flat face: ruled 2026-11-28.) It is added to the rig after the back light, so it is
     directional index 2 (the sort of Decision 3 keeps scene order), casts
     no shadow, and is an addition to the key, not a replacement. In the
     directional loop its `share` is the hit's metalness, set under
     `UNROLLED_LOOP_INDEX >= 2` (Decision 9 added the plate fill light as
     index 3) and assigned, never declared, in the loop (Decision 7): `cakeMetalnessOf()` is 0 everywhere but a metal
     plate, so china and every cake surface never see it. It adds 2
     fragment uniform vectors (Decision 5). First guesses, to tune by
     eye.
   - **Light Mode's back light** is a little redder
     (`LIGHT_MODE_BACK_LIGHT_COLOR`, Decision 7); Dark Mode's red stays.
   - **No china plate sees the back light**, whose tint turned white
     plates cream: on a plate hit the back light's share, `backShare`,
     is also multiplied by the metalness, so china takes none and a metal
     plate keeps its 5% (Decision 7).
   - **The cheesecake's filling keeps its colour** under the neutral
     sky: the `cheesecake` material in `docs/src/cake/materials.js` goes
     from `#f5e6c8` to `#ece7d2`, the old colour times the old sky over
     the new, per channel in linear space.
   - **The fill's sky is neutral white**, `FILL_SKY_COLOR` `0xe8e8e8`,
     not `0xdfe9f3`, at the old sky's luminance (about 0.8 linear), so
     the scene's brightness holds. The sheen reflects the same sky.
   - **A sponge shade tint**, per cake, in both schemes, so shade turns
     richer, not simply darker. A new `vec3` uniform, `spongeShadeTint`,
     of three linear (not sRGB) multipliers of luminance about 1,
     multiplies the hemisphere irradiance that shadeAt() passes to
     RE_IndirectDiffuse(), which fills shaded areas. It applies to a
     sponge layer, which the shader tells from a cream, glaze or jam
     layer by its crumb: its hole strength `layerCrumbs[slot].x`, 0 for
     every non-sponge material in `docs/src/cake/materials.js`, faded in
     as the occlusion is, by `min(holeStrength / AO_FADE_STRENGTH, 1.0)`.
     The plate, the topping and the decorations are never tinted.
     A recipe's optional `spongeShadeTint` is resolved in
     `docs/src/cake/resolve.js` with the default
     `DEFAULT_SPONGE_SHADE_TINT` `[1.25, 0.92, 0.78]`, a warm red, and
     `banh-bo` gives `[0.7, 1.05, 1.25]`, an aqua blue, for a navy-green
     shade on its green sponge. It travels as the cake's `wonky` phases
     do: three springs on the colour spring in
     `docs/src/motion/cake-motion.js`, so it eases between cakes, written
     by writeCakeUniforms() into a `Float32Array(3)` uniform, clamped at
     0 and above. First guesses, to tune by eye.
9. **A magenta rim filter, and a second plate light.** The Lead Developer's
   fourth set of rulings: in Light Mode the yellow-orange back light turns
   the pink icing stale, so pink and chocolate icing should reject the
   yellow and take a red or magenta rim; and the tall rim of the
   pepionkh-honey-cake looks dark in both schemes, where its walls face
   the camera. Both are first guesses, to tune by eye.
   - **A rim filter per material.** A material in
     `docs/src/cake/materials.js` may give an optional `rimMagenta`,
     unitless, 0 (the default, unfiltered) to 1. The shader multiplies the
     back light's light and the environment sheen by
     `rimFilter`, `mix(vec3(1.0), RIM_MAGENTA_FILTER, rimMagenta)`, with
     the GLSL constant `RIM_MAGENTA_FILTER` `vec3(1.2, 0.5, 0.85)`
     (linear, unitless): it takes most of the green and some of the blue,
     so a yellow-orange rim turns red-magenta, while Dark Mode's deep red
     barely changes. Both schemes. The key and plate lights are
     untouched. `rimFilter` is declared before the unrolled loop, from
     `cakeRimMagentaOf(materialId)`; the loop's `share` is now a `vec3`,
     `backShare * rimFilter` for the back light, `vec3(metalness)` for the
     plate lights and `vec3(...)` of the key's shadow share, assigned in
     the loop, never declared.
   - **Which materials.** `strawberryIcing` (the Victoria sponge's, `#3`'s
     topping) alone, at 1. The chocolate glazes and ganaches took it
     first, and looked wrong in Light Mode (ruled 2026-11-28), so they
     keep the warm rim.
   - **The route.** It travels as the layer's and the topping's other
     surface numbers do: `rimMagenta` is resolved by
     `docs/src/cake/resolve.js` (a layer's and the topping's, 0 for a
     missing part), springs on the colour spring through
     `LAYER_SURFACE_KEYS` and `TOPPING_SURFACE_KEYS` in
     `docs/src/motion/cake-motion.js`, so it eases between cakes, and
     `writeCakeUniforms()` clamps it to 0 to 1: a layer's into the fourth
     number of its `layerInclusionWeights` entry, which becomes a
     `vec4` array in place of a `vec3` one (a `vec3` array takes a whole
     vector a slot anyway, so it costs no uniform vector), and the
     topping's into a new `float` uniform, `toppingRimMagenta`, 1 vector.
     `cakeRimMagentaOf(materialId)` reads either; the plate and the
     decorations give 0. The layer's value applies across the whole layer,
     inclusions and filled holes included.
   - **A plate fill light.** A fourth DirectionalLight, `plateFill`, at
     `PLATE_FILL_LIGHT_POSITION` `[-0.25, -0.4, 1]` in the rig (metres:
     left, below, in front), diametrically opposite the plate light, at
     `PLATE_FILL_LIGHT_INTENSITY` 0.49, a quarter of the plate light's 2
     (1.4 at first, ruled too bright on 2026-11-28),
     in `PLATE_LIGHT_COLOR`, scaled by `LIGHT_MODE_DIRECT_SCALE`,
     unshadowed. At the view at load, 22 degrees above the table, a
     vertical wall that faces the camera mirrors the view down and towards
     the front, about 22 degrees below the horizon, so the light belongs
     there. A face turned from it, such as a flat plate's top, takes
     nothing, as RE_Direct() scales by `saturate(dotNL)`. It is added to
     the rig after the plate light, so it is directional index 3, and its
     `share` is the hit's metalness as the plate light's is, under
     `UNROLLED_LOOP_INDEX >= 2`: only a metal plate sees it. It adds 2
     fragment uniform vectors (Decision 5).
   - **Artemis' plate.** Its shallow gold dish, 10 mm of sweep and a 3 mm
     lip on a 4 mm edge, has few walls that face the camera: only the near
     lip and edge catch the plate fill light, and the far inner slope,
     tilted about 22 degrees towards the camera, is at about 90 degrees to
     it (N dot L near 0), so the plate should look as it did.

## Steps

### Step 1: The back light

- `docs/src/scene/lights.js`: the back light, after the key, its colour
  per scheme (Decision 7).
- `docs/src/raymarch/fragment.js`: the shadow march for index 0 alone.
- It should rim the chocolate drip cake with a warm light, a little
  reddish in Light Mode and deep red in Dark Mode, and light the china
  plate's far side a little (Manual QA 1, 6).
- It should leave a metal plate only 5% of the back light (Manual QA
  3).
- It should keep the key light's shadows as they are (Manual QA 4).

**Agent QA**

- Do: `grep -c "UNROLLED_LOOP_INDEX == 0" docs/src/raymarch/fragment.js`
- Expect: `1`.

### Step 2: The environment sheen

- `docs/src/raymarch/fragment.js`: environmentRadianceAt(), tinted by
  `sheenTint`, the RE_IndirectSpecular() call of Decision 2, scaled by
  `sheenShare`, and the header comment's list of the chunks the shading
  calls.
- `docs/src/scene/quad.js`: the `sheenTint` uniform (Decision 7).
- It should give the Sachertorte's glaze and the chocolate drips a
  sheen that shows their shape on the light page (Manual QA 1, 2).
- It should make the gold and copper plates shine at the view at load,
  their metallic look kept, with only 5% of the sheen (Manual QA 3).
- It should tint the sheen warm in Light Mode, so the Sachertorte is not
  icy, and a deep dull red in Dark Mode (Manual QA 1, 6).
- It should not double the hemisphere's diffuse (Manual QA 5).

**Agent QA**

- Do: `grep -c "RE_IndirectSpecular(" docs/src/raymarch/fragment.js`
- Expect: `1`.
- Do: `grep -c "METAL_SHEEN_SHARE" docs/src/raymarch/fragment.js`
- Expect: `2`, its definition and its use in `sheenShare`.
- Do: `grep -c "METAL_SHEEN_SHARE = 0.05" docs/src/raymarch/fragment.js`
- Expect: `1`.
- Do: `grep -c "sheenTint" docs/src/raymarch/fragment.js docs/src/scene/quad.js docs/src/scene/lights.js`
- Expect: `2`, `2` and `3`.
- Do: `for f in docs/src/raymarch/fragment.js docs/src/scene/lights.js; do node --check "$f"; done`
- Expect: no output.
- Do: the CLAUDE.md [agent checks](../../CLAUDE.md#agent-checks) 2 to 4.
- Expect: as each states.

### Step 3: Light Mode and Dark Mode lighting

- `docs/src/scene/color-scheme.js` (new):
  `COLOR_SCHEME_TRANSITION_SECONDS` and stepColorSchemeBlend(), per
  Decision 6.
- `docs/src/scene/lights.js`: `LIGHT_MODE_FILL_SCALE`,
  `LIGHT_MODE_DIRECT_SCALE`, the four scheme colours of Decision 7, and a
  function that sets the three lights' intensities, the back light's
  colour and the `sheenTint` uniform's colour for a blend, 0 Dark Mode
  to 1 Light Mode, allocating nothing.
- `docs/src/main.js`: the `prefers-color-scheme` query and its `change`
  listener, and the blend stepped and applied each frame, with the
  `sheenTint` uniform's value.
- It should light the scene brighter and flatter in Light Mode than in
  Dark Mode, the fill rising most (Manual QA 8).
- It should follow a switch of scheme without a reload, fading over about
  300 ms (Manual QA 8), the back light's and the sheen's colours with
  it.
- It should load in the scheme's own lighting, with no fade (Manual QA
  8).

**Agent QA**

- Do: `node --input-type=module -e 'import { stepColorSchemeBlend as s } from "./docs/src/scene/color-scheme.js"; console.log([s(0, 0.15, true), s(0, 0.6, true), s(1, 0.15, false), s(0.2, 1, false), s(0.5, 0, true), s(0.25, 0.075, true), s(0.75, 0.075, false)].join(","));'`
- Expect: `0.5,1,0.5,0,0.5,0.5,0.5`.
- Do: `grep -c "prefers-color-scheme: dark" docs/src/main.js`
- Expect: `1`.
- Do: `node --check` on `docs/src/scene/color-scheme.js`,
  `docs/src/scene/lights.js` and `docs/src/main.js`, and the CLAUDE.md
  [agent checks](../../CLAUDE.md#agent-checks) 2 to 4.
- Expect: as each states.

### Step 4: The plate light

- `docs/src/scene/lights.js`: the plate light and its constants
  (Decision 8), `createLights()` returning it, and
  setLightsForColorScheme() scaling its intensity.
- `docs/src/main.js`: the plate light added to the rig after the back
  light.
- `docs/src/raymarch/fragment.js`: its `share`, the hit's metalness, for
  directional indices from 2 (Step 6 adds index 3).
- It should add a highlight to the gold and copper plates in both
  schemes, and leave china and every cake surface as they were (Manual QA
  9).

**Agent QA**

- Do: `grep -c "new DirectionalLight" docs/src/scene/lights.js`
- Expect: `4`.
- Do: `grep -c "UNROLLED_LOOP_INDEX >= 2" docs/src/raymarch/fragment.js`
- Expect: `1`. (Step 6 widened `== 2`, which now matches nothing.)
- Do: `grep -c "UNROLLED_LOOP_INDEX == 0" docs/src/raymarch/fragment.js`
- Expect: `1`.
- Do: `grep -n "vec3 share;" docs/src/raymarch/fragment.js`
- Expect: one line, before `#pragma unroll_loop_start`, none inside the
  loop. (`float share = 1.0;`, in lightShareAt(), is another function's
  own variable.)
- Do: `grep -c "lights.plate," docs/src/main.js`
- Expect: `1`.

### Step 5: The neutral sky and the sponge shade tint

- `docs/src/scene/lights.js`: `FILL_SKY_COLOR` `0xe8e8e8` and
  `LIGHT_MODE_BACK_LIGHT_COLOR` `0xffcaa6`.
- `docs/src/raymarch/fragment.js`: shadeAt() multiplies the irradiance
  passed to RE_IndirectDiffuse() by a tint faded in with the layer's
  hole strength.
- `docs/src/sdf/cake.js`: the `spongeShadeTint` GLSL uniform, its
  `Float32Array(3)` and its write.
- `docs/src/cake/resolve.js`, `docs/src/cake/recipes.js`,
  `docs/src/motion/cake-motion.js`: the default, the `banh-bo` override,
  validation, and the springs.
- It should light the shade of a sponge, in the Sachertorte and a light
  sponge such as `#3`, warm and richer, not just darker (Manual QA 10).
- It should give the banh-bo's green sponge a navy-green shade (Manual QA
  11).
- It should ease the tint between cakes, with no jump, and leave cream,
  glazes, toppings, decorations and plates untinted (Manual QA 10, 11).

**Agent QA**

- Do: `grep -c "spongeShadeTint" docs/src/raymarch/fragment.js docs/src/sdf/cake.js docs/src/cake/resolve.js docs/src/cake/recipes.js docs/src/motion/cake-motion.js`
- Expect: each at least `1`; counted `2`, `4`, `10`, `2` and `8`.
- Do: `node --input-type=module -e 'import { RECIPES } from "./docs/src/cake/recipes.js"; import { resolveRecipe, validateRecipe } from "./docs/src/cake/resolve.js"; const t = (id) => resolveRecipe(RECIPES.find((r) => r.id === id)).spongeShadeTint.join(","); console.log(t("banh-bo") + " " + t("1")); console.log(RECIPES.map((r) => validateRecipe(r).length).join(","));'`
- Expect: `0.7,1.05,1.25 1.25,0.92,0.78`, then twelve `0`s.
- Do: `grep -c "FILL_SKY_COLOR = 0xe8e8e8" docs/src/scene/lights.js`
- Expect: `1`.
- Do: `node --check` on every changed `.js` file, and the CLAUDE.md
  [agent checks](../../CLAUDE.md#agent-checks) 2 to 4.
- Expect: as each states.

### Step 6: The magenta rim filter and the plate fill light

- `docs/src/raymarch/fragment.js`: `RIM_MAGENTA_FILTER`, `rimFilter`
  declared before the unrolled loop, `share` a `vec3`, the rim filter on
  the back light's share and on the sheen's call, and
  `UNROLLED_LOOP_INDEX >= 2` for the plate lights (Decision 9).
- `docs/src/sdf/cake.js`, `docs/src/sdf/layers.js`,
  `docs/src/sdf/topping.js`: `cakeRimMagentaOf()`, `layerInclusionWeights`
  as a `vec4` array with the rim magenta in w, the `toppingRimMagenta`
  uniform, and their writes.
- `docs/src/cake/materials.js`, `docs/src/cake/resolve.js`,
  `docs/src/motion/cake-motion.js`: the property, set to 1 on
  `strawberryIcing` alone, resolved, and sprung.
- `docs/src/scene/lights.js`, `docs/src/main.js`: the plate fill light and
  its constants, `createLights()` returning it, setLightsForColorScheme()
  scaling its intensity, the rig adding it after the plate light.
- It should turn the rim on the Victoria sponge's pink icing red-magenta
  in Light Mode, not yellow-orange, leave every other rim warm, and leave
  Dark Mode as it was (Manual QA 12).
- It should light the pepionkh-honey-cake's rim walls that face the camera
  in both schemes, and leave the Artemis plate as it was (Manual QA 13,
  14).

**Agent QA**

- Do: `grep -c "UNROLLED_LOOP_INDEX == 0" docs/src/raymarch/fragment.js`, then the same with `UNROLLED_LOOP_INDEX >= 2` and `RE_IndirectSpecular(`.
- Expect: `1` each.
- Do: `grep -n "vec3 share;" docs/src/raymarch/fragment.js`
- Expect: one line, before `#pragma unroll_loop_start`, none inside the
  loop.
- Do: `grep -c "RIM_MAGENTA_FILTER" docs/src/raymarch/fragment.js`
- Expect: `2`, the constant and its use.
- Do: `grep -c "PLATE_FILL_LIGHT_POSITION = \[-0.25, -0.4, 1\]\|PLATE_FILL_LIGHT_INTENSITY = 0.49\|plateFill.intensity" docs/src/scene/lights.js`
- Expect: `3`.
- Do: `grep -c "lights.plateFill" docs/src/main.js`
- Expect: `1`.
- Do: `node --input-type=module -e 'import { RECIPES } from "./docs/src/cake/recipes.js"; import { MATERIALS } from "./docs/src/cake/materials.js"; import { resolveRecipe } from "./docs/src/cake/resolve.js"; console.log(Object.keys(MATERIALS).filter((k) => MATERIALS[k].rimMagenta).join(",")); const r = (id) => resolveRecipe(RECIPES.find((x) => x.id === id)); console.log(r("3").topping.rimMagenta, r("sachertorte").topping.rimMagenta, r("bolo-formigueiro").topping.rimMagenta, r("4").topping.rimMagenta, r("4").layers.map((l) => l.rimMagenta).join(""), r("1").topping.rimMagenta, r("2").layers.map((l) => l.rimMagenta).join(""));'`
- Expect: `strawberryIcing`, then `1 0 0 0 0000000 0 0000000`.
- Do: `node --input-type=module -e 'import { RECIPES } from "./docs/src/cake/recipes.js"; import { placeDecorations, placeScatter } from "./docs/src/cake/place.js"; import { resolveRecipe } from "./docs/src/cake/resolve.js"; import { createCakeMotion, retargetCakeMotion, stepCakeMotion } from "./docs/src/motion/cake-motion.js"; const r = (id) => { const x = RECIPES.find((y) => y.id === id); const c = resolveRecipe(x); c.decorations = { scatter: placeScatter(x), slots: placeDecorations(x) }; return c; }; const m = createCakeMotion(r("1")); const a = m.values.topping.rimMagenta; retargetCakeMotion(m, r("3"), { reducedMotion: false }); let mid = false; for (let i = 0; i < 300; i++) { stepCakeMotion(m, 1 / 60); const v = m.values.topping.rimMagenta; if (v > 0.01 && v < 0.99) mid = true; } console.log(a, mid, m.values.topping.rimMagenta.toFixed(2));'`
- Expect: `0 true 1.00`: the topping's rim magenta eases from `#1`'s 0 to
  the Victoria sponge's 1 through the springs.
- Do: `node --check` on every changed `.js` file, and the CLAUDE.md
  [agent checks](../../CLAUDE.md#agent-checks) 2 to 4.
- Expect: as each states.

## Done when

Every Agent QA block passes, the CLAUDE.md agent checks pass, the
Sachertorte reads on the light page, warm, not icy, with a red-magenta
rim on the pink and chocolate icings, while the gold plate shines at the
view at load with its metallic look kept, the plate lights add a
highlight to metal plates alone, the pepionkh-honey-cake's rim walls
catch light, Dark Mode's sheen and back light
are a deep dull red, shaded sponge turns richer, navy-green on the
banh-bo, and Light Mode lights the scene brighter and flatter than Dark
Mode, switching over 300 ms without a reload.

## Manual QA

Preconditions: set the system to the light colour scheme, from the repo
root run `npx serve docs -p 2222`, open
`http://localhost:2222/#sachertorte` in Chrome with the dev tools
console open, and hard-reload. Keep the live site,
`https://richplastow.com/sdf-cake/`, in a second window of the same size.
Every step also expects no error, warning or shader log in the console.

1. **Do:** Press Up until the cake is whole, double-click to reset the
   view, and compare with the live site.
   - **Expect:** The glaze shows a soft sheen that reveals the top's
     curve and the sides, and a warm rim along the edge away from the
     key light; the cake is no longer a flat dark disc on the light
     page, and it looks chocolatey, not icy.
2. **Do:** Reload at `#4` and `#bolo-formigueiro` in turn, press Up
   until each is whole.
   - **Expect:** The drips' ridges and ends read in the sheen.
3. **Do:** Reload at `#artemis-offering` and `#pepionkh-honey-cake` in
   turn, press Up once, and double-click to reset the view.
   - **Expect:** The gold and the copper read as metal, not as a pale
     painted dish, with no broad white wash: they keep only 5% of the
     sheen. Their shine comes mainly from the plate light (step 9). A
     china plate, as at `#sachertorte`, shows its sheen and rim light
     as before.
4. **Do:** Reload at `#2`, press Up until it is whole, and drag to look
   straight down on its shadow.
   - **Expect:** One soft shadow from the key light, as on the live
     site; no second shadow.
5. **Do:** Switch the system to the dark colour scheme, reload at `#3`,
   and compare its cream and icing with the live site, also in the dark
   scheme.
   - **Expect:** At most a little brighter than before, from the back
     light, which is now a deep dull red, and its shade, where the fill
     lights it, a warmer, redder brown (step 10); not washed out.
   - **Why:** A doubled irradiance brightens every diffuse surface.
     Light Mode brightens the fill by design, so the comparison is made
     in Dark Mode, whose intensities are the live site's.
6. **Do:** In the dark colour scheme, repeat steps 1 and 3.
   - **Expect:** The sheen and the shine read on the dark page too: a
     dull red glow on the cake and the drips, no white reflection, and
     the food looks warm. The metal plates keep their metallic look.
7. **Do:** Repeat step 1 at a phone-sized viewport in the dev tools'
   device mode.
   - **Expect:** As step 1.
8. **Do:** At `#sachertorte`, whole, switch between the light and dark
   colour schemes a few times, with the system setting or the dev
   tools' Rendering panel ("Emulate CSS media feature
   prefers-color-scheme"); then reload once in each scheme.
   - **Expect:** The lighting changes with the page, with no reload,
     fading over about a third of a second, the sheen's and the rim's
     colour with it, warm white to deep red. In light, the scene is
     brighter and its shading softer; in dark, it is moodier and the
     glaze's highlights stand out more. Each reload opens in that
     scheme's lighting, with no fade.
9. **Do:** At `#artemis-offering` and `#pepionkh-honey-cake` in turn,
   whole, double-click to reset the view, in the light and then the dark
   colour scheme; drag the view a little to the left and right, and tilt
   it up and down.
   - **Expect:** A neutral warm-white highlight from the plate light
     (and, on a wall that faces the camera, the plate fill light of step
     13) sits on the metal plate, mostly along the near lip and rim and
     where its wear catches light, moving as the view moves, in both
     schemes. The flat face may show little at the view at load. A china
     plate, as at `#sachertorte`, and every cake surface look as before
     this light was added. Nothing but the plate shows it.
10. **Do:** In both colour schemes, at `#sachertorte` and at `#3`, whole,
    look at the sponge's shaded sides and the cut face, away from the
    key light.
    - **Expect:** The shade is a rich warm red-brown, not a darker copy
      of the lit colour; the cream, glaze and plate stay as they were. On
      `#3` the shade is warm, not grey. The sky now lights the cake
      neutral white, not pale blue, so nothing looks cold.
11. **Do:** Reload at `#banh-bo`, whole, in both colour schemes, and look
    at the green sponge's shaded sides; then press Right until the tour
    walks on to the next cake, and Left until it walks back.
    - **Expect:** The green sponge's shade is a rich navy-green, not a
      darker green; the tint eases between the two cakes over a
      moment, with no jump or flash, and the cream between the sponges
      keeps its own shade.
12. **Do:** In the light colour scheme, reload at `#3`, then at
    `#sachertorte`, `#4` and `#bolo-formigueiro`, press Up until each is
    whole, double-click to reset the view, and look at the icing's or
    glaze's rim along the edge away from the key light; then switch to
    the dark colour scheme and look again.
    - **Expect:** In Light Mode the rim on `#3`'s pink icing reads red or
      magenta, not yellow-orange, and its sheen pink-red, not cream. The
      chocolate glazes and ganaches, the sponges, the cream and the
      plates keep their warm rim. In Dark Mode every rim is the deep red
      it was.
13. **Do:** At `#pepionkh-honey-cake`, whole, double-click to reset the
    view, in the light and then the dark colour scheme; drag the view a
    little to the left and right, and tilt it up and down.
    - **Expect:** The copper plate's tall rim, on the walls that face the
      camera, shows a soft warm-white highlight, not near-black, in both
      schemes, changing as the view moves. The plate's top and the far
      wall, which face away from the new light, look as they did, and no
      china plate or cake surface shows it.
14. **Do:** At `#artemis-offering`, whole, in both colour schemes, double-
    click to reset the view and compare with the live site.
    - **Expect:** The gold plate looks as it did before this round, apart
      from at most a faint glint on its near lip.

## Audit

- **2026-11-26T18:16:00Z** — **drafted**: split from the visual
  refinements brief, the last of Plans 14 to 20. Proposed by the agent:
  the causes in Context, the procedural environment and its constants,
  the back light's colour, intensity and position, and shadowing the key
  light alone.
- **2026-11-28T12:19:08Z** — **amended**: Context's Light Mode line,
  Decision 6, Step 3 and Manual QA 8 added, and Manual QA 5 moved to the
  dark colour scheme, at the Lead Developer's request: Light Mode lights
  the scene brighter and flatter than Dark Mode, the ambient rising most,
  switching over 300 ms without a reload. Proposed by the orchestrator:
  Dark Mode keeping today's intensities, the scales 1.4 and 1.1, the
  linear blend, and `docs/src/scene/color-scheme.js`.
- **2026-11-28T12:23:41Z** — **reviewed**: Stage 1 round 1. Context and code re-read against Plan 19's built shadeAt(), lights and main.js, and r187's RE_IndirectSpecular_Physical, WebGLLights and loop unroller: all hold. Dropped the `rigInverseRotation` mat3 and its quad.js and main.js writes (Decisions 1 and 2, Step 2): the hemisphere and key light `direction` uniforms are already view-space and ride the rig, so no uniform is needed. Fixed Decision 3's sort reference, "white page" to "light page", Decision 6 scales marked unitless, Decision 5 notes the field read and the 224-vector overrun (backlog), Step 3 Agent QA gained two mid-blend lines (a non-linear blend passed the first five), Manual QA 5 Expect softened for the back light.
- **2026-11-28T12:25:54Z** — **implemented**: Steps 1 to 3 built. `fragment.js`: shadow march guarded to directional index 0, `environmentRadianceAt()` with `ENVIRONMENT_WINDOW_RADIANCE` and `ENVIRONMENT_WINDOW_SHARPNESS`, the indirect specular call with irradiance and clearcoat radiance of `vec3(0.0)`, header comment updated. `lights.js`: back light, `LIGHT_MODE_*` scales, `setLightsForColorScheme()`; `createLights()` now returns `{ back, fill, key }`. `color-scheme.js` new. `main.js`: the query, a `change` listener, the blend stepped by the raw `deltaSeconds` and applied each frame; the key is added to the rig before the back. `quad.js` untouched. Agent QA: step 3's node line printed `0.5,1,0.5,0,0.5,0.5,0.5`; the two greps counted 1 and the DirectionalLight count 2; the first-run red checks were skipped, as the greps and the module could only fail for want of the work. Manual QA unchanged: its `Do:` and `Expect:` lines match the build. The constants are first guesses; the hemisphere colour times intensity is irradiance-scaled, so the sheen may run bright by up to π.
- **2026-11-28T12:25:54Z** — **verified**: agent checks pass: every changed module parses, no line over 80 columns (only the favicon's data: URL in index.html), `/` and the changed files served 200 by the Lead Developer's server on 2222, vendored checksums match the README; browser not run.
- **2026-11-28T12:27:36Z** — **quality-checked**: Fixed: `float share` was declared inside the unrolled directional-light loop in `shadeAt()` (`docs/src/raymarch/fragment.js`); Three.js r187's loop unroller (WebGLProgram.js `loopReplacer`) pastes the body once per light with no block of its own, so with the key and back lights the shader declared `share` twice in one scope and would fail to compile (a blank canvas), which is why `directLight`, `directionToLight` and `directionalLight` are declared before the loop; `share` is now declared beside them and assigned in the loop. Deferred: the constants (`ENVIRONMENT_WINDOW_RADIANCE`, `ENVIRONMENT_WINDOW_SHARPNESS`, the back light, `LIGHT_MODE_*` scales) are first guesses, and the hemisphere's colour times intensity is irradiance-scaled, so the sheen may run bright by up to π, to tune by eye with the browser; the indirect specular now passes through computeSpecularOcclusion() in the holed-layer block (previously a no-op on 0), which is intended; the `change` listener is page-lifetime and never removed; the blend's step is the raw delta, so a long tab pause snaps a fade, harmless. Verified fine: GLSL guards (`#if NUM_HEMI_LIGHTS > 0` around `HemisphereLight sky = hemisphereLights[0]`, `#if NUM_DIR_LIGHTS > 0` around `directionalLights[0]`, struct fields `direction`, `skyColor`, `groundColor` per r187 lights_pars_begin), RE_IndirectSpecular_Physical's signature and with irradiance 0 its `radiance * singleScattering` (r187); `UNROLLED_LOOP_INDEX` replacement; the per-frame path (`setLightsForColorScheme()` allocates nothing, `colorSchemeBlend` a number, `createLights()` called once); motion scaled by delta; no geometry, material, texture or render target created or removed, no resize change; `createLights()`'s only caller is `main.js`; Agent QA re-run (blend line `0.5,1,0.5,0,0.5,0.5,0.5`, greps 1, 1, 1, 2); Manual QA lines walked against the code, none drifted; agent checks pass (parse, 80 columns, 200s from the Lead Developer's server on 2222, vendored checksums); browser not run.
- **2026-11-28T12:56:27Z** — **ruled**: The Lead Developer's QA rulings, round 2. (1) Light Mode's sheen and back light are a little cold and make the Sachertorte icy: warm them. (2) Dark Mode's sheen and back light reflect a white world that does not exist: make them a deep dull red. (3) The sheen and back light killed the metallic look of the pepionkh-honey-cake and artemis-offering: leave metal plates out, or give them 20%. Proposed by the orchestrator: the sheen tint uniform, the four hex colours, the blend through `Color.lerpColors()`, and the 20% share as `mix(1.0, METAL_SHEEN_SHARE, metalness)`. Decisions 3 and 7, Steps 1 to 3 and Manual QA 1, 3, 5, 6 and 8 updated.
- **2026-11-28T12:56:27Z** — **implemented**: Round 2 rulings built. `lights.js`: four scheme colours as `Color`s made once, the back light starts Dark Mode red, `setLightsForColorScheme(lights, blend, sheenTint)` also lerps the back light's colour and the sheen's tint; `quad.js`: `sheenTint` uniform (a `Color`); `main.js`: passes the uniform's value in both calls; `fragment.js`: `uniform vec3 sheenTint`, `environmentRadianceAt()` returns its radiance times it, `METAL_SHEEN_SHARE` 0.2 and `sheenShare` (declared once, before the unrolled loop, from the hit's metalness) scaling the environment radiance and, as the initial `share`, every directional light but index 0. Only a plate is scaled: `cakeMetalnessOf()` is 0 for layers, toppings and decorations (the silver icing's 0.4 in `materials.js` is never read by the shader). Agent QA: `UNROLLED_LOOP_INDEX == 0` 1, `RE_IndirectSpecular(` 1, `prefers-color-scheme: dark` 1, `METAL_SHEEN_SHARE` 2, `sheenTint` 2, 2 and 3, `new DirectionalLight` 2, blend line `0.5,1,0.5,0,0.5,0.5,0.5`; first-run red checks skipped, as the greps could only fail for want of the work. Manual QA 1, 3, 5, 6 and 8 reworded; new Agent QA lines in Step 2 (the `METAL_SHEEN_SHARE` and `sheenTint` counts).
- **2026-11-28T12:56:28Z** — **verified**: agent checks pass: every changed module parses, no line over 80 columns in the changed `.js` files, `/` and the changed files served 200 by the Lead Developer's server on 2222 (pid 95345, left running), vendored checksums match the README; browser not run, so the GLSL compile, the colours and the metal look are unchecked.
- **2026-11-28T12:58:02Z** — **quality-checked**: Fixed: none. Deferred: the `uniform vec3 sheenTint;` and the two constants sit between `environmentRadianceAt()`'s comment block and its body in `fragment.js`, which separates the comment from its function (report tier, GLSL-valid at global scope); the Dark Mode red 0x6e1c12 (about 0.16, 0.012, 0.006 linear) may read dim, `METAL_SHEEN_SHARE` 0.2 and the warm whites are first guesses, to judge by eye; the "Done when" paragraph has a line over 80 columns (plan body, left). Verified fine: GLSL, `sheenShare` declared once at `shadeAt()` scope before `#pragma unroll_loop_start`, `share` assigned not declared in the loop, index 0 overwrites it with the shadow march, `uniform vec3 sheenTint;` at global scope; `Light` copies its colour (r187 Light.js `new Color( color )`), so `lerpColors()` on `back.color` never mutates the scheme constants; `Color.lerpColors()` exists in r187 and WebGLUniforms `setValueV3f` accepts a Color for a `vec3`; `main.js` reads the merged material's `quad.material.uniforms.sheenTint.value`; `setLightsForColorScheme()` allocates nothing and runs per frame with numbers and in-place Color writes only; only a plate is metallic (`LAYER_METALNESS`, `TOPPING_METALNESS` and `DECORATION_METALNESS` are 0 in `cake.js`, `plateMetalness` alone is a uniform, `materials.js`'s silver icing 0.4 is not read by the shader), so scaling by metalness equals scaling plates; the Lead Developer's `main.css` change (opaque arrow discs, fixed page colours, comment matches); Agent QA re-run (`UNROLLED_LOOP_INDEX == 0` 1, `RE_IndirectSpecular(` 1, `prefers-color-scheme: dark` 1, `METAL_SHEEN_SHARE` 2, `sheenTint` 2, 2, 3, `new DirectionalLight` 2, blend line `0.5,1,0.5,0,0.5,0.5,0.5`); Manual QA 1, 3, 5, 6 and 8 walked against the code, none drifted; agent checks pass (parse, 80 columns, 200s from the Lead Developer's server on 2222, vendored checksums); no geometry, material, texture or render target created or removed, no resize change; browser not run.
- **2026-11-28T13:17:37Z** — **ruled**: The Lead Developer's QA rulings, round 3. (1) The metal plates still suffer from the sheen: `METAL_SHEEN_SHARE` 0.05. (2) In both schemes the metal plates need their own directional light that nothing else sees, behind the camera and a little right; for now an addition to the key, not a replacement. (3) Dark Mode's red back light stays; Light Mode's goes a little redder. (4) The fill's pale blue-white sky becomes neutral white. (5) The sponge's shade is tinted in both schemes, aqua-blue for the banh-bo, for a navy-green shade; shade should turn richer, not darker. Proposed by the orchestrator: the plate light's colour, intensity, position and metalness share, `0xffcaa6`, `0xe8e8e8` and the sponge tint's default and `banh-bo` values, all first guesses. Proposed by this stage: telling a sponge layer by its hole strength, faded in as the occlusion is (the shader has no other per-layer mark, and cream, glaze, jam, ganache, custard, coulis and icing materials all have hole strength 0), and the tint travelling as three colour springs, as the wonky phases do. Decisions 3, 5, 6, 7 and 8, Steps 1, 2, 4 and 5, and Manual QA 3, 5, 9, 10 and 11 updated.
- **2026-11-28T13:17:38Z** — **implemented**: Round 3 rulings built. `fragment.js`: `METAL_SHEEN_SHARE` 0.05; `share = metalness` under `UNROLLED_LOOP_INDEX == 2`, assigned in the loop, `share` still declared once before it; `shadeTint`, a `vec3` set where the layer's hole strength is read, multiplies the irradiance given to RE_IndirectDiffuse(). `lights.js`: the plate light and three `PLATE_LIGHT_*` constants, `createLights()` returns `{ back, fill, key, plate }`, its intensity scaled by `LIGHT_MODE_DIRECT_SCALE`; `LIGHT_MODE_BACK_LIGHT_COLOR` 0xffcaa6; `FILL_SKY_COLOR` 0xe8e8e8. `main.js`: the plate light added to the rig after the back light. `cake.js`: the `spongeShadeTint` GLSL uniform, a `Float32Array(3)`, its write clamped at 0. `resolve.js`: `DEFAULT_SPONGE_SHADE_TINT`, the resolved field, a validation line. `recipes.js`: the field documented, `banh-bo` gives [0.7, 1.05, 1.25]. `cake-motion.js`: three springs, stepped on the colour spring and snapped with the rest. Agent QA: `UNROLLED_LOOP_INDEX == 0` 1 and `== 2` 1, `METAL_SHEEN_SHARE` 2 and `= 0.05` 1, `new DirectionalLight` 3, `RE_IndirectSpecular(` 1, `sheenTint` 2, 2, 3, `spongeShadeTint` 2, 4, 10, 2, 8, the node line `0.7,1.05,1.25 1.25,0.92,0.78` with twelve valid recipes, the blend line `0.5,1,0.5,0,0.5,0.5,0.5`; a node run of createCakeMotion(), retargetCakeMotion() to banh-bo and 300 steps settled the tint at 0.700, 1.050, 1.250. First-run red checks skipped, as the greps could only fail for want of the work. Steps 4 and 5 added; Manual QA 3 and 5 reworded and 9, 10 and 11 added; Decision 8 added. Likely effect of the plate light, from the code: the view at load sits 22° up, so a flat plate face has N·H of about 0.38 (H about 68° off the normal) for a light at [0.35, 0.45, 1], and a gold or copper roughness of 0.45 (alpha about 0.2) gives a negligible GGX lobe there, so the flat face probably shows little; the near lip and rim, whose normals face the viewer, and wear's bump normals are where a highlight is expected. The position was not changed to compensate.
- **2026-11-28T13:17:39Z** — **verified**: agent checks pass: every changed module parses (`node --check`), no line over 80 columns in the changed `.js` files, `/` and the changed files served 200 by the Lead Developer's server on 2222 (pid 95345, started Sat Nov 28 12:12:45 2026, left running), vendored checksums match the README; browser not run, so the GLSL compile, the plate light's highlight, the sponge tint's look and the colours are unchecked.
- **2026-11-28T13:20:58Z** — **quality-checked**: Round 3 sweep. Fixed: Step 4's Agent QA `grep -n "float share"` expected one line but matched two, as lightShareAt() has its own `float share = 1.0;`; it now greps `float share;`, which matches only shadeAt()'s declaration, before the loop (a QA line that drifted; no code changed). Deferred: the `uniform vec3 sheenTint;`, `uniform float grazingDim;` and their constants still sit between `environmentRadianceAt()`'s comment block and its body (report tier, GLSL-valid at global scope, deferred in round 2); `shadeTint` keys on the crumb's hole strength alone, so pastry, biscuit, pancake and the 0.15 moon sponges and flatbread take the tint as well as the sponges, and a sponge whose holes are filled (`formigueiroSponge`) too, a judgement for the browser; the plate light, tint and sheen constants are first guesses, and the uniform count rises by 3 vectors on an already over-224 shader (backlog, not repacked). Verified fine: GLSL scopes (`share` declared once at shadeAt()'s scope, `UNROLLED_LOOP_INDEX == 0` and `== 2` once each, `shadeTint` at the function scope, `spongeShadeTint` declared in cakeChunk, which is spliced at line 168 before shadeAt(), `AO_FADE_STRENGTH` declared at line 91); light order (key, back, plate added to the rig in that order, r187 WebGLLights' comparator returns 0 for unshadowed, untextured lights, so the stable sort keeps scene order and `NUM_DIR_LIGHTS` is 3; the hemisphere light is its own array); colour management (hex colours are sRGB converted by Color, the tint and `lerpColors()` blend work in linear, and Light's constructor copies the colour it is given, so the module-level Colors are not shared); the per-cake route (resolve default copied, validated, springs made once in createCakeMotion(), stepped and snapped like `wonkyPhases`, `maskResolvedCake()` mutates in place so a masked cake keeps `spongeShadeTint`, `writeCakeUniforms()` clamps at 0 into a Float32Array); the per-frame path allocates nothing (`setLightsForColorScheme()`, the spring loops and the uniform writes); the grazing dim's `dotNV` is declared before `grazingShare`, and `(1 - cos θ)^5` is 3.1%, 22.4% and 63.4% at 60, 75 and 85 degrees, as its comment says, though at `DARK_MODE_GRAZING_DIM` 0.7 the dim taken is 2%, 16% and 44%; Agent QA re-run (greps 3, 1, 1, 1, 1; `spongeShadeTint` counts 2, 4, 10, 2, 8; the node line `0.7,1.05,1.25 1.25,0.92,0.78` and twelve `0`s; the blend line `0.5,1,0.5,0,0.5,0.5,0.5`); Manual QA 1, 3, 5, 6, 9, 10 and 11 walked against the code, none drifted; agent checks pass (parse, 80 columns, 200s from the Lead Developer's server on 2222, pid 95345, started Sat Nov 28 12:12:45 2026, left running, vendored checksums match the README); no geometry, material, texture or render target created or removed, no resize change; browser not run, so the GLSL compile, the plate light's highlight, the tint's look and the colours are unchecked.
- **2026-11-28T13:34:21Z** — **ruled**, **implemented** and **verified**:
  the Lead Developer's third set of QA rulings, applied by the
  orchestrator (Decision 8): no china plate sees the back light
  (`backShare` times the metalness on a plate); the plate light moved
  behind the cake to `[0.25, 0.4, -1]`, where a flat plate mirrors it to
  the view at load; the cheesecake filling `#ece7d2`. `node --check`, the
  80-column check, the served 200s and the vendored checksums pass; the
  browser was not run.
- **2026-11-28T13:46:52Z** — **ruled**: The Lead Developer's QA rulings, round 5 (applied by Stage 2 round 5). (1) Dark Mode's red back light suits the pink icing, but Light Mode's yellow-orange makes it look stale: the pink icing, the chocolate icings and `#4`'s chocolate filling should reject the yellow and take red or magenta in the glancing-angle areas. (2) The metal plate light looks great, but the pepionkh-honey-cake's tall rim is very dark in both schemes: add a second metal plate light, perhaps opposite the first and weaker, to light the walls that face the camera. Proposed by the orchestrator, first guesses: the per-material `rimMagenta`, `RIM_MAGENTA_FILTER` `vec3(1.2, 0.5, 0.85)`, the plate fill light's position, intensity and colour. Proposed by this stage: `rimMagenta` riding the fourth component of `layerInclusionWeights`, widened from `vec3` to `vec4`, so it costs no vector, and the topping's `toppingRimMagenta` float. Decision 9, Steps 4 and 6, Decisions 5 and 8, Done when, and Manual QA 9, 12, 13 and 14 updated.
- **2026-11-28T13:46:52Z** — **implemented**: Round 5 rulings built. `fragment.js`: `RIM_MAGENTA_FILTER`, `rimFilter` declared before the unrolled loop from `cakeRimMagentaOf()`, `share` a `vec3` (`backShare * rimFilter`, `vec3(metalness)` under `UNROLLED_LOOP_INDEX >= 2`, `vec3(...)` of the key's shadow share), the filter also on the `RE_IndirectSpecular(` radiance. `cake.js`, `layers.js`, `topping.js`: `cakeRimMagentaOf()`, `layerInclusionWeights` a `vec4` array (rim magenta in w, written and clamped 0 to 1; its one reader now takes `.xyz`), `toppingRimMagenta`. `materials.js`: `rimMagenta: 1` on `strawberryIcing`, `sacherGlaze`, `brigadeiroGlaze`, `ganache` and `darkGanache`, documented. `resolve.js`: the resolved `rimMagenta` for layers, filler layers and the topping. `cake-motion.js`: `rimMagenta` in `LAYER_SURFACE_KEYS` and `TOPPING_SURFACE_KEYS`, so it eases between cakes. `lights.js`, `main.js`: the plate fill light (`PLATE_FILL_LIGHT_POSITION`, `PLATE_FILL_LIGHT_INTENSITY` 1.4), returned by `createLights()`, scaled by `LIGHT_MODE_DIRECT_SCALE`, added to the rig after the plate light (directional index 3); comments updated for four directional lights. Uniform cost: 3 vectors (plate fill light 2, `toppingRimMagenta` 1, the layer array 0). Agent QA: `UNROLLED_LOOP_INDEX == 0` 1, `>= 2` 1, `== 2` 0, `RE_IndirectSpecular(` 1, `vec3 share;` once before the loop, `RIM_MAGENTA_FILTER` 2, `METAL_SHEEN_SHARE` 2, `sheenTint` 2, `new DirectionalLight` 4, the plate fill constants 3, `lights.plate,` 1, `lights.plateFill` 1, the material and recipe node line (`sacherGlaze,brigadeiroGlaze,ganache,darkGanache,strawberryIcing`; `1 1 1 1 0101000 0 0000000`), the motion node line `0 true 1.00`. Step 4's Agent QA lines for `== 2`, `new DirectionalLight` and `lights.plate` corrected, as the code now widens them (a plan assumption changed, not a defect). First-run red checks skipped, as the greps and node lines could only fail for want of the work; the plan's first motion node line crashed for want of `cake.decorations` and `reducedMotion`, so Step 6's now builds them as main.js does. Manual QA 9 reworded, 12 to 14 added. Artemis' plate: a shallow dish (10 mm sweep, 3 mm lip, 4 mm thick), so only its near lip and edge face the camera, and its far inner slope is nearly at 90 degrees to the new light: it should look as it did.
- **2026-11-28T13:46:52Z** — **verified**: agent checks pass: every changed module parses (`node --check`), no line over 80 columns in the changed `.js` files, `/` and the changed files served 200 by the Lead Developer's server on 2222 (pid 95345, started Sat Nov 28 12:12:45 2026, left running; `index.html` answers 301 to the clean URL), both vendored build files' checksums found in the README; browser not run, so the GLSL compile, the rim colour, the plate fill light's look and the uniform count are unchecked.
- **2026-11-28T13:48:52Z** — **quality-checked**: Round 5 sweep. Fixed: Step 4's Agent QA `grep -n "float share;"` matched nothing, as `share` is now a `vec3`; it greps `vec3 share;` (a QA line that drifted; no code changed). Deferred: `RIM_MAGENTA_FILTER`, the plate fill light's position, intensity and colour, and which materials rim magenta are first guesses, to judge by eye; a flat-on wall facing the camera gets N·H of about 0.99 from the plate fill light, so on a shallow dish such as the Artemis plate its near outer edge may glint more than "at most faint", a judgement for the browser (Manual QA 14); the uniform count rises by 3 vectors on an already over-224 shader (backlog `20261127-uniform-budget.md`); `writeCakeUniforms()` cannot run under node as `cake.js` imports `three`, so the stride-4 write and its clamp are checked by reading, not by a line. Verified fine: GLSL (no declaration inside either unrolled loop, `vec3 share;` once before the first `#pragma unroll_loop_start`; `UNROLLED_LOOP_INDEX == 0`, `>= 2` and `RE_IndirectSpecular(` once each, `== 2` none; `vec3(cond ? a : b)`, `vec3 *= vec3` and `mix(vec3, vec3, float)` valid; `cakeRimMagentaOf()` sits in cakeChunk after layersChunk and toppingChunk, so it sees `layerInclusionWeights` and `toppingRimMagenta`, and before shadeAt(); `layerInclusionWeights` has one reader, `layerInclusionAt()`, which takes `.xyz`); material ids (layers are slots 0 to 6 as LAYER_SLOTS is 7, below MATERIAL_PLATE 7 minus 0.5, so `int(materialId + 0.5)` is the slot; the plate 7 and decorations above 8 return 0; the topping 8 reads its uniform; unused filler layers resolve `rimMagenta` 0); packing (stride 4 on both sides, `layerInclusionWeights` 28 floats, `inclusionWeights` still three per layer in resolve and motion, the plate's four-long array is its own); light order (key, back, plate, plateFill, then the hemisphere, so `NUM_DIR_LIGHTS` 4 in scene order, per round 3's sort check); the per-frame path (`writeCakeUniforms()` uses Math.min and Math.max into Float32Arrays, the motion loops index the key arrays, `setLightsForColorScheme()` destructures without allocating); no geometry, material, texture or render target created or removed, no resize change; Agent QA re-run (Step 6 greps 1, 1, 1, 2, 3, 1; material line `sacherGlaze,brigadeiroGlaze,ganache,darkGanache,strawberryIcing` and `1 1 1 1 0101000 0 0000000`; motion line `0 true 1.00`; Step 4 greps 4, 1, 1, `vec3 share;` at line 596, `lights.plate,` 1); Manual QA 9, 12, 13 and 14 walked against the code, none drifted; the backlog item `20261128-artemis-plate-glow.md` links resolve; agent checks pass (parse, 80 columns, 200s from the Lead Developer's server on 2222, pid 95345, started Sat Nov 28 12:12:45 2026, left running, vendored checksums match the README); browser not run, so the GLSL compile, the rim colour, the plate fill light's look and the uniform count are unchecked.
- **2026-11-28T14:15:55Z** — **ruled**, **implemented** and **verified**:
  the Lead Developer's fifth set of QA rulings, applied by the
  orchestrator (Decision 9): the plate fill light down to 35%,
  `PLATE_FILL_LIGHT_INTENSITY` 1.4 to 0.49; the magenta rim on
  `strawberryIcing` alone, taken off `sacherGlaze`, `brigadeiroGlaze`,
  `ganache` and `darkGanache`, which looked wrong in Light Mode. Step 6's
  criterion, Agent QA and Manual QA 12 follow. The material node line
  prints `strawberryIcing` and `1 0 0 0 0000000 0 0000000`; the plate fill
  grep prints `3`; `node --check`, the 80-column check and the served
  200s pass; the browser was not run.
- **2026-11-28T14:17:37Z** — **done**: the Lead Developer’s manual QA passed after five rounds of rulings; moved to `plans/done/`.
