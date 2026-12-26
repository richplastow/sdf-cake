---
title: The GLB download
description: Adds a button to Help that downloads the cake as it stands as a GLB file, meshed at the highest detail with its colours baked into the vertices.
type: plan
---

## Context

A plan of [batch 34](batch-34-webgpu-mesh-brief.md). It needs
[Plan 40](40-mesh-instances.md), since it exports the cake's faces and
the decorations' instances, [Plan 41](41-glaze-shell.md), whose glaze
shell it keeps out of the file, and [Plan 42](42-mesh-detail.md), whose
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
[Agent check 3](../../CLAUDE.md#agent-checks) sets out. `$UP` and
`$RIGHT`, key presses that reveal a cake and eat three steps of it, are
[Plan 36](36-wgsl-field-whole.md#context)'s, and `$ENGINE`, the engine
that drew, is [Plan 39](39-mesh-pixels.md#context)'s. Step 3 adds `$GLB`.
Each is shorthand, written out in the command that uses it.

## Decisions

1. **What is exported**: the cake as it stands at the moment of the
   click. There `main.js` takes the page's id and a copy of the cake's
   values, createCakeUniforms() filled by writeCakeUniforms() from the
   motion's values, and all that follows reads the copy, so a visitor who
   walks on changes nothing. Every face, with the topping opaque: the copy
   holds `toppingTranslucency` at 0, so the mesher traces the topping into
   the stack and draws no glaze shell. Every decoration, wick and
   scattered item, where it stands. Not the flames, which are light, nor
   the turntable's turn, which is the camera's.
2. **The cut.** The screen cuts the eaten slice per pixel
   ([Plan 38](38-mesher.md)'s Decision 10), which a file cannot, so the
   bake marks each vertex the screen would discard: a stack face's where
   cutDistanceOf() is below 0, a sheet's where stackFieldOf() is above
   `CUT_EDGE_EPSILON_METERS`, an instance's by either test of
   instanceCutMain(), the plate's never. The tracing reads the uncut copy
   and the marking the eaten angle. JavaScript drops each triangle with a
   marked vertex, so the file's cut edges are stepped by up to a cell.
3. **At the `max` detail**, whatever the lever says, into meshes of the
   export's own, so the picture does not change. The mesher's pipelines
   are made once a device and shared with the export, as are the
   instances' shapes; in the march view (`view=march`), which has neither,
   the export makes them at its first click. The bake's pipelines compile
   in turn at the first export, never at start, and are kept.
4. **Colours are baked by the GPU**, per vertex, as linear RGB in glTF's
   `COLOR_0`. A face vertex's material is one read of the field where it
   stands, stackFieldOf() with `HIDE_DECORATIONS`, or `MATERIAL_PLATE`;
   its albedo is cakeAlbedoOf()'s, with plateWearAt() for worn metal as
   shadeAt() has it, and its roughness cakeRoughnessOf()'s. That field is
   the smooth one, so the file has no pores. An instance is placed by the
   vertex shader's own `placementWgsl`, and its material is its fragment
   shader's, its colour never cakeAlbedoOf()'s: `decorationLooks` for a
   slot, `WICK_COLOR` for a wick, `scatterColor` or sprinkleColorOf() for
   a scattered item. The bake works out an item's cell itself, as
   cellOf(), outside `placementWgsl`, does from `frame`.
5. **Front faces.** glTF's front face winds counter-clockwise, and a
   viewer may hide the back. The page's pipelines cull nothing, and the
   side, rim, underside, one cut face and every instance wind the other
   way. So JavaScript turns a mesh whole, by swapping two indices of every
   one of its triangles or of none: a grid winds one way throughout. It
   turns where the sum over the mesh's kept triangles, of each one's area
   vector dotted with the sum of its vertex normals, is below 0. A triangle
   is never turned alone: in a crease, where one layer meets the next, its
   own normals may point against it, and turned it shows as a hole.
6. **Reading back**, a mesh at a time with `mapAsync()`, which gives the
   page frames between. A pure compactOf(indices, middle, vertices) takes a
   mesh's vertices, 12 floats each: position and cut mark, 0 or 1; normal
   and a spare; colour and roughness. It drops each triangle with a repeated
   index (a dropped cell) or a marked vertex, turns the rest together where
   they must be (Decision 5), keeps the used vertices in order, clamps
   colours to 0 to 1, takes the roughness of the first kept vertex at or
   after `middle`, or else the last, and gives `null` where no triangle is
   left. Every buffer an export makes is destroyed at its end, failed or
   not.
7. **Meshes.** One entry a face, named for it, in `FACES` order, the
   shell's never; then for each decoration slot `<kind><slot>`, such as
   `candle1`, and for a candle its `wick<slot>`; then the whole scatter as
   one, named for its kind, such as `sprinkle`. A slot or item of scale 0,
   and a mesh with no triangle left, are left out. Each entry has one
   material: the plate's metalness is `plateMetalness` and all else's 0,
   and its roughness is that at the middle of its grid's rows and columns,
   for the scatter its first item's.
8. **The writer's input**, and the whole of what `glbOf()` knows:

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

   It returns an `ArrayBuffer`: one scene; a node, a mesh and a material
   for each entry, named for it; one buffer, a bufferView an accessor; and
   the `min` and `max` the specification requires of `POSITION`. It always
   writes both factors, whose default in glTF is 1. With no meshes it
   returns `null`, and nothing is downloaded.
9. **The button.** A text button, Download 3D model, in Help below
   Performance and in its style, with no shortcut. It is disabled where
   WebGPU is unavailable, on a page with no cake, and while an export
   runs, as this repo's buttons are: by `aria-disabled`, set with
   setButtonDisabled(), never by the `disabled` attribute. It starts
   disabled in `index.html`, and `main.js` sets it again on each page
   change, when WebGPU is given up, and as an export starts and ends.
10. **Either engine.** In WebGL the export first loads the WebGPU renderer
    through `webgpuStart`, leaving `engineWanted`, and so the picture, as
    it was. Auto judges no frame while an export runs, and settles after.
    The export never touches the screen's mesher or the canvas's `data-`
    attributes.
11. **The file** is named `sdf-cake-<page id>.glb`, such as
    `sdf-cake-4.glb`, and offered by a temporary link with a `download`
    attribute. Its object URL is revoked when the next export replaces it,
    not at once: the browser
    [starts the download](https://html.spec.whatwg.org/multipage/links.html)
    after click() returns, and only a request already started
    [outlives revocation](https://w3c.github.io/FileAPI/). Leaving the
    page frees the last. Nothing points at the file, so it needs no
    assigned id.
12. **A failed export**, such as on a lost device, downloads nothing,
    writes its reason once with `console.error`, and gives the button back
    unless WebGPU is gone.
13. **`CLAUDE.md`'s "No model files"** gains a clause, by the brief's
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

- Adds `app/src/webgpu/export/glb.js`, pure: `glbOf()` (Decision 8).
- Adds `app/src/webgpu/export/compact.js`, pure: `compactOf()`
  (Decisions 5 and 6).

It should write a file whose header, chunks, accessors and materials are
as the specification sets out, holding what it was given (Agent QA 1
and 3).

It should drop every dropped or cut triangle and every unused vertex, and
turn the rest of a mesh all together or not at all, so that its faces point
the way its normals do (Agent QA 2 and 3).

Agent QA 1 and step 3's read a GLB with this, saved as
`$SCRATCH/43-read-glb.mjs`:

```js
export const readGlb = (buffer) => {
  const faults = [];
  const check = (isTrue, fault) => {
    if (!isTrue && !faults.includes(fault)) faults.push(fault);
  };
  const view = new DataView(buffer);
  const word = (offset) => view.getUint32(offset, true);
  const jsonLength = word(12);
  const start = 28 + jsonLength;
  check(word(0) === 0x46546c67 && word(4) === 2, "header");
  check(word(8) === buffer.byteLength, "file length");
  check(jsonLength % 4 === 0 && word(16) === 0x4e4f534a, "JSON chunk");
  const text = new TextDecoder().decode(
    new Uint8Array(buffer, 20, jsonLength),
  );
  check(/\}\x20*$/.test(text), "JSON padding");
  const json = JSON.parse(text);
  const binLength = word(start - 8);
  check(word(start - 4) === 0x004e4942, "BIN type");
  check(binLength % 4 === 0 && start + binLength === buffer.byteLength,
    "BIN length");
  const { byteLength } = json.buffers[0];
  check(json.buffers.length === 1, "one buffer");
  check(byteLength <= binLength && binLength < byteLength + 4, "buffer");
  check(json.asset.version === "2.0", "version");
  const read = (index, componentType, type, width) => {
    const a = json.accessors[index];
    const v = json.bufferViews[a.bufferView];
    const offset = v.byteOffset + (a.byteOffset ?? 0);
    const size = a.count * width * 4;
    check(a.componentType === componentType && a.type === type, "type");
    check(offset % 4 === 0 && size === v.byteLength, "view");
    check(v.buffer === 0, "view's buffer");
    check(offset + size <= byteLength, "bounds");
    const Type = componentType === 5126 ? Float32Array : Uint32Array;
    return new Type(buffer.slice(start + offset, start + offset + size));
  };
  const meshes = json.scenes[json.scene].nodes.map((nodeIndex) => {
    const node = json.nodes[nodeIndex];
    check(json.meshes[node.mesh].name === node.name, "mesh name");
    const primitive = json.meshes[node.mesh].primitives[0];
    const { attributes } = primitive;
    check((primitive.mode ?? 4) === 4, "triangles, by mode");
    const positions = read(attributes.POSITION, 5126, "VEC3", 3);
    const normals = read(attributes.NORMAL, 5126, "VEC3", 3);
    const colors = read(attributes.COLOR_0, 5126, "VEC3", 3);
    const indices = read(primitive.indices, 5125, "SCALAR", 1);
    const count = positions.length / 3;
    check(normals.length === 3 * count && colors.length === 3 * count,
      "counts");
    const { max, min } = json.accessors[attributes.POSITION];
    for (let k = 0; k < 3; k++) {
      let least = Infinity;
      let most = -Infinity;
      for (let i = k; i < positions.length; i += 3) {
        least = Math.min(least, positions[i]);
        most = Math.max(most, positions[i]);
      }
      check(min?.[k] === least && max?.[k] === most, "min and max");
    }
    for (let i = 0; i < count; i++) {
      const length = Math.hypot(...normals.subarray(3 * i, 3 * i + 3));
      check(Math.abs(length - 1) < 0.001, "unit normals");
    }
    check(colors.every((c) => c >= 0 && c <= 1), "colours");
    const isUsed = new Uint8Array(count);
    check(indices.length > 0 && indices.length % 3 === 0, "triangles");
    const edges = new Set();
    let [along, against] = [0, 0];
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = indices.subarray(t, t + 3);
      check(a < count && b < count && c < count, "index range");
      check(a !== b && b !== c && c !== a, "repeated index");
      isUsed[a] = isUsed[b] = isUsed[c] = 1;
      for (const edge of [a * count + b, b * count + c, c * count + a]) {
        check(!edges.has(edge), "wound both ways");
        edges.add(edge);
      }
      let facing = 0;
      for (let k = 0; k < 3; k++) {
        const [i, j] = [(k + 1) % 3, (k + 2) % 3];
        const u = (v) => positions[3 * v + i] - positions[3 * a + i];
        const w = (v) => positions[3 * v + j] - positions[3 * a + j];
        facing += (u(b) * w(c) - w(b) * u(c)) *
          (normals[3 * a + k] + normals[3 * b + k] + normals[3 * c + k]);
      }
      if (facing > 0) along += facing;
      else against -= facing;
    }
    check(against < 0.02 * along, "winding");
    check(isUsed.every((u) => u === 1), "unused vertex");
    const material = json.materials[primitive.material];
    check(material.name === node.name, "material name");
    const { metallicFactor, roughnessFactor } = material.pbrMetallicRoughness;
    check(metallicFactor >= 0 && metallicFactor <= 1, "metallicFactor");
    check(roughnessFactor >= 0 && roughnessFactor <= 1, "roughnessFactor");
    return {
      colors: [...colors], indices: [...indices], max,
      metallicFactor, min, name: node.name, normals: [...normals],
      positions: [...positions], roughnessFactor,
    };
  });
  return { faults, generator: json.asset.generator, meshes };
};
```

**Agent QA**

1. **Do:** `node --input-type=module -e 'const { glbOf } = await import("./app/src/webgpu/export/glb.js"); const { readGlb } = await import(process.argv[1]); const f = (...v) => new Float32Array(v); const a = { name: "a", positions: f(0, 0, 3, 1, 0, 3, 0, 2, 3), normals: f(9, 0, 0, 1, 0, 0, 1, 0, 0, 1).subarray(1), colors: f(0.5, 0.25, 0.125, 0.5, 0.25, 0.125, 0.5, 0.25, 0.125), indices: new Uint32Array([0, 1, 2]), metalness: 1, roughness: 0.25 }; const b = { name: "b", positions: f(0, 0, -1, 0, 3, -1, -4, 0, -1, -4, 3, -1), normals: f(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1), colors: f(1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 0), indices: new Uint32Array([0, 1, 2, 2, 1, 3]), metalness: 0, roughness: 0.75 }; const input = JSON.stringify([a, b].map((m) => [m.name, m.metalness, m.roughness, [...m.positions], [...m.normals], [...m.colors], [...m.indices]])); console.log(["g", "gg", "ggg", "gggg"].map((generator) => { const { faults, generator: by, meshes } = readGlb(glbOf({ generator, meshes: [a, b] })); return faults.join() + ":" + (by === generator && input === JSON.stringify(meshes.map((m) => [m.name, m.metallicFactor, m.roughnessFactor, m.positions, m.normals, m.colors, m.indices]))); }).join(" "), glbOf({ generator: "g", meshes: [] }));' "$SCRATCH/43-read-glb.mjs"`
   - **Expect:** `:true :true :true :true null`
2. **Do:** `node --input-type=module -e 'const { compactOf } = await import("./app/src/webgpu/export/compact.js"); const spin = (a, r) => a.map((_, i) => a[(i + r) % 3]); const v = (x, y, up, cut, red, roughness) => (r) => [...spin([x, y, 0], r), cut, ...spin([0, 0, up], r), 0, red, 0.5, 0.25, roughness]; const made = [v(9, 9, 1, 0, 0, 0.1), v(0, 0, -2, 0, 2, 0.2), v(1, 0, -3, 0, -1, 0.3), v(0, 1, 3, 0, 0, 0.4), v(1, 1, -1, 0, 0, 0.5), v(0, 99, -9, 1, 0, 0.6), v(0, 9, -1, 0, 0, 0.7), v(9, 9, 1, 0, 0, 0.8)]; const vertices = (r) => new Float32Array(made.flatMap((of) => of(r))); const cells = [0, 0, 6, 0, 6, 6, 0, 6, 0, 1, 2, 3, 4, 6, 3, 3, 2, 4, 3, 4, 5, 4, 5, 3, 5, 3, 4]; const back = cells.map((_, i) => cells[i - (i % 3) + [0, 2, 1][i % 3]]); const run = (list, middle, r) => compactOf(new Uint32Array(list), middle, vertices(r)); for (const list of [cells, back]) console.log([0, 1, 2].map((r) => run(list, 0, r).indices.join()).join(" ")); const out = run(cells, 0, 0); console.log(out.positions.join(), out.normals.join(), out.colors.join()); console.log([0, 3, 5, 7].map((middle) => run(cells, middle, 0).roughness.toFixed(1)).join(), run([3, 4, 5], 0, 0));'`
   - **Expect:** `0,1,2,3,4,2,2,1,3` six times, three to a line; then
     `0,0,0,1,0,0,0,1,0,1,1,0,0,9,0 0,0,-2,0,0,-3,0,0,3,0,0,-1,0,0,-1 1,0.5,0.25,0,0.5,0.25,0,0.5,0.25,0,0.5,0.25,0,0.5,0.25`;
     then `0.2,0.4,0.7,0.7 null`.
   - **Why:** the grid reads the same turned to each axis and wound either
     way; the first and last triangles, a crease's, point against their
     normals, and keep the way of the larger one between them.
3. **Do:** `node --check app/src/webgpu/export/glb.js && node --check app/src/webgpu/export/compact.js`
   - **Expect:** prints nothing.

### Step 3: The bake and the button

- Adds `app/src/webgpu/export/bake.js`: the export's own meshing, the
  bake passes and the read-back (Decisions 1 to 7).
- Changes `app/src/webgpu/mesh/mesher.js`, which gains an exported maker
  of its pipelines, taken by createMesher(), and a dispose() of the
  mesher's own buffers, and whose index buffers gain `COPY_SRC`;
  `mesh/instances.js`, which exports its shapes' layout and
  gridIndicesOf(); `mesh/shader.js` or `mesh/faces.js`, so that
  `CUT_EDGE_EPSILON_METERS` is one exported constant.
- Changes `app/src/webgpu/renderer.js`, which gains an `exportGlb()`;
  `app/src/main.js`, `app/src/ui/help-dialog.js`, `app/index.html` and
  `app/styles/main.css`, which gains a greyed `.text-button`, as
  `.cake-arrow` has, and the button's place (Decisions 9 to 12).
- Changes `README.md`, which gains a short section naming the download,
  and runs `npm run build`.

It should show the button in Help, disabled without WebGPU and on a
page with no cake (Agent QA 1 and 2).

It should download a file named for the page, in either engine, without
changing or freezing the picture (Agent QA 3 and 4, Manual QA 1 and 6).

It should export the cake as it stands: the same layers, cut, topping and
decorations, in their colours, at real size, front faces out (Agent QA 3
and 5, Manual QA 3 and 4).

It should export at the highest detail whatever the Detail lever says
(Agent QA 4, Manual QA 5).

It should leave the button usable after a failed export, with nothing
downloaded (Agent QA 6).

It should print no error or warning during an export (Agent QA 3 to 5,
Manual QA 1).

Agent QA 3 to 5 click the button and read the file it links, with this,
saved as `$SCRATCH/43-glb-check.js`:

```js
new Promise((done) => {
  const button = document.querySelector('.help-dialog .download-button');
  const data = () => document.querySelector('canvas.scene-webgpu').dataset;
  const shown = () => data().detail + ' ' + data().remeshCount;
  const engine = () =>
    document.documentElement.dataset.engine + ' ' + data().view;
  const click = HTMLAnchorElement.prototype.click;
  let before;
  HTMLAnchorElement.prototype.click = async function () {
    HTMLAnchorElement.prototype.click = click;
    const bytes = await (await fetch(this.href)).arrayBuffer();
    const { faults, meshes } = readGlb(bytes);
    const sha = await crypto.subtle.digest('SHA-256', bytes);
    const hash = [...new Uint8Array(sha)].slice(0, 4)
      .map((b) => b.toString(16).padStart(2, '0')).join('');
    const span = (k) => (Math.max(...meshes.map((m) => m.max[k])) -
      Math.min(...meshes.map((m) => m.min[k]))).toFixed(2);
    const names = meshes
      .map((m) => m.name + ':' + m.roughnessFactor.toFixed(2)).join(' ');
    setTimeout(() => done([
      this.download, 'faults [' + faults.join() + ']', names,
      'metres', span(0), span(1), span(2),
      'megabytes', (bytes.byteLength / 1e6).toFixed(1), 'hash', hash,
      'shown', before, '/', shown(),
      'disabled', button.getAttribute('aria-disabled'), engine(),
    ].join(' ')), 1000);
  };
  setTimeout(() => { before = shown(); button.click(); }, 3000);
  setTimeout(() => done('no link in 60 s ' + engine()), 60000);
})
```

`$GLB` is
`$(sed 's/^export //' $SCRATCH/43-read-glb.mjs); $(cat $SCRATCH/43-glb-check.js)`,
both scripts in the one `--eval`.

**Agent QA**

1. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/#4" --disable-webgpu yes --eval "document.querySelector('.help-dialog .download-button').getAttribute('aria-disabled') + ' ' + $ENGINE"`
   - **Expect:** `eval: "true webgl undefined"` and
     `console: 0 errors, 0 warnings`.
2. **Do:** the same without `--disable-webgpu yes`, then with the URL
   `http://localhost:2222/#fun-facts`.
   - **Expect:** `eval: "false webgpu mesh"`, then
     `eval: "true webgpu mesh"`.
3. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --reduced-motion yes --url "http://localhost:2222/?detail=low#4" --eval "$UP; $RIGHT; $GLB" --out $SCRATCH/43-after.png`
   - **Expect:** `console: 0 errors, 0 warnings`, the cake drawn in the
     screenshot, and an `eval:` naming `sdf-cake-4.glb`, then `faults []`;
     the meshes `top`, `side`, `plateTop`, `rim`, `under`, `cutA`, `cutB`,
     `candle1`, `wick1` to `candle4`, `wick4` and `sprinkle`, in that
     order, each wick's roughness 0.90 (the cut takes slot 0 whole);
     `metres` first and third from 0.15 to 0.35 and second from 0.05 to
     0.25; `megabytes` from 5 to 12; `shown low N / low N`, both `N` the
     same; `disabled false webgpu mesh`.
4. **Do:** the same with `?detail=max#4`, then with `?renderer=webgl#4`,
   without `--out`.
   - **Expect:** `console: 0 errors, 0 warnings` and, both times, AQA 3's
     `hash` and names; the first ends `shown max N / max N disabled false
     webgpu mesh`, the second `shown undefined undefined / undefined 0
     disabled false webgl mesh`.
5. **Do:** the same as AQA 3 with `#2` for `#4` and `$UP` alone, not
   `$RIGHT`.
   - **Expect:** `console: 0 errors, 0 warnings`, `faults []`, and the
     meshes `top`, `side`, `plateTop`, `rim` and `under` alone, `top:0.15`,
     the coulis's roughness: the glazed topping is in the file, and no
     shell.
6. **Do:** `node .claude/tools/browser-check.mjs --scratch $SCRATCH --url "http://localhost:2222/#4" --eval "GPUBuffer.prototype.mapAsync = () => Promise.reject(new Error('pretended')); new Promise((done) => { const button = document.querySelector('.help-dialog .download-button'); let links = 0; HTMLAnchorElement.prototype.click = () => links++; button.click(); setTimeout(() => done('links ' + links + ' disabled ' + button.getAttribute('aria-disabled') + ' ' + $ENGINE), 20000); })"`
   - **Expect:** `eval: "links 0 disabled false webgpu mesh"` and
     `console: 1 errors, 0 warnings`.

### Step 4: The rule

- Changes `CLAUDE.md` (Decision 13): in the Three.js section, "No model
  files: the cake is a field, never a mesh" gains the clause, and names
  the download. `CLAUDE.md` is git-ignored, so no commit holds the
  edit: the `implemented` Audit entry quotes the rule as reworded, and
  Manual QA 8 has the Lead Developer read it.

_(no observable behaviour)_

**Agent QA**

1. **Do:** `grep -A3 "No model files" CLAUDE.md`
   - **Expect:** the rule, now saying that the GLB a visitor downloads is
     not a model file the rule forbids.

## Done when

Every Agent QA block passes, CLAUDE.md's Agent checks 1 to 7 pass, and
Help's button downloads a GLB file of the cake on the page.

## Manual QA

**Preconditions.** From the repo root run `npx serve app -p 2222`. Open
`http://localhost:2222/#4` in the Ecosia Browser, open its dev tools
console, hard-reload, press the Right arrow twice, and press the Up
arrow until the reveal slider is at its top: a guess page holds its
last reveal back until a first slice is eaten. Wait until the cake has
settled, as Help stops it mid-drop. Have a glTF viewer ready: Blender,
with File, Import, glTF 2.0, or the three.js editor at
`https://threejs.org/editor/`, with File, Import, which reads the file
in the browser.

1. **Do:** Press `h`, then Download 3D model, at Help's foot, scrolling
   to it if need be, watching the console and the cake.
   - **Expect:** A file, `sdf-cake-4.glb`, downloads within a few
     seconds. The picture behind Help does not freeze or change. No
     error and no warning.
2. **Do:** Look at the file's size in Finder.
   - **Expect:** About 8 megabytes, between 5 and 12. Record it in the
     plan's Audit.
3. **Do:** Open the file in the viewer.
   - **Expect:** The same birthday cake on its plate, with two slices
     eaten, its topping, four candles without flames and its sprinkles,
     in their colours, standing upright, with no missing side or face.
4. **Do:** In the viewer, measure or read the model's size.
   - **Expect:** A cake about as wide as a real one, some 0.2 metres,
     not 20 or 200.
5. **Do:** Back in the app, with Help open, press `q`, choose Manual and
   Low, close that popup, press `h`, and download again.
   - **Expect:** The picture on screen stays at Low. The second file is
     about the size of the first, and looks as detailed.
6. **Do:** With Help open press `r` to draw with WebGL, and download a
   third time. Then press `x`, open `http://localhost:2222/#fun-facts`
   and press `h`.
   - **Expect:** A file downloads from WebGL too. On the fun-facts page
     the button is greyed out.
7. **Do:** In the dev tools' device toolbar choose a phone, reload
   `http://localhost:2222/#4`, press the Menu button, then Download 3D
   model.
   - **Expect:** The button fits Help's narrow layout, and a file
     downloads, of as much of the cake as the page shows.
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
- The cut's edges are stepped, with a gap beside them that the plate shows
  through: about 0.2 millimetres wide near the axis and 1 to 1.5 at the
  rim. The file drops whole triangles where the screen cuts per pixel.
- Where two colours meet, as at a layer's edge on a cut face, the line is
  soft and finely toothed: the file holds a colour a vertex, about a
  millimetre apart.
- A decoration the slice cuts is hollow, and a viewer that hides back
  faces sees through its inside.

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
- **2026-12-26T07:03:06Z** — **ruled**: by Stage 1, the night's review,
  on points its brief raised. The export reads a copy of the cake with the
  topping's translucency at 0, as since Plan 41 a glazed cake's faces hold
  no topping (Decision 1). Each triangle is turned to face its normals, as
  much of the mesh winds backwards for glTF (5). A pure compactOf() does
  the dropping, turning and compacting (6). One mesh a face, a
  decoration's part and the scatter (7). The march view makes its own
  mesher at the first export (3). The object URL lasts until the next
  export, as revoking at once may beat the download (11). A failed export
  logs one error and gives the button back (12).
- **2026-12-26T07:03:06Z** — **reviewed**: by Stage 1, against the code
  Plans 34 to 42 left, the glTF 2.0, File and HTML specifications, and
  three headless runs, with no new compiler report: a probe of the real
  mesher for winding, and two tries of the link and the reader. Fixed:
  Plan 44 follows this one; the QA now reads the file itself, with a
  reader and throwaway writers that its Node lines pass; `main.css`, the
  mesher's and instances' exports and the build join step 3. Not checked:
  the size of a cut file, which is worked out, not measured, and no phone,
  other browser or glTF viewer. Now 8 criteria and 8 Manual QA steps.
- **2026-12-26T07:24:06Z** — **implemented**: Steps 1 to 4. Step 1's
  names all matched. New: app/src/webgpu/export/glb.js, compact.js and
  bake.js. Changed: mesh/mesher.js, mesh/instances.js, mesh/faces.js,
  mesh/shader.js, renderer.js, main.js, ui/help-dialog.js, index.html,
  main.css, README.md, CLAUDE.md and, by the build, docs/. All Agent QA
  passed as written: step 2's writers, step 3's six blocks (#4 gives one
  hash at every detail and on the WebGL view, 7.4 MB; #2 gives 7.6 MB)
  and step 4's grep. CLAUDE.md's rule now reads: "No model files: the
  cake is a field, never a mesh. That rule is about assets the app
  loads: the GLB file a visitor downloads with Help's Download 3D model
  button is not a model file it forbids". Manual QA: step 1 says the
  button is at Help's foot; step 3 gains a known fault. In the creases
  between layers, Decision 5's per-triangle rule turns a few triangles
  inwards (counted: 176 of 63,762 on #2's side, 73 of 34,574 on #4's),
  seen on #2 as a comb-toothed streak that goes when culling is off. The
  file was left as Decision 5 describes it; the choice is the Lead
  Developer's.
- **2026-12-26T07:24:06Z** — **verified**: agent checks pass: every
  module under app/src/ and rollup.config.js parses; only the favicon's
  data: URL and a specification URL in glb.js pass 80 columns; files
  served on 2222 and 2223; vendored checksums match; two builds give one
  result. No GLSL changed, so ANGLE was not run. Headless Chrome runs,
  one at a time, with no new compiler report: step 3's blocks, the march
  view, the built site, a 500 px window with Help open (not a phone),
  one real download whose hash matched, drawings of the downloaded #4
  and #2 files beside the page, and the pause at #4 (longest frame gap
  23 ms, click to link under 140 ms). No person's browser has checked
  it: not frame rate, touch, a phone, Ecosia, Safari, Firefox, the save
  dialog or a real glTF viewer.
- **2026-12-26T07:43:14Z** — **ruled**: By the orchestrator, applied by
  Stage 3: a mesh is turned whole, not a triangle at a time (Decisions 5 and
  6), since a grid winds one way throughout, and the rule before it turned
  crease triangles inwards, seen on #2 as a comb of holes. The triangles the
  file holds are the same. Counted over 15 views of 1200 by 900, the pixels
  whose nearest triangle is a back face: #2 whole, 2,750 before and 3 after;
  #4 eaten, 10,433 before and 10,023 after, and those left lie along the gap
  at the cut, not only in hollow decorations. Turning alone a triangle that
  opposes all three of its normals was tried on top: 3 and 10,059, so it was
  not kept. Manual QA 3 loses its Known line.
- **2026-12-26T07:43:14Z** — **quality-checked**: by Stage 3, round 1.
  Fixed: the ruling above, in compact.js; in renderer.js, exportGlb moved to
  its A-Z place; in the plan, "a hairline gap" at the cut was untrue, as it
  measures about 0.2 millimetres near the axis and 1 to 1.5 at the rim
  (greatest 1.58), and the soft, toothed line between two colours is now
  listed. Checks hardened: Agent QA 1 now proves the generator, one buffer,
  the material's name, the drawing mode and a least above 0; Agent QA 2
  proves whole-mesh turning, all three axes, both windings, every repeated
  index and mark, and the lower colour clamp; the reader fails a mesh wound
  both ways or against its normals. 31 mutants of compact.js, the old rule
  included, and 33 of glb.js: all caught but one equivalent, bounds written
  for normals too, which glTF allows. Deferred: in the march view a shape
  tracer that will not compile leaves two buffers of the instances a click,
  freed with the page, as only that debug view can meet it. Verified fine:
  the hashes, #4 9a04ccfa (7.4 MB) in both views, both engines, at Low and
  Max, and in docs/, and #2 eff2bdad (7.6 MB); two exports of one cake
  alike, the first link dead once the second is offered; a second cake in
  the session, and a page changed straight after the click, each equal to
  that cake's own fresh file; 83 buffers made and 83 destroyed in an export,
  47 and 47 with the sixth read-back failing, 29 and 29 with the tracing
  failing, in both views, each failure logged once and the next export good;
  Auto's levels held through 6 seconds of slowed frames while exporting and
  fell after, in both engines; Enter and a pointer each start one export,
  and neither does on #fun-facts (Space stays the turntable's); files of #1,
  #5, artemis-offering, pepionkh-honey-cake and custard-pie drawn beside the
  page, shapes and colours matching, a cut cherry hollow in both; the
  per-frame path unchanged. Agent checks 1 to 7 pass, with no new compiler
  report; no GLSL changed. Not checked by anyone: a real lost device, a real
  glTF viewer, a phone, touch, the save dialog, Ecosia, Safari and Firefox.
- **2026-12-26T07:46:24Z** — **verified**: by the orchestrator, after
  Stage 3. The build run again gives the same three files, and the parsing,
  80-column, checksum and folder checks pass. One headless walk, by keys, of
  Manual QA 1, 5 and 6 on the built site: #4 with two slices eaten gives
  sdf-cake-4.glb, 8.0 MB, hash 852c5a05, the same at Max, at Low and from
  WebGL, with the picture's own detail and mesh unchanged by each export; on
  #fun-facts the button is aria-disabled; no console error or warning. 11
  mutants of compact.js of its own, all caught by step 2's Agent QA 2. The
  pictures kept in the night's scratch folder: 43-after.png (step 3's Agent
  QA 3); the drawings behind Stage 3's counts and comparisons, 43-file-1,
  43-file-2, 43-file-4, 43-file-4-back, 43-file-4-marked and
  43-file-pepionkh, beside the pages 43-page-1 and 43-page-pepionkh; and
  Help at 500 px and at desktop size, 43-help-500 and 43-help-desktop.
