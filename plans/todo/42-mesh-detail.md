---
title: Detail, Auto and the default engine
description: Adds the mesh view's Detail lever to the Performance dialog and to Auto, and makes WebGPU the engine a supporting browser starts in.
type: plan
---

## Context

The ninth plan of [batch 34](batch-34-webgpu-mesh-brief.md). It needs
[Plan 39](39-mesh-pixels.md), whose mesh view draws at one fixed
density, and feeds [Plan 43](43-glb-download.md) and
[Plan 44](44-lazy-webgl-start.md). It is where the batch pays off on a
phone: a slow device gets a coarser mesh and cheaper pixels but keeps
its sharp outline, where the WebGL renderer could only blur; and a
browser with WebGPU starts in it. Plan 44 then spares that start the
WebGL shader's compile, which is the wait at load.

It implements the brief's
[Decisions 13 and 19](batch-34-webgpu-mesh-brief.md#decisions). It
builds on the Performance dialog and Auto of
[Plan 33](../done/33-performance-modal.md): `app/src/scene/quality.js`,
`app/src/scene/auto-quality.js` and `app/src/ui/performance-dialog.js`.

Agent QA below writes `$SCRATCH`, `$UP` and `$RIGHT` as
[Plan 36](36-wgsl-field-whole.md#context) defines them, `$ENGINE` as
[Plan 39](39-mesh-pixels.md#context) does, `$MESH` for
`document.querySelector('canvas.scene-webgpu').dataset`, and `$SHOWN`,
the settings the Performance dialog shows, for
`[...document.querySelectorAll('.performance-dialog .setting legend')].filter((l) => getComputedStyle(l.parentElement).display !== 'none').map((l) => l.textContent.trim()).join(' ')`.
Each is written out in the command that uses it, and each holds single
quotes alone, so it can stand inside `--eval "…"`. From this plan on a
URL with no `renderer=` draws WebGPU where the browser supports it, so
a line that means WebGL says `renderer=webgl`.

## Decisions

1. **The levels.** `DETAIL_LEVELS`, `max`, `high`, `medium` and `low`,
   is exported by `app/src/scene/quality.js`, which the page loads at
   once; what each sets is `detailSettingsOf()` in
   `app/src/webgpu/mesh/detail.js`:

   ```json
   {
     "max": { "gridScale": 1, "relief": true, "fieldNormals": true, "shadowMapSize": 1024 },
     "high": { "gridScale": 0.75, "relief": true, "fieldNormals": true, "shadowMapSize": 1024 },
     "medium": { "gridScale": 0.5, "relief": true, "fieldNormals": false, "shadowMapSize": 512 },
     "low": { "gridScale": 0.3, "relief": false, "fieldNormals": false, "shadowMapSize": 512 }
   }
   ```

   `gridOf(face, level)` multiplies a face's columns and rows by
   `gridScale`, each rounded up to a multiple of 4, and gives
   `{ columns, rows }`. **The plate's outer edge keeps its rows:** a
   face in `FACES` may carry `leastRows`, which gridOf() never goes
   below, 48 on `plateTop` and 16 on `rim`. Scaled like the others,
   those two faces drop their outermost cells wider than they overlap,
   and a see-through ring runs round the plate at `low`. The counts of
   triangles that follow, over all nine faces:

   | Level | Cut and not glazed | `#2` whole | `#2` eaten |
   | --- | --- | --- | --- |
   | `max` | 319488 | 442368 | 491520 |
   | `high` | 182016 | 251136 | 278784 |
   | `medium` | 82944 | 113664 | 125952 |
   | `low` | 38112 | 49696 | 54816 |

   `relief` and `fieldNormals` reach the shader as uniforms, never as a
   new shader. detail.js takes a level's name and imports nothing from
   `src/scene/`, as [Plan 34](34-webgpu-scaffold.md)'s Decision 8
   requires of the chunk. Every level keeps four-sample antialiasing
   (the brief's Decision 19 rules what follows if `low` is too slow).
2. **The quality gains `detail`.** qualityOfQuery() reads `detail` from
   the query string; naming it starts in Manual, as naming any lever
   does. Unnamed, it is `high`, in either mode. The rest of the rule
   stands, so:
   - `?detail=low` in a browser without WebGPU draws WebGL in Manual
     with every term at `max`, as any query that leaves a term out does;
   - `?shadows=off` in a browser with WebGPU now draws WebGPU in Manual
     at `high`; the term's level waits for WebGL.
3. **The dialog.** A Detail setting, after Mode, with radios named
   `detail` labelled Max, High, Medium and Low, in the style of the
   others. It has the class `setting-webgpu`, and Shadows, Occlusion and
   Reflections the class `setting-webgl`. CSS hides `.setting-webgl`
   under `html[data-engine="webgpu"]`, and `.setting-webgpu` under
   `html:not([data-engine="webgpu"])`, so before the first frame, with
   no `data-engine`, WebGL's settings show. Resolution shows in both. In
   Auto its radios are disabled and show Auto's level, as the others do.
   sync() disables every level but `max` and `off` of a lever other than
   Resolution where the split frame is unsupported: Detail is exempt
   too, as it needs no split frame.
4. **Auto in WebGPU** is a small controller of its own,
   `app/src/scene/auto-detail.js`, pure, with two levers, Detail and
   Resolution. Its functions mirror auto-quality.js's
   createAutoState(), qualityOfAuto(), settleAuto() and stepAuto():
   `createAutoDetailState(quality)`, `qualityOfAutoDetail(state)`, which
   gives `detail` and `resolution`, `settleAutoDetail(state)` and
   `stepAutoDetail(ceiling, frameSeconds, state)`, where `ceiling` is
   what stepAuto() takes and the result says whether a level changed. It
   moves Detail between `max` and `low`, and behaves as auto-quality.js
   does:
   - the levels it starts from count as lowerings already made, from
     Detail `max` and Resolution `full`, in the order the rounds would
     have made them;
   - a round takes Detail first, so that a slow device loses its fine
     mesh before its sharp picture: Resolution where it draws above
     `full`, as a raise put it there; else Detail, unless it stands more
     notches below `high` than Resolution does below `full`; else
     Resolution. So from `high` and `full` the first slow window takes
     Detail, the next Resolution, and so on in turn. A lever that cannot
     go down is passed over;
   - Resolution takes `third` only where Detail is `low` as the round
     begins;
   - frames slower than the urgent threshold lower both levers, a notch
     each, in one step;
   - raising, the trial, its reversal, the pause and its early end are
     auto-quality.js's own.

   **What is shared.** auto-quality.js also exports these, carved from
   its own functions with its behaviour unchanged, so auto-detail.js
   repeats none of its numbers and none needs exporting:
   - `createControllerState(levels, maxLowerings)`: the state that
     createAutoState() returns, for `levels` as a Uint8Array; two levers
     need 8 lowerings;
   - `measureFrame(frameSeconds, state)`: counts the pause down,
     settles, fills the window, and gives a judged window's mean in
     seconds, else `null`;
   - `judgeMean(meanSeconds, state)`: judges the trial, the pause and
     the thresholds, and gives `"reverted"`, `"lowerAll"`, `"lowerOne"`,
     `"raise"` or `null`;
   - `recordLowering(lever, level, state)`;
   - `raiseLevel(ceiling, resolutionLever, state)`;
   - `lowerResolutionLevelOf(ceiling, isThirdAllowed, level)`: the
     resolution's next level down, or `null`.

   settleAutoDetail() calls settleAuto(). auto-detail.js writes only its
   own seeding, round and lever moves.
5. **Who holds the detail.** createWebgpuRenderer() takes `detail`, the
   level at creation, so that the largest buffers are never made just to
   be thrown away, and returns `setDetail(level)`. main.js passes
   `quality.detail` at creation, and calls
   `setDetail(quality.detail)` before every WebGPU draw(). Where the
   level has not changed, and in the march view, it returns at once and
   allocates nothing. On a change:
   - mesh/mesher.js: createMeshes() takes the level, and a new
     `resizeMeshes(device, level, meshes)` destroys both buffers of all
     nine meshes, `topGlaze` and `sideGlaze` included, gives each
     `mesh.face` a copy of its `FACES` entry with gridOf()'s columns and
     rows, and makes new buffers. The array and the mesh objects stay,
     as pass.js and shadow-map.js hold them; drawMeshes() counts indices
     from `mesh.face`, so it follows;
   - the mesher gains `rebind()`, which rewrites each face's uniform
     buffer, made once, rebuilds its bind group, and forces a tracing
     and placing by clearing `hasStarted`, as no `cake` uniform changes;
   - mesh/shadow-map.js: `SHADOW_MAP_SIZE` goes. createShadowMap() takes
     the size and returns `resize(size)`, which, where the size differs,
     destroys the texture, makes a texture, view and bind group, and
     points the pass descriptor and `mapBindGroup` at them; pass.js
     takes the size at creation and passes the function on;
   - renderer.js writes `frame.relief` and `frame.fieldNormals`.

   All of it happens before the frame encodes anything, and what is
   destroyed was last used by frames already submitted. A change on the
   welcome page remakes the buffers, and the cake is traced as it
   arrives. The faces not drawn are remade too: an unglazed shell is
   traced when the topping next turns glazed, as now. A level chosen
   while WebGPU compiles is applied by its first draw, and one chosen
   while WebGL draws by the next WebGPU draw.

   `data-detail` says the level drawn: main.js writes it after a WebGPU
   draw in the mesh view, where it differs. Detail draws nothing in the
   march view, which leaves the attribute unset.
6. **The default.** `DEFAULT_ENGINE` becomes `"webgpu"`: engineOfQuery()
   gives `webgpu` where it is supported unless the query says
   `renderer=webgl`. A WebGPU start still compiles the WebGL shader
   first, as every start does today, until
   [Plan 44](44-lazy-webgl-start.md) defers it.
7. **The shader's two flags.** `relief` and `fieldNormals` join
   `FRAME_UNIFORM_TABLE` in uniforms.js, each an `i32` of 1 or 0.
   surfaceOf() in mesh/shader.js keeps its one loop and its one call of
   partFieldOf(), as Metal's compiler needs:
   - both on: as now;
   - relief on, normals off: whether the pixel is relief is decided as
     now. One that is not stops after its material's read, pitted or
     not. A relief pixel marches, then goes straight to the depth's
     read, `stage = select(4, 0, hasFieldNormals)`, since `poreShare`
     needs the depth;
   - both off: no pixel is relief, so each stops after one read, its
     material's.

   With the normals off `surface.normal` stays the mesh's, and the
   crumb's occlusion and the key light's shadow take it.
8. **Which controller runs, and when.** main.js holds `autoState` and
   `autoEngine`, the engine it was made for, both `null` in Manual and
   until first made; nothing is made at load. In Auto, a frame whose
   engine drawing is the engine wanted, and is not `autoEngine`, makes a
   fresh state for it from the quality: createAutoDetailState() for
   `webgpu`, createAutoState() for `webgl`. That covers the first frame,
   a switch of engine, a switch from Manual to Auto, which sets both to
   `null`, and giveUpWebgpu(). It replaces the settle on the return to
   WebGL. Auto is stepped only while the engine drawing is the engine
   wanted: while WebGPU compiles, the WebGL frames are slow for a reason
   that will pass, and must not lower the shared resolution. goToPage()
   settles whichever state is held. The resolution is shared, so each
   controller starts from the level the other reached; Detail and the
   terms keep their own. In the march view Auto steps Detail all the
   same, though it draws nothing there: `view=march` is for comparing.

   From the page's load, in Auto, with WebGPU: WebGL draws under the
   loading screen with no state; the first WebGPU frame makes the
   WebGPU one; it is first stepped on a cake, at `high` and `full`.
   Without WebGPU: the first frame makes the WebGL one, and the rest is
   as today.

## Steps

### Step 1: Check the names

Reads the code as Plans 38 to 41 left it, and compares the names this
plan uses: `FACES`, surfaceOf()'s branches, `SHADOW_MAP_SIZE`,
`DEFAULT_ENGINE`, engineOfQuery(), and what `auto-quality.js` exports.
Where a name differs, the code's is used, and the difference goes in the
`implemented` Audit entry.

_(no observable behaviour)_

Before changing any file, save auto-quality.js's behaviour for Step 2's
Agent QA 5.

### Step 2: The levels and the controller [P]

- Changes `app/src/scene/quality.js` (Decisions 1 and 2), and
  `app/src/scene/auto-quality.js` (Decision 4).
- Adds `app/src/webgpu/mesh/detail.js` and
  `app/src/scene/auto-detail.js` (Decisions 1 and 4).
- Changes `app/src/webgpu/mesh/faces.js`, which gains `leastRows`
  (Decision 1), and `app/src/scene/engine.js` (Decision 6).

It should give each level its settings, and each face its grid at each
level (Agent QA 1).

It should read `detail` from the query, and start in Manual when it is
named (Agent QA 2).

It should lower Detail first and Resolution second, a notch at a time and
in turn, from the levels it starts at, and undo them in reverse under
fast frames (Agent QA 3).

It should start in WebGPU where it is supported, and in WebGL where it
is not or where the query says so (Agent QA 4).

It should leave the WebGL engine's Auto as it was (Agent QA 5).

**Agent QA**

1. **Do:** `node --input-type=module -e 'import { detailSettingsOf, gridOf } from "./app/src/webgpu/mesh/detail.js"; import { FACES } from "./app/src/webgpu/mesh/faces.js"; for (const level of ["max", "high", "medium", "low"]) console.log(level, JSON.stringify(detailSettingsOf(level)), FACES.map((face) => { const { columns, rows } = gridOf(face, level); return columns + "x" + rows; }).join(" "));'`
   - **Expect:** four lines, each level's name, its settings as Decision
     1 gives them, then nine grids:
     - `max`: `384x128 384x96 384x96 384x16 192x32 128x96 128x96 384x128 384x96`
     - `high`: `288x96 288x72 288x72 288x16 144x24 96x72 96x72 288x96 288x72`
     - `medium`: `192x64 192x48 192x48 192x16 96x16 64x48 64x48 192x64 192x48`
     - `low`: `116x40 116x32 116x48 116x16 60x12 40x32 40x32 116x40 116x32`
2. **Do:** `node --input-type=module -e 'import { qualityOfQuery } from "./app/src/scene/quality.js"; for (const search of ["?detail=low", "", "?shadows=off", "?detail=bogus"]) { const q = qualityOfQuery(true, search); console.log([q.detail, q.mode, q.resolution, q.shadows].join(" ")); }'`
   - **Expect:** `low manual full max`, `high auto full half`,
     `high manual full off`, `high auto full half`.
3. **Do:** save this as `$SCRATCH/42-auto.mjs`, and from the repo root
   run `node --input-type=module < $SCRATCH/42-auto.mjs`.

   ```js
   import {
     createAutoDetailState,
     qualityOfAutoDetail,
     settleAutoDetail,
     stepAutoDetail,
   } from "./app/src/scene/auto-detail.js";

   // A program lists [a frame time in seconds, or a function of the
   // levels, or "settle", how many frames]. Each change is
   // frame:detail/resolution.
   const run = (name, detail, resolution, ceiling, program) => {
     const state = createAutoDetailState({ detail, resolution });
     let levels = { detail, resolution };
     let frame = 0;
     const changes = [];
     for (const [time, count] of program) {
       if (time === "settle") settleAutoDetail(state);
       for (let i = 0; time !== "settle" && i < count; i++) {
         frame++;
         const seconds = typeof time === "function" ? time(levels) : time;
         if (!stepAutoDetail(ceiling, seconds, state)) continue;
         levels = qualityOfAutoDetail(state);
         changes.push(`${frame}:${levels.detail}/${levels.resolution}`);
       }
     }
     for (let i = 0; i < changes.length; i += 3) {
       console.log(name, changes.slice(i, i + 3).join(" "));
     }
   };

   const atMax = (other) => ({ detail }) =>
     detail === "max" ? 0.038 : other;
   run("fall-rise", "high", "full", 2, [[0.05, 100], [0.02, 250]]);
   run("seeded-rise", "low", "half", 2, [[0.02, 180]]);
   run("seeded-uneven", "low", "full", 2, [[0.02, 110]]);
   run("from-top", "max", "max", 2, [[0.05, 99], [0.02, 20]]);
   run("no-spare-pixels", "high", "max", 1, [[0.043, 40], [0.02, 100]]);
   run("stall-first", "high", "full", 1, [[0.02, 13], [1, 1], [0.02, 20]]);
   run("urgent", "high", "full", 2, [[0.1, 30], [0.02, 40]]);
   run("third", "max", "half", 2, [[0.05, 50]]);
   run("urgent-third", "medium", "half", 2, [[0.1, 20]]);
   run("pause", "high", "full", 1, [[atMax(0.033), 1900], [0.02, 30]]);
   run("after-pass", "high", "full", 1, [[0.02, 60], [0.05, 14], [0.02, 40]]);
   run("reset-on-pass", "high", "full", 1, [
     [atMax(0.033), 130],
     [0.033, 150],
     [0.05, 14],
     [atMax(0.033), 120],
   ]);
   run("reset-on-early-end", "high", "full", 1, [
     [atMax(0.033), 130],
     [atMax(0.02), 150],
   ]);
   run("hold-then-slow", "max", "full", 1, [[0.038, 40], [0.05, 20]]);
   run("settle", "max", "full", 1, [[0.02, 22], ["settle"], [0.05, 30]]);
   ```

   - **Expect:** exactly

     ```
     fall-rise 11:medium/full 22:medium/four-fifths 33:low/four-fifths
     fall-rise 44:low/two-thirds 55:low/half 66:low/third
     fall-rise 106:low/half 132:low/two-thirds 158:low/four-fifths
     fall-rise 184:medium/four-fifths 210:medium/full 236:high/full
     fall-rise 262:max/full 288:max/max
     seeded-rise 26:low/two-thirds 52:low/four-fifths 78:medium/four-fifths
     seeded-rise 104:medium/full 130:high/full 156:max/full
     seeded-uneven 26:medium/full 52:high/full 78:max/full
     seeded-uneven 104:max/max
     from-top 11:max/full 22:high/full 33:medium/full
     from-top 44:medium/four-fifths 55:low/four-fifths 66:low/two-thirds
     from-top 77:low/half 88:low/third 112:low/half
     no-spare-pixels 12:medium/max 24:medium/four-fifths 36:low/four-fifths
     no-spare-pixels 57:medium/four-fifths 83:medium/max 109:high/max
     no-spare-pixels 135:max/max
     stall-first 15:max/full
     urgent 6:medium/four-fifths 12:low/two-thirds 18:low/half
     urgent 24:low/third 43:low/half 69:low/two-thirds
     third 11:high/half 22:medium/half 33:low/half
     third 44:low/third
     urgent-third 6:low/half 12:low/third
     pause 16:max/full 30:high/full 94:max/full
     pause 108:high/full 236:max/full 250:high/full
     pause 498:max/full 512:high/full 1000:max/full
     pause 1014:high/full 1502:max/full 1516:high/full
     pause 1913:max/full
     after-pass 26:max/full 67:high/full 85:max/full
     reset-on-pass 16:max/full 30:high/full 94:max/full
     reset-on-pass 108:high/full 236:max/full 288:high/full
     reset-on-pass 302:max/full 316:high/full 380:max/full
     reset-on-pass 394:high/full
     reset-on-early-end 16:max/full 30:high/full 94:max/full
     reset-on-early-end 108:high/full 146:max/full 160:high/full
     reset-on-early-end 264:max/full 278:high/full
     hold-then-slow 47:high/full 58:medium/full
     settle 33:high/full 44:medium/full
     ```

4. **Do:** `node --input-type=module -e 'import { engineOfQuery } from "./app/src/scene/engine.js"; console.log(engineOfQuery(true, ""), engineOfQuery(true, "?renderer=webgl"), engineOfQuery(false, ""), engineOfQuery(false, "?renderer=webgpu"));'`
   - **Expect:** `webgpu webgl webgl webgl`
5. **Do:** save this as `$SCRATCH/42-quality.mjs`. From the repo root
   run `node --input-type=module < $SCRATCH/42-quality.mjs > $SCRATCH/42-before.txt`
   before changing auto-quality.js, and the same into
   `$SCRATCH/42-after.txt` afterwards; then
   `cmp $SCRATCH/42-before.txt $SCRATCH/42-after.txt`.

   ```js
   import {
     createAutoState,
     qualityOfAuto,
     stepAuto,
   } from "./app/src/scene/auto-quality.js";

   const run = (isSplit, program) => {
     const term = isSplit ? "half" : "max";
     const state = createAutoState({
       occlusion: term,
       reflections: term,
       resolution: "full",
       shadows: term,
     });
     let levels = qualityOfAuto(state);
     let frame = 0;
     for (const [time, count] of program) {
       for (let i = 0; i < count; i++) {
         frame++;
         const seconds = typeof time === "function" ? time(levels) : time;
         if (!stepAuto(2, seconds, isSplit, state)) continue;
         levels = qualityOfAuto(state);
         console.log(isSplit, frame, Object.values(levels).join("/"));
       }
     }
   };

   const atMax = ({ resolution }) => (resolution === "max" ? 0.038 : 0.033);
   run(true, [[0.05, 40], [0.1, 20], [0.02, 450], [atMax, 900], [0.02, 30]]);
   run(false, [[0.1, 20], [0.02, 100]]);
   ```

   - **Expect:** `cmp` prints nothing, and each file has 39 lines.

### Step 3: The dialog, the mesh and the start

- Changes `app/index.html`, `app/styles/main.css` and
  `app/src/ui/performance-dialog.js` (Decision 3);
  `app/src/webgpu/renderer.js`, `uniforms.js`, `mesh/mesher.js`,
  `mesh/pass.js`, `mesh/shader.js` and `mesh/shadow-map.js` (Decisions 5
  and 7); and `app/src/main.js` (Decisions 5 and 8).
- Updates the comments this makes false: main.js's `@fileoverview` and
  its comments on the four levers, on Auto holding while WebGPU draws
  and on when the WebGPU code loads; renderer.js's `@fileoverview`; and
  connectPerformanceDialog()'s doc comment.
- Changes two sentences in `CLAUDE.md`: in What this repo is, "the app
  starts in WebGL, and Help's Rendering engine setting, `r` or
  `?renderer=webgpu` switches it"; and in Rollup build, that the page
  "neither loads nor preloads" `docs/webgpu.js` at the start, and that
  "`main.js` imports it when the engine is first switched". `CLAUDE.md`
  is git-ignored, so no commit holds the edit: the `implemented` Audit
  entry quotes both sentences as reworded, and Manual QA 9 has the Lead
  Developer read them. `README.md` names no renderer and needs no
  change.

It should show Detail in WebGPU and the three terms in WebGL (Agent QA 4
and 6, Manual QA 2).

It should draw a chosen level at once, with `data-detail` agreeing and
the cake traced once more (Agent QA 4, Manual QA 3).

It should draw fewer triangles at each lower level, and keep the outline
whole at `low` (Agent QA 1, 2 and 5, Manual QA 3).

It should reach its first cake, through the welcome page, in WebGPU with
Auto at `high` and `full` (Agent QA 7).

It should show Auto's Detail and Resolution, disabled, as Auto moves
them (Agent QA 8, Manual QA 4).

It should return to WebGL, with Auto then stepping WebGL's own levers,
when the WebGPU device is lost (Agent QA 9).

It should print no error or warning at any level, in either engine
(Agent QA 1 to 9, Manual QA 1).

**Agent QA**

One run at a time. A check changes the detail only as its line says.

1. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --size 900x900 --url "http://localhost:2222/?detail=max#3" --eval "$UP; new Promise((done) => setTimeout(() => done([$ENGINE, $MESH.detail, $MESH.triangleCount].join(' ')), 8000))" --out $SCRATCH/42-3-max.png`, then the same with `detail=low` and `--out $SCRATCH/42-3-low.png`; open both.
   - **Expect:** `eval: "webgpu mesh max 319488"`, then
     `eval: "webgpu mesh low 38112"`; `console: 0 errors, 0 warnings`
     both times. The `low` cake has the same round outline, with no
     see-through line round the plate, and sponge with no depth to its
     pores.
2. **Do:** the first command with `detail=medium` and
   `--out $SCRATCH/42-3-medium.png`; open it.
   - **Expect:** `eval: "webgpu mesh medium 82944"`; flatter pores and a
     shadow with no stripes.
3. **Do:** `npm run build`, serve `docs/` on 2223 as Agent check 3
   says, and run Agent QA 1's first command against port 2223.
   - **Expect:** as there.
4. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --size 900x900 --url "http://localhost:2222/?detail=low#3" --eval "$UP; new Promise((done) => setTimeout(() => { const state = () => [$MESH.detail, $MESH.triangleCount, $MESH.remeshCount].join(' '); const before = state(); document.querySelector('input[name=detail][value=max]').click(); setTimeout(() => done([$ENGINE, before, '/', state(), '/', $SHOWN].join(' ')), 3000); }, 8000))" --out $SCRATCH/42-3-changed.png`; open it.
   - **Expect:** `eval: "webgpu mesh low 38112 N / max 319488 M / Mode
     Detail Resolution"`, where `M` is `N` plus 1; a clean console; the
     picture of Agent QA 1's `max`.
5. **Do:** Agent QA 1's command for `?detail=low#custard-pie`, for
   `?detail=low#pepionkh-honey-cake`, and for `?detail=low#2` with
   `$UP; $RIGHT` for `$UP`, each to its own `--out`; open all three.
   - **Expect:** `webgpu mesh low 38112`, the same, then
     `webgpu mesh low 54816`; a clean console each time. No see-through
     line round a plate, the honey cake's band of honey showing, the
     glaze unbroken, and no gap at a cake's foot. The glaze's and the
     custard pie's lower edges may be lumpy.
6. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --disable-webgpu yes --url "http://localhost:2222/#3" --eval "new Promise((done) => setTimeout(() => done([document.documentElement.dataset.engine, $SHOWN].join(' | ')), 8000))"`
   - **Expect:** `eval: "webgl | Mode Shadows Occlusion Reflections
     Resolution"`, an `info:` line saying that WebGPU is not available,
     and `console: 0 errors, 0 warnings`.
7. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/" --eval "new Promise((done) => setTimeout(() => { const checked = (name) => document.querySelector('input[name=' + name + ']:checked')?.value; const state = () => [location.hash || 'welcome', $ENGINE, checked('quality-mode'), checked('detail'), checked('resolution')].join(' '); const before = state(); document.querySelector('.tour-dialog[data-page=welcome] button').click(); const poll = () => location.hash === '#1' ? done(before + ' / ' + state()) : requestAnimationFrame(poll); poll(); }, 8000))"`
   - **Expect:** `eval: "welcome webgpu mesh auto high full / #1 webgpu
     mesh auto high full"`, and a clean console.
8. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --url "http://localhost:2222/#3" --eval "new Promise((done) => { const checked = (name) => document.querySelector('input[name=' + name + ']:checked'); const state = () => [document.documentElement.dataset.engine, document.querySelector('canvas.scene-webgpu').dataset.view, checked('quality-mode').value, document.querySelector('canvas.scene-webgpu').dataset.detail, checked('resolution').value, checked('resolution').disabled].join(' '); const seen = [state()]; const native = window.requestAnimationFrame.bind(window); const start = performance.now(); window.requestAnimationFrame = (callback) => native((time) => callback(start + 3 * (time - start))); const poll = () => { if (state() !== seen.at(-1)) seen.push(state()); if (performance.now() - start < 5000) native(poll); else done(seen.join(' | ')); }; native(poll); })"`.
   It slows nothing: it hands the loop a clock three times as fast, so a
   60 Hz frame looks 50 ms long.
   - **Expect:** each state starts `webgpu mesh auto` and ends `true`,
     the radio being disabled, and between them stand, in order,
     `max full`, `high full`, `medium full`, `medium four-fifths`,
     `low four-fifths`, `low two-thirds`, `low half` and `low third`; a
     clean console. The first is where Auto has risen to on a screen
     with a pixel ratio of 1.
9. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --url "http://localhost:2222/?renderer=webgl#3" --eval "new Promise((done) => { const original = GPUAdapter.prototype.requestDevice; let lose; GPUAdapter.prototype.requestDevice = async function () { const device = await original.call(this); Object.defineProperty(device, 'lost', { value: new Promise((resolve) => { lose = resolve; }) }); return device; }; const checked = (name) => document.querySelector('input[name=' + name + ']:checked')?.value; const state = () => [document.documentElement.dataset.engine, ...['quality-mode', 'detail', 'reflections', 'occlusion', 'shadows', 'resolution'].map(checked)].join(' '); const native = window.requestAnimationFrame.bind(window); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r' })); setTimeout(() => { const seen = [state()]; const start = performance.now(); window.requestAnimationFrame = (callback) => native((time) => callback(start + 3 * (time - start))); lose({ message: 'a trial', reason: 'unknown' }); const poll = () => { if (state() !== seen.at(-1)) seen.push(state()); if (checked('resolution') === 'full' && performance.now() - start < 8000) native(poll); else done(seen.join(' | ')); }; poll(); }, 4000); })"`,
   which pretends a loss, as [Plan 34](34-webgpu-scaffold.md)'s Step 4
   Agent QA 7 does, and then speeds the clock as Agent QA 8 does.
   - **Expect:** `webgpu auto max max max max full`, the engine, the
     mode, Detail, Reflections, Occlusion, Shadows and Resolution; then
     `webgl` with the same levels; then Reflections, Occlusion and
     Shadows each at `half` in turn; then Resolution at `four-fifths`,
     Detail staying `max`. One `info:` line says that the device was
     lost, and the console is clean.

## Done when

Every Agent QA block passes, CLAUDE.md's Agent checks 1 to 7 pass, and
the page opens in the mesh view, at a Detail that Auto or the visitor
sets.

## Manual QA

**Preconditions.** From the repo root run `npx serve app -p 2222`. Open
`http://localhost:2222/#3` in the Ecosia Browser, open its dev tools
console, and hard-reload. Steps 7 and 8 need the phone and the published
site, so they come after the push.

1. **Do:** Watch the console as the page loads, and press `h`.
   - **Expect:** No error and no warning. WebGPU is selected.
2. **Do:** Press `x`, then `q`. Choose Manual. Press `r` twice, watching
   the popup.
   - **Expect:** In WebGPU the popup shows Mode, Detail and Resolution;
     in WebGL it shows Mode, Shadows, Occlusion, Reflections and
     Resolution.
3. **Do:** In WebGPU, in Manual, press Right four times, then Up until
   the reveal slider is at its top, so that the cut shows its sponge.
   Choose each Detail in turn.
   - **Expect:** At Max and High a pitted sponge; at Medium flatter
     pores; at Low sponge with no depth to its pores. At every level the
     cake's and the plate's outlines stay sharp and round.
4. **Do:** Choose Auto, open the dev tools' Performance panel, set the
   CPU throttle to 6x slowdown, and watch the popup for a minute; then
   remove the throttle and watch for two more.
   - **Expect:** Before the throttle, Auto may raise Detail and
     Resolution to Max. If the frames a second fall under 24, Resolution
     comes back to Full, where it was raised; then Detail and Resolution
     step down in turn, greyed out, and step back up once the throttle is
     off. The throttle slows the CPU, not the GPU, so on a fast machine
     they may not move: say so.
5. **Do:** Open `http://localhost:2222/?detail=low&resolution=half#4`
   and press `q`.
   - **Expect:** Manual, with Low and Half selected.
6. **Do:** Open `http://localhost:2222/#3` in Safari and in Firefox.
   - **Expect:** A cake in each, in whichever engine the browser
     supports, with a clean console.
7. **Do:** On the phone, after the push, open
   `https://richplastow.com/sdf-cake/#1`, press the Menu button, then
   Performance.
   - **Expect:** The cake appears with no long freeze. Record the
     frames a second, the Detail and the Resolution Auto settles at,
     and how the cake looks, in the plan's Audit.
   - **Why:** the measurement the whole batch exists for. If the mesh
     view is slower or uglier than
     `https://richplastow.com/sdf-cake/?renderer=webgl#1`, the brief's
     Decision 19 says what changes.
8. **Do:** On the phone, turn the cake, pinch to zoom, and walk through
   pages `#2`, `#3` and `#4`.
   - **Expect:** Sharp outlines at every level Auto chooses, and no
     sparkle.
9. **Do:** In `CLAUDE.md`, read What this repo is and Rollup build.
   - **Expect:** A browser with WebGPU starts in the WebGPU renderer,
     with the WebGL one as the fallback; and the page imports
     `docs/webgpu.js` when WebGPU is first wanted, which by default is
     at the start, without preloading it.
   - **Why:** `CLAUDE.md` is git-ignored, so no diff shows the
     sentences reworded.

**Looks wrong, but isn't**

- In WebGPU the Shadows, Occlusion and Reflections settings are gone:
  the mesh view has one lever in their place.
- Below Max the groove inside the plate's lip is softer, as the plate has
  fewer rows. Auto starts at High, so a slower device shows it from the
  start.
- At Low a pale hairline may run between the cream and the biscuit on
  `#2`. It is not the plate's blue, so nothing shows through.
- At Low the glaze's lower edge on `#2` and the custard pie's topping
  edge are lumpier than at Max, with a few dark notches, and the glaze
  may show a pale speck. So is the lower edge of the chocolate on `#4`,
  whose dark arches Max draws too.

**Wrong, and known**

- For part of a second as `#2` turns into `#4`, the new cake overhangs
  the old one, and the plate shows through the ring beneath it. WebGL
  draws none of it. It is the mesher's, at every Detail, and older than
  this plan: neither its rays down nor its rays inward meet a flat top
  beneath an overhang. At Low, a pale arc or two of cream shows round the
  risen middle just before.

## Audit

- **2026-12-25T22:27:02Z** — **drafted**: the Detail lever, Auto and
  the default, from the brief's Decisions 13 and 19. The agent proposed
  every local Decision and the levels' numbers, all first guesses, and
  inferred the criteria.
- **2026-12-25T23:30:36Z** — **ruled**: The Lead Developer ruled, in the
  batch's review: the deferred WebGL compile leaves this plan for a new
  Plan 44, since it reworks main.js's start and can be judged apart;
  this plan keeps Detail, Auto and the default.
- **2026-12-25T23:30:36Z** — **reviewed**: in the batch's review,
  against the code. Fixed: the Performance dialog's sync() must exempt
  Detail from its split-frame rule; stepAutoDetail()'s signature, Auto's
  range and its urgent step are stated; detail.js imports nothing from
  scene/; README.md needs no change, and Manual QA 9 reads CLAUDE.md's
  sentence. Now 8 criteria and 9 Manual QA steps.
- **2026-12-26T06:07:09Z** — **ruled**: by the review stage of the
  batch night, one decision. The plate's outer edge keeps its rows:
  `leastRows` 48 on `plateTop` and 16 on `rim`. Measured in headless
  Chrome with the grids at 0.3 and a 512 map, WebGPU, 900 wide: without
  the floors a see-through brown crescent showed on `#3`'s china rim
  (rim at 8 rows), and a dark ring right round custard pie's plate
  (plateTop at 32); with the floors neither showed. A cake with its
  wedge cut draws 38112 triangles with them, 32544 without.
- **2026-12-26T06:07:09Z** — **ruled**: by the review stage, on the
  points the orchestrator raised. Who holds the detail (Decision 5); the
  shader's two flags (Decision 7); Auto's rules mirror auto-quality.js,
  which exports six functions in place of its numbers, so from `high`
  and `full` the first slow window takes Resolution, not Detail
  (Decision 4); one state made for the engine drawing, held while the
  engine wanted is not the one drawing (Decision 8); the march view
  leaves `data-detail` unset; what the queries give (Decision 2); both
  of CLAUDE.md's sentences; Manual QA 4's threshold is 24 frames a
  second.
- **2026-12-26T06:07:09Z** — **reviewed**: narrowed to drift, APIs
  and the measuring clauses. No Three.js API is named. detail.js and
  auto-detail.js were written as throwaways: the Agent QA lines pass,
  and every mutant tried fails one, but for swapping the two levers'
  array indices, which changes nothing. Tried at `low`: `#3`, custard
  pie, the honey cake, `#2` whole and eaten and `#banh-bo`; what
  lands as a look is the lumpier lower edge of the glaze and of custard
  pie's topping, a few dark notches and a pale speck on `#2`'s glaze.
  Both edited files were put back. Not tried: relief or the field's
  normals off, `medium`, `high`, motion, frame rate, any phone. Step 2
  Agent QA 1 to 3 rewritten and 5 added; step 3 Agent QA 1 and 2
  reworded and 4 to 7 added; Manual QA 2, 3, 4 and 9 reworded. Now 11
  criteria and 9 Manual QA steps.
- **2026-12-26T06:09:07Z** — **ruled**: by the batch night's orchestrator,
  correcting the review's reading of Decision 4. Auto takes Detail first,
  as this plan was drafted and reviewed to do: coarser triangles before a
  blurred picture is what the mesh view is for. Counting `high` as a
  lowering had made the first slow window take Resolution. A round now
  compares how far each lever stands below `high` and `full`. Step 2's
  third criterion and Agent QA 3's expected `fall-rise`, `seeded-rise`,
  `hold-then-slow` and `settle` lines were rewritten by hand, not run.
- **2026-12-26T06:24:54Z** — **implemented**: steps 1 to 3, as the
  Decisions have them. Step 1 found no name that differs. New:
  `scene/auto-detail.js` and `webgpu/mesh/detail.js`. Changed:
  `scene/quality.js`, `auto-quality.js` and `engine.js`; `webgpu/`'s
  `renderer.js`, `uniforms.js`, `mesh/faces.js`, `mesher.js`, `pass.js`,
  `shader.js` and `shadow-map.js`; `ui/performance-dialog.js`,
  `main.js`, `index.html`, `main.css` and `docs/`. Agent QA: every line
  of both steps gave what it expects, step 2's Agent QA 3 at the first
  run, its four hand-written blocks included. The checks were not seen
  failing first, but for Agent QA 5's save. `max` draws `#3`, and `#2`
  eaten, as the commit before did: 0 pixels differ in each, and 0 for the
  built site and for a page changed from `low` to `max`. Also run: `#2`
  and `#banh-bo` eaten at `medium`, `#3` at `high`, Auto on `#3` with
  `r` pressed twice, the march view, and the popup in a 500 px wide
  window. No WGSL failed, and no crash report appeared. Left for the
  quality check in `$SCRATCH`: `42-base-3`, `42-base-2`, `42-3-max`,
  `42-3-high`, `42-3-medium`, `42-3-low`, `42-2-low` and
  `42-banh-medium`, each `.png`. Manual QA 3 and 4 reworded, and two
  lines added to what looks wrong but is not. `CLAUDE.md`'s two sentences
  now read: "the app starts in it where the browser supports WebGPU, and
  in WebGL, its fallback, where it does not, and Help's Rendering engine
  setting, `r` or `?renderer=webgl` switches it"; and "`src/webgpu/` is a
  third chunk, `docs/webgpu.js`, which the page does not preload:
  `main.js` imports it when the WebGPU engine is first wanted, by default
  at the start, so a module there imports only from `src/webgpu/`,
  `src/sdf/` and what the shaders chunk holds".
- **2026-12-26T06:24:54Z** — **verified**: agent checks 1 to 7 pass.
  87 modules and `rollup.config.js` parse; no long line but the favicon's;
  every changed file is served, and the built site's; the vendored
  checksums match; two builds give the same files. The browser was
  headless Chrome alone, on the M4, one run at a time, with a clean
  console each time. No person's browser, no phone, and neither Safari nor
  Firefox was run, and no frame rate was measured: Auto was never seen to
  lower a level on a page, only in Node.
- **2026-12-26T06:39:58Z** — **quality-checked**: Fixed: none in the code, which this
  check did not edit, so no picture is older than it. Step 2's Agent QA 3
  gains the cases `seeded-uneven` and `no-spare-pixels`, and a longer
  `from-top`: of 57 wrong versions tried, six had passed every line, among
  them a start from `low` and `full` that lost a notch, a `max`
  resolution on a screen with no pixels to spare, and a history one entry
  short; now each fails a line. Step 3 gains Agent QA 8, Auto stepping down
  on a page, by a clock handed on three times as fast, and 9, a pretended
  loss of the device, after which Auto steps WebGL's own levers, with a
  criterion for it. Now 12 criteria and 9 Manual QA steps. Deferred: as
  `#2` turns into `#4` the plate shows through a ring beneath the new
  cake's overhang, at `max`, `high` and `low` alike, and in WebGL not at
  all (42-freeze-max, 42-freeze-low, 42-freeze-webgl): Plan 38's design,
  whose faces meet no flat top under an overhang, so a cure is a plan of
  its own; at `low` one or two arcs of cream just before it (42-walk-low),
  a grid's row wide; Auto not settling on a walk from cake to cake, where
  the mesher traces every frame, for the Lead Developer; two comments of
  rollup.config.js, outside this plan. The new defect list in Manual QA
  names the ring and the arcs. Verified fine: the per-frame path, which
  allocates nothing while the level holds; every bind group, view and
  buffer that a change of Detail replaces; the face uniform buffers, made
  once; `autoEngine` and `autoState` agreeing through the first load, `r`
  twice, `r` while WebGPU compiles, Manual to Auto and giveUpWebgpu(); one
  loop and one partFieldOf() call in surfaceOf(); a start that fails before
  it draws, read, which clears the loading screen in WebGL; WebGL's Auto,
  unchanged; outlines as round at `low` as at `max`; `#4` at `low` and
  `max`, and `#2` eaten at `high`. Every Agent QA line passes, and its
  pictures of `#3` and `#2` match the implementer's byte for byte. Agent
  checks 1 to 7 pass, and the build gives the `docs/` already there. No
  new compiler report. Kept in `$SCRATCH`: 42-3-low, 42-2-low, 42-4-low,
  42-4-max, 42-walk-low and the three 42-freeze pictures (.png); the
  other pictures the entries above cite are deleted. Headless Chrome
  alone: no phone, touch, frame rate or other browser.
- **2026-12-26T06:41:31Z** — **verified**: by the batch night’s
  orchestrator, one headless run of `?detail=low&resolution=half#4`,
  `q`, then `r` twice: Manual QA 2 and 5 as they expect. In WebGPU the
  popup shows Mode, Detail and Resolution, in WebGL Mode, Shadows,
  Occlusion, Reflections and Resolution, with Manual, Low and Half
  selected throughout, a clean console and no new compiler report. A
  fresh build gives the same `docs/`.
