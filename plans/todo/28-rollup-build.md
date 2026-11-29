---
title: Rollup production build
description: Bundles and minifies the app’s 43 source modules with Rollup and Terser for production, leaving the vendored Three.js files outside the bundle.
type: plan
---

## Context

- The last of five launch-polish plans; follows
  [27](../done/27-quicksand-font.md).
- **Blocked:** this reverses CLAUDE.md’s founding rule (“no build step, no
  package manager… the files in the repo are the files the browser
  runs”), and adds [Rollup](https://rollupjs.org/) and
  [`@rollup/plugin-terser`](https://github.com/rollup/plugins/tree/master/packages/terser)
  as dev dependencies in `package.json`. It needs the Lead Developer’s
  approval, an ADR, and a rewrite of CLAUDE.md, per
  [Absolute minimum dependencies](../../CLAUDE.md#critical-absolute-minimum-dependencies).
- Baseline, measured 2026-11-28: 43 modules under `docs/src/`, 447,982
  bytes unminified, comments included; so a cold load makes 43 module
  requests in waterfalls of imports.
- The understanding in the request is right: `three` and `three/addons/`
  are already minified, so Rollup marks them
  [`external`](https://rollupjs.org/configuration-options/#external), and
  the bundle keeps importing them through the import map.

## Decisions

1. **Sources move out of the published site.** GitHub Pages publishes
   `docs/` as committed, with no CI, so the sources move to a folder
   outside it (such as `app/`), and the committed bundle,
   `docs/main.js`, is the build’s output. Exact layout `_TBD_`.
2. **One bundle, minified by Terser**, with `three` and `three/addons/*`
   external. Smaller bundles matter more than build speed.
3. **GLSL is not minified.** Terser leaves template literals alone, so
   the shader strings ship with their comments; stripping them is a
   later option.
4. **Development keeps running the source modules** with no build, as
   today, so the build is needed only before a release.

## Steps

### Step 1: ADR and the measured case for it

- Adds `adr/003-rollup-build.md`, weighing the
  [alternatives](#open-questions) against the baseline in
  [Context](#context).
- _(no observable behaviour)_

### Step 2: Build

- Adds `rollup.config.js`; changes `package.json` (dev dependencies, a
  `build` script), `.gitignore` (`node_modules/`), `docs/index.html` and
  CLAUDE.md; moves the sources per Decision 1.
- It should build one minified bundle with no Three.js code inside it
  (Agent QA).
- It should run identically to the source modules (Manual QA 1–3).
- It should load faster on a cold, throttled load than the baseline
  (Manual QA 4).

**Agent QA**

- Do: `npm run build`.
  Expect: it exits 0 and writes `docs/main.js`.
- Do: `grep -c 'from"three"' docs/main.js`.
  Expect: 1 or more, so `three` stayed external.
- Do: `wc -c docs/main.js`.
  Expect: well under the 447,982-byte baseline; record the figure.
- Do: `shasum -a 256 docs/vendor/three/build/*.js`.
  Expect: the “as stored” checksums in `docs/vendor/three/README.md`.

## Open questions

- **Is a bundler worth reversing the no-build rule?** Cheaper ways to
  most of the gain: list every module as a
  [`<link rel="modulepreload">`](https://developer.mozilla.org/en-US/docs/Web/HTML/Attributes/rel/modulepreload)
  in `index.html`, which removes the import waterfall with no build; and
  GitHub Pages already serves over HTTP/2 with compression, so 43 small
  requests cost less than they once did. Measure both before choosing.
  Owner: the Lead Developer, raised 2026-11-28.
- **Where the sources live** (Decision 1). Owner: the Lead Developer,
  raised 2026-11-28.

## Done when

The ADR is approved, every Agent QA block passes, the agent checks in
CLAUDE.md pass, and the built site behaves as the source site does.

## Manual QA

Preconditions: run `npm run build`, then `npx serve docs -p 2222`; open
`http://localhost:2222/` in desktop Chrome with the console open and the
cache disabled.

1. **Do:** run through the whole tour, every cake.
   - **Expect:** everything behaves as before the build.
2. **Do:** repeat 1 at a phone-sized viewport, then on an Android phone.
   - **Expect:** the same.
3. **Do:** check the console throughout.
   - **Expect:** no errors or warnings.
4. **Do:** with Slow 4G throttling, record the time to the first cake in
   the Performance panel, for the source site and for the built one.
   - **Expect:** a figure for each; informs the ADR, does not gate.

## Audit

- **2026-11-28T21:11Z** — **drafted**: split from the launch-polish
  wishlist (tmp-delt.md) as the fifth of plans 24 to 28; blocked on
  approval and an ADR.
