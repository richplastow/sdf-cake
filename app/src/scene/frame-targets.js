/**
 * @fileoverview
 * The split frame's render targets, and the drawing of a frame's passes.
 */

import {
  FloatType,
  HalfFloatType,
  NearestFilter,
  WebGLRenderTarget,
} from "three";
import { FRAME_MODES, TERM_MODES } from "../raymarch/frame-terms.js";

// The component of the `termFactors` uniform that holds each term's factor.
const TERM_FACTOR_INDICES = { occlusion: 0, reflections: 1, shadows: 2 };

/** #### Creates the holder of the split frame's targets, none made yet
 * - A target is made when its pass first draws, and kept until the page
 *   goes, since the quality may return to it.
 * @returns The targets, keyed by the pass kind that draws each.
 */
export const createFrameTargets = () => ({
  occlusion: null,
  reflections: null,
  shadows: null,
  surface: null,
});

/** #### Draws one frame's passes, one render() each
 * - For each draw it sets the target, `frameMode`, the term modes and the
 *   samplers. The sampler of the target being drawn is `null`, as WebGL
 *   forbids a feedback loop whenever the program has an active sampler on
 *   the framebuffer's texture, read or not.
 * - The targets follow the drawing buffer's size, so a resize or a new
 *   render scale resizes them at their next draw.
 * - Allocates nothing per frame once its targets are made, though Three.js
 *   rebuilds a small uniform list at each switch of canvas and target.
 * - Leaves the renderer drawing to the canvas.
 * @param camera The camera whose rays the shader marches.
 * @param passes The passes, as framePassesOf() gives them.
 * @param renderer The renderer, its drawing buffer already sized.
 * @param scene The scene holding the quad.
 * @param targets The targets, as createFrameTargets() made them.
 * @param uniforms The quad material's uniforms.
 */
export const drawFrame = (
  camera,
  passes,
  renderer,
  scene,
  targets,
  uniforms,
) => {
  const size = renderer.getDrawingBufferSize(uniforms.drawingBufferSize.value);
  // Every factor before any draw: the composite reads each term's.
  for (let index = 0; index < passes.length; index++) {
    const { factor, kind } = passes[index];
    if (kind in TERM_FACTOR_INDICES) {
      uniforms.termFactors.value.setComponent(
        TERM_FACTOR_INDICES[kind],
        factor,
      );
    }
  }
  for (let index = 0; index < passes.length; index++) {
    const pass = passes[index];
    const { factor, kind } = pass;
    // The direct and composite passes draw to the canvas.
    let target = null;
    if (kind in targets) {
      target = targetOf(kind, targets);
      target.setSize(
        Math.ceil(size.x / factor),
        Math.ceil(size.y / factor),
      );
    }
    uniforms.frameMode.value = FRAME_MODES[kind];
    uniforms.occlusionMode.value = TERM_MODES[pass.occlusion];
    uniforms.reflectionsMode.value = TERM_MODES[pass.reflections];
    uniforms.shadowsMode.value = TERM_MODES[pass.shadows];
    uniforms.occlusionTexture.value = textureFor(kind, "occlusion", targets);
    uniforms.reflectionsTexture.value = textureFor(
      kind,
      "reflections",
      targets,
    );
    uniforms.shadowsTexture.value = textureFor(kind, "shadows", targets);
    uniforms.surfaceTexture.value = textureFor(kind, "surface", targets);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
  }
};

/** #### Says whether the device can draw the split frame
 * - The surface target is a 32-bit float one, which WebGL 2 renders to
 *   only with `EXT_color_buffer_float`.
 * @param renderer The renderer.
 * @returns Whether the split frame may be drawn.
 */
export const isSplitSupported = (renderer) =>
  renderer.extensions.has("EXT_color_buffer_float");

/** #### Gives a pass's target, making it on first use
 * - Nearest-filtered, with no depth buffer: the shader reads exact texels,
 *   and the quad needs no depth test. The surface takes 32-bit floats and
 *   each term a half float.
 * - Also serves the start-up compile, which needs the surface target set.
 * @param kind The pass's kind: `"occlusion"`, `"reflections"`, `"shadows"`
 *   or `"surface"`.
 * @param targets The targets, as createFrameTargets() made them.
 * @returns The target, 1 by 1 pixel until drawFrame() sizes it.
 */
export const targetOf = (kind, targets) => {
  targets[kind] ??= new WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    magFilter: NearestFilter,
    minFilter: NearestFilter,
    type: kind === "surface" ? FloatType : HalfFloatType,
  });
  return targets[kind];
};

// The texture a draw of the given kind reads for a target: `null` for the
// one it draws to, or one not yet made.
const textureFor = (kind, name, targets) =>
  kind === name ? null : (targets[name]?.texture ?? null);
