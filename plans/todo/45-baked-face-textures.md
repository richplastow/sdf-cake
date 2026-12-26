---
title: Baked face textures
description: Shades a still cake in the WebGPU mesh view from textures baked once per face, so a frame reads the field only while the cake is changing.
type: plan
---

## Context

The mesh view of [ADR 006](../../adr/006-webgpu-mesh-renderer.md) reads
the cake's field for every pixel of every frame, in `surfaceOf()` and the
albedo and roughness after it
([shader.js](../../app/src/webgpu/mesh/shader.js)). This plan computes
that shading once, into textures laid over each face, whenever the cake
comes to rest, and draws a still cake from them. A cake that is changing
is still shaded from the field, as now.

It is needed because the field reads are the whole cost of a frame on a
mid-range phone. Measured on a Galaxy Z Flip4, 26 December 2026, on the
published site: energy saver on, 90% battery, cake `#4`, a quarter
eaten, Detail Medium, Resolution Full, with the measuring switches of
`costsOfQuery()` in [engine.js](../../app/src/scene/engine.js). The low
figure is with the cut facing the camera, the high with it facing away.

| Query added to `?detail=medium&resolution=full#4` | Frames a second |
| --- | --- |
| none | 8 to 30 |
| `shadow-taps=4` | 8 to 30 |
| `shadow-taps=1` | 7 to 23 |
| `shadow-taps=0` | 8 to 32 |
| `samples=1` | 14 to 43 |
| `shading=flat` | 60, the screen's cap |
| `shadow-taps=0&samples=1&shading=flat` | 60 |

So the shadow, its map's draw, the lighting and the triangles are free
there; antialiasing costs only by multiplying the field's cost; and nine
reads of a texture for each pixel cost nothing that shows, which is why
a few more are expected to be cheap. `shading=flat` reads no texture, so
60 is the most this plan can reach, not a promise.

It builds on [Plan 39](39-mesh-pixels.md), which shades the mesh from
the field, and [Plan 42](42-mesh-detail.md), whose Detail lever it
changes the meaning of. It feeds
[Plan 46](46-unsampled-changes.md), which draws a changing cake without
antialiasing. The GLB download's own bake, per vertex, in
`app/src/webgpu/export/bake.js`, is a different thing and is left alone.

Agent QA below writes `$SCRATCH` for the session's scratchpad and
`$MESH` for `document.querySelector('canvas.scene-webgpu').dataset`, as
[Plan 42](42-mesh-detail.md#context) does. Start and stop the server on
2222 as CLAUDE.md's [Agent checks](../../CLAUDE.md#agent-checks) say,
and run one headless check at a time.

## Definitions

- **Bake**: to compute a face's shading once, for every texel of its
  textures, and keep it.
- **Texel**: one cell of a texture, as a pixel is one cell of the screen.
- **Baked face**: a face whose textures hold the shading of the cake as
  it now stands. It is drawn from them.
- **Stale face**: a face whose textures do not. It is drawn live.
- **Live**: shaded from the field, pixel by pixel, frame by frame.
- **Mipmaps**: smaller copies of a texture, each half the size of the
  last, which the GPU reads where a texel is smaller than a pixel, so a
  far or slanted surface does not sparkle.

## Decisions

1. **What is baked.** The five traced faces, `top`, `side`, `plateTop`,
   `rim` and `under`, and the two sheets, `cutA` and `cutB`, of `FACES`
   in [faces.js](../../app/src/webgpu/mesh/faces.js). The glaze shell's
   two faces, the decorations and the empty ground stay live: their
   fragment shaders read no field for colour. The depth pass, with the
   cut's discards, is unchanged, so the cut's edge stays exact.
2. **What a texel holds.** Three textures a face, written by one render
   pass with three targets, 14 bytes a texel:
   - `rgba8unorm-srgb`: the albedo, as `cakeAlbedoOf()` gives it, and in
     alpha, which is linear, the cavity occlusion.
   - `rgba16float`: the shading normal, a plate's bumps included, and in
     alpha the material id. Eight bits would band a glossy highlight.
   - `rg8unorm`: the roughness, as `cakeRoughnessOf()` gives it, and the
     share of the key light a pore keeps, today's `poreShare`.

   WebGPU's defaults allow it: 8 colour attachments, 32 bytes a sample
   across them, and textures 8,192 texels a side
   ([limits](https://www.w3.org/TR/webgpu/#limits)).
3. **Where a texel's shading comes from.** A texel's point and normal
   are its face's mesh's, interpolated between the four vertices of its
   cell, read from the face's vertex buffer, which is already a storage
   buffer. From there it is shaded as a live pixel is, by `surfaceOf()`,
   with two differences: the march into a pore goes along the normal,
   not the line of sight, as a texture is seen from every side; and
   every level of detail bakes with the relief and the field's normals
   both on, and the true occlusion, since the cost is paid once. A cell
   with an invalid vertex shades from its valid ones, so no texture has
   a hole beside a face's outline.
4. **How a pixel finds its texel.** From its own point, by the grid's
   own parameters, as `rayOf()` and `placeMain()` in
   [mesher.js](../../app/src/webgpu/mesh/mesher.js) lay them: across, a
   traced face's angle about the Y axis, or a sheet's radius; down, the
   radius or the height as a share of the part's bound. The vertices
   need no new attribute. The textures have mipmaps, read with
   `textureSampleGrad()`: the angle's screen derivative is worked out
   from the point's, `(x dz - z dx) / (x² + z²)`, which has no seam
   where the angle wraps. The material id is read with `textureLoad()`,
   unblended, as ids do not mix. `maxAnisotropy` is 1, a first guess.
5. **The sizes.** Each baked face names its texture's size at Max, and a
   level scales both sides by its `bakeScale`: 1, 0.75, 0.5 and 0.25
   for Max, High, Medium and Low. All are first guesses, to tune by
   eye. A face in `FACES` becomes:

   ```json
   {
     "name": "side",
     "part": "stack",
     "columns": 384,
     "rows": 96,
     "made": "rays inward",
     "texels": [2048, 512]
   }
   ```

   | Face | Texels at Max |
   | --- | --- |
   | `top`, `side`, `plateTop` | 2,048 by 512 |
   | `rim` | 2,048 by 64 |
   | `under` | 1,024 by 128 |
   | `cutA`, `cutB` | 512 by 512 |

   That is 3,932,160 texels at Max: with mipmaps, a third more, about
   73 MB of GPU memory at Max, 41 at High, 18 at Medium and 5 at Low.
6. **When a face is baked.** A face is stale from the frame a value it
   depends on moves beyond `REMESH_TOLERANCE` from what it was baked
   with, or its mesh is resized. It is baked once every such value has
   held within that tolerance for `BAKE_SETTLE_SECONDS`, 0.2 seconds,
   and at most `BAKES_PER_FRAME`, 1, face is baked in a frame, so no
   frame pays for more than one.
   - A traced face depends on every uniform of the cake but
     `CUT_UNIFORMS` and those that only the decorations, the scatter and
     the flames read: `decorationCount`, `decorationKinds`,
     `decorationLooks`, `decorationPlacements`, `decorationTurns`,
     `flameSeconds`, `scatterCellMeters`, `scatterColor`, `scatterKind`,
     `scatterScale`, `scatterShower` and `stackBoundTopMeters`. The
     implementation checks each against what the faces' shading reads.
   - A sheet depends on `CUT_UNIFORMS` as well.
   - Nothing of the `frame` struct is baked: the lights and the colour
     scheme are applied live, to the baked material.
7. **A stale face is shaded with one read.** Live shading is the lowest
   level's of today, at every level: one read of the field, the pores'
   depth and occlusion guessed from it. A change lasts about a second,
   and Auto may now hold a high level on a slow device, since a still
   cake is cheap there. `relief` and `fieldNormals` therefore leave
   `DETAIL_SETTINGS` and the `frame` struct: `surfaceOf()` takes them as
   arguments, true from the bake and false from a live pixel. Detail
   now sets the grid, the shadow map and the textures' size.
8. **Two normals.** A baked pixel is lit with the texture's normal, and
   takes the mesh's own for the two tests that want the geometry: which
   side of the key light it faces, and the plate's bounce. It reads the
   shadow map at the mesh's point.
9. **What is given up.** A pore's floor no longer shifts against its rim
   as the cake turns, at any level. Its normal, depth shading and
   occlusion remain. Manual QA judges the loss.
10. **A switch and two counts.** `shading=live`, beside `shading=flat`
    in `costsOfQuery()`, bakes nothing, to measure against. The canvas's
    `dataset` gains `bakeCount`, the faces baked since the page loaded,
    and `liveFaceCount`, the drawn faces of Decision 1 that are stale
    in the frame just drawn.
11. **Auto ignores a frame that baked.** Such a frame is slow by design,
    and counting it would undo every raise. Each one calls the lever's
    `settle`, as a change of level does. Auto is otherwise unchanged,
    and still counts a changing cake's frames.
12. **The record.** ADR 007 records the decision to bake, with the
    measurements above, and that ADR 006 stands.
13. **No gate on speed.** Manual QA step 12 measures the phone against
    the table above. The figures inform and never gate.

## Steps

### Step 1: The sizes and the schedule, as pure functions [P]

Changes [detail.js](../../app/src/webgpu/mesh/detail.js) (`bakeScale`
for each level, and `bakeSizeOf(face, level)`),
[faces.js](../../app/src/webgpu/mesh/faces.js) (`texels`, and
`isBakedFace(face)`), and
[uniforms.js](../../app/src/webgpu/uniforms.js) (`NON_BAKE_UNIFORMS`,
the list of Decision 6). Adds `app/src/webgpu/mesh/bake-schedule.js`:
which faces are stale, and which one to bake this frame, from the
seconds since the last frame and whether each face's values moved. It
touches no GPU and allocates nothing in a frame.

- It should give a face's texture size at a level, by Decision 5 (Agent
  QA 1).
- It should call a face stale when a value it depends on moves, due once
  the values have held for `BAKE_SETTLE_SECONDS`, and bake one face a
  frame (Agent QA 2).
- It should leave every face baked when only a value of
  `NON_BAKE_UNIFORMS` moves, and make only the sheets stale when only a
  cut uniform does (Agent QA 3).

**Agent QA**

1. **Do:** `node --input-type=module -e 'import { bakeSizeOf } from "./app/src/webgpu/mesh/detail.js"; import { FACES } from "./app/src/webgpu/mesh/faces.js"; console.log(bakeSizeOf(FACES[1], "medium"), bakeSizeOf(FACES[5], "low"));'`
   **Expect:** `{ width: 1024, height: 256 } { width: 128, height: 128 }`
2. **Do:** a throwaway Node script in `$SCRATCH` that steps the schedule
   with 1/60 second frames: values moving for 30 frames, then still for
   60. **Expect:** no face is due while they move or for the first 0.2
   seconds after; then one face is due in each frame until all seven
   are baked, and none after.
3. **Do:** the same script, with only `flameSeconds` moving, then only
   `eatenAngleRadians`. **Expect:** none stale; then `cutA` and `cutB`
   alone.
4. **Do:** `node --check` on each changed file. **Expect:** no output.

### Step 2: One shading function for ready-made materials [P]

Changes [surface.js](../../app/src/webgpu/shading/surface.js):
`shadeAlbedoAt()` is split, so that a new `shadeMaterialAt()` takes the
material id, both normals of Decision 8, the point, the direction to the
viewer, the key light's share, the cavity occlusion, the albedo and the
roughness, and reads neither the field nor a plate's texture.
`shadeAlbedoAt()` finds the roughness and the bent normal as now, and
calls it. Both views share the file.

_(no observable behaviour)_

**Agent QA**

1. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/?detail=high#4" --wait 6000 --out $SCRATCH/45-split-mesh.png`
   **Expect:** `console: 0 errors, 0 warnings`, and the screenshot shows
   cake `#4` as before the step.
2. **Do:** the same with `?view=march#4` and `45-split-march.png`.
   **Expect:** the same.

### Step 3: The textures and the bake

Adds `app/src/webgpu/mesh/face-textures.js`: each baked face's three
textures with their mipmaps, at `bakeSizeOf()`; the bake's pipelines,
compiled one at a time as
[pass.js](../../app/src/webgpu/mesh/pass.js) explains; the pass that
bakes one face, then fills its mipmaps; and their bind groups. Changes
[shader.js](../../app/src/webgpu/mesh/shader.js): the bake's entry
points, one triangle over the texture, for the stack, the stack beneath
a glaze shell and the plate, as the colour's three are, the sheets using
the stack's. Changes
[renderer.js](../../app/src/webgpu/renderer.js): it steps the schedule
each frame, bakes the face that is due before the frame's passes,
resizes the textures in `setDetail()`, destroys them in `dispose()`, and
gives `bakeCount` in `counts`.
[main.js](../../app/src/main.js) writes it to the canvas's `dataset`.
Every face is still drawn live.

- It should bake each drawn face of Decision 1 once after the cake
  settles, with no error or warning (Agent QA 1).
- It should bake nothing more while the cake stands still, flames and
  all (Agent QA 2).
- It should free and remake the textures at a new level of detail, and
  free them when the renderer is disposed of (Agent QA 3; Manual QA 9).

**Agent QA**

1. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/?detail=medium#4" --wait 6000 --out $SCRATCH/45-bake.png --eval "$MESH.bakeCount"`
   **Expect:** `console: 0 errors, 0 warnings`, and a count equal to the
   drawn faces of Decision 1: 5 with nothing eaten, 7 with a slice
   eaten.
2. **Do:** the same on a cake with candles, chosen from
   `app/src/cake/recipes.js`, at `--wait 4000` and then `--wait 8000`.
   **Expect:** the same count both times.
3. **Do:** the same as line 1, with an `--eval` that presses `q`,
   chooses Manual and the Detail below, waits two seconds and returns
   `$MESH.bakeCount`. **Expect:** twice line 1's count, and a clean
   console.

### Step 4: Draw a baked face from its textures

Changes [shader.js](../../app/src/webgpu/mesh/shader.js):
`bakedFragmentMain`, which finds its texel by Decision 4, reads the
three textures and calls `shadeMaterialAt()`; `surfaceOf()` takes
`relief` and `fieldNormals` as arguments, by Decision 7. Changes
[pass.js](../../app/src/webgpu/mesh/pass.js): the baked colour pipeline,
and each face drawn by it or by its live one, as the schedule says,
through an array filled in place. Changes
[detail.js](../../app/src/webgpu/mesh/detail.js),
[uniforms.js](../../app/src/webgpu/uniforms.js) and
[renderer.js](../../app/src/webgpu/renderer.js): `relief` and
`fieldNormals` go. Changes [engine.js](../../app/src/scene/engine.js)
and [main.js](../../app/src/main.js): `shading=live`, and
`liveFaceCount`.

- It should draw every face of Decision 1 from its textures once the
  cake has settled (Agent QA 1).
- It should show the settled cake as the live view shows it: the same
  colours, pores and highlights, with no line where the angle wraps, no
  fringe at a face's outline or at the cut, and no sparkle (Agent QA 2;
  Manual QA 2 to 5).
- It should draw a changing cake whole, live, with nothing missing or
  black in any frame (Agent QA 3; Manual QA 6).
- It should bake nothing with `shading=live` or `shading=flat` (Agent
  QA 4).
- It should draw a glazed cake's stack from textures baked with the
  topping hidden, under its live shell (Agent QA 5; Manual QA 7).

**Agent QA**

1. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/?detail=medium#4" --wait 6000 --out $SCRATCH/45-baked.png --eval "$MESH.liveFaceCount"`
   **Expect:** `console: 0 errors, 0 warnings`, and `0`.
2. **Do:** the same with `&shading=live` and `45-live.png`, at
   `detail=low`, then open both screenshots. **Expect:** the same cake;
   the baked one's pores at least as detailed; no line, fringe or hole.
3. **Do:** line 1 with `--wait 500`, so the opening animation is still
   running, and `45-changing.png`. **Expect:** a whole cake, a count
   above 0, a clean console.
4. **Do:** line 1 with `&shading=live`, and `--eval "$MESH.bakeCount"`.
   **Expect:** `0` or unset.
5. **Do:** line 1 on a cake with a translucent topping, chosen from
   `app/src/cake/recipes.js`. **Expect:** `0`, a clean console, and the
   glaze over an unbroken cake.

### Step 5: Auto, the record and the build

Changes [main.js](../../app/src/main.js): a rise in `bakeCount` calls
the Detail lever's `settle`. Adds `adr/007-baked-face-textures.md`, by
Decision 12. Brings the comments of the files above, the
`@fileoverview`s and `costsOfQuery()`'s doc comment up to date, with the
reasoning of Decisions 3, 6 and 7 beside the code it explains. Runs
`npm run build`.

- It should leave Auto's levels alone in a frame that baked (Agent
  QA 1; Manual QA 10).

**Agent QA**

1. **Do:** a throwaway Node script in `$SCRATCH` that steps
   `stepAutoDetail()` at 1/60 second frames, with one frame of 0.3
   seconds after a `settle`. **Expect:** no level is lowered.
2. **Do:** CLAUDE.md's [Agent checks](../../CLAUDE.md#agent-checks) 1
   to 7, check 7 on `http://localhost:2223/?detail=medium#4`.
   **Expect:** each passes.

## Done when

Every Agent QA block passes, CLAUDE.md's agent checks pass, and a
settled cake `#4` in the built site reports a `liveFaceCount` of 0 with
a clean console.

## Manual QA

Preconditions: from the repo root run `npx serve docs -p 2223`, open
`http://localhost:2223/?detail=max#4` in the Ecosia Browser with the dev
tools console open, and hard-reload. Steps 11 to 13 need the work
committed, pushed and published, and the Galaxy Z Flip4 in energy saver.

1. **Do:** watch the cake arrive and come to rest.
   - **Expect:** no error or warning in the console; within half a
     second of resting, the pores sharpen a little, once.
   - **Why:** the swap from one read to baked shading is meant to show
     this little, and no more.
2. **Do:** drag the cake through a full turn.
   - **Expect:** no vertical line anywhere on the side, the top or the
     plate; no sparkle in the sponge as it turns.
   - **Why:** the angle's wrap and missing mipmaps would show here.
3. **Do:** drag the Eaten slider to about a quarter, wait for rest, and
   turn the cut towards the camera.
   - **Expect:** the cut faces show sponge with pores, as before this
     plan; no dark or bright fringe along the cut's edges or the cake's
     outline.
4. **Do:** zoom in on a cut face's pores, then turn the cake a little.
   - **Expect:** pores look hollow and shaded. Their floors do not
     shift against their rims: Decision 9. Judge whether that reads as
     a cake.
5. **Do:** open `http://localhost:2223/?detail=max&shading=live#4` in a
   second tab and compare with the first, side by side.
   - **Expect:** the same colours and highlights. The first tab's pores
     are more detailed.
6. **Do:** in the first tab, step through the cakes with the Next
   button, one press a second, then several presses quickly.
   - **Expect:** every frame shows a whole cake; none is black, grey or
     missing a face; the console stays clean.
7. **Do:** stop on a cake with a glazed, see-through topping.
   - **Expect:** the glaze lies over an unbroken cake, as before.
8. **Do:** press `t` until the colour scheme has gone from dark to
   light and back.
   - **Expect:** the lighting changes at once, with no pause and no
     wrong-coloured frame.
   - **Why:** the lights are applied live to a baked material.
9. **Do:** press `q` for Performance, choose Manual, and step Detail
   from Max to Low and back, waiting a second at each.
   - **Expect:** the pores soften at each lower level and sharpen at
     each higher one; the console stays clean; the tab's memory, in the
     browser's task manager, does not climb with each round.
10. **Do:** set Performance to Auto, reload, and leave the cake still
    for 30 seconds.
    - **Expect:** the levels rise or hold. They do not fall each time
      the cake comes to rest.
11. **Do:** on the phone, open
    `https://richplastow.com/sdf-cake/?detail=medium&resolution=full#4`,
    drag the Eaten slider to about a quarter, and let it rest.
    - **Expect:** the cake looks right, and nothing crashes.
12. **Do:** on that page, note the frames a second in Menu,
    Performance, with the cut facing the camera and facing away.
    - **Expect:** well above the 8 to 30 of the Context's table. Record
      both figures in this plan's Audit.
13. **Do:** on the phone, open `https://richplastow.com/sdf-cake/#4`,
    step through three cakes, then leave it for 30 seconds.
    - **Expect:** the tab does not crash or reload; note the Detail and
      Resolution that Auto settles on, and whether a change of cake
      stutters.
    - **Why:** Auto may now reach Max, whose textures take about 73 MB.

### Looks wrong, but isn't

- A changing cake's pores are simpler than a still one's, at every
  level: Decision 7.
- With `shading=live` a still cake keeps those simpler pores.

## Audit

- **2026-12-26T20:16:12Z** — **drafted**: bakes each face’s shading into
  textures when the cake rests; the agent proposed the texel layout, the
  sizes, the one-read live shading at every level and the loss of the
  pores’ shift, none yet ruled on by the Lead Developer
