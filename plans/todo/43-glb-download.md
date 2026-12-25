---
title: The GLB download
description: Adds a button to Help that downloads the cake as it stands as a GLB file, meshed at the highest detail with its colours baked into the vertices.
type: plan
---

## Context

The last plan of [batch 34](batch-34-webgpu-mesh-brief.md). It needs
[Plan 40](40-mesh-instances.md), since it exports the cake's faces and
the decorations' instances, and [Plan 42](42-mesh-detail.md), whose
levels it meshes at. Nothing needs it. Once the cake is triangles, it
can leave the page: a GLB file opens in Blender, a game engine or a 3D
printer's slicer, a bonus of the mesh work.

A GLB file is the binary form of
[glTF 2.0](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html):
a 12-byte header, a JSON chunk and one binary chunk
([its layout](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#glb-file-format-specification)).
glTF's units are metres and its up axis is Y, as this app's are. The
writer is a small module of this repo's own: no exporter is vendored.

Agent QA below writes `$SCRATCH` for the session's scratchpad folder, and
assumes the source site is served on port 2222, as CLAUDE.md's
[Agent check 3](../../CLAUDE.md#agent-checks) sets out.

## Decisions

1. **What is exported**: the cake as it stands on the page, at the
   slider positions and the moment of the click. Every face, with the
   topping opaque; every decoration, wick and scattered item, baked to
   where it stands. Not the flames, which are light, and not the
   turntable's turn, which belongs to the camera. The screen cuts the
   eaten slice per pixel ([Plan 38](38-mesher.md)'s Decision 10), which
   a file cannot: a compute pass marks every vertex that Decision's
   tests would discard, and JavaScript drops each triangle with a
   marked vertex. The file's cut edges are therefore stepped by up to
   a cell, where the screen's are exact.
2. **At the `max` detail**, whatever the lever says: the export meshes
   into buffers of its own, so the picture on screen does not change.
3. **Colours are baked per vertex.** A file cannot carry the field, so
   a compute pass writes each vertex's albedo, from cakeAlbedoOf() at
   its position, as linear RGB in glTF's `COLOR_0`. The pores, which
   only the screen's pixels carve, are not in the file. Each mesh takes
   one material,
   with the roughness and metalness of its part at the vertex nearest
   its middle.
4. **Instances are baked by the GPU.** A compute pass runs the vertex
   shader's own placement functions over every instance's vertices and
   writes world positions and normals, so the file's decorations stand
   exactly where the page's do, by one code path.
5. **Reading back.** The buffers are copied to mappable buffers and
   read with `mapAsync()`. JavaScript drops every cell the mesher
   dropped and every vertex nothing uses, then hands plain typed arrays
   to the writer.
6. **The writer's input**, and the whole of what `glbOf()` knows:

   ```json
   {
     "generator": "sdf-cake",
     "meshes": [
       {
         "name": "top",
         "positions": "Float32Array, 3 a vertex, metres",
         "normals": "Float32Array, 3 a vertex, unit length",
         "colors": "Float32Array, 3 a vertex, linear RGB, 0 to 1",
         "indices": "Uint32Array, 3 a triangle",
         "metalness": 0,
         "roughness": 0.8
       }
     ]
   }
   ```

   It returns an `ArrayBuffer`: one scene, one node and one mesh for
   each entry, one buffer, and accessors with the `min` and `max` the
   specification requires of `POSITION`.
7. **The button.** A text button, Download 3D model, in Help below
   Performance and in its style, with no shortcut. It is disabled where
   WebGPU is unavailable, and on a page with no cake, as this repo's
   buttons are: by `aria-disabled`, which
   `app/src/ui/bouncy-button.js` honours, never by the `disabled`
   attribute. It works in
   either engine: in WebGL it loads the WebGPU renderer first. While
   the export runs the button is disabled and the page keeps drawing.
8. **The file** is named `sdf-cake-<page id>.glb`, such as
   `sdf-cake-4.glb`, and offered by a temporary link with a `download`
   attribute, whose object URL is revoked afterwards. Nothing is saved
   by the app and nothing points at the file, so it needs no assigned
   id.
9. **`CLAUDE.md`'s "No model files"** gains a clause, by the brief's
   [Decision 22](batch-34-webgpu-mesh-brief.md#decisions): the rule is
   about assets the app loads, and a file the visitor downloads is not
   one.

## Steps

### Step 1: Check the names

Reads the code as Plans 38 to 42 left it, and compares the names this
plan uses: `FACES`, the mesher's entry points, the instances' placement
functions, cakeAlbedoOf(), detailSettingsOf(), the Help dialog's
handlers. Where a name differs, the code's is used, and the difference
goes in the `implemented` Audit entry.

_(no observable behaviour)_

### Step 2: The writer [P]

- Adds `app/src/webgpu/export/glb.js`, pure: `glbOf()` (Decision 6).

It should write a file whose header, chunks and accessors are as the
specification sets out (Agent QA 1 and 2).

**Agent QA**

1. **Do:** `node --input-type=module -e 'import { glbOf } from "./app/src/webgpu/export/glb.js"; const b = glbOf({ generator: "sdf-cake", meshes: [{ name: "t", positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 2, 0]), normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), colors: new Float32Array(9).fill(0.5), indices: new Uint32Array([0, 1, 2]), metalness: 0, roughness: 0.8 }] }); const v = new DataView(b); const jsonLength = v.getUint32(12, true); const json = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 20, jsonLength))); console.log(v.getUint32(0, true).toString(16), v.getUint32(4, true), v.getUint32(8, true) === b.byteLength, b.byteLength % 4, v.getUint32(16, true).toString(16), json.asset.version, json.meshes.length, JSON.stringify(json.accessors.find((a) => a.max && a.max.length === 3).max));'`
   - **Expect:** `46546c67 2 true 0 4e4f534a 2.0 1 [1,2,0]`
2. **Do:** `node --check app/src/webgpu/export/glb.js`
   - **Expect:** prints nothing.

### Step 3: The bake and the button

- Adds `app/src/webgpu/export/bake.js`: the export's own meshing, the
  two compute passes and the read-back (Decisions 1 to 5).
- Changes `app/src/webgpu/renderer.js`, which gains an `exportGlb()`;
  `app/index.html`, `app/src/ui/help-dialog.js` and `app/src/main.js`
  (Decisions 7 and 8); and `README.md`, which names the download.

It should show the button in Help, disabled without WebGPU and on a
page with no cake (Agent QA 1 and 2).

It should download a file named for the page, in either engine,
without changing or freezing the picture (Agent QA 3, Manual QA 2
and 5).

It should export the cake as it stands: the same layers, cut, topping
and decorations, in their colours, at real size (Manual QA 3 and 4).

It should export at the highest detail whatever the Detail lever says
(Manual QA 5).

It should print no error or warning during an export (Agent QA 3,
Manual QA 1).

**Agent QA**

1. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/#4" --disable-webgpu yes --eval 'document.querySelector(".help-dialog .download-button").getAttribute("aria-disabled") === "true"'`
   - **Expect:** `eval: true` and `console: 0 errors, 0 warnings`.
2. **Do:** the same without `--disable-webgpu yes`, then with the URL
   `http://localhost:2222/#fun-facts`.
   - **Expect:** `eval: false`, then `eval: true`.
3. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/#4" --eval 'new Promise((done) => { const button = document.querySelector(".help-dialog .download-button"); const links = []; const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { links.push(this.download + " " + this.href.slice(0, 5)); }; button.click(); setTimeout(() => { HTMLAnchorElement.prototype.click = click; done(links.join("|") + " " + (button.getAttribute("aria-disabled") === "true")); }, 6000); })' --out $SCRATCH/43-after.png`
   - **Expect:** `eval: "sdf-cake-4.glb blob: false"` and
     `console: 0 errors, 0 warnings`; the screenshot shows the cake
     still drawn.

### Step 4: The rule

- Changes `CLAUDE.md` (Decision 9): in the Three.js section, "No model
  files: the cake is a field, never a mesh" gains the clause, and names
  the download. `CLAUDE.md` is git-ignored, so no commit holds the
  edit: the `implemented` Audit entry quotes the rule as reworded, and
  Manual QA 8 has the Lead Developer read it.

_(no observable behaviour)_

**Agent QA**

1. **Do:** `grep -c "No model files" CLAUDE.md`
   - **Expect:** `1`, on a line that now names the download.

## Done when

Every Agent QA block passes, CLAUDE.md's Agent checks 1 to 7 pass, and
Help's button downloads a GLB file of the cake on the page.

## Manual QA

**Preconditions.** From the repo root run `npx serve app -p 2222`. Open
`http://localhost:2222/#4` in the Ecosia Browser, open its dev tools
console, hard-reload, press the Right arrow twice, and press the Up
arrow until the reveal slider is at its top: a guess page holds its
last reveal back until a first slice is eaten. Have a glTF viewer ready:
Blender, with File, Import, glTF 2.0, or the three.js editor at
`https://threejs.org/editor/`, with File, Import, which reads the file
in the browser.

1. **Do:** Press `h`, then Download 3D model, watching the console and
   the cake.
   - **Expect:** A file, `sdf-cake-4.glb`, downloads within a few
     seconds. The picture behind Help does not freeze or change. No
     error and no warning.
2. **Do:** Look at the file's size in Finder.
   - **Expect:** Between about 1 and 30 megabytes. Record it in the
     plan's Audit.
3. **Do:** Open the file in the viewer.
   - **Expect:** The same birthday cake on its plate, with two slices
     eaten, its topping, its candles without flames and its sprinkles,
     in their colours, standing upright.
4. **Do:** In the viewer, measure or read the model's size.
   - **Expect:** A cake about as wide as a real one, some 0.2 metres,
     not 20 or 200.
5. **Do:** Back in the app, press `q`, choose Manual and Low, then
   download again, and open the second file.
   - **Expect:** The picture on screen stays at Low throughout. The
     second file is as detailed as the first.
6. **Do:** Press `r` to draw with WebGL, download a third time, and
   open `http://localhost:2222/#fun-facts` and press `h`.
   - **Expect:** A file downloads from WebGL too. On the fun-facts page
     the button is greyed out.
7. **Do:** In the dev tools' device toolbar choose a phone, reload
   `http://localhost:2222/#4`, press the Menu button, then Download 3D
   model.
   - **Expect:** The button fits Help's narrow layout, and a file
     downloads.
8. **Do:** In `CLAUDE.md`, read the Three.js section's last rule.
   - **Expect:** "No model files" says it is about assets the app
     loads, and that the GLB a visitor downloads is not one.
   - **Why:** `CLAUDE.md` is git-ignored, so no diff shows the rule
     reworded.

**Looks wrong, but isn't**

- The file's sponge is smooth: a file cannot carry the field that
  carves the pores on screen.
- A glaze you can see through on screen is opaque in the file.
- Surfaces overlap a little where the faces meet, and the plate runs
  on under the cake.
- The cut's edges are stepped, with a hairline gap beside them: the
  file drops whole triangles where the screen cuts per pixel.

## Audit

- **2026-12-25T22:27:02Z** — **drafted**: the GLB download, the Lead
  Developer's bonus of 24 December 2026. The agent proposed every local
  Decision, the button's label and place, and the file's name, and
  inferred the criteria.
- **2026-12-25T23:30:36Z** — **ruled**: The Lead Developer ruled, in the
  batch's review: CLAUDE.md's "No model files" gains the clause that a
  downloaded model is not one, now the brief's Decision 22, reworded in
  a step of its own.
- **2026-12-25T23:30:36Z** — **reviewed**: in the batch's review,
  against the code. Fixed: this repo disables a button by aria-disabled,
  so the checks read that; the file drops whole triangles at the cut,
  which the screen now makes per pixel; Help pauses the turntable, so
  the picture is not expected to turn; the preconditions press Right
  first; a phone-sized step and the CLAUDE.md reading join Manual QA.
  Now 6 criteria and 8 Manual QA steps.
