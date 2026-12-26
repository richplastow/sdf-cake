---
title: The whole field in WGSL
description: Ports the plate, the decorations, the eaten cut and the materials of the cake's field to WGSL, so the march view draws every part of every cake.
type: plan
---

## Context

The third plan of [batch 34](batch-34-webgpu-mesh-brief.md). It needs
[Plan 35](35-wgsl-field-stack.md), which ported the stack and the
topping and left cakeFieldOf() provisional, and feeds
[Plan 37](37-wgsl-shading.md), which shades what this plan completes.
The mesher of the later plans needs the whole field, and the mesh's
pixels need its materials.

It implements the brief's
[Decision 7](batch-34-webgpu-mesh-brief.md#decisions) for the remaining
1,955 lines: `app/src/sdf/plate.js`, `decorations.js` and `cake.js`. It
follows Plan 35's Decisions 1 and 4: the GLSL is not touched, and
numbers are shared or repeated as set out there.

Agent QA below writes `$SCRATCH`, and assumes the site is served on port
2222, as in Plan 35. `$UP` stands for
`for (const key of ['ArrowRight', ...Array(12).fill('ArrowUp'), 'ArrowLeft']) window.dispatchEvent(new KeyboardEvent('keydown', { key }))`,
which reveals the whole of a cake and leaves its slice at its least, a
wedge that only recipe `2` is without, as
[Plan 35](35-wgsl-field-stack.md#context) explains, and `$RIGHT` for
`for (let i = 0; i < 3; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))`,
which eats three steps more. Each is shorthand, written out in the
command that uses it: a shell variable does not outlast one command.

## Decisions

1. **cakeFieldOf() is completed, not rewritten**: the plate, the
   decorations, the eaten cut and the bite join Plan 35's composition
   where the GLSL has them, and every `// @TODO Plan 36` comment goes.
   Its `hidden` and `isShadowRay` parameters now do all that the GLSL's
   do.
2. **Provisional colours, by material.** A hit is drawn in
   cakeAlbedoOf() of its material id, lit and converted to sRGB as
   [Plan 35's Decision 3](35-wgsl-field-stack.md#decisions) draws its
   colours. A flame, a material id above `MATERIAL_FLAME_FIRST - 0.5`
   as the GLSL tests it, is drawn in flameRadianceAt(), which is linear
   and reaches 2.5: it takes the same sRGB conversion, but no key light
   and no tone mapping, so its channels clip at 1.0 where WebGL's tone
   mapping would compress them.
   [Plan 37](37-wgsl-shading.md) replaces both. Roughness and metalness
   are ported here but first used by Plan 37. plateWearAt() and
   plateHeightAt() are ported here with the plate. The march view works
   the wear out once a hit, by plateWearAt() only for a hit on the
   plate where `isPlateTexture(PLATE_TEXTURE_WORN_METAL)`, else
   `vec3f(0.0)`, as shadeAt() gates it, and passes it to
   cakeAlbedoOf(). plateBumpNormal(), which lives in
   `app/src/raymarch/fragment.js`, is Plan 37's.
3. **Arrays indexed by kind**, which the GLSL builds with kindArray(),
   are built for WGSL from the same `DECORATION_KINDS` in
   `app/src/cake/place.js`, as `const` arrays, by builders of the WGSL
   module's own: kindArray() and kindDistanceLine() are not exported,
   and their output, `float[](…)` and an `if` without braces, is not
   WGSL (checked 25 December 2026).

## Steps

### Step 1: The plate, the decorations and the cake

- Adds `app/src/webgpu/sdf/plate.js` and `decorations.js`, exporting
  `plateWgsl` and `decorationsWgsl`: each the WGSL of its GLSL twin.
- Changes `app/src/webgpu/sdf/cake.js` (Decision 1), adding every
  remaining function of `app/src/sdf/cake.js`: the inclusions, the
  crusted colours, eatenTearAt(), biteDistance(), eatenStackDistance()
  and the four material functions.

It should hold, in each of the three modules, every function and
top-level constant of its GLSL twin under the same name, and leave the
GLSL untouched (Agent QA 1, 2 and 4).

**Agent QA**

1. **Do:** `for m in plate decorations cake; do grep -oE "^  (float|vec[234]|bool|int|uint|void|mat[234]) [a-zA-Z0-9]+\(" app/src/sdf/$m.js | awk '{ print $2 }' | tr -d '(' | while read f; do grep -q "fn $f(" app/src/webgpu/sdf/$m.js || echo "missing $m $f"; done; done; grep -c "@TODO Plan 36" app/src/webgpu/sdf/cake.js`
   - **Expect:** prints only `0`.
2. **Do:** `git status --short app/src/sdf app/src/raymarch`
   - **Expect:** prints nothing.
3. **Do:** `for f in app/src/webgpu/sdf/*.js; do node --check "$f"; done; awk 'length > 80 { print FILENAME ":" FNR }' app/src/webgpu/sdf/*.js`
   - **Expect:** prints one line, in `decorations.js`: the URL of an
     article in a comment, which no wrap can shorten, as in its GLSL
     twin.
4. **Do:** `for m in plate decorations cake; do grep -oE "^  const [a-zA-Z0-9]+ [A-Z0-9_]+|kindArray\(\"[A-Z0-9_]+" app/src/sdf/$m.js | grep -oE "[A-Z0-9_]+$" | while read c; do grep -qE "const $c( |:|=)|\"$c\"" app/src/webgpu/sdf/$m.js || echo "missing $m $c"; done; done`
   - **Expect:** prints nothing. The `"NAME"` form allows an array a
     builder declares (Decision 3).

### Step 2: The march view draws it

- Changes `app/src/webgpu/march/shader.js`: pastes the two new modules,
  and colours a hit by Decision 2.

It should compile, with no error or warning in the console, on pages
`#1`, `#2`, `#4`, `#artemis-offering`, `#pancake` and `#banh-bo`
(Agent QA 1, 2 and 4).

It should draw the plate under the cake, with its rim and lip as in
WebGL, and a stone or earthenware plate's pits as relief; a worn metal
plate's dents and scratches are only in the bump normal, which
[Plan 37](37-wgsl-shading.md) draws (Agent QA 1, 2 and 4, Manual
QA 2).

It should cut the eaten wedge at every step of the eaten slider,
showing the layers' cut faces with their inclusions. The bite is ported
with the rest, but no recipe bites (every `biteDontSlice` is false,
checked 25 December 2026), so nothing shows it (Agent QA 1 and 6,
Manual QA 3, 4 and 7).

It should stand each decoration where WebGL does, and show a candle's
wick and flame, the flame flickering unless motion is reduced (Agent
QA 1, Manual QA 5).

It should scatter the sprinkles or flakes over the topping in the same
places and colours as WebGL, and drop or sink them as a shower when the
reveal slider adds or removes them (Agent QA 1, Manual QA 6).

It should colour each part by its material: a crusted layer's crust, an
inclusion, the plate's accent (Agent QA 1, 2 and 4, Manual QA 2 and 4).

It should hide a part when `hidden` names it, and drop the holes and
the flames for a shadow ray, though nothing draws with either until
Plan 37 (Agent QA 3).

It should still fetch `webgpu.js` only when the engine is first switched
to it, though the new modules import from `src/sdf/` and `src/cake/`
(Agent QA 5).

**Agent QA**

1. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --url "http://localhost:2222/?renderer=webgpu#4" --eval "$UP; $RIGHT" --settle 8000 --out $SCRATCH/36-4-webgpu.png`, then the same with `--url "http://localhost:2222/#4"` and `--out $SCRATCH/36-4-webgl.png`; open both.
   - **Expect:** `console: 0 errors, 0 warnings` both times. Both show
     the birthday cake on its plate, three steps eaten, cut in the same
     place, with every decoration and scattered item the WebGL picture
     has standing in the same place in the WebGPU one. The WebGPU
     colours are flatter and nothing casts a shadow.
2. **Do:** the same pair for `#1`, `#2` and `#artemis-offering`, one
   run at a time.
   - **Expect:** the same agreement on each, and
     `console: 0 errors, 0 warnings` every time.
3. **Do:** temporarily change both calls of cakeFieldOf() in
   `app/src/webgpu/march/trace.js`, in march() and normalAt(), to pass
   `HIDE_TOPPING` and `true` in place of `hidden` and `false`; run the
   WebGPU half of Agent QA 1 with `--out $SCRATCH/36-4-hidden.png`;
   then edit both calls back and run
   `git diff --stat app/src/webgpu/march/trace.js`.
   - **Expect:** the cake with no topping, no pores and no flames, its
     decorations still standing, and `console: 0 errors, 0 warnings`.
     The `git diff` prints nothing: this plan leaves `trace.js` as it
     was.
4. **Do:** the WebGPU half of Agent QA 1 for `#pancake`, the one stone
   plate, and for `#banh-bo`, the one earthenware plate, one run at a
   time, with `--eval "$UP"` alone, `--settle 7000` and
   `--out $SCRATCH/36-pancake-webgpu.png` and
   `$SCRATCH/36-banh-bo-webgpu.png`. Compare them with
   `$SCRATCH/35-pancake-webgl.png` and `$SCRATCH/35-banh-bo-webgl.png`,
   which Plan 35 took in the same state from GLSL unchanged since; where
   one is gone, take the WebGL half again.
   - **Expect:** `console: 0 errors, 0 warnings`; each plate has the
     WebGL picture's colour, pits and grit speckles, and the pancake's
     scorch marks and the banh bo's crust show where WebGL has them.
5. **Do:** `npm run build && grep -c 'from"./webgpu.js"\|import"./webgpu.js"' docs/main.js docs/shaders.js`
   - **Expect:** the build's one known warning, the circular dependency,
     then `docs/main.js:0` and `docs/shaders.js:0`.
6. **Do:** the pair of Agent QA 1 for `#5` and for `#bolo-formigueiro`,
   one run at a time, with four Right arrows after `$UP` in place of
   `$RIGHT`'s three. Four reach the last eaten step of both recipes; a
   fifth turns the page.
   - **Expect:** `console: 0 errors, 0 warnings` every time, and a last
     wedge with its cut face in view. In both engines the fruit cake's
     shows pale nuts and dark raisins in the same places, inside a
     marzipan rim, with almonds and an orange slice on its top, and the
     Anthill Cake's shows its chocolate-filled holes in the same places.

## Done when

Every Agent QA block passes, CLAUDE.md's Agent checks 1 to 7 pass, and
`r` flips between the WebGL cake and the same cake, plate, cut and
decorations, plainly lit.

## Manual QA

**Preconditions.** From the repo root run `npx serve app -p 2222`. Open
`http://localhost:2222/#4` in the Ecosia Browser, open its dev tools
console, and hard-reload.

1. **Do:** Press `r`, and watch the console.
   - **Expect:** No error and no warning.
2. **Do:** Press the Right arrow once, the Up arrow until the reveal
   slider is at its top, then the Left arrow once, since a
   guess page holds its last reveal back until a first slice is eaten;
   then press `r` a few times.
   - **Expect:** The same cake on the same plate in both engines: the
     same rim, the same layers, the same topping. WebGPU is plainly lit,
     with no shadows.
3. **Do:** In WebGPU, press the Right arrow five times, slowly.
   - **Expect:** A slice leaves the cake at each press, as in WebGL,
     and the cut faces show the layers.
4. **Do:** Zoom in on a cut face, and press `r`.
   - **Expect:** Pores, and any inclusions such as chocolate chips, in
     the same places in both engines.
5. **Do:** Look at the candles in WebGPU, then press `r`.
   - **Expect:** Each candle has a wick and a flickering flame, where
     WebGL has them.
6. **Do:** Press the Down arrow once and the Up arrow once.
   - **Expect:** The sprinkles sink away and then drop back in a
     shower, as in WebGL.
7. **Do:** Visit `http://localhost:2222/?renderer=webgpu#artemis-offering`,
   `http://localhost:2222/?renderer=webgpu#custard-pie`,
   `http://localhost:2222/?renderer=webgpu#pepionkh-honey-cake`,
   `http://localhost:2222/?renderer=webgpu#5` and
   `http://localhost:2222/?renderer=webgpu#bolo-formigueiro`,
   pressing `r` on each once its autoplay has shown the whole cake. On
   the last two, first drag the eaten slider to its right-hand end.
   - **Expect:** The same plate and cake in both engines, the copper
     plate's patina patches in the same places, and a clean console. On
     the cut faces of the last two, the nuts and raisins, and the holes
     filled with chocolate, are in the same places in both engines.
8. **Do:** In the dev tools' device toolbar choose a phone, and reload
   `http://localhost:2222/?renderer=webgpu#4`.
   - **Expect:** The cake draws, fitted to the narrow view.

**Looks wrong, but isn't**

- Flat, plain colours, no shadows or vignette, no shine, scratches or
  dents on a metal plate, fainter pores, a candle flame of a slightly
  different colour, and an opaque jam or glaze: Plan 37 and Plan 41 add
  them.

## Audit

- **2026-12-25T22:27:02Z** — **drafted**: the rest of the port, from
  the brief's Decision 7. The agent proposed the local Decisions and
  inferred the criteria.
- **2026-12-25T23:30:36Z** — **reviewed**: in the batch's review,
  against the code. Fixed: $UP as Plan 35's; plateBumpNormal() is Plan
  37's, and a worn metal plate's dents are in it, not in the field; the
  kind arrays need WGSL builders of their own; the bite is ported but no
  recipe shows it; the function grep takes uint. Still 8 criteria and 8
  Manual QA steps.
- **2026-12-26T00:36:18Z** — **reviewed**: stage 1 of the night's run, narrowed to
  drift and Three.js APIs; no measuring clause applies. Nothing had
  drifted in the Decisions, and no Three.js API is named. Fixed: $UP
  leaves the least slice, not an uncut cake; Agent QA 3 edits the calls
  in march/trace.js, not shader.js; Decision 2 now says how a flame and
  the plate's wear are drawn; added a grep for the constants, a run of
  the stone and earthenware plates, and the built-chunk check with its
  criterion. Now 9 criteria and 8 Manual QA steps.
- **2026-12-26T00:45:35Z** — **implemented**: stage 2 of the night's
  run, both steps. Added `app/src/webgpu/sdf/plate.js` and
  `decorations.js`; completed `sdf/cake.js`; changed `march/shader.js`;
  rebuilt `docs/`. `plateRoughnessAt()` takes an `if` where the GLSL has
  `?:`, as a `select()` would read the inclusion of no speckle. Both
  steps' Agent QA passes, with `console: 0 errors, 0 warnings` on `#1`,
  `#2`, `#4`, `#artemis-offering`, `#pancake`, `#banh-bo` and, beyond
  the plan, `#pepionkh-honey-cake`. In each the shapes, cut, plate,
  decorations, speckles, patina and scorch stand where WebGL has them.
  What differs: WebGPU has no shadows, shine, vignette or crumb
  occlusion, so pores are fainter; no scratches or dents on the gold and
  copper plates; yellower flames; an opaque glaze; and flatter colours.
  Screenshots are `36-*.png` in the run's session scratchpad. Step 1's
  Agent QA 3 expected no long line and now allows the one URL. Manual QA
  step 7 adds `#pepionkh-honey-cake`, and "Looks wrong, but isn't" names
  more of what differs.
- **2026-12-26T00:45:35Z** — **verified**: Agent checks 1 to 7 pass:
  every module parses, no new long line but the URL, files served on
  2222 and 2223, vendored checksums match, two builds identical, `three`
  and `webgpu.js` chunking as before. Browser checks were headless
  Chrome only, on `app/` and once on the built `docs/`; no person has
  looked. The flicker, the shower, the bite, inclusions on a cut face
  and a phone were not seen.
- **2026-12-26T00:50:08Z** — **quality-checked**: Fixed: none in code; added Step 2's
  Agent QA 6 and cited it from the eaten wedge's criterion, and added
  `#5` and `#bolo-formigueiro` to Manual QA step 7. Deferred: the WebGL
  half of `#5` and the WebGPU half of `#bolo-formigueiro`, not run, as
  two of the check's three browser runs went on one Right arrow too
  many, which turned the page; Manual QA step 7 covers both. Verified
  fine: `plate.js`, `decorations.js` and `cake.js` against their GLSL
  twins by a throwaway script, every differing line read and every
  constant's value equal; the kind arrays and distances; `shader.js`;
  no Three.js resource, per-frame JavaScript or resize path changes;
  Plans 37 to 41, with no new false claim. No code changed, so Step 2's
  Agent QA 1 to 4 stand from the implementation and were not re-run.
  Step 1's Agent QA 1 to 4 and Step 2's 5 and 6 pass.
- **2026-12-26T00:52:36Z** — **verified**: the orchestrator, with no code
  changed. Step 2's Agent QA 6 now holds the two runs the quality check
  left: `#5` and `#bolo-formigueiro` in both engines, whose nuts,
  raisins and chocolate-filled holes stand in the same places on the cut
  face. The built site was opened once at a phone's size, 390 by 844,
  and draws `#4` fitted to the narrow view. All headless Chrome, each
  with 0 errors and 0 warnings. Screenshots, in the run's session
  scratchpad: `36-5`, `36-bolo-formigueiro` and `36-4-phone-webgpu.png`.
