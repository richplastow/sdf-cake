---
title: Rollup production build
description: Bundles and minifies the app’s source modules with Rollup and Terser into docs/, keeps the shaders in a parallel chunk, and times the loading screen so the spinner is seen turning.
type: plan
---

## Context

- The last of five launch-polish plans; follows
  [27](./27-quicksand-font.md).
- It reverses CLAUDE.md’s founding rule (“no build step, no package
  manager… the files in the repo are the files the browser runs”), and adds
  [Rollup](https://rollupjs.org/) and
  [`@rollup/plugin-terser`](https://github.com/rollup/plugins/tree/master/packages/terser)
  as dev dependencies in `package.json`. The Lead Developer has approved
  both; [ADR 003](../../adr/003-rollup-build.md) records it, and Step 5
  rewrites CLAUDE.md to match.
- Baseline, measured 2026-11-29: 51 modules under `docs/src/`, 535,101
  bytes unminified, comments included; so a cold load makes 51 module
  requests in waterfalls of imports, besides the stylesheet, the font and
  the two Three.js files. GitHub Pages serves over HTTP/2 with
  `cache-control: max-age=600` (checked with `curl -I`, 2026-11-29).
- `three` and `three/addons/` are already minified, so Rollup marks them
  [`external`](https://rollupjs.org/configuration-options/#external), and
  the bundle keeps importing them through the import map.
- The same work also changes the loading screen, in development as in the
  build: the spinner must be seen turning before the GPU compiles the
  shader (mobile GPUs freeze briefly on a compile), and it keeps turning a
  moment after frames run. It also preloads the font, which overrules plan
  27’s Decision 6 (“No preload”).

## Decisions

1. **`app/` is the source site; `docs/` is pure build output.** Today’s
   `docs/` (`index.html`, `styles/`, `src/`, `vendor/`, `.nojekyll`) moves to
   `app/` with `git mv`. Development serves `app/`
   (`npx serve app -p 2222`) and runs the unbundled modules, so it needs no
   build. `npm run build` empties and rewrites all of `docs/`: the bundle
   and the shader chunk, a copy of `index.html` rewritten to load them, and
   copies of `styles/`, `vendor/` and `.nojekyll`. GitHub Pages publishes
   `docs/` as committed, with no CI, so `docs/` is committed and never
   edited by hand.
2. **Two minified files, `docs/main.js` and `docs/shaders.js`**, with
   `three` and `three/addons/*` external, minified by Terser through
   `@rollup/plugin-terser`. Smaller bundles matter more than build speed.
   File names are fixed, with no content hash, so the built `index.html`
   and its `modulepreload` link name them plainly; the cost is in
   [Open questions](#open-questions). No source maps, and no Terser
   property mangling: uniform names are JavaScript property names and GLSL
   identifiers at once.
3. **The shaders are a separate chunk, fetched in parallel.**
   `output.manualChunks` (function form, which also pulls in the modules
   the listed ones import) puts `src/sdf/*`, `src/raymarch/fragment.js` and
   `src/raymarch/vertex.js` in a chunk named `shaders`, so it also holds the
   five `src/cake/*` modules they import (`materials`, `place`, `resolve`,
   `slots`, `wonky`); `src/raymarch/uniform-budget.js` stays in the main
   file. `main.js` imports `shaders.js` and `shaders.js` imports only
   `three`, so the chunks do not import each other in a circle. The built
   `index.html` carries `<link rel="modulepreload" href="shaders.js">`
   after the import map, so the browser fetches both at once, rather than
   finding `shaders.js` only after parsing `main.js`.
4. **GLSL is not minified.** Terser leaves template literals alone, so the
   shader strings ship with their comments; stripping them is a later
   option.
5. **The font is preloaded** in `app/index.html`, so it loads in parallel
   with the stylesheet and the bundle:
   `<link rel="preload" href="vendor/fonts/quicksand/quicksand-latin.woff2"
   as="font" type="font/woff2" crossorigin>`. A font preload needs
   `crossorigin` even from the same origin, because fonts are fetched in
   CORS mode ([MDN](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/rel/preload#cors-enabled_fetches)).
6. **The spinner turns for at least `LOADING_MIN_SPIN_SECONDS`, 0.8 s,
   before the shader goes to the GPU.** The app’s modules have all loaded
   by the time `main.js`’s top level runs, so `compileShader()` first waits
   until `performance.now()` reads 0.8 s, if it has not already, then calls
   `renderer.compileAsync()`. The wait is a deliberate delay, and its
   comment says so.
7. **The loading screen holds for `LOADING_HOLD_AFTER_FRAMES_SECONDS`,
   0.5 s, after frames run steadily**, then fades. “Steadily” is as before:
   a frame after the first that took under `LOADING_STEADY_FRAME_SECONDS`.
   The hold counts the frames’ own elapsed seconds, from the steady frame
   on, and a slow frame during it does not restart it. The render scale
   starts to adapt once the screen fades, so it starts 0.5 s later than
   before.
8. **The loading timing is pure logic**, in `app/src/ui/loading-timing.js`:
   `spinWaitSecondsOf({ minSpinSeconds, nowSeconds })` returns the seconds
   still to wait, never negative; `createLoadingState({ holdSeconds,
   steadyFrameSeconds })` returns `{ heldSeconds, holdSeconds,
   isFirstFrameDrawn, isSteady, steadyFrameSeconds }`, and
   `stepLoading(state, deltaSeconds)` advances it and returns whether the
   screen may fade. It replaces `main.js`’s `isFirstFrameDrawn`, which the
   state now holds. Neither imports anything, and `stepLoading()`
   allocates nothing.

## Steps

### Step 1: ADR and the measured case for it

- Adds `adr/003-rollup-build.md`, one page, in the shape of
  [ADR 002](../../adr/002-quicksand-font.md): the Lead Developer’s approval
  (29 November 2026); the baseline in [Context](#context); the decision; the
  alternatives, which are listing every module as a
  [`<link rel="modulepreload">`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/rel/modulepreload)
  with no build, and staying as is; the consequences, which are `docs/`
  becoming committed output, the vendored files existing twice (measure
  with `du -sh`), the two fixed-name files and their 10-minute cache
  window, `node_modules/` and its size, and that npm’s registry (GitHub,
  United States) is used only when installing. It also records that it
  partly supersedes ADR 002’s “with no preload” consequence, and that the
  move to `app/` leaves ADR 002’s `docs/vendor/fonts/` path as history.
  Fill in the installed versions after Step 5’s install.
- _(no observable behaviour)_

**Agent QA**

- Do: `grep -c "modulepreload" adr/003-rollup-build.md`.
  Expect: 1 or more.
- Do: `wc -l adr/003-rollup-build.md`.
  Expect: 50 lines or fewer, “one page at most” (ADR 002 is 48).

### Step 2: Move the source site to `app/`

- Runs `git mv docs app`, which carries `.nojekyll` too, and changes
  `README.md` (`npx serve app -p 2222`), `app/vendor/three/README.md` (its
  `docs/index.html` becomes `app/index.html`), `app/vendor/fonts/README.md`
  (its `docs/styles/main.css` becomes `app/styles/main.css`) and CLAUDE.md’s
  paths and [Agent checks](../../CLAUDE.md#agent-checks), which serve and
  check `app/` from here on. CLAUDE.md is git-ignored, so its rewrite stays
  in the Lead Developer’s checkout and never reaches a commit.
  `app/src/ui/controls-toggle.js` names a pureland-simulator path and stays.
- It should serve and run from `app/` as it did from `docs/` (Agent QA;
  Manual QA 3).
- It should leave no stale `docs/` path in the files above (Agent QA).

**Agent QA**

- Do: `ls -A app` and `ls docs`.
  Expect: `.nojekyll index.html src styles vendor`; and `ls: docs: No such
  file or directory`, until Step 5.
- Do: `grep -n "docs/" README.md app/index.html app/styles/main.css
  app/vendor/fonts/README.md app/vendor/three/README.md`.
  Expect: no output.
- Do: with `npx serve app -p 2222` running, `curl -s -o /dev/null -w
  "%{http_code}" http://localhost:2222/` and the same for `/src/main.js`.
  Expect: 200 each.
- Do: `shasum -a 256 app/vendor/three/build/*.js`.
  Expect: the “as stored” checksums in `app/vendor/three/README.md`.

### Step 3: Loading timing

- Adds `app/src/ui/loading-timing.js` (Decision 8). Changes
  `app/src/main.js`: the constants `LOADING_HOLD_AFTER_FRAMES_SECONDS`
  (0.5) and `LOADING_MIN_SPIN_SECONDS` (0.8) beside
  `LOADING_STEADY_FRAME_SECONDS`, each with a comment giving its unit and
  why; `compileShader()` waits, before it starts its timer, as Decision 6
  says, and its doc comment says so; `renderFrame()` calls `stepLoading()`
  in place of the `isFirstFrameDrawn` test, and `LOADING_STEADY_FRAME_SECONDS`’s
  comment names the hold.
- It should not start the shader compile until the page is 0.8 s old, so
  the spinner is seen turning first (Agent QA 1; Manual QA 1, 4).
- It should keep the spinner turning for 0.5 s after frames run steadily
  before it fades (Agent QA 2; Manual QA 1, 4).

**Agent QA**

1. Do: `node --input-type=module -e 'import { spinWaitSecondsOf as w } from
   "./app/src/ui/loading-timing.js"; console.log([0, 0.3, 0.8,
   2].map((n) => w({ minSpinSeconds: 0.8, nowSeconds: n })));'`.
   Expect: `[ 0.8, 0.5, 0, 0 ]`.
2. Do: run `stepLoading()` over frame lists, with this script:

   ```js
   import { createLoadingState as c, stepLoading as s } from "./app/src/ui/loading-timing.js";
   const run = (hold, d) => {
     const t = c({ holdSeconds: hold, steadyFrameSeconds: 0.25 });
     return d.map((x) => Number(s(t, x))).join("");
   };
   const f = (n, first = []) => [...first, ...Array(n).fill(0.125)];
   for (const [h, d] of [
     [0.5, [0.125]], [0.5, f(6)], [0.5, f(5, [0.3])],
     [0.5, f(5, [0.125, 0.25])], [0.5, [0.125, 0.125, 0.25, 0.25]],
     [0.5, [0.125, 0.125, 0.5]], [0.5, [0.125, 0.125, 2]], [0.5, f(8)],
     [0.5, f(5, [2])], [0, f(2)],
   ]) console.log(run(h, d));
   ```

   Expect: ten lines, `0`, `000001`, `000001`, `0000001`, `0001`, `001`,
   `001`, `00000111`, `000001`, `01`. They show that the first frame is
   never steady; the hold counts from the steady frame, ends exactly at
   0.5 s and stays ended; a frame of exactly 0.25 s is not steady; a slow
   first frame, even 2 s, does not stop later frames counting; the hold sums
   seconds, not frames, and a slow frame in it does not restart it.
3. Do: `grep -n "isFirstFrameDrawn" app/src/main.js`.
   Expect: no output, as the state holds it now.
4. Do: `node --check app/src/main.js app/src/ui/loading-timing.js`.
   Expect: no output.

### Step 4: Preload the font

- Changes `app/index.html`: the `<link rel="preload">` of Decision 5, in
  `<head>` before the stylesheet link, wrapped within 80 columns.
- It should request the font in parallel with the stylesheet, once (Manual
  QA 2).

**Agent QA**

- Do: `grep -c 'rel="preload"' app/index.html`.
  Expect: 1.
- Do: `grep -c "crossorigin" app/index.html`.
  Expect: 1.

### Step 5: The build

- Runs `npm install --save-dev rollup @rollup/plugin-terser`, which adds
  `package-lock.json`, a git-ignored `node_modules/` and `package.json`’s
  `devDependencies`; then adds the `build` script, `"rollup -c"`, to
  `package.json`. Installs nothing else, and the build uses the local
  Rollup, never the global one. Measure `node_modules/` with `du -sh` and
  report it.
- Adds `rollup.config.js` (an ES module, as `package.json`’s
  `"type": "module"` makes it): input `app/src/main.js`; `external:
  ["three", /^three\/addons\//]`; output `dir: "docs"`, `format: "es"`,
  `entryFileNames: "main.js"`, `chunkFileNames: "[name].js"`, and
  `manualChunks` as Decision 3; the Terser plugin; and one small plugin of
  the config’s own, using only `node:fs`, which empties `docs/` when the
  build starts, then once the bundle is written copies `app/styles/`,
  `app/vendor/` and `app/.nojekyll` into `docs/` and writes
  `docs/index.html` from `app/index.html`, with the
  `<script type="module" src="src/main.js">` tag replaced by
  `src="main.js"` and the `modulepreload` link added after the import map.
  The plugin throws if that script tag is not found. It does not silence a
  Rollup warning.
- Changes `.gitignore` (`node_modules/`) and `README.md` (a Build section:
  `npm install`, `npm run build`, then `npx serve docs -p 2223` for the
  built site). Rewrites CLAUDE.md, which is git-ignored: “What this repo
  is”, so development has no build and release has one; the layout block;
  [Absolute minimum dependencies](../../CLAUDE.md#critical-absolute-minimum-dependencies),
  where Rollup and Terser join Three.js as approved, `package.json` holds
  dev dependencies and a `build` script, and “any bundler or package
  manager” is no longer banned outright; the Three.js section’s paths
  (`app/vendor/three/`, with its copy in `docs/vendor/three/`);
  [Never read minified Three.js code](../../CLAUDE.md#critical-never-read-minified-threejs-code),
  which gains the built `docs/main.js` and `docs/shaders.js`, minified too,
  with their sizes and longest lines measured then; and Agent checks 1 to 4,
  which check `app/` on 2222, leave the built files out of the line-length
  check, check the checksums in both vendor folders, and add the built site
  on 2223 and a determinism check. Before renaming any heading, grep the
  repo for links to its fragment.
- It should build `docs/main.js` and `docs/shaders.js`, minified, with no
  Three.js code inside them, the same every time (Agent QA 1 to 4, 8, 10).
- It should write the whole site into `docs/`, with `vendor/`, `styles/`
  and `.nojekyll` identical to `app/`’s, and serve it (Agent QA 5 to 7, 9).
- It should add only the two approved packages (Agent QA 11).
- It should leave CLAUDE.md consistent with the build (Agent QA 12).
- It should run identically to the source site (Manual QA 5 to 8).
- It should fetch `main.js` and `shaders.js` together, with no `src/`
  request (Manual QA 6).
- It should record its cold-load time beside the source site’s, to inform
  ADR 003 (Manual QA 9; it does not gate).

**Agent QA**

1. Do: `npm run build`, twice, keeping the first run’s output.
   Expect: it exits 0 both times, and the only warning printed is Rollup’s
   existing “Circular dependency” one for `cake/place.js` and
   `cake/wonky.js` (already in the source; not this plan’s to fix). Any other warning is a finding.
2. Do: `ls -A docs`.
   Expect: `.nojekyll index.html main.js shaders.js styles vendor`.
3. Do: `grep -oE "from ?[\"'][^\"']+[\"']" docs/main.js docs/shaders.js |
   sort -u`.
   Expect: `docs/main.js` imports `three` and `./shaders.js` only;
   `docs/shaders.js` imports `three` only; no `three/addons`. Terser’s
   printed quote style and spacing are unchecked: the pattern allows both,
   and the first build’s actual form is recorded in the Audit, so a later
   check can be exact.
4. Do: `wc -c docs/main.js docs/shaders.js`.
   Expect: a total under 520,540 bytes, which is the same graph bundled
   by Rollup without Terser (measured at review: 275,060 and 245,480);
   record the figure.
5. Do: `diff -rq app/vendor docs/vendor`, `diff -rq app/styles docs/styles`
   and `cmp app/.nojekyll docs/.nojekyll`.
   Expect: no output from any.
6. Do: `shasum -a 256 app/vendor/three/build/*.js
   docs/vendor/three/build/*.js`.
   Expect: each of the four lines matches an “as stored” checksum in
   `app/vendor/three/README.md`.
7. Do: `grep -n 'importmap\|modulepreload\|src="main.js"\|src/main.js'
   docs/index.html`.
   Expect: three lines, in this order: the import map’s, then one
   `modulepreload` for `shaders.js`, then `src="main.js"`; no `src/main.js`.
8. Do: `shasum -a 256 docs/main.js docs/shaders.js` after each of the two
   builds.
   Expect: the same checksums both times.
9. Do: with `npx serve docs -p 2223` running, `curl -s -o /dev/null -w
   "%{http_code}"` for `/`, `/main.js`, `/shaders.js`, `/styles/main.css`,
   `/vendor/fonts/quicksand/quicksand-latin.woff2`,
   `/vendor/three/build/three.module.js` and
   `/vendor/three/build/three.core.js`.
   Expect: 200 each.
10. Do: `node --check rollup.config.js`, then `awk 'length > 80 { print
    FILENAME ":" FNR }' rollup.config.js app/index.html README.md`.
    Expect: no output, but for the favicon’s `data:` URL line in
    `app/index.html`.
11. Do: `node -e 'const p = require("./package.json");
    console.log(Object.keys(p.devDependencies).sort().join(), p.scripts.build)'`,
    then `git check-ignore node_modules`.
    Expect: `@rollup/plugin-terser,rollup rollup -c`; then `node_modules`.
12. Do: `grep -c "serve docs -p 2222\|no build step" CLAUDE.md`, then
    `grep -c "docs/main.js" CLAUDE.md`.
    Expect: 0, then 1 or more.

## Open questions

- **Cache-busting.** The two files have fixed names and GitHub Pages caches
  for 10 minutes, so for up to 10 minutes after a deploy a visitor might
  get a cached `main.js` with a fresh `shaders.js`, or the reverse; their
  exports differ between builds, so that load would fail until a reload.
  Content-hashed names, written into `index.html` by the build, trade this
  for a cached `index.html` naming files the deploy has deleted. The plan
  keeps fixed names. Owner: the Lead Developer, raised 2026-11-29.

## Done when

ADR 003 records the approval, every Agent QA block passes, the agent checks
in CLAUDE.md pass, the source and the built sites behave as the site did
before, the spinner turns for 0.8 s before the shader compiles and for
0.5 s after frames run steadily.

## Manual QA

Preconditions: run `npx serve app -p 2222`, `npm run build` and
`npx serve docs -p 2223` from the repo root; use desktop Chrome with the
console open and the cache disabled (Network panel). The source site is
`http://localhost:2222/`, the built one `http://localhost:2223/`.

1. **Do:** hard-reload the source site, watching the spinner (a screen
   recording helps).
   - **Expect:** the spinner turns smoothly for at least 0.8 s before any
     stall; it keeps turning for about half a second once the page is
     running smoothly, then fades to the cake.
2. **Do:** in the Network panel, reload the source site and find
   `quicksand-latin.woff2`.
   - **Expect:** one request, type `font`, starting at the same time as `main.css`;
     no console warning about an unused preload.
3. **Do:** run through the whole tour on the source site, every cake.
   - **Expect:** everything behaves as before this plan; no console errors
     or warnings.
4. **Do:** repeat 1 and 3 at a phone-sized viewport.
   - **Expect:** the same.
5. **Do:** run through the whole tour on the built site, every cake.
   - **Expect:** everything behaves as on the source site; no console
     errors or warnings.
6. **Do:** in the Network panel, reload the built site.
   - **Expect:** the script requests are `main.js`, `shaders.js`,
     `three.module.js` and `three.core.js` only, none under `src/`;
     `main.js` and `shaders.js` start at the same time.
7. **Do:** repeat 1 and 5 on the built site at a phone-sized viewport.
   - **Expect:** the same.
8. **Do:** repeat 1 and 5 on the built site on an Android phone.
   - **Expect:** the same; the spinner turns before the page freezes.
9. **Do:** with Slow 4G throttling, record the time until the loading
   screen starts to fade, in the Performance panel, for the source site and
   for the built one.
   - **Expect:** a figure for each; it informs the ADR, and does not gate.

Looks wrong, but isn’t: the loading screen now lasts at least about 1.3 s
even on a fast machine, by design.

## Audit

- **2026-11-28T21:11Z** — **drafted**: split from the launch-polish
  wishlist (tmp-delt.md) as the fifth of plans 24 to 28; blocked on
  approval and an ADR.
- **2026-11-29T15:50Z** — **ruled**: the Lead Developer approved the build
  (overruling CLAUDE.md’s no-build rule) and its two dev dependencies, with the
  `modulepreload` alternative recorded in ADR 003 as considered; ruled
  `app/` as the source site and `docs/` as pure, committed build output;
  approved exactly `npm install --save-dev rollup @rollup/plugin-terser`;
  ruled a font preload (overruling plan 27’s Decision 6), the shaders as a
  second parallel chunk, a 0.8 s minimum spin before the shader compile,
  and a 0.5 s hold after steady frames.
- **2026-11-29T15:50Z** — **reviewed**: applied the rulings; re-measured the baseline (51 modules, 535,101 bytes, not 43 and 447,982); split the work into five
  steps (ADR, move to `app/`, loading timing, font preload, build);
  checked Rollup’s `manualChunks` and Terser’s `module` default for ES
  output against their sources, MDN’s font-preload `crossorigin` rule, and
  a trial bundle with the machine’s Rollup 4.59.0 (two chunks, no circular
  chunk, shared `src/cake/*` joins the shader chunk, one existing
  `place.js`/`wonky.js` module cycle warns); added the pure
  loading-timing functions with Agent QA mutation-tested by a dozen edits;
  added the open question on fixed file names against a 10-minute cache;
  `from"three"` count lines replaced by an import-listing check, as
  Terser’s printed form is unchecked. 12 criteria, 9 Manual QA steps.
- **2026-11-29T15:55Z** — **implemented**: Steps 1 to 5 done in order. Added `adr/003-rollup-build.md` (42 lines); `git mv docs app`; added `app/src/ui/loading-timing.js` and changed `app/src/main.js` (two constants, the wait in `compileShader()`, `stepLoading()` in `renderFrame()`); added the font preload to `app/index.html`; ran `npm install --save-dev rollup @rollup/plugin-terser` (rollup 4.69.0, @rollup/plugin-terser 1.0.2, `node_modules` 9.9 MB), added `rollup.config.js`, `package.json` `build` script, `package-lock.json`, `.gitignore`, README Build section, path edits in both vendor READMEs, and the CLAUDE.md rewrite (git-ignored). Step 3 Agent QA 2 printed all ten expected lines; QA 1 matched. The first build exited 0 with only the existing `place.js`/`wonky.js` circular warning; `docs/main.js` 63,952 bytes and `docs/shaders.js` 163,850, 227,802 in all (limit 520,540); both builds gave the same checksums; Terser printed imports as `from"three"` and `from"./shaders.js"` (no space, double quotes). Built `index.html` has the import map at line 23, `modulepreload` 31, `src="main.js"` 32. All twelve Step 5 Agent QA lines pass. Manual QA unchanged: each line matches what was built. Three `>80`-column lines remain, all in files this plan did not edit apart from the move (two URLs, the favicon).
- **2026-11-29T15:55Z** — **verified**: agent checks pass: 52 modules under `app/src/` parse, no new long lines, `rollup.config.js` parses and fits 80 columns, every file served (200) from `app/` on 2224 and from built `docs/` on 2223, vendored Three.js and font checksums match in both folders; browser not run.
- **2026-11-29T15:59Z** — **quality-checked**: Fixed: none (no fix-tier finding); Deferred: (1) caret ranges `^4.69.0` and `^1.0.2` in `package.json` and `package-lock.json`’s root entry, where the orchestrator asked for exact pins: not edited, as the Lead Developer’s approval was only relayed and package.json is theirs to change, and `package-lock.json` already locks 4.69.0 and 1.0.2, so `npm ci` is exact; (2) `siteFiles()` empties `docs/` at `buildStart`, so a build that fails later leaves `docs/` empty until the next good build, and `cpSync` copies `.DS_Store` (git-ignored) into `docs/vendor/fonts/`; (3) Agent QA 2 kills four of five mutants, and the survivor (`return state.isSteady &&` dropped in stepLoading()) differs only when `holdSeconds` is 0, which the app never sets; (4) CLAUDE.md Agent check 1 has a ragged line wrap; (5) `.claude/skills/*` still name `docs/src/`, left deliberately. Verified fine: stepLoading() allocates nothing and mutates one state object made once; no other reader of `isFirstFrameDrawn` in `app/src/`; mutants of spinWaitSecondsOf() and stepLoading() killed (Math.max floor, `<` to `<=`, `>=` to `>`, hold summing seconds); all 61 GLSL uniform names survive in `docs/shaders.js`, so no property mangling; `docs/main.js` keeps its top-level `await` (an awaited async IIFE of compileShader()) and parses as a module; `three` stays external; two builds give identical trees (main.js 734b7fec…, shaders.js c0f57551…, 227,802 bytes); Step 3 Agent QA 1 to 4 and Step 5 Agent QA 1 to 12 re-run after the last edit (the only edit is this Audit line); every fragment link in CLAUDE.md, README.md, ADR 003 and both vendor READMEs resolves, `#rollup-build`, `#agent-checks` and `#critical-never-read-minified-threejs-code` included; Manual QA 1 to 9 matches the code; CLAUDE.md Agent checks 1 to 6 pass; `docs/` served on 2223 gave 200 for all seven files; no Three.js scene change, so no resource or API sweep was needed.
- **2026-11-29T16:54Z** — **done**: passed the Lead Developer’s manual QA; the open cache-busting question moved to [a backlog item](../todo/backlog/20261129-cache-busting.md).
