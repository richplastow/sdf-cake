/**
 * @fileoverview
 * The rendering engines, and the one a query string asks for. Pure: it
 * touches no renderer and no DOM, so Node can run it.
 */

/** The rendering engines, as Help's radios and `data-engine` name them. */
export const ENGINES = ["webgl", "webgpu"];
/** The engine a page starts in when its query string names none. */
export const DEFAULT_ENGINE = "webgl";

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
