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
for the start of the page.

What stands in the way, in `app/src/main.js` (checked 25 December
2026):

- a top-level `await compileShader()` holds back everything after it:
  the loop, the keys and the first resize();
- `isShaderLinked` gates renderFrame(), and the apology shown when the
  shader fails;
- a `webglcontextlost` while loading shows that apology, whichever
  engine is drawing;
- compileShader() compiles two variants with `compileAsync()`, reads
  them back as the first and the last of the renderer's programs, and
  holds a render target set across an `await`, all of which assume
  nothing else has drawn or compiled with the WebGL renderer meanwhile;
- compileShader() prints one `Fragment uniforms` line, with
  `console.info`, which is how a check can tell that it ran.

Writing uniforms needs no compiled program, so writeCakeUniforms() and
setLightsForColorScheme() are untouched.

Agent QA below writes `$SCRATCH` for the session's scratchpad folder,
written out in each command, and assumes the source site is served on
port 2222, as CLAUDE.md's [Agent check 3](../../CLAUDE.md#agent-checks)
sets out.

## Decisions

1. **The page waits on the engine it starts in, and only that one.**
   Where engineOfQuery() gives `webgpu`, the start awaits
   createWebgpuRenderer() in place of compileShader(), behind the same
   loading screen, and the loop, the keys and the first resize() start
   when it is ready. Where it gives `webgl`, the start is as today.
2. **The WebGL shader compiles on the first switch to `webgl`**, once.
   While it compiles, the WebGPU renderer keeps drawing and
   `data-engine` stays `webgpu`, as the brief's Decision 3 has it the
   other way round; the WebGL renderer draws nothing until its compile
   is done, so compileShader()'s assumptions hold.
3. **If the WebGPU renderer fails to start**, the page compiles the
   WebGL shader at once, behind the loading screen still up, and falls
   back as [Plan 34](34-webgpu-scaffold.md)'s Decision 3 says.
4. **The loop's gate is the engine drawing, not the WebGL shader.**
   renderFrame() runs once the engine the page started in is ready. The
   apology is for a start that has no engine left: the WebGL shader
   failing, or its context lost, while WebGL is the engine drawing or
   the only one that can.
5. **The loop still runs from `renderer.setAnimationLoop()`**, of the
   WebGL renderer, whichever engine draws: there is one loop.
6. **The wait is measured, not gated**: Manual QA records the loading
   screen's time with and without the WebGL compile, on the desktop and
   on the phone.

## Steps

### Step 1: Check the names

Reads `app/src/main.js` as Plans 34 to 42 left it, and compares the
names this plan uses with the code: compileShader(), `isShaderLinked`,
the `webglcontextlost` listener, the loading screen's clearing,
engineOfQuery(), `DEFAULT_ENGINE`, createWebgpuRenderer() and the
switch. Where a name differs, the code's is used, and the difference
goes in the `implemented` Audit entry.

_(no observable behaviour)_

### Step 2: The start

- Changes `app/src/main.js` (Decisions 1 to 5).
- Runs `npm run build`.

It should compile no WebGL shader when the page starts in WebGPU, and
still clear the loading screen to a cake that answers its keys (Agent
QA 1 and 2, Manual QA 1 and 2).

It should compile the WebGL shader on the first switch to WebGL, once,
with WebGPU drawing until WebGL is ready (Agent QA 2, Manual QA 3).

It should start as it did where the query says `renderer=webgl`, and
where the browser has no WebGPU (Agent QA 3 and 4, Manual QA 4).

It should print no error or warning in any of those starts, in the
source site and in the built one (Agent QA 1 to 5).

**Agent QA**

1. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/#3" --eval 'document.documentElement.dataset.engine' --out $SCRATCH/44-webgpu.png`; open the screenshot.
   - **Expect:** `eval: "webgpu"`, no `info: Fragment uniforms` line,
     and `console: 0 errors, 0 warnings`. The screenshot shows the
     cake, with no loading screen.
2. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/#3" --eval 'new Promise((done) => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "r" })); setTimeout(() => done(document.documentElement.dataset.engine), 12000); })' --out $SCRATCH/44-webgl.png`; open the screenshot.
   - **Expect:** one `info: Fragment uniforms` line, `eval: "webgl"`,
     `console: 0 errors, 0 warnings`, and the WebGL cake: the key
     reached a page that started without WebGL's shader.
3. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/?renderer=webgl#3" --eval 'document.documentElement.dataset.engine'`
   - **Expect:** one `info: Fragment uniforms` line, `eval: "webgl"`
     and `console: 0 errors, 0 warnings`.
4. **Do:** the same with `--url "http://localhost:2222/#3"` and
   `--disable-webgpu yes`.
   - **Expect:** as Agent QA 3.
5. **Do:** serve `docs/` on 2223 as Agent check 3 says, and run Agent
   QA 1 against `http://localhost:2223/#3`.
   - **Expect:** as there.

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
   watch the cake.
   - **Expect:** The WebGPU cake keeps drawing for a moment, then the
     WebGL cake takes its place, with no blank frame and no loading
     screen. Pressing `r` again swaps at once, both ways.
4. **Do:** Open `http://localhost:2222/#1` in Safari and in Firefox.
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

- The first press of `r` takes a second or two to show WebGL: its
  shader compiles then, not at the start.

**Not checked by anyone:** the apology when the WebGL context is lost,
and the fall back to WebGL when the WebGPU renderer fails to start.

## Audit

- **2026-12-25T23:30:36Z** — **drafted**: cut from Plan 42 in the
  batch's review, by the Lead Developer's ruling that the deferred WebGL
  compile is a plan of its own. The agent proposed every Decision, from
  what stands in the way in main.js, and inferred the criteria.
