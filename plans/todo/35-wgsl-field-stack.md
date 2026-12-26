---
title: The stack's field in WGSL
description: Ports the primitives, the crumb, the layers and the topping of the cake's field to WGSL, and grows the march view to raymarch them.
type: plan
---

## Context

The second plan of [batch 34](batch-34-webgpu-mesh-brief.md). It needs
[Plan 34](34-webgpu-scaffold.md), whose march view draws two cylinders,
and feeds [Plan 36](36-wgsl-field-whole.md), which ports the rest of the
field. The mesher of the later plans runs the field in a compute shader,
so the field must exist in WGSL; this plan ports the first 1,350 of its
3,305 lines and marches them, so the port is seen before more is built on
it.

It implements the brief's
[Decision 7](batch-34-webgpu-mesh-brief.md#decisions), the one-to-one
port and its list of traps, and Decision 8. The GLSL it ports is
`app/src/sdf/primitives.js`, `crumb.js`, `layers.js` and `topping.js`,
and from `app/src/raymarch/fragment.js` the functions cylinderSpan(),
boundSpan(), marchStepFactor(), march() and normalAt(). The formulas'
sources stay cited as the GLSL cites them.

Agent QA below writes `$SCRATCH` for the session's scratchpad folder, and
assumes the source site is served on port 2222, as CLAUDE.md's
[Agent check 3](../../CLAUDE.md#agent-checks) sets out. `$UP` stands for
`for (const key of ['ArrowRight', ...Array(12).fill('ArrowUp'), 'ArrowLeft']) window.dispatchEvent(new KeyboardEvent('keydown', { key }))`,
which reveals the whole of a cake and leaves its slice at its least, a
narrow wedge on most recipes, which WebGL cuts. The Right arrow comes
first because a guess page, `#1` to `#4`, holds its last reveal
back until a first slice is eaten (checked 25 December 2026); on the
other pages it is harmless, and any arrow key pauses their autoplay.
`$SCRATCH` and `$UP` are shorthand, written out in the command that
uses them: a shell variable does not outlast one command.

## Decisions

1. **The GLSL is not touched.** No file under `app/src/sdf/` or
   `app/src/raymarch/` changes, not even to export a constant, so the
   WebGL renderer cannot regress. A number the GLSL takes from an
   exported JavaScript constant is interpolated into the WGSL from the
   same constant, with toGlslFloat() and linearColorOf() from
   `app/src/sdf/decorations.js`, whose output is valid WGSL. A number
   written only in the GLSL, or held in a constant its module does not
   export, as most of `crumb.js`'s tuning constants are, is written
   again in the WGSL module under the same name, with a comment naming
   its twin: the GLSL field is frozen, so the two cannot drift.
2. **A provisional `cakeFieldOf()`.** `app/src/webgpu/sdf/cake.js` holds
   the `HIDE_*` constants and cakeFieldOf() with its real signature, but
   composing only the stack and the topping, in the order the GLSL
   does. The plate, the decorations and the eaten cut are left out, each
   marked by a `// @TODO Plan 36` comment. Without the plate,
   `leastBound` starts at `NO_SURFACE_METERS` with `firstSlot` -1,
   layersField()'s nearest distance so far is `stack.x`, and the result
   is the stack or the topping; `MATERIAL_PLATE`, which is `plate.js`'s,
   is not declared yet.
3. **Provisional colours.** A hit is drawn in `cake.layerColors[slot]`
   for a layer and `cake.toppingColor` for the topping, times
   `0.25 + 0.75 * max(dot(normal, keyDirection), 0.0)`, and written
   without tone mapping. Those colours are linear, so litColorOf()
   converts its result to sRGB, or the layers would look far darker than
   WebGL's: the formula of sRGBTransferOETF() in Three.js r187's
   `ShaderChunk/colorspace_pars_fragment.glsl.js`, cited beside it, with
   no new function. The two shares are named constants, and all of it
   goes in [Plan 37](37-wgsl-shading.md).
4. **`PI` and `PI_HALF`**, which the GLSL field takes from Three.js's
   `common` chunk, are declared once, at the head of
   `app/src/webgpu/sdf/primitives.js`, the only names there with no
   GLSL twin, with r187's values from `ShaderChunk/common.glsl.js`:
   3.141592653589793 and 1.5707963267948966.
   [Plan 37](37-wgsl-shading.md)'s port of `common` does not declare them
   again: a second declaration would not compile.
5. **The march keeps the GLSL's numbers**: its step limit, its surface
   epsilon and its step factor are those of march() and
   marchStepFactor(), under the same names.
6. **The functions that walk the field live apart from the march
   view's shader**, in `app/src/webgpu/march/trace.js`, exported as
   `traceWgsl`: cylinderSpan(), boundSpan(), marchStepFactor(), march()
   and normalAt(). None reads a pixel's coordinates or a texture, so
   the mesher's compute shader pastes the same module
   ([Plan 38](38-mesher.md)). All five are ported whole: boundSpan()
   takes the plate's cylinder and marchStepFactor() reads `plateCrumb`,
   though no plate is drawn yet. `traceWgsl` also declares what they
   alone need, the `Hit` struct and `fragment.js`'s march constants,
   `MIN_SPAN_DIRECTION` and `NO_SPAN_METERS` among them, so it needs only
   `uniformsWgsl` and the field's modules beside it, never the march
   view's shader. `NO_SURFACE_METERS` is `primitives.js`'s alone. The
   scaffold's `march/shader.js` declares all three names today and loses
   its copies, as WGSL refuses a name declared twice.

## Steps

### Step 1: The four modules

- Adds `app/src/webgpu/sdf/primitives.js`, `crumb.js`, `layers.js` and
  `topping.js`, exporting `primitivesWgsl`, `crumbWgsl`, `layersWgsl`
  and `toppingWgsl`: each the WGSL of its GLSL twin, function for
  function and constant for constant, with the comments carried over and
  every uniform read through `cake.`.
- Adds `app/src/webgpu/sdf/cake.js`, exporting `cakeWgsl` (Decision 2).

It should hold, in each module, every function and top-level constant
of its GLSL twin under the same name (Agent QA 1 and 4).

It should leave the GLSL untouched (Agent QA 2).

**Agent QA**

1. **Do:** `for m in primitives crumb layers topping; do grep -oE "^  (float|vec[234]|bool|int|uint|void|mat[234]) [a-zA-Z0-9]+\(" app/src/sdf/$m.js | awk '{ print $2 }' | tr -d '(' | while read f; do grep -q "fn $f(" app/src/webgpu/sdf/$m.js || echo "missing $m $f"; done; done`
   - **Expect:** prints nothing.
2. **Do:** `git status --short app/src/sdf app/src/raymarch`
   - **Expect:** prints nothing.
3. **Do:** `for f in app/src/webgpu/sdf/*.js; do node --check "$f"; done; awk 'length > 80 { print FILENAME ":" FNR }' app/src/webgpu/sdf/*.js`
   - **Expect:** prints nothing.
4. **Do:** `for m in primitives crumb layers topping; do grep -oE "^  const [a-zA-Z0-9]+ [A-Z0-9_]+" app/src/sdf/$m.js | awk '{ print $3 }' | while read c; do grep -qE "const $c( |:|=)" app/src/webgpu/sdf/$m.js || echo "missing $m $c"; done; done`
   - **Expect:** prints nothing.

### Step 2: The march

- Adds `app/src/webgpu/march/trace.js` (Decision 6), moving the
  scaffold's cylinderSpan() into it.
- Changes `app/src/webgpu/march/shader.js`: pastes the five field
  modules and `traceWgsl`, and replaces the scaffold's cylinder test
  with march(), marching cakeFieldOf() with `HIDE_NONE` and no shadow
  ray, coloured by Decision 3.
- Changes `app/src/webgpu/march/pass.js` only as the shader needs.

It should compile, with no error or warning in the console, on a guess
page and on two presentation pages (Agent QA 1 to 3).

It should draw each layer at the radius and height the WebGL picture
gives it, in its own colour (Agent QA 1 and 4, Manual QA 2).

It should carve the crumb's holes into a sponge layer (Agent QA 4,
Manual QA 3).

It should lay the topping over the stack with its drips, where the
recipe has them (Agent QA 3, Manual QA 4).

It should follow the cake's wonky: a wonky cake's outline and top lean
and lump as in WebGL (Agent QA 2, Manual QA 5).

It should follow the uniforms live: a layer revealed by the reveal
slider grows in as it does in WebGL (Manual QA 6).

It should still fetch `webgpu.js` only when the engine is first switched
to it, though the field's modules import from `src/sdf/` and `src/cake/`
(Agent QA 5).

**Agent QA**

1. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --url "http://localhost:2222/?renderer=webgpu#3" --eval "$UP" --settle 7000 --out $SCRATCH/35-3-webgpu.png`, then the same with `--url "http://localhost:2222/#3"` and `--out $SCRATCH/35-3-webgl.png`.
   - **Expect:** `console: 0 errors, 0 warnings` both times. The WebGPU
     picture shows the Victoria sponge, whose icing covers every layer
     once the cake is whole, as wide and as tall as in the WebGL picture,
     dipping at the same seams, with no plate and no slice cut out.
2. **Do:** the same pair for `#pancake`.
   - **Expect:** `console: 0 errors, 0 warnings`; the one layer leans
     and lumps as the WebGL one does, the most wonky recipe of the tour.
     It has no topping.
3. **Do:** the same pair for `#bolo-formigueiro`.
   - **Expect:** `console: 0 errors, 0 warnings`; the topping covers
     the stack and drips down its side as in WebGL: this recipe's
     drips are the tour's longest, and recipe `3` and the Sachertorte
     have none (checked 25 December 2026). Its sponge is plain in WebGPU:
     the chocolate in its filled holes is a colour, not a shape, and
     waits for [Plan 36](36-wgsl-field-whole.md).
4. **Do:** the same pair for `#banh-bo`, two sponges and a cream with no
   topping over them.
   - **Expect:** `console: 0 errors, 0 warnings`; each layer is as wide
     and as tall in both, and pores pit the sponges in both. The cream's
     colour is close; the sponges are a flat, bright green in WebGPU, as
     their brown crust waits for [Plan 36](36-wgsl-field-whole.md).
5. **Do:** `npm run build && grep -c 'from"./webgpu.js"\|import"./webgpu.js"' docs/main.js docs/shaders.js`
   - **Expect:** the build's one known warning, the circular dependency,
     then `docs/main.js:0` and `docs/shaders.js:0`.

## Done when

Every Agent QA block passes, CLAUDE.md's Agent checks 1 to 7 pass, and
`r` flips between the WebGL cake and the same stack of layers and
topping, plainly lit, with no plate.

## Manual QA

**Preconditions.** From the repo root run `npx serve app -p 2222`. Open
`http://localhost:2222/#3` in the Ecosia Browser, open its dev tools
console, and hard-reload.

1. **Do:** Press `r`, and watch the console.
   - **Expect:** No error and no warning.
2. **Do:** Press the Right arrow once, the Up arrow until the reveal
   slider is at its top, then the Left arrow once; then press
   `r` a few times.
   - **Expect:** In WebGPU the same pink, iced cake stands in the same
     place, as wide and tall as in WebGL. There is no plate, nothing is
     cut out, and there are no decorations.
   - **Why:** a guess page holds its last reveal back until a first
     slice is eaten, so the Right arrow comes first.
3. **Do:** Open `http://localhost:2222/?renderer=webgpu#banh-bo`, press
   the Up arrow until the reveal slider is at its top, scroll to zoom in
   on the side of a sponge, then press `r` a few times.
   - **Expect:** Two green sponges with cream between them, each as wide
     and tall in both engines, and the sponges pitted with pores in both.
     WebGL's are browned by a crust; WebGPU's are plain green.
   - **Why:** on page `#3` the icing covers the sponge once the cake is
     whole, and this cake has no topping.
4. **Do:** Open `http://localhost:2222/?renderer=webgpu#bolo-formigueiro`,
   press the Up arrow until the reveal slider is at its top, then press
   `r` a few times.
   - **Expect:** The topping covers the stack and drips down the side in
     both engines.
5. **Do:** Open `http://localhost:2222/?renderer=webgpu#pancake`, wait
   for its stack to show, then press `r` a few times.
   - **Expect:** The pancake leans and lumps the same way in both
     engines.
6. **Do:** Open `http://localhost:2222/?renderer=webgpu#1` and press the
   Up arrow slowly, five times.
   - **Expect:** Each new layer grows in smoothly, as in WebGL.
7. **Do:** In the dev tools' device toolbar choose a phone, and reload
   `http://localhost:2222/?renderer=webgpu#3`.
   - **Expect:** The stack draws, fitted to the narrow view.

**Looks wrong, but isn't**

- No plate, no slice or bite cut out, no decorations, no shadows, and
  flat, plain colours: the next two plans add them.
- No brown crust on a sponge, no scorch marks on the pancake, and no
  chocolate in the Anthill Cake's sponge (`#bolo-formigueiro`).
- Flames do not flicker and sprinkles do not fall: there are none yet.

## Audit

- **2026-12-25T22:27:02Z** — **drafted**: the first part of the port,
  from the brief's Decisions 7 and 8. The agent proposed the local
  Decisions and inferred the criteria.
- **2026-12-25T23:30:36Z** — **reviewed**: in the batch's review,
  against the code. Fixed: $UP presses Right first, since a guess page
  holds back its last reveal, which the drafted $UP never reached; an
  unexported constant is repeated, not interpolated, so the GLSL stays
  untouched; PI and PI_HALF are declared once here, and modFloor() moves
  to Plan 37, since the field never calls mod(); the functions that walk
  the field go in march/trace.js, which the mesher pastes; the function
  grep takes uint; drips are checked on bolo-formigueiro, since recipe
  3, the Sachertorte and the pancake have none. Now 8 criteria and 7
  Manual QA steps.
- **2026-12-26T00:16:18Z** — **ruled**: the review stage, on a point the
  orchestrator raised. Decision 3 was silent on colour space, and
  `cake.layerColors` is linear, so a raw write would look far darker
  than WebGL, against Step 2's Agent QA 4. The march view now converts
  its lit colour to sRGB inside litColorOf(), by Three.js's formula, and
  still applies no tone mapping. Plan 37 removes it with the rest of the
  provisional colouring.
- **2026-12-26T00:16:18Z** — **reviewed**: the batch run's narrowed
  review. Claims about Plan 34 and the GLSL held, and PI and PI_HALF
  match r187. Every uniform the four modules and march read is in
  CAKE_UNIFORM_TABLE, with a matching layout. A throwaway in-memory
  Rollup build showed main.js still reaches webgpu.js only dynamically.
  Fixed: a constants grep (Step 1, Agent QA 4); a built-chunk criterion
  and Step 2's Agent QA 5; what stands in for the plate in
  cakeFieldOf(); PI's values; the march's declarations, each made once,
  with the bound and step factor ported whole. Now 9 criteria and 7
  Manual QA steps.
- **2026-12-26T00:24:02Z** — **implemented**: both steps. Added
  primitives.js, crumb.js, layers.js, topping.js and cake.js under
  app/src/webgpu/sdf/, and march/trace.js; changed march/shader.js;
  march/pass.js needed no change; rebuilt docs/. Every Agent QA block
  passes, each headless run with a clean console. By eye, outline, seams,
  drips and pores sit in the same places in both engines. What differs is
  colour, and the plate, slice and decorations left out by design: no
  crust, scorch or hole fill until Plan 36, no shading until Plan 37.
  Corrected QA lines that assumed page 3 shows its sponge: icing covers
  it once whole, so Agent QA 4 and Manual QA 3 now use banh-bo, and
  Agent QA 1 and Manual QA 2 describe an iced cake. $UP leaves a cake at
  its least slice, not uncut. Page 5 is not a guess page. Agent QA 2 and
  3, Manual QA 5 and the list of what looks wrong but is not were
  reworded to match. Screenshots, in the session scratchpad: 35-3,
  35-pancake, 35-bolo-formigueiro and 35-banh-bo, each -webgpu.png and
  -webgl.png.
- **2026-12-26T00:24:02Z** — **verified**: Agent checks 1 to 7 pass. Every
  module parses, no new line passes 80 columns, app/ and docs/ files
  serve with status 200, the vendored checksums match, the build is
  deterministic, and eight headless Chrome runs, four pages in each
  engine, each logged 0 errors and 0 warnings. No GLSL changed, so none
  was compiled. The built docs/ page was served but not opened in a
  browser. No person has looked at the page in a browser: live reveal,
  zoom, a phone, Safari and frame rate are unchecked.
- **2026-12-26T00:29:30Z** — **quality-checked**: Fixed: no fix-tier finding.
  Report tier, fixed: comments in layers.js and topping.js that described
  GLSL uniform declarations no longer beside them; the two that matter are
  reworded. Deferred: the name greps of Step 1 would miss a wrong value or
  sign, but the GLSL is frozen and the comparison below covers it once.
  Verified fine: a throwaway script evaluated each pair of modules, and
  the five march functions with their constants, stripped types and
  comments, and compared them. Only WGSL syntax, renamed parameters and
  the local copies differ; every constant's value matches, those of the
  parts not yet drawn included. cake.js was read against its twin. The
  sRGB formula, PI and PI_HALF match r187's source. Constants written
  twice name their twin module. pass.js, resources and the per-frame path
  are unchanged. After the last code edit: Step 1's Agent QA, Step 2's
  Agent QA 5 and the WebGPU halves of 1 to 4, the build twice, and Agent
  checks 1 to 7; the WebGL halves were not run again, as no file they load
  changed. The built page and a part-revealed page 1
  were also opened in WebGPU. All six headless runs logged 0 errors and 0
  warnings.
