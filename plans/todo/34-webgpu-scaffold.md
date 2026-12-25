---
title: The WebGPU scaffold
description: Adds a second canvas and a raw WebGPU renderer that Help's toggle and the r key switch to, drawing the cake's bounding cylinders in place, with ADR 006.
type: plan
---

## Context

The first plan of [batch 34](batch-34-webgpu-mesh-brief.md), needing none
and feeding [Plan 35](35-wgsl-field-stack.md). It connects Help's
Rendering engine toggle, which nothing reads yet, to a second renderer
written against the browser's
[WebGPU API](https://www.w3.org/TR/webgpu/) in
[WGSL](https://www.w3.org/TR/WGSL/). The renderer draws only the cake's
two bounding cylinders, which is enough to prove everything the later
plans stand on: the canvas, the device, the switch, the camera, the
lights and the uniform buffer. The work is needed because the WebGL
renderer cannot go faster on a phone (the brief's Context).

It implements the brief's Decisions 1 to 6 and 13 to 15, and writes the
ADR that Decision 1 names. The terms engine and view are the brief's
[Definitions](batch-34-webgpu-mesh-brief.md#definitions).

Agent QA below writes `$SCRATCH` for the session's scratchpad folder, and
assumes the source site is served on port 2222, as CLAUDE.md's
[Agent check 3](../../CLAUDE.md#agent-checks) sets out.

## Decisions

1. **Both canvases carry the `scene` class**, so one CSS rule sizes
   both; the second also carries `scene-webgpu`. The idle one is hidden
   by `visibility: hidden` from a rule on `html[data-engine]`, which
   keeps its layout size, so the `ResizeObserver` on `canvas.scene`
   still serves both. connectDrag(), connectZoom() and the double-click
   listener are connected to each canvas; only the shown one receives
   input.
2. **`r` works wherever `t` does**, the Help modal included, and a held
   `r` switches once. Its shortcut is named `"engine-toggle"`.
3. **Support is `navigator.gpu !== undefined`**, read once at load. A
   failure found later, when the adapter, the device or a pipeline
   cannot be made, or the device is lost, sets the engine back to
   `webgl` and disables the radio in the same way.
4. **The scaffold's picture.** One full-screen triangle. Its fragment
   shader builds each pixel's ray from `frame.cameraWorldMatrix` and
   `frame.cameraProjectionMatrixInverse`, as rayDirectionAt() in
   `app/src/raymarch/fragment.js` does, and intersects the two capped
   cylinders that `cake.plateBound*` and `cake.stackBound*` describe, by
   a port of that file's cylinderSpan(). The stack's cylinder takes
   `cake.layerColors[0]`, the plate's `cake.plateColor`, each lit by the
   key light alone, as its colour times the cosine of the angle to the
   light. Pixels that miss both are transparent. The colours are written
   without tone mapping: [Plan 37](37-wgsl-shading.md) adds it.
5. **The canvas is configured with `alphaMode: "premultiplied"`** and
   the format `navigator.gpu.getPreferredCanvasFormat()` returns, so the
   page shows through as it does behind the WebGL canvas.
6. **The uniform tables check themselves.** When the renderer starts, it
   compares `CAKE_UNIFORM_TABLE`'s names with the keys of
   `createCakeUniforms()` and reports any difference with
   `console.error`, since Node cannot import `app/src/sdf/cake.js` to
   check it.
7. **`FRAME_UNIFORM_TABLE`** holds, in this plan:

   ```json
   [
     ["cameraProjectionMatrixInverse", "mat4x4f"],
     ["cameraWorldMatrix", "mat4x4f"],
     ["directionalLightColors", "vec4f", 4],
     ["directionalLightDirections", "vec4f", 4],
     ["drawingBufferSize", "vec2f"],
     ["hemisphereDirection", "vec3f"],
     ["hemisphereGroundColor", "vec3f"],
     ["hemisphereSkyColor", "vec3f"],
     ["sheenTint", "vec3f"],
     ["colorSchemeBlend", "f32"],
     ["grazingDim", "f32"],
     ["viewportAspect", "f32"]
   ]
   ```

   Each entry is a name, a WGSL type and, for an array, its length. The
   directional lights are in the order the GLSL assumes: key, back,
   plate, plate fill. A colour is the light's colour times its
   intensity, in linear space; a direction is a unit vector in world
   space, from the scene towards the light: the light's world position
   less its target's, normalised, as the pinned release's `WebGLLights`
   computes it (checked against r187's source, 25 December 2026). The
   targets stay at the world's origin while the lights ride the rig, so
   turning a light's local position alone gives the wrong direction.
   The hemisphere's direction is the fill light's world position,
   normalised.
8. **The WebGPU code builds into its own chunk, `docs/webgpu.js`**:
   `rollup.config.js` names it in `manualChunks`, for every module under
   `src/webgpu/`. The built page does not preload it. Rollup moves a
   manual chunk's static imports into that chunk unless another manual
   chunk holds them, which would make `main.js` load `webgpu.js` at the
   start. So a module under `src/webgpu/` imports only from
   `src/webgpu/`, from `src/sdf/` and from modules the `shaders` chunk
   already holds, such as `src/cake/place.js`; whatever else it needs
   is passed in as an argument.

## Steps

### Step 1: The engine, its key and its radios

- Adds `app/src/scene/engine.js`, pure: `ENGINES`, `DEFAULT_ENGINE`
  (`"webgl"`) and `engineOfQuery(isWebgpuSupported, search)`.
- Changes `app/src/ui/keys.js`: shortcutOf() names `r` and `R`
  `"engine-toggle"`, and connectKeys() takes `onEngineToggle`.
- Changes `app/src/ui/help-dialog.js`: a change of a `renderer` radio
  calls `onEngineChange` with its value, `sync()` takes `engine`, and a
  new `setWebgpuAvailable()` enables or disables the WebGPU radio.

It should name the engine a query asks for, `webgpu` only where the
query says `renderer=webgpu` and WebGPU is supported, and name `r` and
`R`, with no Alt, Ctrl or Cmd held, as the engine toggle (Agent QA 1
and 3).

**Agent QA**

1. **Do:** `node --input-type=module -e 'import { engineOfQuery } from "./app/src/scene/engine.js"; console.log(engineOfQuery(true, "?renderer=webgpu"), engineOfQuery(false, "?renderer=webgpu"), engineOfQuery(true, ""), engineOfQuery(true, "?renderer=metal"));'`
   - **Expect:** `webgpu webgl webgl webgl`
2. **Do:** `node --check app/src/scene/engine.js && node --check app/src/ui/keys.js && node --check app/src/ui/help-dialog.js`
   - **Expect:** prints nothing.
3. **Do:** `node --input-type=module -e 'import { shortcutOf } from "./app/src/ui/keys.js"; console.log(shortcutOf({ key: "r" }), shortcutOf({ key: "R", shiftKey: true }), shortcutOf({ key: "r", metaKey: true }));'`
   - **Expect:** `engine-toggle engine-toggle null`

### Step 2: The uniform tables and the packer [P]

- Adds `app/src/webgpu/uniforms.js`, pure: `CAKE_UNIFORM_TABLE`, one
  entry for every uniform `createCakeUniforms()` declares;
  `FRAME_UNIFORM_TABLE` (Decision 7); `layoutOf(table)`, giving each
  entry's byte offset and the struct's size by WGSL's
  [alignment and size](https://www.w3.org/TR/WGSL/#alignment-and-size)
  rules; `structWgslOf(name, table)`, the struct's WGSL text; and
  `packUniforms(floats, ints, layout, values)`, which writes values into
  two typed-array views of one buffer and allocates nothing. `values`
  is keyed by name, each entry holding its value under `value`, as
  Three.js's uniforms do, so `quad.material.uniforms` is passed as it
  stands.
- An array's elements are `vec4f`, whatever the GLSL's element type (the
  brief's Decision 7). A value may be a number, a Three.js `Color`,
  `Vector2`, `Vector3`, `Vector4` or `Matrix4`, an array of those, or a
  flat `Float32Array`, which is how 17 of the 59 cake uniforms are held
  (checked 25 December 2026): one vector, or an array's elements end to
  end. A flat array is read in strides of its GLSL type's components,
  each stride widened to one `vec4f` element: 4 for most, 2 for
  `decorationKinds`, a `vec2[16]`. A table entry whose stride is not 4
  names it after its length.

It should lay a struct out as WGSL does, and generate its text with
every entry in table order (Agent QA 1 and 2).

It should pack a number, an integer, a vector and a flat array of
two-number slots at the offsets the layout gives (Agent QA 3).

**Agent QA**

1. **Do:** `node --input-type=module -e 'import { layoutOf } from "./app/src/webgpu/uniforms.js"; const l = layoutOf([["a", "f32"], ["b", "vec3f"], ["c", "f32"], ["d", "vec4f", 3], ["e", "mat4x4f"], ["f", "i32"]]); console.log(l.entries.map((e) => e.offset).join(" "), l.size);'`
   - **Expect:** `0 16 28 32 80 144 160`
2. **Do:** `node --input-type=module -e 'import { structWgslOf } from "./app/src/webgpu/uniforms.js"; console.log(structWgslOf("T", [["a", "f32"], ["d", "vec4f", 3]]));'`
   - **Expect:** a WGSL struct named `T` with the members `a: f32` and
     `d: array<vec4f, 3>`, in that order.
3. **Do:** `node --input-type=module -e 'import { layoutOf, packUniforms } from "./app/src/webgpu/uniforms.js"; const layout = layoutOf([["a", "f32"], ["n", "i32"], ["k", "vec4f", 2, 2], ["v", "vec3f"]]); const buffer = new ArrayBuffer(layout.size); const floats = new Float32Array(buffer); const ints = new Int32Array(buffer); packUniforms(floats, ints, layout, { a: { value: 1.5 }, n: { value: 3 }, k: { value: new Float32Array([1, 2, 3, 4]) }, v: { value: new Float32Array([7, 8, 9]) } }); console.log(floats[0], ints[1], Array.from(floats.slice(4, 12)).join(","), Array.from(floats.slice(12, 15)).join(","));'`
   - **Expect:** `1.5 3 1,2,0,0,3,4,0,0 7,8,9`

### Step 3: The canvas, the device and the scaffold's pass

- Changes `app/index.html`: a second canvas, `class="scene scene-webgpu"`,
  after the first, with the same `role` and `aria-label`.
- Changes `app/styles/main.css`: the rule of Decision 1.
- Adds `app/src/webgpu/device.js`: asks for the adapter and the device,
  configures the canvas (Decision 5), reports every compilation message
  and every `uncapturederror` (the brief's Decision 15), and calls a
  handler when the device is lost.
- Adds `app/src/webgpu/march/shader.js` and `march/pass.js`: the
  scaffold's shader (Decision 4), exported as `marchShaderWgsl`, and
  `createMarchPass()`, which builds its pipeline with
  `createRenderPipelineAsync()` and draws it.
- Adds `app/src/webgpu/renderer.js`: `createWebgpuRenderer()`, async,
  which makes the device, the uniform buffer and the pass, runs the
  check of Decision 6, and returns `draw()`, `resize()` and `dispose()`.
  `draw()` calls `scene.updateMatrixWorld()`, packs the frame's and the
  cake's uniforms (the brief's Decisions 5 and 6), writes the buffer and
  draws one frame. Nothing on that path allocates.

_(no observable behaviour until step 4 connects it)_

**Agent QA**

1. **Do:** `for f in app/src/webgpu/*.js app/src/webgpu/march/*.js; do node --check "$f"; done`
   - **Expect:** prints nothing.
2. **Do:** `grep -c "getCompilationInfo\|uncapturederror\|\.lost" app/src/webgpu/device.js`
   - **Expect:** 3 or more.

### Step 4: The switch

- Changes `app/src/main.js`: holds the engine; reads
  `engineOfQuery()` at load; on a switch to `webgpu` imports
  `./webgpu/renderer.js` once, by a dynamic `import()`, and awaits
  createWebgpuRenderer(); writes `data-engine` on `<html>` only once
  the engine it names is drawing, and keeps the loading screen up until
  the engine the page starts in is drawing; draws each frame with one
  engine;
  passes resize() and the pixel ratio to both; steps Auto only while the
  engine is `webgl` (the brief's Decision 13); connects the input to
  both canvases (Decision 1); and falls back as Decision 3 says.
- Writes `data-view="march"` on `canvas.scene-webgpu`.

It should switch engine by `r` and by Help's radios, both ways, and
start in WebGPU from `?renderer=webgpu`, with the radios, `data-engine`
and the canvas shown all agreeing (Agent QA 1 and 2, Manual QA 2, 3
and 7).

It should draw the two cylinders where the WebGL cake stands, and keep
them there through a drag, a zoom, a pan, the turntable and a resize
(Agent QA 2 and 3, Manual QA 4 and 5).

It should show the page behind the cylinders, as the WebGL canvas does,
and print no error or warning in either engine (Agent QA 1 to 4, Manual
QA 1 and 2).

It should leave a browser without WebGPU in WebGL, with the WebGPU radio
disabled, `r` doing nothing, and no error or warning (Agent QA 4).

It should fetch no WebGPU module until the engine is first switched, in
the source site and in the built one, where the code is a chunk of its
own (Agent QA 5, and step 5's Agent QA 1 and 2).

It should count frames in the Performance dialog's line while WebGPU
draws (Manual QA 6).

It should return to WebGL, with the radio disabled, if the device is
lost (step 3's Agent QA 2 shows the handler exists; nothing here can
force a loss, so Manual QA lists it as not checked).

**Agent QA**

1. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/#3" --eval 'new Promise((done) => { const before = document.documentElement.dataset.engine; window.dispatchEvent(new KeyboardEvent("keydown", { key: "r" })); setTimeout(() => done(before + " " + document.documentElement.dataset.engine), 3000); })' --out $SCRATCH/34-switched.png`
   - **Expect:** `eval: "webgl webgpu"`, `console: 0 errors, 0 warnings`,
     and a screenshot of two flat-shaded cylinders, not the cake.
2. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/?renderer=webgpu#3" --reduced-motion yes --eval 'document.documentElement.dataset.engine + " " + document.querySelector("canvas.scene-webgpu").dataset.view' --out $SCRATCH/34-webgpu.png`
   - **Expect:** `eval: "webgpu march"`, `console: 0 errors, 0 warnings`,
     and a screenshot of a wide flat cylinder in the plate's colour with
     a narrower one in the first layer's colour on it, as tall as the
     layers page `#3` has shown by then, which may be one. The page's
     background shows around them.
3. **Do:** the same command with `--url "http://localhost:2222/#3"` and
   `--out $SCRATCH/34-webgl.png`, then open both screenshots.
   - **Expect:** the cylinders cover the place, the width and the height
     the cake and its plate take in the WebGL picture, to within a few
     pixels.
4. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/?renderer=webgpu#3" --disable-webgpu yes --eval 'window.dispatchEvent(new KeyboardEvent("keydown", { key: "r" })), document.documentElement.dataset.engine + " " + document.querySelector("input[name=renderer][value=webgpu]").disabled'`
   - **Expect:** `eval: "webgl true"` and `console: 0 errors, 0 warnings`.
5. **Do:** `grep -n "webgpu/" app/src/main.js`
   - **Expect:** one line, the dynamic `import("./webgpu/renderer.js")`;
     no static import of a module under `webgpu/`.

### Step 5: The build

- Changes `rollup.config.js` (Decision 8).
- Runs `npm run build`.

_(its behaviour is step 4's fifth criterion)_

**Agent QA**

1. **Do:** `npm run build && ls docs/*.js && grep -c "webgpu.js" docs/index.html`
   - **Expect:** `docs/main.js`, `docs/shaders.js` and `docs/webgpu.js`,
     no other script, and a count of 0. The build prints its one known
     warning, the circular dependency, and no other.
2. **Do:** `grep -c 'from"./webgpu.js"' docs/main.js`
   - **Expect:** `0`: the built `main.js` reaches the chunk only by its
     dynamic `import()` (Decision 8). A count alone: the file is
     minified and is never printed.
3. **Do:** serve `docs/` on 2223 as Agent check 3 says, then run step
   4's Agent QA 2 against `http://localhost:2223/?renderer=webgpu#3`.
   - **Expect:** as there.

### Step 6: ADR 006 and the rules

- Adds `adr/006-webgpu-mesh-renderer.md`: the context (the phone result
  in the brief's Context), the decision (the brief's Decisions 1 and 9
  to 12, in a few lines) and the consequences, naming ADR 001 as
  superseded in part.
- Changes `CLAUDE.md`, as the brief's Decision 1 lists: the three
  rulings bind the WebGL renderer; WGSL lives in modules as GLSL does;
  the layout gains `src/webgpu/`; "What this repo is" and "Rollup build"
  describe the second renderer and its chunk;
  [Never read minified Three.js code](../../CLAUDE.md#critical-never-read-minified-threejs-code)
  names `docs/webgpu.js` beside the other built files; and
  [Agent checks](../../CLAUDE.md#agent-checks) 3 and 6 name
  `webgpu.js` beside `main.js` and `shaders.js`.
- `CLAUDE.md` is git-ignored, so no commit holds these edits: the
  `implemented` Audit entry lists each rule reworded, and Manual QA 10
  has the Lead Developer read them.
- `README.md` needs no change: it lists no shortcut and names no
  renderer (checked 25 December 2026).

_(no observable behaviour)_

**Agent QA**

1. **Do:** `ls adr/ && grep -c "ADR 006\|adr/006" CLAUDE.md`
   - **Expect:** `006-webgpu-mesh-renderer.md` listed, and a count of 1
     or more.

## Done when

Every Agent QA block passes, CLAUDE.md's Agent checks 1 to 7 pass, and
`r` flips between the WebGL cake and two cylinders standing in its
place.

## Manual QA

**Preconditions.** From the repo root run `npx serve app -p 2222`. Open
`http://localhost:2222/#3` in the Ecosia Browser, open its dev tools
console, and hard-reload.

1. **Do:** Watch the console as the page loads.
   - **Expect:** No error and no warning.
2. **Do:** Press `r`.
   - **Expect:** The cake is replaced by two plain cylinders: a wide,
     flat one where the plate was and a taller one where the cake was.
     The page's background shows around them. No error in the console.
3. **Do:** Press `h`, and look at Rendering engine. Choose WebGL, then
   WebGPU, then press `x`.
   - **Expect:** WebGPU is selected when the dialog opens. Each choice
     swaps the picture at once, behind the dialog.
4. **Do:** In WebGPU, drag the picture, scroll to zoom, Shift-drag to
   pan, then double-click.
   - **Expect:** The cylinders turn, tilt, grow and move as the cake
     does in WebGL, and return to the first view on the double-click.
   - **Why:** proves the camera's matrices reach the shader.
5. **Do:** Press `r` twice a second for five seconds, while dragging the
   browser window's edge to resize it.
   - **Expect:** Each picture stays in the same place and at the same
     size as the other. Nothing stretches, blurs or flashes blank.
6. **Do:** In WebGPU, press `q`.
   - **Expect:** The Performance popup opens and its last line counts
     frames a second.
7. **Do:** Open `http://localhost:2222/?renderer=webgpu#pancake`.
   - **Expect:** The loading screen, then cylinders, with WebGPU
     selected in Help.
8. **Do:** In the dev tools' device toolbar choose a phone, reload
   `http://localhost:2222/?renderer=webgpu#3`, and press the Menu
   button.
   - **Expect:** The cylinders fit the narrow view as the cake does, and
     the Rendering engine setting can be changed by touch.
9. **Do:** Open `http://localhost:2222/#3` in Safari and in Firefox, and
   press `r`.
   - **Expect:** Either the cylinders, or no change with the WebGPU
     radio greyed out in Help. No error in either console.
10. **Do:** Read `adr/006-webgpu-mesh-renderer.md`, then in `CLAUDE.md`
    the sections SDF raymarching, not triangles; Three.js; What this
    repo is; Rollup build; and Agent checks.
    - **Expect:** The one-quad ruling, the ban on reimplementing a
      chunk and "One renderer and one animation loop" each say they
      bind the WebGL renderer; WGSL is named beside GLSL; and
      `docs/webgpu.js` is named wherever the built files are.
    - **Why:** `CLAUDE.md` is git-ignored, so no diff shows its rules
      reworded.

**Looks wrong, but isn't**

- The cylinders are flat-coloured and unshaded by anything but one
  light. The cake arrives in the next three plans.
- In WebGPU, Auto does not change the levels in the Performance popup,
  and the three term levers do nothing.

**Not checked by anyone:** the fall back to WebGL when the GPU device is
lost.

## Audit

- **2026-12-25T22:27:02Z** — **drafted**: the scaffold, from the brief's
  Decisions 1 to 6 and 13 to 15. The agent proposed every local
  Decision and inferred the criteria.
- **2026-12-25T23:30:36Z** — **reviewed**: in the batch's review,
  against the code. Fixed: packUniforms() takes the flat Float32Arrays
  that hold 17 of the 59 cake uniforms, with a stride for
  decorationKinds, and its arguments run A to Z, with an Agent QA of its
  own; a light's direction is its world position less its target's; a
  module under src/webgpu/ imports only what keeps the chunk out of
  main.js, with a count that proves it; the loading screen waits for the
  engine the page starts in; the screenshot's expectations no longer
  assume a tall stack on page 3 or a dark page; README.md needs no
  change; CLAUDE.md is git-ignored, so Manual QA 10 reads its rules as
  reworded. Now 10 criteria and 10 Manual QA steps.
