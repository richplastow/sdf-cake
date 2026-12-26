# ADR 007: Bake a still cake’s shading into textures

- **Status:** proposed, 26 December 2026, until
  [Plan 45](../plans/todo/45-baked-face-textures.md) passes the Lead
  Developer’s manual QA
- **Decided by:** the agents that drafted and reviewed Plan 45, for the Lead
  Developer to accept or overturn
- **Supersedes:** nothing. [ADR 006](006-webgpu-mesh-renderer.md) stands: the
  field still shapes and shades the cake, but a still cake is shaded once

## Context

The mesh view of ADR 006 asks the cake’s field for every pixel’s material and
normal, in every frame. Measured on a Galaxy Z Flip4 on 26 December 2026, with
energy saver on, cake `#4` a quarter eaten, Detail Medium and Resolution Full:

| What a frame leaves out | Frames a second |
| --- | --- |
| nothing | 8 to 30 |
| the shadow | 8 to 32 |
| antialiasing | 14 to 43 |
| the field’s reads | 60, the screen’s cap |

So those reads are the whole cost, and the triangles, the shadow and the
lighting are close to free. Most frames show a cake that is not changing.

## Decision

When the cake comes to rest, compute each face’s shading once, into three
textures laid over it by the grid its mesh was made from: its colour,
occlusion, normal, material, roughness and the share of the key light its
pores keep. Draw a still face from them, and light it live, so a turn of the
cake or a change of colour scheme bakes nothing.

- **A changing face is shaded from the field**, as before, in one read a
  pixel, at every level of detail.
- **One face at most is baked in a frame**, once its values have held for a
  fifth of a second.
- **Detail sets the textures’ size**, with the grid and the shadow map, and no
  longer how a pixel is shaded.

## Alternatives considered

- **Fewer reads for each pixel, every frame.** One read, the least there can
  be, still costs more than a texture, and its pores are plainer.
- **A colour for each vertex**, as the GLB file has. The grid is far coarser
  than a pore.
- **The whole field in a 3D texture.** Fine enough for a pore, it would take
  far more memory than the faces’ surfaces do.

## Consequences

- The textures take about 73 MB of GPU memory at Max, 41 at High, 18 at
  Medium and 5 at Low.
- A pore’s floor no longer shifts against its rim as the cake turns.
- As a cake comes to rest its pores sharpen a little, once.
- A uniform that the faces’ shading reads must not be named in
  `NON_BAKE_UNIFORMS`, or a change to it leaves a stale picture.
- What this saves on the phone is not yet measured. `?shading=live` leaves the
  baking out, to compare.
