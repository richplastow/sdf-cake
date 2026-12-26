/**
 * @fileoverview
 * Builds the site in `docs/` from the source site in `app/`: Rollup bundles
 * `app/src/main.js` into `main.js`, with the shaders in a parallel chunk,
 * `shaders.js`, and the WebGPU renderer in one that loads only when it is
 * first asked for, `webgpu.js`, and Terser minifies all three. `three` stays
 * external, so the bundle still loads it through the import map. Run it with
 * `npm run build`.
 */

import terser from "@rollup/plugin-terser";
import {
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { relative, resolve, sep } from "node:path";

const APP_DIR = resolve("app");
const DOCS_DIR = resolve("docs");
const SRC_DIR = resolve(APP_DIR, "src");
// Files and folders copied from `app/` to `docs/` unchanged.
const COPIED_NAMES = [".nojekyll", "styles", "vendor"];
// The source page's script tag, and the one that replaces it in the build.
const SOURCE_SCRIPT_TAG = '<script type="module" src="src/main.js"></script>';
const BUILT_SCRIPT_TAG = '<script type="module" src="main.js"></script>';
const IMPORT_MAP_OPEN = '<script type="importmap">';
const SCRIPT_CLOSE = "</script>";
const SHADERS_PRELOAD_TAG = '<link rel="modulepreload" href="shaders.js" />';

/** Names the chunk a module belongs in, or `undefined` to leave it to Rollup.
 * The shaders chunk is the field and the two shader files, and the WebGPU
 * chunk every module of that renderer. Rollup pulls a chunk's static imports
 * in with it, unless another named chunk holds them, so a module under
 * `src/webgpu/` that imported one of `main.js`'s own would make the page load
 * the chunk at the start. */
const chunkNameOf = (id) => {
  const path = relative(SRC_DIR, id).split(sep).join("/");
  if (path.startsWith("webgpu/")) return "webgpu";
  if (
    path.startsWith("sdf/") ||
    path === "raymarch/fragment.js" ||
    path === "raymarch/vertex.js"
  ) {
    return "shaders";
  }
  return undefined;
};

/** Returns the built page: the source page, loading `main.js`, with a
 * `modulepreload` for `shaders.js`, though none for `webgpu.js`, after the
 * import map. Throws when the source page does not have the script tags it
 * expects. */
const builtIndexOf = (sourceHtml) => {
  const mapOpenIndex = sourceHtml.indexOf(IMPORT_MAP_OPEN);
  const mapCloseIndex = sourceHtml.indexOf(SCRIPT_CLOSE, mapOpenIndex);
  if (mapOpenIndex === -1 || mapCloseIndex === -1) {
    throw new Error("app/index.html has no import map");
  }
  if (!sourceHtml.includes(SOURCE_SCRIPT_TAG)) {
    throw new Error(`app/index.html has no ${SOURCE_SCRIPT_TAG}`);
  }
  const preloadIndex = mapCloseIndex + SCRIPT_CLOSE.length;
  const withPreload =
    sourceHtml.slice(0, preloadIndex) +
    `\n    ${SHADERS_PRELOAD_TAG}` +
    sourceHtml.slice(preloadIndex);
  return withPreload.replace(SOURCE_SCRIPT_TAG, BUILT_SCRIPT_TAG);
};

/** A plugin that empties `docs/` when the build starts, then copies the
 * rest of the site in once the bundle is written. */
const siteFiles = () => ({
  name: "site-files",
  buildStart() {
    rmSync(DOCS_DIR, { force: true, recursive: true });
  },
  writeBundle() {
    mkdirSync(DOCS_DIR, { recursive: true });
    for (const name of COPIED_NAMES) {
      cpSync(resolve(APP_DIR, name), resolve(DOCS_DIR, name), {
        recursive: true,
      });
    }
    const sourceHtml = readFileSync(resolve(APP_DIR, "index.html"), "utf8");
    writeFileSync(resolve(DOCS_DIR, "index.html"), builtIndexOf(sourceHtml));
  },
});

export default {
  external: ["three", /^three\/addons\//],
  input: resolve(SRC_DIR, "main.js"),
  output: {
    chunkFileNames: "[name].js",
    dir: DOCS_DIR,
    entryFileNames: "main.js",
    format: "es",
    manualChunks: chunkNameOf,
  },
  plugins: [terser(), siteFiles()],
};
