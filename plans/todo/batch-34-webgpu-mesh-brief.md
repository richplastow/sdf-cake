---
title: "Batch 34: the WebGPU mesh renderer"
description: Lists the eleven plans that add a raw WebGPU renderer, which meshes the cake's field and shades the mesh from it, with the decisions and names they share.
type: brief
---

## Context

The WebGL renderer raymarches the cake's field for every pixel. On the
Lead Developer's Galaxy Z Flip4 (25 December 2026), with every lever of
[Plan 32](../done/32-frame-passes.md) and
[Plan 33](../done/33-performance-modal.md) at its lowest, the simplest
cake still draws at 35 frames a second: the camera march and the shading
are the cost, and no lever reaches them. The Lead Developer ruled that
day that a second renderer is next: raw WebGPU with hand-written WGSL,
which turns the field into triangles and keeps the field for shading.

This batch builds it in eleven plans. The first four port the field and
the shading to WGSL and prove the port by a plain raymarch, which `r`
flips against the WebGL picture. The next four mesh the field and draw
the mesh. The last three add the level of detail, make WebGPU the
default where a browser supports it, add a GLB download, and spare a
page that starts in WebGPU the WebGL shader's compile. The reasoning
behind each choice is the Lead Developer's conversation of 24 and 25
December 2026, written up at the repo root in
`tmp-20261224-performance-ideas.md`, which git ignores; what a plan
needs from it is restated in the Decisions below.

The batch supersedes parts of
[ADR 001](../../adr/001-sdf-raymarching-with-three.md); Plan 34 writes
the new ADR. The WebGL renderer is unchanged throughout, and becomes the
fallback. The occlusion rule the same phone report asked for waits in
the backlog:
[occlusion below the maximum resolution](backlog/20261225-occlusion-below-max.md).

## Inventory

Checked against the code on 25 December 2026.

- **One renderer, one loop.** `app/src/main.js` creates one
  `WebGLRenderer` on `canvas.scene`, with an `alpha` canvas and
  `NeutralToneMapping`, and one loop, `renderFrame()`, run by
  `renderer.setAnimationLoop()`. Each frame it steps the motion, calls
  `writeCakeUniforms(quad.material.uniforms, motion.values)` and
  `setLightsForColorScheme(lights, colorSchemeBlend, quad.material.uniforms)`,
  then `drawFrame()`.
- **The field** is seven GLSL modules under `app/src/sdf/`, 3,305 lines:
  `primitives.js` 202, `crumb.js` 450, `layers.js` 382, `topping.js`
  316, `plate.js` 714, `decorations.js` 494 and `cake.js` 747. Its entry
  is `cakeFieldOf(p, hidden, isShadowRay)`, which returns the distance in
  metres and a material id: a layer's slot, 0 to 5; the plate, 7; the
  topping, 8; a decoration slot, 16 to 31; a sprinkle, 48; a flake, a
  sesame seed or a chocolate sprinkle, 49; a wick, 64 to 79; a flame,
  96 to 111. An inclusion has ids of its own, 50 to 53, but the field
  never returns one: it returns the layer's slot, and cakeAlbedoOf()
  finds the inclusion. `hidden` is one id, tested by equality:
  `HIDE_NONE`, -1; a layer's slot, 0 to 5, which hides its topping
  too; `HIDE_TOPPING`, 6; a decoration's slot, from
  `HIDE_DECORATION_FIRST`, 7, to 22.
- **The shading** is `app/src/raymarch/fragment.js`, 1,227 lines, with
  `frame-terms.js`, 186, and `vignette.js`, 110. It leans on Three.js's
  shader chunks: `common`, `lights_pars_begin`,
  `lights_physical_pars_fragment`, `dithering_pars_fragment`,
  `tonemapping_fragment`, `colorspace_fragment` and
  `dithering_fragment`.
- **The cake's parameters are uniforms**, declared by
  `createCakeUniforms()` in `app/src/sdf/cake.js` and written each frame
  by `writeCakeUniforms()`. The fragment shader uses 195 uniform
  vectors.
- **The lights** are four `DirectionalLight`s, `key`, `back`, `plate`
  and `plateFill`, and one `HemisphereLight`, `fill`, from
  `createLights()` in `app/src/scene/lights.js`. They ride one `Group`,
  `rig`, with the camera, and the rig turns round a cake that stays put.
- **Help already has the toggle.** `app/index.html` holds two radios
  named `renderer`, `webgl` and `webgpu`, with `r` shown as their key.
  Nothing reads them, and `shortcutOf()` in `app/src/ui/keys.js` has no
  `r`.
- **Quality** is `app/src/scene/quality.js` and `auto-quality.js`: three
  term levers and the resolution, in Auto or Manual, set in the
  Performance dialog, whose `.frame-rate` line shows the frames a
  second. The query string names a lever to start in Manual.
- **The build** bundles `app/src/main.js`. `rollup.config.js` puts every
  module under `src/sdf/`, and the two shader files of `src/raymarch/`,
  in the `shaders` chunk, which the built page preloads.
- **The tour's pages** are reached by hash: `#1` to `#5`, `#pancake`,
  `#pepionkh-honey-cake`, `#artemis-offering`, `#sachertorte`,
  `#bolo-formigueiro`, `#banh-bo` and `#custard-pie`. The hash carries
  the page only, never the sliders' positions. Recipe `2` has a
  translucent topping.
- **An agent can run a browser.** CLAUDE.md's
  [Agent check 7](../../CLAUDE.md#agent-checks) opens a page in headless
  Google Chrome, which on the development machine offers WebGPU on Metal,
  reports a WGSL error with its line and column, and saves a screenshot
  (verified 25 December 2026).

## Definitions

- **Engine**: which renderer draws, `webgl` or `webgpu`.
- **View**: what the WebGPU engine draws. The **march view** raymarches
  the WGSL field for every pixel, as the WebGL renderer does. The
  **mesh view** draws triangles made from the field.
- **Mesher**: the compute shader that turns the field into triangles.
- **Part**: the plate, or the stack, which is everything that stands
  on it.
- **Face**: one grid of vertices the mesher makes, such as the top or
  the side. On a traced face each grid point becomes a vertex where its
  ray first meets its part's field.
- **Sheet**: a face made without rays: a flat grid on one plane of the
  eaten wedge.
- **Smooth field**: the field without the crumb's holes, which is what
  `cakeFieldOf()` returns when `isShadowRay` is true. The **detailed
  field** has them.
- **Relief**: a short march into the detailed field from a pixel of the
  mesh, which finds the wall of a pore the smooth mesh has no geometry
  for.
- **Detail**: the mesh view's quality lever, which sets each face's grid
  density and how much each pixel asks of the field.

## Decisions

1. **A second renderer, raw WebGPU, beside the WebGL one.** No Three.js
   WebGPU build is vendored: the renderer calls the browser's WebGPU API
   directly and its shaders are hand-written WGSL. Plan 34 writes
   ADR 006, which supersedes ADR 001 where the two differ, and rewords
   these rulings of CLAUDE.md, which from then on bind the WebGL renderer
   only:
   - the one-quad ruling, with its ban on SDF-to-mesh conversion;
   - "Never reimplement a BRDF, tone mapping or colour-space conversion
     a chunk provides": the WebGPU renderer ports each from the pinned
     release's unminified chunk, and cites the chunk beside the port;
   - "One renderer and one animation loop" becomes two renderers and
     one loop.

   The rule that GLSL lives in JavaScript modules extends to WGSL, tagged
   `/* wgsl */`, under the same formatting rules. The camera and the
   lights stay Three.js's objects.
2. **Two canvases, one loop.** A canvas holds one kind of context, so a
   second canvas, `canvas.scene-webgpu`, sits where `canvas.scene` does,
   and CSS shows the one the engine draws on. `renderFrame()` stays the
   only loop and steps everything as today, then draws with one engine.
   Pointer input is connected to both canvases, and only the one shown
   receives it.
3. **The engine.** It starts as `webgl`, or as `webgpu` where the query
   string says `renderer=webgpu`. Help's radios and `r` switch it. It is
   not remembered between visits. Where the browser offers no WebGPU, or
   the renderer fails to start, the WebGPU radio is disabled, `r` does
   nothing and the query is ignored, with one `console.info` and no
   error. The WebGL canvas keeps drawing until the WebGPU renderer has
   compiled, so a switch never shows a blank frame.
4. **The WebGPU code loads only when first asked for**, by a dynamic
   `import()` of `app/src/webgpu/renderer.js`, so Rollup builds it as a
   chunk of its own and a visitor who stays in WebGL downloads none of
   it. Pipelines are made with the `Async` calls, which do not block the
   page. A module under `src/webgpu/` imports only from `src/webgpu/`,
   from `src/sdf/` and from modules the `shaders` chunk already holds:
   anything else would be pulled into the chunk, and `main.js` would
   then load it at the start (Plan 34's Decision 8).
5. **One writer of parameters.** `writeCakeUniforms()` and
   `setLightsForColorScheme()` keep writing `quad.material.uniforms`.
   The WebGPU renderer reads the cake's values from that same object and
   packs them into one uniform buffer. One table,
   `CAKE_UNIFORM_TABLE`, lists every uniform's name, type and array
   length; the WGSL struct and the packing offsets are both generated
   from it, so they cannot drift.
6. **Lights are read from the light objects**, never from
   `quad.material.uniforms`, whose light entries only the WebGL renderer
   fills as it draws. The WebGPU renderer calls
   `scene.updateMatrixWorld()` itself, and packs each light's colour
   times intensity and its direction in world space.
7. **The port is one-to-one.** Each WGSL module mirrors a GLSL module
   file for file under `app/src/webgpu/sdf/`. Every function and
   constant keeps its GLSL name, order and comment, so the two can be
   read side by side. The GLSL is not touched, so the WebGL renderer
   cannot regress: a number the GLSL takes from an exported JavaScript
   constant is interpolated into the WGSL from the same constant, and a
   number written only in the GLSL, or held in a constant its module
   does not export, is written again in the WGSL under the same name,
   which is safe because the GLSL field is frozen. The traps, each from
   the [WGSL specification](https://www.w3.org/TR/WGSL/), the later
   ones found in the GLSL on 25 December 2026:
   - no implicit conversions: `f32(i)`, `i32(x)`, and `1.0` where a
     float is meant;
   - GLSL's `mod()` floors and WGSL's `%` truncates: use a helper,
     `modFloor()`;
   - no `?:`: `select(ifFalse, ifTrue, condition)`, which evaluates both
     sides;
   - `out` and `inout` parameters become a returned struct or a
     `ptr<function, T>`;
   - `atan(y, x)` is `atan2(y, x)`, `inversesqrt` is `inverseSqrt`,
     `floatBitsToUint(x)` is `bitcast<u32>(x)`;
   - a uniform is read through its struct, `cake.layerCount`, and every
     array in a uniform struct has `vec4f` elements, because a uniform
     array's stride must be a multiple of 16 bytes;
   - the field is called from compute shaders too, so it never uses a
     derivative, a `discard` or a texture;
   - no assignment to a swizzle of more than one component
     (`p.xz = …`), and none to a function's own parameter: copy the
     parameter into a `var` under a new name;
   - `from` is reserved, and is a parameter of subtractDistance(); a
     local named `cake` or `frame` would hide the uniform variable.
     Each takes another name, with a comment giving the GLSL's;
   - `max()`, `min()`, `clamp()`, `step()` and `smoothstep()` do not
     mix a vector with a scalar: wrap the scalar, `vec3f(x)`. A bit
     operation on a vector needs a vector on both sides, `vec3u(mask)`;
   - every `if` takes braces, and there is no preprocessor: a macro the
     field takes from a Three.js chunk, `PI` or `PI_HALF`, is a `const`
     declared once (Plan 35's Decision 4);
   - an array's `vec4f` element is read by the components its GLSL twin
     had, `.rgb` or `.xy`;
   - a fragment's position has y down where `gl_FragCoord` has y up,
     and a texture's v runs down where clip space's y runs up.
8. **The march view proves the port, and stays.** It draws with the key
   light's marched shadow and the crumb's occlusion, but no reflections
   and no refraction: a translucent part shades as an opaque one. Once
   the mesh view exists, `view=march` in the query string still reaches
   it, as the like-for-like port to measure against.
9. **The mesher casts rays from faces, a part at a time; it has no 3D
   grid.** Each traced face is a 2D grid of rays that start on a
   bounding surface and march the smooth field of one part. The plate
   is meshed alone, from above (`plateTop`), from its side (`rim`) and
   from below (`under`). The stack is meshed alone and uncut, with its
   topping, from above (`top`) and from the side (`side`, rays inward
   from its bounding cylinder). Neither part's rays have to see where
   the two meet: the meshes overlap there, and the depth buffer hides
   it. A vertex is where a ray first lands, with the field's gradient
   as its normal. A grid cell becomes two triangles unless a corner
   missed or, on the stack, its corners' depths differ by a cliff,
   which the stack's other face covers: the two overlap round the
   stack's edges, which are rounded.

   **The cut is made per pixel, not by the mesher.** A pixel of the
   stack is discarded where the cut has removed it, and each face of
   the eaten wedge is a sheet on its plane, `cutA` and `cutB`, moved by
   the tear, whose pixels are discarded outside the cake. So the cut's
   edges are exact, and eating a slice meshes nothing. The mesher runs
   only in a frame where a uniform that shapes the plate or the uncut
   stack has changed by more than a tolerance.

   Rays cast at the whole cake, as first drafted, would have left a
   slit of up to 1.6 millimetres along each edge of the cut, which is
   perfectly sharp, hopping from column to column as a slice left; a
   ring of 1 to 4 millimetres where the cake's rounded foot meets the
   plate; and the lowest 3 to 12 millimetres of a cake on a deep plate
   or in a tin, whose wall blocks the side's rays (read from the GLSL,
   25 December 2026, not drawn).

   No face draws the wall of a bite: no recipe bites (every
   `biteDontSlice` is false, checked 25 December 2026).
10. **The mesh carries the outline; the field shades the pixel.** Each
    pixel of the mesh asks the detailed field for its material once.
    Where the pixel lies over a pore it marches a few steps into the
    detailed field to find the pore's wall, takes the detailed field's
    gradient as its normal, and asks occlusionAt() for its occlusion,
    as the march view does. Nothing is baked into the vertices:
    occlusionAt() is 1.0 everywhere on the smooth surface they lie on.
    Shadows are one shadow map from the key light, filtered softly.
    There are no reflections of the cake in the plate or the topping:
    the environment's sheen stays.
11. **Decorations are instances.** From Plan 40 the mesher leaves the
    decorations out of the field. Each kind's unit shape is meshed once,
    and drawn once per slot or per scatter cell, placed in the vertex
    shader from the same uniforms and hashes the field reads, so a shower
    or a drop costs no meshing. A kind the scatter draws has a second,
    coarse mesh, since hundreds are drawn at once. Until Plan 40 the top
    face meshes them as bumps.
12. **The glaze is a shell.** A translucent topping is drawn after the
    opaque parts, blended by one transmittance per pixel from its
    thickness, by the Beer–Lambert law. It does not bend light or tint
    what lies beneath by channel. A translucent layer or decoration
    shades as an opaque one.
13. **Detail is one lever, `max`, `high`, `medium` or `low`**, in place
    of the three term levers, which mean nothing to the mesh view. The
    resolution lever serves both engines. Until Plan 42, Auto holds its
    levels while the engine is `webgpu`.
14. **State an agent or a tester can read lives on the DOM**, as the
    colour scheme's does: `data-engine` on `<html>`, and on
    `canvas.scene-webgpu` the attributes `data-view`, `data-detail`,
    `data-remesh-count` and `data-triangle-count`, written only when
    they change. No global variable is added.
15. **Every WGSL message reaches the console.** The renderer reads each
    shader module's `getCompilationInfo()` and reports an error with
    `console.error`, naming the module, the line and the column. Device
    validation errors, from the `uncapturederror` event, are reported
    the same way.
16. **The gate is the look, judged by eye.** The aim is a beautiful cake
    that is recognisably the same in both engines, never a pixel match.
    An agent compares screenshots from
    [Agent check 7](../../CLAUDE.md#agent-checks) with
    `--reduced-motion yes`, which stands the turntable still, and says
    in its Audit entry what differs. The check's page takes macOS's
    colour scheme, dark on the development machine today, so a plan
    that needs one scheme presses `t` for it. `$SCRATCH`, `$UP`,
    `$RIGHT`, `$MESH`, `$COUNT` and `$TRIANGLES` in a plan's Agent QA
    are shorthand, written out in the command that uses them: a shell
    variable does not outlast one command.
17. **Frame rate is read from the Performance dialog's line**, which
    counts the one loop's frames for either engine. GPU timestamp
    queries are left out: a browser may not offer the feature.
18. **Tuning numbers are first guesses**, each a named constant with its
    unit, to tune by eye after Manual QA: grid sizes, step counts,
    epsilons, the shadow map's size and filter.
19. **What the phone decides is ruled in advance.**
    - Plan 42 makes `webgpu` the default engine where it is supported.
      If Manual QA on the phone finds the mesh view slower or uglier
      than the WebGL renderer, the constant `DEFAULT_ENGINE` returns to
      `"webgl"` as a morning fix, and the batch still closes. Plan 44
      then spares a WebGPU start the WebGL shader's compile; where it
      parks, such a start waits on both compiles, and the batch still
      closes.
    - The mesh view is drawn with four-sample antialiasing. If the phone
      holds under 30 frames a second at `low` detail, `low` drops to one
      sample as a morning fix.
20. **Departures from the conversation's six plans**, each the agent's
    proposal:
    - the port is three plans, not one, and the mesh work four, not
      two, so the batch is ten plans;
    - Plan 34 draws the cake's two bounding cylinders, not the plate as
      a mesh, which would have needed the shading two plans early;
    - no reflections in either WebGPU view, no refraction, and
      translucent layers and decorations drawn opaque;
    - the engine is not remembered between visits;
    - no GPU timestamp queries;
    - the cut made per pixel, with sheets for its faces, in place of
      meshed cut faces, and no face for a bite's wall;
    - occlusion asked for per pore pixel, not baked per vertex.
21. **A look that falls short lands; a broken picture parks.** Where a
    plan's picture draws, with a clean console, but an Agent QA line
    that judges a look still fails after two tries at a fix, the plan
    lands. Its `implemented` Audit entry says what differs, with the
    screenshots' paths, which stand as the measurement, and the night's
    Manual QA document carries the difference to the morning. In the
    words of the orchestrate-batch skill's
    [Decide, record or park](../../.claude/skills/orchestrate-batch/in-a-batch.md#decide-record-or-park),
    it is a decision recorded, and it does not count towards the three
    that park a stage. A blank or missing picture, a console error or
    warning, a WGSL error, or a failed check that reads a value, such
    as an `eval:` line or a count, still parks.
22. **A downloaded model is not a model file.** CLAUDE.md's rule "No
    model files: the cake is a field, never a mesh" is about assets the
    app loads. Plan 43 gives it a clause saying so, and naming the GLB
    a visitor downloads.

## Shared names

| Name | What it is | Made by |
| --- | --- | --- |
| `app/src/scene/engine.js` | Pure: `ENGINES`, `DEFAULT_ENGINE`, `engineOfQuery()`, `VIEWS`, `viewOfQuery()` | 34; views 38 |
| `app/src/webgpu/renderer.js` | `createWebgpuRenderer()`, the chunk's entry: returns `draw`, `resize`, `dispose` | 34 |
| `app/src/webgpu/device.js` | The adapter, the device, the canvas context, errors and loss | 34 |
| `app/src/webgpu/uniforms.js` | `CAKE_UNIFORM_TABLE`, `FRAME_UNIFORM_TABLE`, `structWgslOf()`, `layoutOf()`, `packUniforms()` | 34 |
| `frame`, `cake` | The WGSL uniform variables, of types `FrameUniforms` and `CakeUniforms`, at `@group(0)` bindings 0 and 1 | 34 |
| `app/src/webgpu/sdf/<name>.js` | The WGSL field, one module per GLSL module, exporting `primitivesWgsl`, `crumbWgsl`, `layersWgsl`, `toppingWgsl`, `plateWgsl`, `decorationsWgsl`, `cakeWgsl` | 35, 36 |
| `cakeFieldOf(p, hidden, isShadowRay)` | The WGSL field's entry, returning `vec2f(distance, materialId)`, as the GLSL's does | 35, whole in 36 |
| `app/src/webgpu/march/` | `shader.js` (`marchShaderWgsl`) and `pass.js` (`createMarchPass()`): the march view. `trace.js` (`traceWgsl`): the functions that walk the field, cylinderSpan(), boundSpan(), marchStepFactor(), march(), normalAt(), lightShareAt(), eatenFaceTermAt(), occlusionAt() and smoothNormalAt(), which the mesher and the mesh view paste too | 34; the field and `trace.js` 35; more 37, 38 |
| `app/src/webgpu/shading/` | `brdf.js` (`brdfWgsl`), `surface.js` (`surfaceWgsl`, holding `shadeAt()`) and `output.js` (`outputWgsl`: vignette, tone mapping, colour space, dithering) | 37 |
| `stackFieldOf(p, hidden, isShadowRay)`, `cutDistanceOf(p)` | WGSL only, in `app/src/webgpu/sdf/cake.js`: the field without the plate, and the distance the cut is made with, negative inside it | 38 |
| `app/src/webgpu/mesh/faces.js` | Pure: `FACES`, each face's grid and its buffers' sizes: `top`, `side`, `plateTop`, `rim`, `under`, `cutA`, `cutB` | 38 |
| `NON_SHAPE_UNIFORMS` | In `uniforms.js`: the uniforms whose change needs no meshing | 38; more 40 |
| `app/src/webgpu/mesh/mesher.js` | The mesher's compute shader and pipeline | 38 |
| `app/src/webgpu/mesh/shader.js`, `pass.js` | The mesh view's shader and its render pass | 38 |
| `app/src/webgpu/mesh/shadow-map.js` | The key light's shadow map | 39 |
| `HIDE_DECORATIONS` | A value of `hidden`, 23, that leaves every decoration out of the WGSL field | 40 |
| `HIDE_TOPPING_AND_DECORATIONS` | A value of `hidden`, 24, that leaves out the topping as well | 41 |
| `app/src/webgpu/mesh/instances.js` | The decorations, candles and scatter as instances | 40 |
| `app/src/webgpu/mesh/glaze.js` | The translucent topping's shell | 41 |
| `DETAIL_LEVELS` | In `app/src/scene/quality.js`: `max`, `high`, `medium`, `low` | 42 |
| `app/src/webgpu/mesh/detail.js` | Pure: `detailSettingsOf()`, `gridOf()` | 42 |
| `app/src/scene/auto-detail.js` | Pure: Auto's controller for the WebGPU engine | 42 |
| `app/src/webgpu/export/glb.js`, `bake.js` | Pure: `glbOf()`, the GLB writer; and the export's meshing and read-back | 43 |
| `docs/webgpu.js` | The built chunk holding every module under `src/webgpu/` | 34 |
| `.claude/tools/browser-check.mjs` | The script of Agent check 7 | exists |
| `renderer`, `view`, `detail` | Query keys: `renderer=webgl\|webgpu`, `view=mesh\|march`, `detail=max\|high\|medium\|low` | 34, 38, 42 |
| `data-engine` | On `<html>`: the engine drawing now | 34 |
| `data-view`, `data-detail`, `data-remesh-count`, `data-triangle-count` | On `canvas.scene-webgpu` | 34, 42, 38, 38 |
| `$UP`, `$RIGHT` | Shorthand in Agent QA for the key presses that reveal a whole cake and eat three steps of it, defined in Plan 36's Context | 35, 36 |

A vertex of a face is 32 bytes: `vec4f(position.xyz, valid)` then
`vec4f(normal.xyz, spare)`, positions in metres in the field's space.
The spare number is 1.0, or on the glaze shell the topping's thickness
in metres.

`data-remesh-count` counts the mesher's tracings, not the placing of a
sheet. `data-triangle-count` counts the triangles of the faces and of
the glaze shell, dropped cells included, and never an instance's.

## Open questions

None.

## The plans

| Plan | What it does | Needs | Size | Run | Model | Ready |
| --- | --- | --- | --- | --- | --- | --- |
| [34 the WebGPU scaffold](34-webgpu-scaffold.md) | The second canvas, the engine switch, the uniform buffer, and the bounding cylinders drawn in place; ADR 006 | none | 10 / 10 | night | opus | yes |
| [35 the stack's field in WGSL](35-wgsl-field-stack.md) | Primitives, crumb, layers and topping ported, and the march view that draws them | 34 | 8 / 7 | night | opus | yes |
| [36 the whole field in WGSL](36-wgsl-field-whole.md) | Plate, decorations, the eaten cut and the materials ported | 35 | 8 / 8 | night | sonnet | yes |
| [37 the shading in WGSL](37-wgsl-shading.md) | The physical shading, lights, shadow, occlusion, vignette and tone mapping ported | 36 | 9 / 8 | night | opus | yes |
| [38 the mesher](38-mesher.md) | The compute-shader mesher, the cut made per pixel, and the mesh view's outlines | 37 | 9 / 7 | night | opus | yes |
| [39 the mesh's pixels](39-mesh-pixels.md) | Relief, field normals, the crumb's occlusion and the shadow map | 38 | 8 / 7 | night | opus | yes |
| [40 the decorations as instances](40-mesh-instances.md) | Decorations, candles and scatter drawn as instances | 39 | 9 / 8 | night | opus | yes |
| [41 the glaze shell](41-glaze-shell.md) | A translucent topping drawn as a blended shell | 39 | 5 / 5 | night | sonnet | yes |
| [42 detail, Auto and the default](42-mesh-detail.md) | The Detail lever in the Performance dialog and Auto; WebGPU the default | 39 | 8 / 9 | night | opus | yes |
| [43 the GLB download](43-glb-download.md) | A button that downloads the cake as a GLB file | 40, 42 | 6 / 8 | night | sonnet | yes |
| [44 the deferred WebGL start](44-lazy-webgl-start.md) | A page that starts in WebGPU compiles no WebGL shader until the first switch | 42 | 4 / 6 | night | opus | yes |

Every plan is drafted now. Plans 38 to 44 are therefore written against
a port that does not yet exist: they name its functions by the
one-to-one rule of Decision 7, and each opens with a step that checks
those names against the code and records what differs.

The night: eleven plans, all ready. Plans 34 to 39 each need the one
before, so a park among them ends the night; a park of 40, 41 or 42
does not stop the plans that do not need it, 43 needs 40 and 42, and
44 needs 42. At about 40 minutes a plan that is seven and a half
hours; allow 8 to 11, the agent's estimate: these plans are larger than
the plans 30 to 33 whose runs took 10 to 34 minutes. Each size is the
plan's count as reviewed.

## Audit

- **2026-12-25T22:27:02Z** — **drafted**: the brief and plans 34 to 43.
  The agent proposed the split into ten plans, every Decision's design,
  the shared names, and each row's size, needs, run and model. The Lead
  Developer ruled in the question sweep: agents may run headless Google
  Chrome to check their work (CLAUDE.md's Agent check 7 and
  `.claude/tools/browser-check.mjs` were added); every plan is drafted
  now, for one night; the occlusion rule waits in the backlog. Earlier
  rulings the batch rests on, all the Lead Developer's, of 24 and 25
  December 2026: raw WebGPU with hand-written WGSL; ADR 001's ruling
  against meshing may be superseded; glaze and soft shadows in the mesh
  renderer are the agent's to design; a recognisably similar cake, not
  a pixel match.
- **2026-12-25T23:30:36Z** — **ruled**: the Lead Developer, in the
  review's one sitting. (1) The mesher traces the plate and the uncut
  stack apart and the cut is made per pixel, with sheets for its faces
  and no face for a bite's wall (Decision 9), and with it the
  corrections the GLSL forced: occlusion asked for, not baked (Decision
  10); HIDE_DECORATIONS 23 and HIDE_TOPPING_AND_DECORATIONS 24; a coarse
  mesh for scattered kinds; meshing on a change over a tolerance; the
  glaze's thickness along the normal. (2) A look that falls short lands
  and is recorded; a broken picture parks (Decision 21). (3) The
  deferred WebGL compile is Plan 44, cut from Plan 42. (4) A downloaded
  model is not a model file (Decision 22).
- **2026-12-25T23:30:36Z** — **reviewed**: all eleven plans ready for
  the night, none held back. Three checks of the plans against the code
  found, beyond the rulings above: $UP stopped one reveal short on every
  guess page; the uniform packer could not read the flat arrays most
  uniforms are held in; the helpers the mesher needs were buried in the
  march view's shader, and now live in march/trace.js; nine traps of the
  GLSL were missing from Decision 7; and a module under src/webgpu/
  could pull itself into main.js. The agent decided one point without a
  ruling: an unexported GLSL constant is repeated in the WGSL, not
  exported, which keeps the GLSL untouched. Sizes, links and entry
  tickets were checked after the fixes. Nothing was measured in a
  browser: the mesher's geometry is still derived, not seen.
