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
   still serves both. With no `data-engine` yet, the second canvas is
   the hidden one, so it never lies over the first at the start.
   connectDrag(), connectZoom() and the double-click listener are
   connected to each canvas; only the shown one receives input.
2. **`r` works wherever `t` does**, the Help modal included, and a held
   `r` switches once. Its shortcut is named `"engine-toggle"`.
3. **Support is `navigator.gpu !== undefined`**, read once at load. A
   failure found later, when the adapter, the device or a pipeline
   cannot be made, or the device is lost, sets the engine back to
   `webgl` and disables the radio in the same way. Either way the
   console takes the one `console.info`, and no error, that the brief's
   Decision 3 asks for.
4. **The scaffold's picture.** One full-screen triangle. Its fragment
   shader builds each pixel's ray from `frame.cameraWorldMatrix` and
   `frame.cameraProjectionMatrixInverse`, as rayDirectionAt() in
   `app/src/raymarch/fragment.js` does, with the matrix's fourth column,
   the camera's place, as the ray's origin. It intersects the two capped
   cylinders that `cake.plateBound*` and `cake.stackBound*` describe, by
   a port of that file's cylinderSpan(), and draws the nearer. The
   stack's cylinder takes `cake.layerColors[0]`, the plate's
   `cake.plateColor`, each lit by the key light alone, as its colour
   times the cosine of the angle to the light, never below 0. Pixels
   that miss both are transparent. The colours are written as they
   stand, with no tone mapping or colour-space conversion, so they look
   darker than the cake's: [Plan 37](37-wgsl-shading.md) adds both, and
   the vignette. A cylinder of zero radius is a miss, so a page with no
   cake draws nothing: both bounds are all zeros there from load, and
   reach all zeros within a second of leaving a cake, the cylinders
   shrinking meanwhile as the cake does (measured from the motion's code
   on all 12 recipes, 25 December 2026).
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
9. **The engine wanted and the engine drawing are two values.** A query,
   `r` or a radio sets the wanted one, and the radios show it at once.
   renderFrame() draws with the wanted engine once its renderer is
   ready, and with WebGL until then, and writes `data-engine` after it
   has drawn with an engine, where the value differs.
   createWebgpuRenderer() is called at most once, and its promise is
   kept: a second press while it is pending sets the wanted engine back
   to `webgl`, and nothing on screen changes. A failure sets the wanted
   engine to `webgl` and disables the radio whichever engine is wanted
   by then. The loading screen fades only while the engine drawing is
   the engine wanted.
10. **One uniform buffer holds both structs**: `frame` at offset 0, and
    `cake` at the next multiple of 256 bytes past it, the default
    [`minUniformBufferOffsetAlignment`](https://www.w3.org/TR/webgpu/#limits),
    worked out from the frame's layout, never written as a number. With
    this plan's tables `FrameUniforms` is 352 bytes and `CakeUniforms`
    2144, so `cake` starts at 512 and the buffer is 2656 bytes, well
    within `maxUniformBufferBindingSize`, 65536. The typed-array views of
    each struct's range are made once.
11. **Auto starts measuring afresh on the return to WebGL.** It is not
    stepped while WebGPU draws, and its state holds no clock of its own,
    but the first frame time it would see on the return is a WebGPU
    frame's. So the frame that returns calls settleAuto(), as goToPage()
    does on reaching a cake from a page with none.
12. **A new size waits for the next frame.** The `ResizeObserver` runs
    after a frame's draw and before its paint, and setting a canvas's
    size clears it, so a resize there paints a blank frame in either
    engine. The observer therefore only notes the size, and
    renderFrame() calls resize() before it draws. For that one frame the
    CSS stretches the last picture to the new size.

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
`R`, with no Alt, Ctrl or Cmd held, as the engine toggle, once however
long it is held (Agent QA 1, 3 and 4).

**Agent QA**

1. **Do:** `node --input-type=module -e 'import { engineOfQuery } from "./app/src/scene/engine.js"; console.log(engineOfQuery(true, "?renderer=webgpu"), engineOfQuery(false, "?renderer=webgpu"), engineOfQuery(true, ""), engineOfQuery(true, "?renderer=metal"));'`
   - **Expect:** `webgpu webgl webgl webgl`
2. **Do:** `node --check app/src/scene/engine.js && node --check app/src/ui/keys.js && node --check app/src/ui/help-dialog.js`
   - **Expect:** prints nothing.
3. **Do:** `node --input-type=module -e 'import { shortcutOf } from "./app/src/ui/keys.js"; console.log(shortcutOf({ key: "r" }), shortcutOf({ key: "R", shiftKey: true }), shortcutOf({ key: "r", metaKey: true }), shortcutOf({ key: "r", ctrlKey: true }), shortcutOf({ key: "r", altKey: true }));'`
   - **Expect:** `engine-toggle engine-toggle null null null`
4. **Do:** `node --input-type=module -e 'import { connectKeys } from "./app/src/ui/keys.js"; globalThis.window = new EventTarget(); let count = 0; let isOpen = false; connectKeys({ isModalOpen: () => isOpen, isPopupFocused: () => false, onEngineToggle: () => count++ }); const press = (repeat) => window.dispatchEvent(Object.assign(new Event("keydown"), { key: "r", repeat })); press(false); press(true); press(true); isOpen = true; press(false); console.log(count);'`
   - **Expect:** `2`: a held `r` counts once, and a press counts with
     the Help modal open.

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
- A value is read by the fields Three.js's objects carry, `elements`,
  `r`, `g`, `b` or `x`, `y`, `z`, `w`, never by calling one of their
  methods, so Node can check the packer with plain objects. A
  `Matrix4`'s `elements` are copied in order, both being column by
  column.

It should lay a struct out as WGSL does, and generate its text with
every entry in table order (Agent QA 1 and 2).

It should pack a number, an integer, a vector, a matrix, an array of
colours and a flat array of two-number slots at the offsets the layout
gives (Agent QA 3 to 5).

**Agent QA**

1. **Do:** `node --input-type=module -e 'import { layoutOf } from "./app/src/webgpu/uniforms.js"; const l = layoutOf([["a", "f32"], ["b", "vec3f"], ["c", "f32"], ["d", "vec4f", 3], ["e", "mat4x4f"], ["f", "i32"]]); console.log(l.entries.map((e) => e.offset).join(" "), l.size);'`
   - **Expect:** `0 16 28 32 80 144 160`
2. **Do:** `node --input-type=module -e 'import { structWgslOf } from "./app/src/webgpu/uniforms.js"; console.log(structWgslOf("T", [["a", "f32"], ["d", "vec4f", 3]]));'`
   - **Expect:** a WGSL struct named `T` with the members `a: f32` and
     `d: array<vec4f, 3>`, in that order.
3. **Do:** `node --input-type=module -e 'import { layoutOf, packUniforms } from "./app/src/webgpu/uniforms.js"; const layout = layoutOf([["a", "f32"], ["n", "i32"], ["k", "vec4f", 2, 2], ["v", "vec3f"]]); const buffer = new ArrayBuffer(layout.size); const floats = new Float32Array(buffer); const ints = new Int32Array(buffer); packUniforms(floats, ints, layout, { a: { value: 1.5 }, n: { value: 3 }, k: { value: new Float32Array([1, 2, 3, 4]) }, v: { value: new Float32Array([7, 8, 9]) } }); console.log(floats[0], ints[1], Array.from(floats.slice(4, 12)).join(","), Array.from(floats.slice(12, 15)).join(","));'`
   - **Expect:** `1.5 3 1,2,0,0,3,4,0,0 7,8,9`
4. **Do:** `node --input-type=module -e 'import { layoutOf, packUniforms } from "./app/src/webgpu/uniforms.js"; const layout = layoutOf([["a", "f32"], ["u", "vec2f"], ["m", "mat4x4f"], ["c", "vec4f", 2, 3]]); const buffer = new ArrayBuffer(layout.size); const floats = new Float32Array(buffer); const color = (r, g, b) => ({ isColor: true, r, g, b }); packUniforms(floats, new Int32Array(buffer), layout, { a: { value: 1 }, u: { value: { isVector2: true, x: 2, y: 3 } }, m: { value: { isMatrix4: true, elements: Array.from({ length: 16 }, (_, i) => i) } }, c: { value: [color(4, 5, 6), color(7, 8, 9)] } }); console.log([[2, 4], [5, 9], [20, 23], [24, 27]].map((s) => floats.slice(...s).join(",")).join(" "));'`
   - **Expect:** `2,3 1,2,3,4 4,5,6 7,8,9`
5. **Do:** `node --input-type=module -e 'import { layoutOf, packUniforms } from "./app/src/webgpu/uniforms.js"; const layout = layoutOf([["p", "vec3f"], ["a", "f32"], ["q", "vec4f"]]); const buffer = new ArrayBuffer(layout.size); const floats = new Float32Array(buffer); packUniforms(floats, new Int32Array(buffer), layout, { p: { value: { x: 1, y: 2, z: 3 } }, a: { value: 4 }, q: { value: { x: 5, y: 6, z: 7, w: 8 } } }); console.log(floats.join(","));'`
   - **Expect:** `1,2,3,4,5,6,7,8`

### Step 3: The canvas, the device and the scaffold's pass

- Changes `app/index.html`: a second canvas, `class="scene scene-webgpu"`,
  after the first, with the same `role` and `aria-label`.
- Changes `app/styles/main.css`: the rule of Decision 1.
- Adds `app/src/webgpu/device.js`: asks for the adapter and the device,
  configures the canvas (Decision 5), reports every compilation message
  and every `uncapturederror` (the brief's Decision 15), and calls a
  handler when the device is lost, though not for its own dispose(),
  whose loss reason is `"destroyed"`. A `null` adapter or canvas context
  is a failure to start (Decision 3).
- Adds `app/src/webgpu/march/shader.js` and `march/pass.js`: the
  scaffold's shader (Decision 4), exported as `marchShaderWgsl`, and
  `createMarchPass()`, which builds its pipeline with
  `createRenderPipelineAsync()` and draws it.
- Adds `app/src/webgpu/renderer.js`:
  `createWebgpuRenderer({ camera, canvas, lights, onDeviceLost, scene,
  uniforms })`, async, which makes the device, the uniform buffer
  (Decision 10) and the pass, runs the check of Decision 6, and returns
  `draw()`, `resize(width, height, pixelRatio)` and `dispose()`.
  resize() sizes the canvas as `WebGLRenderer.setSize()` does, each side
  times the ratio and floored, and never below 1 pixel. `draw()` calls
  `scene.updateMatrixWorld()`, packs the frame's and the cake's uniforms
  (the brief's Decisions 5 and 6), writes the buffer and draws one
  frame. `drawingBufferSize` comes from the canvas, since only the WebGL
  drawFrame() writes that uniform. The path allocates nothing beyond the
  objects WebGPU itself makes each frame, the command encoder, the pass
  encoder, the texture view and the command buffer: the descriptors, the
  submit array and the scratch colours and vectors are made once.

_(no observable behaviour until step 4 connects it)_

**Agent QA**

1. **Do:** `for f in app/src/webgpu/*.js app/src/webgpu/march/*.js; do node --check "$f"; done`
   - **Expect:** prints nothing.
2. **Do:** `grep -c "getCompilationInfo\|uncapturederror\|\.lost" app/src/webgpu/device.js`
   - **Expect:** 3 or more.

### Step 4: The switch

- Changes `app/src/main.js`: holds the engine wanted and the engine
  drawing (Decision 9); reads `engineOfQuery()` at load; on a switch to
  `webgpu` imports `./webgpu/renderer.js` once, by a dynamic `import()`,
  and awaits createWebgpuRenderer(); gives the new renderer the view's
  size and pixel ratio at once, then passes each resize(), which waits
  for the next frame (Decision 12), and each change of ratio to both;
  draws each frame with one engine; steps Auto only while WebGL draws
  (the brief's Decision 13, and Decision 11); connects the input to both
  canvases (Decision 1); and falls back as Decision 3 says. The file's
  own opening comment, which says nothing reads the toggle, is brought
  up to date.
- Writes `data-view="march"` on `canvas.scene-webgpu`.

It should switch engine by `r` and by Help's radios, both ways, and
start in WebGPU from `?renderer=webgpu`, with the radios, `data-engine`
and the canvas shown all agreeing (Agent QA 1 and 2, Manual QA 2, 3
and 7).

It should follow the last of two presses or choices that come close
together, the radios showing the engine wanted and `data-engine` the
engine drawing (Agent QA 6).

It should draw the two cylinders where the WebGL cake stands, and keep
them there through a drag, a zoom, a pan, the turntable and a resize,
which paints no blank frame in either engine (Agent QA 2, 3 and 8,
Manual QA 4 and 5).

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

It should return to WebGL, with the radio disabled and `r` doing
nothing, if the device is lost (Agent QA 7, which pretends a loss;
nothing here can force a real one, so Manual QA lists that as not
checked).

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
   - **Expect:** the plate's cylinder is as wide as the plate in the
     WebGL picture, to within about 5 pixels, and in the same place. The
     other cylinder is centred where the cake is and stands on the
     plate, up to about 25 pixels wider on each side and taller than the
     cake, as a bound is: on `#3` about 11 millimetres a side and 13 in
     height.
4. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/?renderer=webgpu#3" --disable-webgpu yes --eval 'window.dispatchEvent(new KeyboardEvent("keydown", { key: "r" })), document.documentElement.dataset.engine + " " + document.querySelector("input[name=renderer][value=webgpu]").disabled'`
   - **Expect:** `eval: "webgl true"`, `console: 0 errors, 0 warnings`,
     and one `info:` line saying that WebGPU is not available.
5. **Do:** `grep -n "webgpu/" app/src/main.js`
   - **Expect:** one line, the dynamic `import("./webgpu/renderer.js")`;
     no static import of a module under `webgpu/`, and no comment naming
     a path under it.
6. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/#3" --eval 'new Promise((done) => { const press = () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "r" })); press(); press(); setTimeout(() => { const first = document.documentElement.dataset.engine + " " + document.querySelector("input[name=renderer]:checked").value; press(); setTimeout(() => done(first + " " + document.documentElement.dataset.engine), 1000); }, 3000); })'`
   - **Expect:** `eval: "webgl webgl webgpu"` and
     `console: 0 errors, 0 warnings`.
7. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/#3" --eval 'new Promise((done) => { const original = GPUAdapter.prototype.requestDevice; let lose; GPUAdapter.prototype.requestDevice = async function () { const device = await original.call(this); Object.defineProperty(device, "lost", { value: new Promise((resolve) => { lose = resolve; }) }); return device; }; const state = () => document.documentElement.dataset.engine + " " + document.querySelector("input[name=renderer]:checked").value + " " + document.querySelector("input[value=webgpu]").disabled; const press = () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "r" })); press(); setTimeout(() => { const first = state(); lose({ message: "a trial", reason: "unknown" }); setTimeout(() => { press(); setTimeout(() => done(first + " | " + state()), 300); }, 500); }, 2000); })'`
   - **Expect:** `eval: "webgpu webgpu false | webgl webgl true"`,
     `console: 0 errors, 0 warnings`, and one `info:` line saying that the
     device was lost. The device itself is fine: only its `lost` promise
     is replaced.
8. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/#3" --reduced-motion yes --eval 'new Promise((done) => { const [webgl, webgpu] = document.querySelectorAll("canvas.scene"); const copy = document.createElement("canvas").getContext("2d", { willReadFrequently: true }); const isBlank = (canvas) => { copy.clearRect(0, 0, 300, 150); copy.drawImage(canvas, 0, 0, 300, 150); return !copy.getImageData(0, 0, 300, 150).data.some((n) => n > 0); }; const probe = (canvas, width, then) => { let count = 0; const observer = new ResizeObserver(() => { if (count++ === 0) { requestAnimationFrame(() => { webgl.style.width = width; }); return; } observer.disconnect(); then(isBlank(canvas)); }); observer.observe(webgl); }; probe(webgl, "400px", (first) => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "r" })); setTimeout(() => probe(webgpu, "450px", (second) => done(first + " " + second)), 2000); }); })'`
   - **Expect:** `eval: "false false"` and
     `console: 0 errors, 0 warnings`: neither canvas is blank in the
     frame that sees its new size.

### Step 5: The build

- Changes `rollup.config.js` (Decision 8).
- Runs `npm run build`.

_(its behaviour is step 4's sixth criterion)_

**Agent QA**

1. **Do:** `npm run build && ls docs/*.js && grep -c "webgpu.js" docs/index.html`
   - **Expect:** `docs/main.js`, `docs/shaders.js` and `docs/webgpu.js`,
     no other script, and a count of 0. The build prints its one known
     warning, the circular dependency, and no other.
2. **Do:** `grep -c 'from"./webgpu.js"\|import"./webgpu.js"' docs/main.js docs/shaders.js`
   - **Expect:** `docs/main.js:0` and `docs/shaders.js:0`: the built
     `main.js` reaches the chunk only by its dynamic `import()`, and no
     chunk it loads at the start imports it (Decision 8). Counts alone:
     the files are minified and are never printed.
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
     scale as the other: the cylinders a little bigger than the cake
     they stand for. Nothing blurs, flashes blank or stays stretched
     once the edge stops.
6. **Do:** In WebGPU, press `q`.
   - **Expect:** The Performance popup opens and its last line counts
     frames a second.
7. **Do:** Open `http://localhost:2222/?renderer=webgpu#pancake`.
   - **Expect:** The loading screen, then the plate's cylinder, then a
     second one on it as autoplay reveals the pancake, with WebGPU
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
  light, darker than the cake, black on the sides turned from it, and
  with no vignette behind them. The cake arrives in the next three
  plans.
- The cylinders are bounds, so the taller one is wider and taller than
  the cake.
- In WebGPU, Auto does not change the levels in the Performance popup,
  and the three term levers do nothing.

**Not checked by anyone:** the fall back to WebGL when the GPU device is
really lost. Step 4's Agent QA 7 checks a pretended loss.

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
- **2026-12-25T23:43:42Z** — **ruled**: by the unattended run's review
  stage. A page with no cake draws nothing, as its bounds are all zeros
  (Decision 4). The engine wanted and the engine drawing are two values,
  with one renderer ever made, so two switches close together end on the
  last one (Decision 9). The second uniform binding starts at a multiple
  of 256 bytes, worked out from the first struct (Decision 10). The
  return to WebGL calls settleAuto(), so a WebGPU frame's time is never
  judged (Decision 11). Step 3's "nothing on that path allocates" could
  not be met, as WebGPU makes an encoder, a view and a command buffer
  each frame: the path now allocates nothing beyond those.
- **2026-12-25T23:43:42Z** — **reviewed**: in the unattended run, for
  drift, APIs and measures. Claims about the code hold, as do the
  Three.js r187 and W3C WebGPU ones checked; an in-memory Rollup build
  keeps the chunk out of main.js and shaders.js. Fixed: Agent QA 3
  expected the cylinders within a few pixels of the cake, where the
  stack's bound is some 16 pixels a side wider, and Manual QA 5 the same
  size; the ray's origin, the second canvas's state before `data-engine`,
  the one `console.info`, the renderer's signature, its canvas size and
  its loss by dispose() were unstated. Added Agent QA for a matrix, a
  vec2f and colours (step 2, line 4), Ctrl and Alt (step 1, line 3),
  two quick presses (step 4, line 6) and shaders.js (step 5, line 2).
  Now 11 criteria and 10 Manual QA steps.
- **2026-12-25T23:53:27Z** — **implemented**: all six steps, unattended.
  Added scene/engine.js, webgpu/ (uniforms, device, renderer, march/shader,
  march/pass) and ADR 006; changed main.js, keys.js, help-dialog.js,
  index.html, main.css, rollup.config.js and, by the build, docs/. Every
  Agent QA block passes; steps 1 and 2 were first seen to fail. On `#3` the
  plate's cylinder is about 3 pixels a side wider than the plate, and the
  stack's about 15 wider than the cake. FrameUniforms is 352 bytes and
  CakeUniforms 2144, as Decision 10 says. uniforms.js also exports
  `uniformsWgsl`, both structs and their bindings, and `roundUpTo()`.
  QA reconciled: step 4 gains Agent QA 7, a pretended device loss, which its
  last criterion now cites; step 5 points at the sixth criterion; Manual QA 7
  says the pancake's cylinders come one at a time; "Not checked" says a real
  loss. CLAUDE.md, git-ignored, reworded in ten places: What this repo is
  (the second renderer and its switch); the one-quad ruling, the ban on
  reimplementing a chunk and "One renderer and one animation loop" (each
  binds the WebGL renderer); GLSL lives in JavaScript modules (WGSL too);
  Never read minified Three.js code (docs/webgpu.js and its size); Rollup
  build (the third chunk and its import rule); the layout (src/webgpu/); and
  Agent checks 3 and 6 (webgpu.js).
- **2026-12-25T23:53:27Z** — **verified**: Agent checks 1 to 7 pass:
  every module parses; no line passes 80 characters but index.html's favicon
  (awk counts bytes, so it also flags keys.js comments with curly quotes, as
  it did before); changed files are served with 200 on 2222 and 2223;
  vendored Three.js and font checksums match; the build gives the same three
  files twice. The only browser run was check 7's headless Chrome, on both
  sites, with 0 errors and 0 warnings each time. No phone, touch, drag, frame
  rate or other browser was checked.
- **2026-12-25T23:58:55Z** — **ruled**: by the unattended run's final quality check. A new
  size of the canvas waits for the next frame (Decision 12). As built,
  every resize painted one blank frame in both engines, measured
  headless: 0 opaque pixels at the paint, where the frames either side
  held 101,317 and 92,804 in WebGL and 37,730 in WebGPU. Manual QA 5
  expects no blank flash. The other fix, to draw again inside the
  observer, would cost a second draw in every frame of a resize.
- **2026-12-25T23:59:14Z** — **quality-checked**: Fixed: each resize painted
  one blank frame in both engines, as the ResizeObserver cleared the
  canvas after the frame's draw; main.js now resizes at the next frame's
  start (Decision 12), and the headless probe that saw 0 opaque pixels
  then saw the whole picture; rollup.config.js's comment on
  builtIndexOf() is rewrapped. Added Agent QA for a held r (step 1, line
  4), Vector3 and Vector4 values (step 2, line 5) and the blank frame
  (step 4, line 8), and Manual QA 5 allows a stretch while the edge
  moves. Deferred: none. Verified fine: the per-frame path, disposal,
  device loss, the settle on the return to WebGL, both canvases' input
  and the table's types against the GLSL, all by reading; a switch in the
  middle of a drag, since a hidden canvas keeps its pointer capture until
  the pointer lifts, by the Pointer Events specification, not tried. Of 18
  mutants of uniforms.js, keys.js and engine.js, all are caught, 3 of them
  only by the new lines. Not run: macOS reported memory pressure level 2
  after the fix's one clean headless run on 2222, so step 4's Agent QA 1
  to 4 and 6 to 8, and step 5's 3, have not run since the edit, and line 8,
  a shortened form of the probe, has never run. Agent checks 1 to 6 pass.
- **2026-12-26T00:08:55Z** — **quality-checked**: round 2. Fixed: none in the
  code. Step 4's Agent QA 8 expected 0 warnings, but its own repeated
  getImageData() calls draw one from Chrome, so its Expect now names it;
  step 4's main.js bullet is rewrapped. Deferred: none. Verified fine:
  Decision 12's resize, by reading, on a load, a resize, a phone's
  rotation and a hidden tab: the next frame takes the size before the
  camera's fit and either engine's draw, and a WebGPU renderer that
  becomes ready while a size waits takes the old size, then the new one
  before its first draw. Run since the last code edit, headless, once
  each: step 4's Agent QA 1 to 4 and 6 to 8 on 2222 and step 5's 3 on
  2223, all as expected, with 0 errors, and 0 warnings but for line 8's
  own. The built site's screenshot is the source site's, byte for byte.
  Agent checks 1 to 6 pass. Not run: a drag, a pan, a zoom and a
  double-click on the second canvas, another browser, touch and a phone.
- **2026-12-26T00:09:46Z** — **verified**: by the unattended run's
  orchestrator. Step 4's Agent QA 8 now asks its scratch canvas for
  `willReadFrequently`, so the check raises no warning of its own and
  expects 0 again; run once headless, `false false`, with 0 errors and 0
  warnings. No code changed.
