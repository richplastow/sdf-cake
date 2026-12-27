/**
 * @fileoverview
 * The rendering engines, the WebGPU engine's views, the ones a query string
 * asks for, the costs of the mesh view a query string leaves out, and the
 * engine that draws a frame. Pure: it touches no renderer and no DOM, so Node
 * can run it.
 */

/** The rendering engines, as Help's radios and `data-engine` name them. */
export const ENGINES = ["webgl", "webgpu"];
/** The engine a page starts in when its query string names none, where the
 * browser supports it. */
export const DEFAULT_ENGINE = "webgpu";
/** The WebGPU engine's views, as `data-view` names them: the cake turned into
 * triangles, or its field marched for every pixel. */
export const VIEWS = ["mesh", "march"];

const DEFAULT_VIEW = "mesh";
// The reads of the shadow map a pixel may make, as `shadow-taps` names them,
// each with the side of its square block of reads.
const SHADOW_TAPS_PER_SIDE = { 0: 0, 1: 1, 4: 2, 9: 3 };
const DEFAULT_SHADOW_TAPS = 9;

/** #### Gives the costs of the mesh view that a query string leaves out
 * - They are for measuring: each leaves out one part of a frame's work, so
 *   the frame rate with and without it says what that part costs on a
 *   device. Only the WebGPU engine's mesh view reads them, and none is a
 *   lever: Auto neither sets one nor starts in Manual for one, so name a
 *   lever too, such as `detail=low`, to hold the levels still.
 * - `samples=1` draws every frame one sample a pixel, with no antialiasing.
 *   Without it, only the frames that shade a face from the field are drawn
 *   so.
 * - `shading=flat` shades every face as one grey material, lit as ever, and
 *   reads the cake's field for no pixel's material, pores or colour. The
 *   decorations and the glaze shell keep their own.
 * - `shading=live` bakes no face into textures: a still cake is shaded from
 *   its field in every frame, as a changing one is, with simpler pores, so
 *   the frame rate says what the textures save. `shading=flat` bakes none
 *   either. Both therefore draw a still cake one sample a pixel, so give
 *   `samples=1` to both sides of a comparison with either.
 * - `shadow-taps` is how often a pixel reads the shadow map, 9, 4, 1 or 0:
 *   fewer give a harder edge, and 0 no shadow, and no shadow map drawn.
 * - Any other value is ignored, which leaves that cost in.
 * @param search The query string, as `location.search` gives it.
 * @returns `isAntialiased`, `isBaked` and `isFlat`, booleans, and
 *   `shadowTapsPerSide`, the side of the square block of reads, 3, 2, 1 or 0.
 */
export const costsOfQuery = (search) => {
  const params = new URLSearchParams(search);
  const shading = params.get("shading");
  return {
    isAntialiased: params.get("samples") !== "1",
    isBaked: shading !== "flat" && shading !== "live",
    isFlat: shading === "flat",
    shadowTapsPerSide:
      SHADOW_TAPS_PER_SIDE[params.get("shadow-taps")] ??
      SHADOW_TAPS_PER_SIDE[DEFAULT_SHADOW_TAPS],
  };
};

/** #### Gives the engine a query string asks for
 * - `renderer=webgl` or `renderer=webgpu` names it; any other value is
 *   ignored, which leaves `DEFAULT_ENGINE`.
 * - Without WebGPU it is always `webgl`, whatever the query says.
 * @param isWebgpuSupported Whether the browser offers WebGPU.
 * @param search The query string, as `location.search` gives it.
 * @returns The engine, as `ENGINES` names them.
 */
export const engineOfQuery = (isWebgpuSupported, search) => {
  if (!isWebgpuSupported) return "webgl";
  const engine = new URLSearchParams(search).get("renderer");
  return ENGINES.includes(engine) ? engine : DEFAULT_ENGINE;
};

/** #### Gives the engine that draws a frame
 * - The one wanted once it is ready, and the other until then, so a switch
 *   never shows a blank canvas.
 * - Allocates nothing, as it runs every frame.
 * @param engineWanted The engine wanted, as `ENGINES` names them.
 * @param isWebglReady Whether WebGL can draw.
 * @param isWebgpuReady Whether WebGPU can draw.
 * @returns The engine, as `ENGINES` names them, or `null` with none ready.
 */
export const engineToDrawOf = (engineWanted, isWebglReady, isWebgpuReady) => {
  if (isWebglReady && isWebgpuReady) return engineWanted;
  if (isWebglReady) return "webgl";
  return isWebgpuReady ? "webgpu" : null;
};

/** #### Gives the WebGPU engine's view a query string asks for
 * - `view=mesh` or `view=march` names it; any other value is ignored, which
 *   leaves the mesh.
 * @param search The query string, as `location.search` gives it.
 * @returns The view, as `VIEWS` names them.
 */
export const viewOfQuery = (search) => {
  const view = new URLSearchParams(search).get("view");
  return VIEWS.includes(view) ? view : DEFAULT_VIEW;
};
