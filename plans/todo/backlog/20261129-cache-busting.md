---
title: Cache-busting the built bundles
description: Stops a visitor getting an old main.js beside a new shaders.js, or the reverse, in the minutes after a deploy.
type: backlog
---

## Idea

[Plan 28](../../done/28-rollup-build.md) builds two files with fixed
names, `docs/main.js` and `docs/shaders.js`, and GitHub Pages serves them
with `cache-control: max-age=600`. For up to 10 minutes after a deploy, a
visitor may get a cached `main.js` with a fresh `shaders.js`, or the
reverse. Their exports differ between builds, so that load fails until a
reload.

Content-hashed names, written into `index.html` by the build, would fix
the pair, but trade it for a cached `index.html` naming files the deploy
has deleted. Weigh both, and anything simpler, such as a query string
from the build, before choosing.

## Audit

- **2026-11-29T16:54Z** — **raised**: carried out of Plan 28’s open questions
  when it was marked done, at the Lead Developer’s word.
