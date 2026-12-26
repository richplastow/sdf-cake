# ADR 006: Add a raw WebGPU renderer that meshes the field

- **Status:** accepted, 25 December 2026
- **Decided by:** the Lead Developer, who ruled that a second renderer, raw
  WebGPU with hand-written WGSL, is next, and that
  [ADR 001](001-sdf-raymarching-with-three.md)’s ruling against meshing may
  be superseded
- **Supersedes:** ADR 001 in part, for the WebGPU renderer only

## Context

The WebGL renderer raymarches the cake’s field for every pixel. On the Lead
Developer’s Galaxy Z Flip4 the simplest cake draws at 35 frames a second
even with every lever of [ADR 004](004-frame-passes.md) and the resolution at
its lowest. The camera’s march and the shading are the cost, and no lever
reaches them. A triangle mesh of the field spares each pixel its march, and
building one fast enough to follow a changing cake needs compute shaders,
which WebGL lacks.

## Decision

Add a second renderer in `app/src/webgpu/`, which calls the browser’s WebGPU
API directly, with its shaders in WGSL. It draws on a canvas of its own,
beside the WebGL one, and the one animation loop draws each frame with one of
the two. It reads the same camera, lights and cake uniforms.

- **A mesh carries the outline, and the field shades the pixel.** A compute
  shader casts rays from grids of points into the field, the plate and the
  stack apart, and joins the hits into triangles. The eaten cut is made per
  pixel. Each pixel then asks the field for its material and its normal.
- **Decorations are instances**, each kind meshed once, and a translucent
  topping is a blended shell.
- **A plain raymarch stays**, as the like-for-like port to measure against.
- **The WebGL renderer is unchanged**, and is the fallback where WebGPU is
  missing or fails.

ADR 001’s one-quad ruling, its ban on meshing the field and its use of
Three.js’s shading chunks therefore bind the WebGL renderer only. The WebGPU
renderer ports what it needs of a chunk, and cites it.

## Alternatives considered

- **Three.js’s `WebGPURenderer` with TSL.** Rejected again, for ADR 001’s
  reasons: a third large build file, and a shading language that changes from
  release to release.
- **More levers on the WebGL renderer.** They do not reach the march.

## Consequences

- The field exists twice, in GLSL and in WGSL, name for name: a change to one
  must be made in the other.
- An upgrade of Three.js must re-read each ported chunk.
- No new dependency. The code is a chunk of its own, `docs/webgpu.js`, so a
  visitor who stays in WebGL downloads none of it.
- A page that starts in WebGPU compiles no WebGL shader until the first
  switch to WebGL, so the compile under the loading screen that
  [ADR 004](004-frame-passes.md) speaks of happens at a WebGL start only.
- The first plan of the batch, 34, draws only the cake’s two bounding
  cylinders. Meshing arrives in Plans 38 to 41.
