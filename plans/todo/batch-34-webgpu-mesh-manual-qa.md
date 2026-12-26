---
title: Manual QA of the WebGPU mesh renderer
description: Proves that the WebGPU mesh renderer of batch 34 draws a good-looking cake, fast, on the desktop and the phone, and puts each visible decision of the night to the Lead Developer.
type: manual-qa
---

## How to walk this

About 40 minutes, plus one wait for GitHub Pages. It needs the Ecosia
Browser, Safari, Firefox, a glTF viewer (the three.js editor at
`https://threejs.org/editor/`, with File, Import, reads a file in the
browser; Blender does too), and the phone.

The walk is of the built site, as it will be published. Since
[Plan 42](42-mesh-detail.md) a bare URL draws with WebGPU, and
`?renderer=webgl` asks for WebGL. On a guess page, `#1` to `#4`, the last
reveal is held back until a first slice is eaten, so "show the whole
cake" below means: press Right once, Up until the reveal slider is at its
top, then Left once.

After each load, the first press of `r` takes a second or two, while the
other engine is made ready; later presses swap at once
([Plan 44](44-lazy-webgl-start.md)).

Preconditions, once:

- [ ] From the repo root, on the `batch-34` branch, run
      `npx serve docs -p 2223`.
- [ ] Open `http://localhost:2223/#4` in the Ecosia Browser, with the dev
      tools console open and its Info level shown.
- [ ] Turn off any extension that rewrites pages, such as Dark Reader,
      for `localhost` and for `richplastow.com`.

Tick each box as you go. For a step you skip, leave the box and add
`Not checked: <reason>` beneath it. A step marked **Decide** shows a
decision the night took: its undo is in the step.

## The commits

`git show <hash>` reads a diff. Read what you choose.

- [Plan 34, the WebGPU scaffold](34-webgpu-scaffold.md), `e82481f`,
  `feat: implements 34-webgpu-scaffold`. Adds ADR 006, a second canvas,
  a raw WebGPU device and the engine switch: Help's Rendering engine,
  `r` and `?renderer=`. A third built chunk, `docs/webgpu.js`. Resizing
  now waits for the next frame, in both engines.
- [Plan 35, the stack's field in WGSL](35-wgsl-field-stack.md),
  `cd446f5`, `feat: implements 35-wgsl-field-stack`. Ports the
  primitives, the crumb, the layers and the topping to WGSL, and marches
  them in the WebGPU engine.
- [Plan 36, the whole field in WGSL](36-wgsl-field-whole.md), `cc3ff4a`,
  `feat: implements 36-wgsl-field-whole`. Ports the plate, the eaten
  slices and the decorations, so the march view draws every cake.
- [Plan 37, the shading in WGSL](37-wgsl-shading.md), `6f7e37d`,
  `feat: implements 37-wgsl-shading`. Ports Three.js's BRDF, lights,
  tone mapping and colour space from the pinned release's chunks, each
  cited. The march view now agrees with WebGL, measured.
- [Plan 38, the mesher](38-mesher.md), `86c32a2`,
  `feat: implements 38-mesher`. A compute shader traces the field into
  triangles, face by face, and the mesh view draws them. Remeshes only
  when the cake's shape changes.
- [Plan 39, the mesh's pixels](39-mesh-pixels.md), `8e7757a`,
  `feat: implements 39-mesh-pixels`. Each pixel marches a short way into
  the field for pores and wear, and a shadow map gives the shadow. The
  mesh is drawn depth first, then colour.
- [Plan 40, the decorations as instances](40-mesh-instances.md),
  `52ff5be`, `feat: implements 40-mesh-instances`. Candles, cherries and
  the scatter are drawn as instances, each marched in its own box, with
  flames and small shadows.
- [Plan 41, the glaze shell](41-glaze-shell.md), `e8d5941`,
  `feat: implements 41-glaze-shell`. A see-through topping is a shell of
  its own, blended over the cake beneath, with a stencil.
- [Plan 42, detail, Auto and the default](42-mesh-detail.md), `91c3ff2`,
  `feat: implements 42-mesh-detail`. One Detail lever for the mesh view,
  an Auto that steps Detail and Resolution, and WebGPU as the engine a
  supporting browser starts in.
- [Plan 43, the GLB download](43-glb-download.md), `2d0a134`,
  `feat: implements 43-glb-download`. Help's Download 3D model button
  bakes the cake at Max detail into a binary glTF file, written by code
  in `app/src/webgpu/export/`, with no loader or library.
- [Plan 44, the deferred WebGL start](44-lazy-webgl-start.md),
  `04b5c9c`, `feat: implements 44-lazy-webgl-start`. A page that starts
  in WebGPU waits on that engine alone, and the WebGL shader compiles at
  the first switch, once. It reorders the start of `app/src/main.js`,
  and adds a line to ADR 006.

## The walk

**Looks wrong, but isn't**, in the WebGPU engine:

- WebGL mirrors the cake in a glossy plate or topping; WebGPU does not.
- A jam layer, a jelly, a cherry or a dried orange slice that WebGL shows
  through is opaque, and so a little darker. What shows through the
  glaze is not shifted or magnified.
- The Shadows, Occlusion and Reflections settings are gone: the mesh
  view has one Detail lever in their place.
- The cut's edge across the top and down the side is stepped, as
  WebGL's is.
- Sprinkles, flakes and seeds cast no shadow once they lie on the cake,
  and look a little smaller than in WebGL.

### A. The Ecosia Browser on the desktop (about 26 minutes)

- [ ] **A1. The start.** **Do:** Hard-reload
      `http://localhost:2223/#4`, watching the console. Press `h`, read
      Rendering engine, and press `x`.
      **Expect:** The loading screen, then the cake. No error and no
      warning. WebGPU is chosen and is not greyed out: that is the proof
      that WebGPU drew, since a failed start falls back to WebGL with
      only an `info:` line. The console holds no line that
      starts `Fragment uniforms`: the WebGL shader has not compiled.
      ([Plan 42](42-mesh-detail.md), step 1;
      [Plan 44](44-lazy-webgl-start.md), step 1)
- [ ] **A2. The same cake in both engines.** **Do:** Still on `#4`, show
      the whole cake. Press `q`, then press `r` once a second, six times,
      ending in WebGPU.
      **Expect:** The popup lists Mode, Detail and Resolution in WebGPU,
      and Mode, Shadows, Occlusion, Reflections and Resolution in
      WebGL. The first press takes a second or two, with the WebGPU
      cake standing in and no blank frame, and prints one
      `Fragment uniforms` line. The later presses swap at once, and
      print none. The same Birthday Cake in both: the same colours
      and brightness, the shadow on the same side, four candles each
      with a wick and a flickering flame, the same sprinkles. The
      plate's rim is smooth in WebGPU and stepped in WebGL. It is a
      beautiful cake, good enough to eat, in both.
      ([Plan 37](37-wgsl-shading.md), step 2;
      [Plan 38](38-mesher.md), step 6;
      [Plan 40](40-mesh-instances.md), steps 2 and 3;
      [Plan 44](44-lazy-webgl-start.md), step 3)
- [ ] **A3. The sponge, at each Detail.** **Do:** Open
      `http://localhost:2223/#3`. Press Right four times (a fifth turns
      the page), then Up until the reveal slider is at its top. Scroll
      to zoom in on the cut face. Press `q`, choose Manual, and choose
      Max, High, Medium and Low in turn. Then choose Auto.
      **Expect:** At Max and High, pores that look carved: dark and warm
      inside, with lit edges, and none glowing. A beautiful sponge, not
      a flat picture of one. At Medium the pores are flatter, and at Low
      they are plain dark spots, in the same places and of about the same
      size and darkness, so the step between the two is hard to notice.
      The cake's and the plate's outlines stay sharp and round at every
      level.
      ([Plan 39](39-mesh-pixels.md), step 2;
      [Plan 42](42-mesh-detail.md), step 3)
- [ ] **A4. A turn, and the camera.** **Do:** Still on `#3`, double-click
      the picture, press Space if the cake is not turning, and watch one
      full turn. Then drag to look from directly above, from the side
      and from below the plate, zooming in on where the cake stands on
      the plate. Double-click again.
      **Expect:** The shadow and the highlights stay on the same side of
      the screen. The shadow's edge is soft, with no stripes on the
      cake's top, no bright gap under the cake, and no shadow shaped
      like the eaten slices. Nothing sparkles, crawls or flickers. No
      gap or slit shows where surfaces meet, and the plate has an
      underside. The double-click brings back the first view.
      ([Plan 34](34-webgpu-scaffold.md), step 4;
      [Plan 38](38-mesher.md), step 4;
      [Plan 39](39-mesh-pixels.md), steps 4 and 5)
- [ ] **A5. Eating, and the decorations.** **Do:** Open
      `http://localhost:2223/#4`. Press Right five times, slowly, to the
      end of the eaten slider (a sixth press turns the page). Press Up
      until the reveal slider is at its top, then Down once, wait, and
      Up once.
      **Expect:** A slice leaves at each press, smoothly. The cut faces
      are flat and whole and show the layers, with no slit along their
      edges and no flicker. The candles and sprinkles over each eaten
      slice go with it, and nothing hangs in the air. On Down the
      candles and sprinkles sink away; on Up they drop back in a shower,
      and the chocolate's drips draw up and run down again.
      ([Plan 36](36-wgsl-field-whole.md), steps 3 and 6;
      [Plan 38](38-mesher.md), step 3;
      [Plan 40](40-mesh-instances.md), steps 4 and 5)
- [ ] **A6. The glaze. Decide.** **Do:** Open `http://localhost:2223/#2`.
      Press Right three times, then Up until the reveal slider is at its
      top. Look at the glaze from above, from the side and into the
      eaten wedge. Press `r` a few times, ending in WebGPU.
      **Expect:** In WebGPU the cheesecake shows through a berry-red
      glaze: lighter where the coat is thin, darkest over the pile, with
      a shine on top, and solid on each cut face. It reads as the same
      glazed cheesecake as WebGL's, and looks good to eat. The drip's
      edge is a little ragged, and a dotted pale line, a pixel wide,
      runs down the cut where the glaze meets the cream.
      **Decide:** the glaze is tinted channel by channel, which departs
      from the letter of the brief's Decision 12; an even tint would
      make this glaze tan. Undo: take the mean of `transmittance`'s
      channels in `glazeFragmentMain`, in `app/src/webgpu/mesh/glaze.js`.
      ([Plan 41](41-glaze-shell.md), step 2)
- [ ] **A7. The hole in a walk. Decide.** **Do:** Still on `#2` in
      WebGPU, change the hash in the address bar to `#4` and press
      Return, watching the middle of the cake as it changes. To see it
      again, set the hash to `#2`, then to `#4`. Then open
      `http://localhost:2223/#1` and walk to `#4` with the next-page
      button, bottom right, watching each change.
      **Expect:** Wrong, and known: for part of a second as `#2` turns
      into `#4`, the plate shows through a ring beneath the new cake's
      overhang. The picture is whole before and after. WebGL draws no
      such hole. In each walk the glaze leaves and returns with no flash
      or pop, and a few square flecks may show on a cake's side. Note
      any other walk that opens a hole.
      **Decide:** whether the mesh view may be the default with this
      hole in it. Undo, as the brief's Decision 19 allows: set
      `DEFAULT_ENGINE` in `app/src/scene/engine.js` to `"webgl"`, then
      build. A cure needs a new kind of face in the mesher, and a plan.
      ([Plan 41](41-glaze-shell.md), step 3;
      [Plan 42](42-mesh-detail.md), "Wrong, and known")
- [ ] **A8. The first cake. Decide.** **Do:** Open
      `http://localhost:2223/#1`. Press Right once, then Up until the
      reveal slider is at its top. Look at the cherry the cut passes
      through, and at the inner wall of the plate's rim.
      **Expect:** Whole decorations, but for that cherry, which is
      hollow at the cut. A faint dotted line runs along the rim's inner
      wall, which is paler than WebGL's.
      **Decide:** whether each may stand. A cure for the cherry, not
      tried: let the cut's sheets read the field with its decorations.
      For the line: leave an unpitted plate out of the relief in
      surfaceOf().
      ([Plan 39](39-mesh-pixels.md), "Looks wrong, but isn't";
      [Plan 40](40-mesh-instances.md), step 7)
- [ ] **A9. The light scheme, and the canvas's edges.** **Do:** Still on
      `#1`, press `t` until the page is light, then `r` a few times,
      ending in WebGPU. Look at the edges of the window. Press `t` until
      the page is dark again.
      **Expect:** The engines agree in the light scheme too, and each
      fades between the schemes smoothly. The picture fades into the
      page, with no box, line or stepped band round the canvas, in
      either scheme. It is still a cake to be proud of in the light.
      ([Plan 37](37-wgsl-shading.md), steps 3 and 7)
- [ ] **A10. Frames a second.** **Do:** Open `http://localhost:2223/#3`,
      press Right four times, then Up until the reveal slider is at its
      top, press `q`, and read the frames a second. Do the same at
      `http://localhost:2223/?renderer=webgpu&view=march#3` and at
      `http://localhost:2223/?renderer=webgl#3`.
      **Expect:** Three numbers: the mesh view, the like-for-like march
      and WebGL. Write them beneath this step, with the window's size.
      They inform and do not gate: on a desktop all three may sit at the
      screen's refresh rate. No agent measured a frame rate all night.
      ([Plan 39](39-mesh-pixels.md), step 6)
- [ ] **A11. The 3D model. Decide.** **Do:** Open
      `http://localhost:2223/#4`. Press Right twice, then Up until the
      reveal slider is at its top, and wait for the cake to settle.
      Press `h`, then Download 3D model, at Help's foot, scrolling to it
      if need be. Read the file's size in Finder, open it in the glTF
      viewer, and afterwards delete it.
      **Expect:** `sdf-cake-4.glb` downloads within a few seconds, about
      8 megabytes. The picture behind Help does not freeze, and the
      console stays clean. In the viewer: the Birthday Cake on its
      plate, upright, two slices eaten, with its topping, four candles
      without flames and its sprinkles, in their colours, and some 0.2
      metres wide. Its sponge is smooth and its edges of colour are
      finely toothed: a file holds a colour a vertex.
      **Decide**, on two looks in the file. A gap of up to 1.6 mm runs
      along the cut's top and side edges, and shows what is behind it;
      the cure is to clip the triangles along the slice, a plan of its
      own. A candle or sprinkle the cut passes through is hollow, and
      its far wall is missing in a viewer that hides back faces; the
      cure is one line in `app/src/webgpu/export/glb.js`, `doubleSided`
      on every material.
      ([Plan 43](43-glb-download.md), steps 1 to 4)
- [ ] **A12. Resizing, in both engines.** **Do:** Open
      `http://localhost:2223/?renderer=webgl#3`. Press `r` twice,
      waiting for each swap. Then drag the window's edge in and out for
      five seconds, pressing `r` twice a second.
      **Expect:** Each picture stays in the same place and at the same
      scale as the other. Nothing blurs, flashes blank or stays
      stretched once the edge stops. The night changed WebGL's resizing
      too: a new size now waits for the next frame. Undo: call resize()
      in the observer, and remove `observedSize` and `isResizeDue`, in
      `app/src/main.js`.
      ([Plan 34](34-webgpu-scaffold.md), step 5)
- [ ] **A13. The wait at load.** **Do:** Hard-reload
      `http://localhost:2223/#1`, timing the loading screen. Then
      hard-reload `http://localhost:2223/?renderer=webgl#1`, timing it
      again.
      **Expect:** Both clear to a cake that turns and answers the arrow
      keys. The first may pass in a blink: a start in WebGPU no longer
      waits for the spinner to be seen turning. Write both waits beneath
      this step. They inform and do not gate: an agent measured 911 ms
      before the plan and about 800 after, with a warm shader cache.
      ([Plan 44](44-lazy-webgl-start.md), step 2)
- [ ] **A14. The rules, reworded.** **Do:** Read the night's edits to
      `CLAUDE.md`, which the morning's last message quotes, in What this
      repo is, SDF raymarching, not triangles, Three.js, Rollup build
      and Agent checks.
      **Expect:** The one-quad ruling, the ban on reimplementing a chunk
      and "One renderer and one animation loop" each say they bind the
      WebGL renderer. WGSL is named beside GLSL. `docs/webgpu.js` is
      named wherever the built files are. A browser with WebGPU starts
      in it. "No model files" says the GLB a visitor downloads is not
      one.
      **Why:** `CLAUDE.md` is git-ignored, so no diff shows its rules
      reworded.
      ([Plan 34](34-webgpu-scaffold.md), step 10;
      [Plan 42](42-mesh-detail.md), step 9;
      [Plan 43](43-glb-download.md), step 8)

### B. A phone-sized viewport (about 2 minutes)

- [ ] **B1.** **Do:** In the dev tools' device toolbar choose a phone.
      Reload `http://localhost:2223/#2`, then `http://localhost:2223/#4`.
      On `#4`, press the Menu button, choose WebGL and then WebGPU under
      Rendering engine, and press Download 3D model. Delete the file
      afterwards.
      **Expect:** On each page the loading screen, then the cake, fitted
      to the narrow view, with its glaze or its candles, pores and a
      shadow, and a clean console. Help fits the narrow layout, each
      choice swaps the picture, and the button downloads a file. No
      agent saw a view narrower than 500 pixels.
      ([Plan 34](34-webgpu-scaffold.md), step 8;
      [Plan 41](41-glaze-shell.md), step 6;
      [Plan 43](43-glb-download.md), step 7)

### C. Safari and Firefox (about 3 minutes)

- [ ] **C1.** **Do:** Open `http://localhost:2223/#3` in Safari, with its
      console open, and reload with Option-Command-R. Press `r` twice,
      then `h`. Do the same in Firefox.
      **Expect:** A cake in each, in whichever engine the browser
      supports, with no error in either console. `r` swaps the engine,
      or changes nothing with the WebGPU radio greyed out in Help. No
      agent ran any browser but headless Chrome.
      ([Plan 34](34-webgpu-scaffold.md), step 9;
      [Plan 42](42-mesh-detail.md), step 6;
      [Plan 44](44-lazy-webgl-start.md), step 4)

### D. The merge and the push (about 1 minute)

- [ ] **D1.** **Do:** When groups A to C have passed, and any fix is
      committed, merge and push. Both are the Lead Developer's, and the
      push publishes the site.

      ```sh
      git switch main && git merge --ff-only batch-34
      ```

      **Expect:** `main` at the batch's last commit. Then `git push`,
      and a wait for GitHub Pages, which is not counted.

### E. The published site (about 1 minute)

- [ ] **E1.** **Do:** Open `https://richplastow.com/sdf-cake/#1` in the
      Ecosia Browser with the console open, and hard-reload. Press `h`.
      **Expect:** The cake, with no error, no warning and no failed
      request. WebGPU is chosen in Help.

### F. The phone (about 9 minutes)

- [ ] **F1. The wait at load.** **Do:** On the phone, open
      `https://richplastow.com/sdf-cake/#1`, timing the loading screen.
      Then open `https://richplastow.com/sdf-cake/?renderer=webgl#1`,
      timing it again. On each, press the Menu button and read Rendering
      engine.
      **Expect:** Both clear to a cake, with no long freeze. On the
      first, WebGPU is chosen: if WebGL is, the phone's GPU has refused
      the shaders, which no agent could try. Write both waits beneath
      this step. The published
      site had no WebGPU before this batch, so its WebGL wait is the
      "before".
      ([Plan 42](42-mesh-detail.md), step 7;
      [Plan 44](44-lazy-webgl-start.md), step 6)
- [ ] **F2. The frame rate, and the look. Decide.** **Do:** On
      `https://richplastow.com/sdf-cake/#1`, press the Menu button, then
      Performance, and watch for a minute. Then do the same at
      `https://richplastow.com/sdf-cake/?renderer=webgl#1`.
      **Expect:** Write beneath this step the frames a second, and the
      Detail and Resolution that Auto settles at, for each engine. The
      mesh view is a beautiful cake with sharp outlines, and is faster
      than WebGL.
      **Decide:** this is the measurement the whole batch exists for. If
      the mesh view is slower or uglier than WebGL on the phone, the
      brief's Decision 19 gives the morning fix: `DEFAULT_ENGINE` in
      `app/src/scene/engine.js` back to `"webgl"`, or Low to one sample,
      then build.
      ([Plan 42](42-mesh-detail.md), step 7)
- [ ] **F3. Touch.** **Do:** On `https://richplastow.com/sdf-cake/#1`,
      turn the cake, pinch to zoom, and walk through pages `#2`, `#3`
      and `#4`. On `#4`, press the Menu button, change the Rendering
      engine by touch, and press Download 3D model.
      **Expect:** Sharp outlines at every level Auto chooses, and no
      sparkle. Auto may lower Detail during a walk and raise it after:
      note it if it distracts. Each engine draws, and a file downloads.
      ([Plan 42](42-mesh-detail.md), step 8;
      [Plan 43](43-glb-download.md), step 7)

## Proven by agents

Each Manual QA step left out of the walk because an agent ran it. All
were run in headless Chrome on the development machine, on the source
site or the built one.

- A clean console on every page and switch: every plan's step 1, by each
  plan's Agent QA, each run reading the engine that drew.
- `r` and Help's radios switch the engine
  ([Plan 34](34-webgpu-scaffold.md), steps 2 and 3): step 4, Agent QA 1,
  6 and 7.
- A browser without WebGPU draws WebGL and greys out the radio
  ([Plan 34](34-webgpu-scaffold.md), step 9, in part): step 4,
  Agent QA 4.
- The stack, the drips and the pancake's lean match WebGL
  ([Plan 35](35-wgsl-field-stack.md), steps 2 to 5): step 2, Agent QA 1
  to 4.
- The plate, the rim, the layers, the topping and the inclusions on a
  cut face match on five more cakes
  ([Plan 36](36-wgsl-field-whole.md), steps 2, 4 and 7): step 2,
  Agent QA 1, 2 and 6, by pairs of pictures. `#custard-pie` was not
  paired.
- The march view's colours, brightness and shadow agree with WebGL in
  both schemes, and a metal plate's shine, dents and scratches
  ([Plan 37](37-wgsl-shading.md), steps 2, 3, 5 and 6): step 2,
  Agent QA 1 to 4, measured on six pairs.
- The mesh and the march view share an outline
  ([Plan 38](38-mesher.md), step 2): step 4, Agent QA 1, 2, 11 and 12.
- The mesh count stays still while the cake turns and is eaten, and
  grows when a part leaves ([Plan 38](38-mesher.md), step 5): step 4,
  Agent QA 4, 5, 7 and 9.
- The gold plate's wear, with no stray colour at the cake's foot
  ([Plan 39](39-mesh-pixels.md), step 3): step 2, Agent QA 2.
- Whole decorations on `#1` and `#custard-pie`
  ([Plan 40](40-mesh-instances.md), step 7): step 3, Agent QA 4 and 5.
- Flames and cake stand still under reduced motion
  ([Plan 40](40-mesh-instances.md), step 6): two runs of `#4` with the
  browser asked for reduced motion, 0 pixels apart. By macOS's own
  setting: not checked.
- `#4`'s opaque topping is as it was before the glaze shell
  ([Plan 41](41-glaze-shell.md), step 5): step 2, Agent QA 2, 0 pixels
  differ.
- The glaze leaves and returns with the reveal slider
  ([Plan 41](41-glaze-shell.md), step 4): step 2, Agent QA 6, back to
  the same pixels.
- `?detail=low&resolution=half` opens in Manual, with Low and Half
  ([Plan 42](42-mesh-detail.md), step 5): the plan orchestrator's run.
- Auto steps Detail, then Resolution, down
  ([Plan 42](42-mesh-detail.md), step 4, in part): step 3, Agent QA 8,
  by a clock three times as fast.
- The file is the same at Low, at Max and from WebGL, and the button is
  disabled on `#fun-facts`
  ([Plan 43](43-glb-download.md), steps 5 and 6): the plan
  orchestrator's run, by the files' hashes and `aria-disabled`.
- A start in WebGPU prints no `Fragment uniforms` line, and the first
  `r` prints exactly one
  ([Plan 44](44-lazy-webgl-start.md), steps 1 and 3, in part): step 2,
  Agent QA 2, 3, 10 and 14.

## Not checked

Each step cut to fit the time, or that nobody could run. A longer pass,
or a new device, starts here.

- Auto under a real load: the dev tools' 6x CPU throttle, a minute on
  and two off ([Plan 42](42-mesh-detail.md), step 4). Rank 2; three
  minutes, and the throttle slows the CPU, not the GPU. F2 reads Auto on
  the phone, where it matters.
- Reduced motion by macOS's own setting
  ([Plan 40](40-mesh-instances.md), step 6). Rank 5; an agent proved it
  by the browser's own switch.
- The other presentation cakes in both engines, by eye:
  `#artemis-offering`, `#custard-pie`, `#pepionkh-honey-cake`, `#5`,
  `#bolo-formigueiro`, `#banh-bo`, `#pancake` and `#sachertorte`
  ([Plan 36](36-wgsl-field-whole.md), step 7;
  [Plan 37](37-wgsl-shading.md), step 6;
  [Plan 39](39-mesh-pixels.md), step 3). Rank 3; agents paired all but
  `#custard-pie`.
- The four looks at Low: lumpier lower edges to the toppings of `#2`,
  `#4` and `#custard-pie`, a pale speck on `#2`'s glaze, a softer groove
  inside the plate's lip, and an arc of cream in the walk from `#2` to
  `#4` ([Plan 42](42-mesh-detail.md), "Looks wrong, but isn't"). Rank 2;
  A3 shows Low on one cake only.
- `?detail=low` in a browser without WebGPU, which draws WebGL at full
  quality ([Plan 42](42-mesh-detail.md), a decision). Rank 2; it needs
  such a browser.
- The scatter past 84 mm from the axis: seeds at the rim go missing for
  up to 0.22 seconds in one walk, on from `#banh-bo`
  ([Plan 40](40-mesh-instances.md), a decision). Rank 2.
- A gold or copper plate's highlight, up to 4.3 of 255 brighter than
  WebGL's ([Plan 37](37-wgsl-shading.md), a decision). Rank 2; too
  small to see.
- The honey cake's metal dish in a glTF viewer, which may look nearly
  black with no surroundings to reflect
  ([Plan 43](43-glb-download.md)). Rank 4; inferred, not seen.
- A failed export, which logs one error while Help says nothing
  ([Plan 43](43-glb-download.md), a decision). Rank 4.
- The fall back to WebGL when the GPU device is really lost, in a draw
  or in an export ([Plan 34](34-webgpu-scaffold.md);
  [Plan 43](43-glb-download.md)). Nobody can force it; agents checked a
  pretended loss.
- A browser that never answers a request for a WebGPU adapter: nothing
  sets a time limit on the loading screen
  ([Plan 42](42-mesh-detail.md)). Read from the code, not seen.
- The save dialog, where a browser asks before each download
  ([Plan 43](43-glb-download.md)).
- A real failure of either engine, at the start or at a late switch
  ([Plan 44](44-lazy-webgl-start.md)). Nobody can force one; agents
  pretended each.
- Escape pressed on the loading screen, which hides the controls behind
  it ([Plan 44](44-lazy-webgl-start.md), "Looks wrong, but isn't").
  Rank 4.

## Walks

| Date | Walked on | Minutes | Result |
| ---- | --------- | ------- | ------ |

## Audit

- **2026-12-26T08:15:55Z** — **drafted**: 21 steps in the walk, 17 proven by
  agents, 14 not checked. Eleven plans landed, none parked.
- **2026-12-26T09:42:15Z** — **walked in part**: the Lead Developer skimmed
  the walk, then opened the published site on the Galaxy Z Flip4. WebGPU
  drew (F1). F2 failed: Auto did not lower a lever, and Manual needed Detail
  at Low and Resolution at Half for 30 frames a second. No box is ticked, as
  the other steps were not reported one by one.
- **2026-12-26T09:42:15Z** — **fixed, not yet seen on the phone**: Auto left
  the longest frame out of each window's mean, so frames in bursts, as two
  short and one long, read far faster than they were: in Node, a true 20
  frames a second held High and Full, or climbed to Max. It now takes each
  window's true mean, and the smaller of two in a row, so one late frame
  still sways nothing. In `auto-quality.js`, so for both engines. That the
  phone's frames come in bursts is inferred. The other possible cause is by
  design: Auto holds still from 24 to 29 frames a second.
- **2026-12-26T16:53:45Z** — **changed, not yet seen on the phone**: Low drew
  no pores, so the sponge's texture came and went on the phone as Auto moved
  between Medium and Low. Low now shades each pore from the one read of the
  field it already made, so it reads the field no more often. A3's Expect
  says what to see. The Lead Developer also ruled that 24 to 29 frames a
  second is fine, so Auto's thresholds stay.
