/**
 * @fileoverview
 * The rendering engines, the WebGPU engine's views, and the ones a query
 * string asks for. Pure: it touches no renderer and no DOM, so Node can run
 * it.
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
