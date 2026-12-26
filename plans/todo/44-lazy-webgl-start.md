---
title: The deferred WebGL start
description: Stops a page that starts in WebGPU from compiling the WebGL shader first, deferring that compile to the first switch to WebGL.
type: plan
---

## Context

The last plan of [batch 34](batch-34-webgpu-mesh-brief.md). It needs
[Plan 42](42-mesh-detail.md), which makes WebGPU the engine a supporting
browser starts in, and nothing needs it. After Plan 42 such a page still
compiles the WebGL shader before anything else, and then the WebGPU
renderer: it waits on both. The WebGL shader's compile is the long wait
at load on a phone, and a visitor who stays in WebGPU never uses it.
This plan defers it.

It was cut from Plan 42 because it reworks how `app/src/main.js`
starts, and can be judged apart from the Detail lever. It implements
the brief's [Decisions 3 and 4](batch-34-webgpu-mesh-brief.md#decisions)
for the start of the page. It changes no GLSL and no WGSL.

What stands in the way, in `app/src/main.js` (checked 26 December
2026):

- a top-level `await compileShader()` holds back everything after it:
  the first resize(), the keys, the dialogs and the loop;
- `isShaderLinked` gates the loop, and the apology shown when the
  shader fails;
- a `webglcontextlost` while loading shows that apology, whichever
  engine is wanted;
- the frame's engine is
  `webgpuRenderer === null ? "webgl" : engineWanted`, which takes WebGL
  to be always ready;
- compileShader() compiles two variants with `compileAsync()` and reads
  them back as the first and the last of the renderer's programs, which
  assumes nothing else compiles or draws with the WebGL renderer
  meanwhile. It prints one `Fragment uniforms` line, with
  `console.info`, which is how a check can tell that it ran.

Writing uniforms needs no compiled program, so writeCakeUniforms() and
setLightsForColorScheme() are untouched.

Compiling late is safe, checked in Three.js r187's `src/`:

- `compileAsync()` builds its programs at the call, reading the render
  target then, and only polls afterwards. `setPixelRatio()` and
  `setSize()` change sizes and the viewport, which the next
  `setRenderTarget()` resets, so the loop may resize meanwhile;
- `info.programs` lists programs in the order made. Only compileShader()
  makes any before WebGL first draws, and a restored context starts a
  new list;
- the loop keeps running after the context is lost: the loss only sets a
  flag that makes `render()` return early;
- on a lost context, the
  [KHR_parallel_shader_compile](https://registry.khronos.org/webgl/extensions/KHR_parallel_shader_compile/)
  status reads true, so the wait ends and the link status reads false.
  Other browsers may throw from making a program instead, so ask
  `isContextLost()` first;
- `compileAsync()` reads no uniforms, so Three.js logs no link error: a
  failed link is silent unless main.js says so.

Agent QA below writes `$SCRATCH` for the session's scratchpad folder,
written out in each command, and assumes the source site is served on
port 2222, as CLAUDE.md's [Agent check 3](../../CLAUDE.md#agent-checks)
sets out.

## Decisions

1. **The page waits on the engine it starts in, and only that one.**
   `webgpuStart` and, new, `webglStart` each hold the one attempt ever
   made to ready an engine. A WebGPU start sets `webgpuStart`, so
   [Plan 43](43-glb-download.md)'s download reuses its renderer.
   wantEngine() starts the engine wanted, and giveUpWebgpu() starts
   WebGL; both set the engine wanted before they start a load, so a load
   that fails at once is not overwritten. After calling one or the
   other, the start waits:

   ```js
   if (engineWanted === "webgpu") await webgpuStart;
   // Not `else`: a WebGPU start that fails has fallen back by now.
   if (engineWanted === "webgl") await webglStart;
   ```

2. **What the wait needs comes before it, and what answers the visitor
   after it.** The wait moves down main.js. Above it stay every function,
   every `const` and `let` they reach, the `webglcontextlost` listener,
   the first resize() with its ResizeObserver, and, moved up where they
   are now below, `tooltip`, `helpDialog`, `performanceDialog` and
   `controlsToggle`, which giveUpWebgpu() needs. Below it, in this order:
   the canvases' drag, zoom and double-click; `sliders`; connectKeys();
   `arrows`, `dialogs`, `tourPrompt`, `caption`, `playButton`;
   showPageControls(), showSliders(), writeHash(); the `hashchange`
   listener; the frame's functions; the loop. **`new Timer()` stays
   below the wait**: its first delta counts from its creation.
   The Menu button, held as `menuButton`, is `inert` for the wait, so no
   Help dialog opens over the loading screen. Escape still hides the controls during it, which
   is accepted. A size that changes during the wait is taken by the
   first frame, through `isResizeDue`.
3. **What draws is one rule**, engineToDrawOf(engineWanted,
   isWebglReady, isWebgpuReady), pure, in `app/src/scene/engine.js`: the
   engine wanted if it is ready, else the other if that is ready, else
   `null`. `isWebglReady` is set once both variants have linked;
   `isWebgpuReady` is `webgpuRenderer !== null`. On `null` the frame
   steps everything, draws nothing and leaves `data-engine` as it was.
   Auto holds unless the engine drawing is the engine wanted, as now.
4. **The WebGL shader compiles when WebGL is first wanted**, once. On a
   first switch the WebGPU renderer keeps drawing and `data-engine`
   stays `webgpu` until WebGL has drawn. If the GPU device is lost and
   WebGL was never compiled, giveUpWebgpu() starts the compile, and the
   WebGPU canvas's last picture, or none, stands until it is ready.
5. **The spinner's opening wait, `LOADING_MIN_SPIN_SECONDS`, is
   WebGL's.** A WebGPU start does not wait: its pipelines are made by
   `Async` calls, which do not block the page.
6. **If the WebGPU renderer fails to start**, the page compiles the
   WebGL shader at once, behind the loading screen still up, and falls
   back as [Plan 34](34-webgpu-scaffold.md)'s Decision 3 says.
7. **A WebGL shader that will not compile is given up for good**, by
   giveUpWebgl(): the WebGL radio is disabled, so `r` does nothing, and
   one `console.warn()` says so. Where the WebGPU renderer exists it
   draws on, the engine wanted returns to `webgpu`, and no apology
   shows. A context found lost when the compile is asked for counts as a
   failure, as does a compile that throws, whose message the warning then
   gives. Help's setWebgpuAvailable() becomes disableEngine(engine).
8. **The apology is for a page with no engine left**: WebGL given up
   with no WebGPU renderer, or WebGPU given up after WebGL. A
   `webglcontextlost` while loading shows it only where the engine
   wanted is `webgl`. showLoadFailure() also removes `data-loaded`, so
   the loading screen returns with the apology after it has faded, and a
   screen that shows the apology never fades. A start in `webgl`
   otherwise goes as now, and does not try WebGPU.
9. **One loop**, from the WebGL renderer's `setAnimationLoop()`,
   whichever engine draws. It starts if some engine can draw.
10. **The wait is measured, not gated**: one headless figure before and
    after, and Manual QA times a WebGPU start beside a WebGL start, on
    the desktop and on the phone.

## Steps

### Step 1: Check the names

Reads `app/src/main.js` as Plans 34 to 43 left it, and compares the
names this plan uses with the code: compileShader(), `isShaderLinked`,
the `webglcontextlost` listener, the loading screen's clearing,
engineOfQuery(), `webgpuStart`, wantEngine(), giveUpWebgpu() and
setWebgpuAvailable(). Where a name differs, the code's is used, and the
difference goes in the `implemented` Audit entry.

_(no observable behaviour)_

### Step 2: The rule of what draws

- Adds engineToDrawOf() to `app/src/scene/engine.js` (Decision 3),
  allocating nothing, as it runs every frame, and names it in the
  file's `@fileoverview`.

It should give the engine wanted where ready, else the other where
ready, else `null` (Agent QA 1).

**Agent QA**

1. **Do:** `node --input-type=module -e 'import { engineToDrawOf as f } from "./app/src/scene/engine.js"; for (const w of ["webgl", "webgpu"]) console.log(w, [[false, false], [false, true], [true, false], [true, true]].map(([gl, gpu]) => String(f(w, gl, gpu))).join(" "))'`
   - **Expect:** `webgl null webgpu webgl webgl`, then
     `webgpu null webgpu webgl webgpu`.

### Step 3: The start

- Changes `app/src/main.js` (Decisions 1 to 9).
- Changes `app/src/ui/help-dialog.js`: disableEngine(engine) replaces
  setWebgpuAvailable() (Decision 7).
- Brings the comments up to date: main.js's `@fileoverview` ("WebGL
  draws under the loading screen until it is ready"), and the comments
  on the engine's variables, compileShader() ("before the first frame",
  and "Three.js has logged its own error", which is not so),
  showLoadFailure(), the wait, giveUpWebgpu(), wantEngine() and the
  loading screen's clearing; targetOf()'s "start-up compile" in
  `app/src/scene/frame-targets.js`; "the shader goes to the GPU" in
  `app/src/ui/loading-timing.js`, which means WebGL's; and the loading
  screen's comment in `app/styles/main.css` ("where the shader cannot
  compile").
- Runs `npm run build`.

It should compile no WebGL shader when the page starts in WebGPU, and
still clear the loading screen to a cake that answers its keys (Agent
QA 2 and 3, Manual QA 1 and 2).

It should compile the WebGL shader on the first switch to WebGL, once,
with WebGPU drawing until WebGL is ready, at the canvas's size by then
(Agent QA 3 and 14, Manual QA 3).

It should start as it did where the query says `renderer=webgl`, and
where the browser has no WebGPU (Agent QA 4, Manual QA 4).

It should answer no key or Menu press behind the loading screen, and
draw its first frame at the canvas's size then (Agent QA 1 and 6).

It should fall back to a WebGL cake where WebGPU fails at the start or
is lost later (Agent QA 5 and 6).

It should keep WebGPU drawing where WebGL cannot compile at a switch,
and show the apology only where no engine is left (Agent QA 7 to 9, 12
and 13).

It should print no error or warning in a start where nothing fails, in
the source site and in the built one (Agent QA 2 to 4 and 10).

**Agent QA**

Run one browser check at a time. Agent QA 3, 5 to 9 and 11 to 14
use this, saved as `$SCRATCH/44-patch.js`:

```js
const engine = () => document.documentElement.dataset.engine;
const checked = () =>
  document.querySelector("input[name=renderer]:checked").value;
const disabled = (value) =>
  document.querySelector(`input[name=renderer][value=${value}]`).disabled;
const state = () => engine() + " " + checked();
const cover = () =>
  Object.keys(document.querySelector(".loading").dataset).join();
const press = () =>
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "r" }));
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// Holds a WebGL compile open, or fails its link, at will.
let isHeld = false;
let isBroken = false;
const read = WebGL2RenderingContext.prototype.getProgramParameter;
WebGL2RenderingContext.prototype.getProgramParameter = function (p, name) {
  if (name === 0x91b1 && isHeld) return false; // COMPLETION_STATUS_KHR
  if (name === 0x8b82 && isBroken) return false; // LINK_STATUS
  return read.call(this, p, name);
};

// Delays the GPU device, counts devices and pretends their loss.
let slowMs = 0;
let devices = 0;
let lose = null;
const request = GPUAdapter.prototype.requestDevice;
GPUAdapter.prototype.requestDevice = async function (...args) {
  devices++;
  await wait(slowMs);
  const device = await request.apply(this, args);
  const lost = new Promise((resolve) => {
    lose = () => resolve({ message: "pretended", reason: "unknown" });
  });
  Object.defineProperty(device, "lost", { value: lost });
  return device;
};

// Loads the app in this window, so the patches above hold at its start.
// Only from a document that has run no module, such as the stylesheet.
const reload = async (url, onWrite = () => {}) => {
  history.replaceState(null, "", url);
  const html = await (await fetch("/")).text();
  onWrite();
  document.open();
  document.write(html);
  document.close();
};
```

Agent QA 5 to 9, 11 and 12 open the stylesheet and load the app into it,
so each prints one `error:` of its own, a 404: the browser asks for
`/favicon.ico` for a stylesheet. Their counts include it.

1. **Do:** `grep -n "menuButton.inert\|await webgpuStart\|await webglStart\|new Timer()" app/src/main.js`
   - **Expect:** `menuButton.inert = true`, the start's two waits,
     `menuButton.inert = false`, then `new Timer()`, in that order.
     downloadModel()'s own `await webgpuStart` may come before them all.
2. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/#3" --eval 'document.documentElement.dataset.engine' --out $SCRATCH/44-webgpu.png`; open the screenshot.
   - **Expect:** `eval: "webgpu"`, no `info: Fragment uniforms` line,
     and `console: 0 errors, 0 warnings`. The screenshot shows the
     cake, with no loading screen.
3. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/#3" --eval "$(cat $SCRATCH/44-patch.js)"'; (async () => { isHeld = true; press(); await wait(1000); const held = state(); press(); press(); isHeld = false; await wait(3000); return held + " | " + state(); })()' --out $SCRATCH/44-webgl.png`; open the screenshot.
   - **Expect:** `eval: "webgpu webgl | webgl webgl"`, one
     `info: Fragment uniforms` line and no other, `console: 0 errors,
     0 warnings`, and the WebGL cake.
4. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/?renderer=webgl#3" --eval 'document.documentElement.dataset.engine'`, then the same with `--url "http://localhost:2222/#3"` and `--disable-webgpu yes`.
   - **Expect:** each prints one `info: Fragment uniforms` line,
     `eval: "webgl"` and `console: 0 errors, 0 warnings`. The second
     also prints the `info:` line that WebGPU is not available.
5. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/styles/main.css" --wait 1500 --eval "$(cat $SCRATCH/44-patch.js)"'; GPU.prototype.requestAdapter = async () => null; (async () => { await reload("/#3"); await wait(8000); return [state(), disabled("webgpu"), cover()].join(" "); })()'`
   - **Expect:** `eval: "webgl webgl true loaded"`, one `info:` line
     that WebGPU is not available, one `Fragment uniforms` line, and
     `console: 1 errors, 0 warnings`.
6. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/styles/main.css" --wait 1500 --eval "$(cat $SCRATCH/44-patch.js)"'; (async () => { slowMs = 2000; await reload("/#3"); await wait(1000); const menu = () => document.querySelector(".menu-button").inert; const early = menu(); press(); document.querySelector("canvas.scene").style.width = "300px"; await wait(8000); const start = [state(), early, menu(), document.querySelector("canvas.scene-webgpu").width].join(" "); let file = null; await new Promise((done) => { HTMLAnchorElement.prototype.click = function () { file = this.download; done(); }; document.querySelector(".download-button").click(); setTimeout(done, 60000); }); const made = file + " " + devices; isHeld = true; lose(); await wait(1000); const held = state(); isHeld = false; await wait(3000); return [start, made, held, state()].join(" | "); })()'`
   - **Expect:**
     `eval: "webgpu webgpu true false 300 | sdf-cake-3.glb 1 | webgpu webgl | webgl webgl"`,
     one `info:` line that the device was lost, one `Fragment uniforms`
     line, and `console: 1 errors, 0 warnings`.
7. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/styles/main.css" --wait 1500 --eval "$(cat $SCRATCH/44-patch.js)"'; (async () => { await reload("/#3"); await wait(8000); isBroken = true; press(); await wait(3000); const kept = [state(), disabled("webgl"), cover()].join(" "); press(); const again = state(); lose(); await wait(1000); const seen = getComputedStyle(document.querySelector(".loading")).visibility; return [kept, again, cover(), seen].join(" | "); })()' --out $SCRATCH/44-apology.png`; open the screenshot.
   - **Expect:**
     `eval: "webgpu webgpu true loaded | webgpu webgpu | failed | visible"`,
     one warning that WebGL cannot draw, one `info:` line that the
     device was lost, `console: 1 errors, 1 warnings`, and the apology.
8. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/styles/main.css" --wait 1500 --eval "$(cat $SCRATCH/44-patch.js)"'; GPU.prototype.requestAdapter = async () => null; isBroken = true; (async () => { await reload("/#3"); await wait(8000); return [cover(), engine() ?? "none", disabled("webgl"), disabled("webgpu")].join(" "); })()'`
   - **Expect:** `eval: "failed none true true"` and
     `console: 1 errors, 1 warnings`.
9. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/styles/main.css" --wait 1500 --eval "$(cat $SCRATCH/44-patch.js)"'; (async () => { slowMs = 2000; await reload("/#3"); await wait(1000); document.querySelector("canvas.scene").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext(); await wait(8000); const start = [state(), cover()].join(" "); press(); await wait(1000); return [start, state(), disabled("webgl")].join(" | "); })()'`
   - **Expect:**
     `eval: "webgpu webgpu loaded | webgpu webgpu | true"`, one
     warning that WebGL cannot draw, and
     `console: 1 errors, 1 warnings`.
10. **Do:** serve `docs/` on 2223 as Agent check 3 says, and run Agent
    QA 2 and 3 against `http://localhost:2223/#3`.
    - **Expect:** as there.
11. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/styles/main.css" --wait 1500 --eval "$(cat $SCRATCH/44-patch.js)"'; new Promise((done) => { let startMs; new MutationObserver((records, observer) => { if (!document.querySelector(".loading[data-loaded]")) return; observer.disconnect(); done(Math.round(performance.now() - startMs)); }).observe(document, { attributes: true, subtree: true }); reload("/#1", () => { startMs = performance.now(); }); })'`
    - **Expect:** a number of milliseconds, to record in the
      `implemented` Audit entry beside the 911 measured before this
      plan. It informs and does not gate.
12. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/styles/main.css" --wait 1500 --eval "$(cat $SCRATCH/44-patch.js)"'; (async () => { await reload("/?renderer=webgl#3"); while (engine() === undefined) await wait(20); const early = cover(); document.querySelector("canvas.scene").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext(); await wait(3000); return [early || "loading", cover()].join(" | "); })()'`
    - **Expect:** `eval: "loading | failed"`, so a WebGL start that loses
      its context before the screen fades keeps the apology, and
      `console: 1 errors, 0 warnings`.
13. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/#3" --eval "$(cat $SCRATCH/44-patch.js)"'; WebGL2RenderingContext.prototype.linkProgram = () => { throw new Error("pretended"); }; (async () => { press(); await wait(2000); return [state(), disabled("webgl"), cover()].join(" "); })()'`
    - **Expect:** `eval: "webgpu webgpu true loaded"`, one warning,
      `WebGL cannot draw: pretended`, and `console: 0 errors, 1 warnings`.
14. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/#3" --eval "$(cat $SCRATCH/44-patch.js)"'; (async () => { const link = WebGL2RenderingContext.prototype.linkProgram; let links = 0; WebGL2RenderingContext.prototype.linkProgram = function (p) { if (++links === 2) isHeld = true; link.call(this, p); }; press(); await wait(2000); const scene = document.querySelector("canvas.scene"); scene.style.width = "300px"; await wait(1000); const held = state() + " " + links; isHeld = false; await wait(3000); const sizes = ["scene", "scene-webgpu"].map((name) => { const { height, width } = document.querySelector("canvas." + name); return [width, height === innerHeight].join(" "); }); return [held, state(), ...sizes].join(" | "); })()' --out $SCRATCH/44-resized.png`; open the screenshot.
    - **Expect:** a resize while the second variant compiles, with its
      render target set, leaves a right first WebGL frame:
      `eval: "webgpu webgl 2 | webgl webgl | 300 true | 300 true"`, one
      `Fragment uniforms` line, `console: 0 errors, 0 warnings`, and the
      whole cake, not stretched, in the left 300 pixels.

### Step 4: ADR 006

- Adds to the Consequences of
  [ADR 006](../../adr/006-webgpu-mesh-renderer.md): a page that starts
  in WebGPU compiles no WebGL shader until the first switch, so the
  compile under the loading screen that
  [ADR 004](../../adr/004-frame-passes.md) speaks of happens at a WebGL
  start only. ADR 004 stays as written.

_(no observable behaviour)_

## Done when

Every Agent QA block passes, CLAUDE.md's Agent checks 1 to 7 pass, and
a page that starts in WebGPU shows its cake without compiling the WebGL
shader.

## Manual QA

**Preconditions.** From the repo root run `npx serve app -p 2222`. Open
`http://localhost:2222/#1` in the Ecosia Browser, open its dev tools
console, and hard-reload. Step 6 needs the phone and the published
site, so it comes after the push.

1. **Do:** Watch the console as the page loads.
   - **Expect:** No error and no warning, and no line that starts
     `Fragment uniforms`.
2. **Do:** Hard-reload `http://localhost:2222/#1`, timing the loading
   screen; then `http://localhost:2222/?renderer=webgl#1`.
   - **Expect:** Both clear to a cake that turns and answers the arrow
     keys. Record both waits in the plan's Audit; they inform and do
     not gate.
   - **Why:** the first measurement of what the deferred compile saves.
3. **Do:** Reload `http://localhost:2222/#1`, then press `r` once and
   watch the cake and the console. Then press `r` twice more.
   - **Expect:** The WebGPU cake stays for a moment, then the WebGL cake
     takes its place, with no blank frame and no loading screen, and one
     `Fragment uniforms` line. The later presses swap at once, with no
     further line.
4. **Do:** Open `http://localhost:2222/#1` in Safari and in Firefox, and
   press `r` twice in each.
   - **Expect:** A cake in each, in whichever engine the browser
     supports, with a clean console.
5. **Do:** In the dev tools' device toolbar choose a phone, and reload
   `http://localhost:2222/#1`.
   - **Expect:** The loading screen, then the cake, fitted to the view.
6. **Do:** On the phone, after the push, open
   `https://richplastow.com/sdf-cake/#1`, timing the loading screen;
   then `https://richplastow.com/sdf-cake/?renderer=webgl#1`.
   - **Expect:** Both clear to a cake. Record both waits in the plan's
     Audit.
   - **Why:** the phone's load wait is what this plan exists to cut.

**Looks wrong, but isn't**

- After a start in WebGPU, the first press of `r` takes a second or two
  to show WebGL: its shader compiles then. The cake may stop turning for
  part of that time.
- Escape pressed on the loading screen hides the controls behind it.

**Not checked by anyone:** a real WebGL shader failure, a real loss of
the WebGL context or of the GPU device (Agent QA 5 to 9, 12 and 13
pretend each),
and a lost context outside Chrome.

## Audit

- **2026-12-25T23:30:36Z** — **drafted**: cut from Plan 42 in the
  batch's review, by the Lead Developer's ruling that the deferred WebGL
  compile is a plan of its own. The agent proposed every Decision, from
  what stands in the way in main.js, and inferred the criteria.
- **2026-12-26T07:58:04Z** — **ruled**: by the unattended review (Stage
  1), on points the orchestrator raised. Decision 1 as drafted would
  have thrown, since a WebGPU start needs values and dialogs declared
  below the old wait: the wait moves down and Decision 2 orders it.
  Decisions 3 to 8 settle what draws, the spinner's wait, a device lost
  before WebGL was compiled and a WebGL shader that fails late. Decision
  10 now compares a WebGPU start with a WebGL one, since the published
  site has no WebGPU start to set a "before". On the review's own
  finding, Decision 8 keeps the loading screen from fading once it
  shows the apology, which it could already do when the context was lost
  between the compile and the fade.
- **2026-12-26T07:58:04Z** — **reviewed**: the claims about main.js hold
  at commit 2d0a134; the Three.js calls were checked against r187's
  source; Steps 2 and 4 are new and the Agent QA is rewritten.
  engineToDrawOf()'s line was run against a scratch copy and catches
  five mutants. Before the change, headless Chrome on the M4 took 911 ms
  from writing the page at `#1` to `data-loaded`, with WebGPU drawing,
  the WebGL compile 38 ms and its variant 36 ms: the shader cache was
  warm, so the desktop figure says little about the phone. The new
  Agent QA's patches were tried on the old code; the lines themselves
  have not run.
- **2026-12-26T08:07:01Z** — **implemented**: Steps 1 to 4, with every
  name as the plan gives it. Touched `app/src/main.js`,
  `app/src/scene/engine.js`, `app/src/ui/help-dialog.js`, ADR 006,
  comments in `app/src/scene/frame-targets.js`,
  `app/src/ui/loading-timing.js` and `app/styles/main.css`, and `docs/` by
  the build. No GLSL or WGSL changed. giveUpWebgpu()'s message is now
  “WebGPU is not available: …”, since WebGL may be gone too. Before the
  work, Agent QA 1 of Steps 2 and 3, and 2, 3 and 7, failed for the
  expected reasons. Agent QA 1 to 11 then passed as written, first time.
  Agent QA 11 gave 803 ms, beside 911 before: one warm run each. Agent QA
  12 is new and proves Decision 8’s screen that never fades, which no line
  did. Manual QA walked against the code and unchanged.
- **2026-12-26T08:07:01Z** — **verified**: Agent checks 1 to 7 pass: 90
  modules parse, no line passes 80 columns, every changed file is served,
  the vendored checksums match, and two builds are identical. Only
  headless Chrome on the M4 was run, one run at a time: both engines, the
  built site in both, and the built site at 390 by 844 asked for
  (`$SCRATCH/44-webgpu.png`, `44-webgl.png`, `44-apology.png`,
  `44-built-phone.png`). Not run: the Ecosia Browser, Safari, Firefox, a
  phone, touch, frame rate and any real failure of either engine.
- **2026-12-26T08:13:51Z** — **ruled**: by the unattended quality check (Stage
  3), on a point the orchestrator raised. Decision 7 now counts a compile
  that throws as a failure. In r187 a throw stays possible after the
  `isContextLost()` test: `shaderSource()` refuses the `null` a lost
  context may give for a shader, and a context lost and restored between
  two polls leaves `info.programs` empty.
- **2026-12-26T08:13:51Z** — **quality-checked**: Fixed: a WebGL compile that
  throws at a late switch left Help on WebGL, WebGPU drawing and `r`
  stuck, and at a start left the spinner for ever; loadWebglShader() now
  catches it, and giveUpWebgl() takes the reason (`app/src/main.js`,
  `docs/main.js`). Deferred: a context lost between a switch to WebGL and
  the fade shows the apology for good though WebGPU can draw, as Decision
  8’s wording has it, in a window of about half a second; after a failed
  WebGL start, `r` still loads WebGPU behind the apology, as Decision 8
  leaves it. Verified fine: the moved blocks are unchanged, by comparison
  with 2d0a134; nothing reachable during the wait reads a `const` below
  it; the per-frame path allocates nothing new; no resource is made per
  switch; `docs/shaders.js` differs only in its export clause, by hash;
  Agent QA 1 of Step 2 covers every input of engineToDrawOf(), so no
  mutant that matters survives. Agent QA 13, the throw, and 14, a resize
  while the second variant compiles, are new. After the last code edit
  Agent checks 1 to 7, Agent QA 1 of Step 2 and 1 to 14 of Step 3 passed,
  one run at a time in headless Chrome on the M4
  (`$SCRATCH/44-resized.png` is new); Agent QA 11 gave 828 ms.
  Agent QA 13 was not run on the code before the fix.
