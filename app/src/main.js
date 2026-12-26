/**
 * @fileoverview
 * Entry point: leads the visitor round the tour's pages, src/tour/pages.js,
 * from the page the location hash names, or the welcome page: a welcome dialog,
 * four cakes to guess, prompted by src/tour/guess.js, a fun-facts dialog, the
 * presentation cakes and a thank-you dialog. Draws the page's cake, or
 * nothing on a dialog's page, lit by the scene's lights, on a transparent
 * canvas, and turns it slowly like a turntable. A drag on the canvas turns and
 * tilts it, pausing the slow turn while held; the scroll wheel, a trackpad's
 * scroll or pinch, a touch screen's pinch, and a Cmd-drag up and down, or a
 * Ctrl-drag off Apple devices, zoom; a Shift-drag or a two-finger drag pans
 * the view, which may pass its limit only while held and springs back to it
 * on release; a double-click eases the drag's turn and tilt, the pan and the
 * zoom back to the view at load. The eaten slider along the bottom, Left and
 * Right, and the two arrow buttons eat the cake step by step, and from the
 * slider's ends walk on along the tour, each cake becoming the next on
 * springs, its decorations sinking away first and the next cake's dropping in
 * last, with the location hash kept in step: the Previous arrow and the Left
 * key step back to the first step and no further, and the Previous Track
 * button, `<<`, and Shift + Left walk back a page, the button showing only
 * once the slider has returned to the first step or a walk back has been
 * made. The reveal slider up the right, Up and Down take the cake
 * apart part by part, Space stops and starts the turntable, and Escape
 * hides and shows the controls. T cycles the colour scheme, System, Light,
 * Dark, kept in `localStorage`. The round Menu button at the top left, H and
 * ? open a modal Help and Settings dialog, which X closes, holding the same
 * three settings, the colour scheme, the turntable and the controls, as
 * toggles, then the rendering engine, WebGL or WebGPU, which R switches too;
 * the tour is paused while it is open. Its Download 3D model button saves the
 * cake as it stands as a GLB file, meshed by the WebGPU renderer, which it
 * loads first where WebGL draws. Its Performance button swaps it for the
 * Performance popup, which is not modal, so the tour carries on and every
 * control and key still works: in Auto the app holds the highest quality that
 * keeps about 30 frames a second, on the pages that show a cake, and in Manual
 * the visitor sets each lever: the resolution, and, for the engine drawing,
 * WebGPU's detail, src/scene/auto-detail.js, or WebGL's shadows, occlusion and
 * reflections, src/scene/auto-quality.js. Q, which no visitor is told of,
 * opens and closes that popup. Each presentation cake with a script,
 * src/tour/scripts.js, captions where its sliders are, and autoplays,
 * src/tour/autoplay.js: the visitor's own arrow or slider pauses it, and the
 * Play/Pause button at the top right, or the P key, resumes it. There the
 * visitor's moves keep to autoplay's path, src/tour/path.js, one stop at a
 * time, and a blocked one prompts the key that works. The camera stays fitted
 * to the cake. That is the whole of Presentation Mode, the only mode so far.
 *
 * The app starts in Auto, unless the page's query string names a lever, which
 * starts it in Manual, src/scene/quality.js: `detail` (`max`, `high`, `medium`
 * or `low`), `shadows`, `occlusion` and `reflections` (`max`, `half`,
 * `quarter`, `eighth` or `off`) and `resolution` (`max`, `full`,
 * `four-fifths`, `two-thirds`, `half` or `third`).
 *
 * Two renderers share the one animation loop (ADR 006), each with a canvas
 * of its own, and the loop steps everything the same way for both, but for
 * Auto, which has a controller for each, and draws each frame with one of
 * them. The WebGPU one is the default, src/scene/engine.js. Its code loads
 * when the engine is first wanted, at the start unless the query string says
 * `renderer=webgl`, and the WebGL shader compiles when that engine is first
 * wanted, so the loading screen waits on one engine alone. The WebGPU one
 * draws the cake as a mesh, or marches it as the WebGL one does where the
 * query says `view=march`. Where WebGPU is missing or fails, WebGL draws
 * instead.
 *
 * A frame of the WebGL one is one draw of the quad to the canvas, or, when a
 * soft term is asked for at a lower resolution, several passes, some to render
 * targets (src/scene/frame-passes.js, ADR 004). `split=on` asks for that split
 * frame in either mode.
 */

import {
  Group,
  MathUtils,
  NeutralToneMapping,
  PerspectiveCamera,
  Scene,
  Timer,
  WebGLRenderer,
} from "three";
import { placeDecorations, placeScatter } from "./cake/place.js";
import { RECIPES } from "./cake/recipes.js";
import { resolveRecipe } from "./cake/resolve.js";
import {
  maskResolvedCake,
  presenceMaskFor,
  revealPartsOf,
  snapRevealStop,
} from "./cake/reveal.js";
import { eatenAngleForStep, stepCountOf } from "./cake/slice.js";
import {
  cakeRaiseOf,
  distanceToFitSphereAbove,
  fitSphereOfBounds,
  reservedRaiseOf,
} from "./camera/fit.js";
import { connectDrag } from "./input/drag.js";
import {
  clampPan,
  panMetersPerPixel,
  panView,
  startViewReset,
  stepViewReset,
  turnView,
  VIEW_ZOOM_LOG_PER_PIXEL,
  zoomView,
} from "./input/view.js";
import { connectZoom } from "./input/zoom.js";
import {
  createCakeMotion,
  retargetCakeMotion,
  retargetPresence,
  retargetSlice,
  stepCakeMotion,
} from "./motion/cake-motion.js";
import { CAMERA_SPRING, createSpring, stepSpring } from "./motion/spring.js";
import { uniformVectorsOf } from "./raymarch/uniform-budget.js";
import {
  createAutoDetailState,
  qualityOfAutoDetail,
  settleAutoDetail,
  stepAutoDetail,
} from "./scene/auto-detail.js";
import {
  createAutoState,
  qualityOfAuto,
  settleAuto,
  stepAuto,
} from "./scene/auto-quality.js";
import {
  isLightSchemeOf,
  loadColorSchemeMode,
  nextColorSchemeMode,
  saveColorSchemeMode,
  stepColorSchemeBlend,
} from "./scene/color-scheme.js";
import {
  costsOfQuery,
  engineOfQuery,
  engineToDrawOf,
  viewOfQuery,
} from "./scene/engine.js";
import { framePassesOf } from "./scene/frame-passes.js";
import {
  createFrameTargets,
  drawFrame,
  isSplitSupported,
  targetOf,
} from "./scene/frame-targets.js";
import { createLights, setLightsForColorScheme } from "./scene/lights.js";
import { createRaymarchQuad } from "./scene/quad.js";
import { qualityOfQuery } from "./scene/quality.js";
import {
  createZoomState,
  drawnPixelRatioOf,
  renderScaleCeilingOf,
  renderScaleOf,
  stepLowestRatio,
} from "./scene/render-scale.js";
import { createCakeUniforms, writeCakeUniforms } from "./sdf/cake.js";
import {
  createAutoplay,
  isAtEnd,
  isEndPromptDue,
  isStartPending,
  noteRight as noteRightAtEnd,
  pause,
  play,
  progressOf,
  stepAutoplay,
  timelineOf,
} from "./tour/autoplay.js";
import { beatIndexAt } from "./tour/beats.js";
import {
  canWalkOn,
  createGuess,
  noteBlocked,
  noteReveal,
  noteRevealByVisitor,
  noteRight,
  promptOf,
  revealCapOf,
  stepGuess,
} from "./tour/guess.js";
import {
  isLastGuessPage,
  isLastPresentationPage,
  nextPageIndex,
  PAGES,
  pageIndexForHash,
  previousPageIndex,
} from "./tour/pages.js";
import {
  gateMove,
  hintOf,
  isSliderLocked,
  pathIndexOf,
  pathOf,
  startRevealMaxOf,
} from "./tour/path.js";
import { SCRIPTS } from "./tour/scripts.js";
import { connectCakeArrows } from "./ui/cake-arrows.js";
import { connectCaption } from "./ui/caption.js";
import { connectControlsToggle } from "./ui/controls-toggle.js";
import { connectDialogs } from "./ui/dialogs.js";
import { connectFavicon } from "./ui/favicon.js";
import { connectHelpDialog } from "./ui/help-dialog.js";
import { connectKeys } from "./ui/keys.js";
import {
  createLoadingState,
  spinWaitSecondsOf,
  stepLoading,
} from "./ui/loading-timing.js";
import { dismissModalByKey } from "./ui/modal.js";
import { connectPerformanceDialog } from "./ui/performance-dialog.js";
import { connectPlayButton } from "./ui/play-button.js";
import { connectPrompt } from "./ui/prompt.js";
import { connectSliders } from "./ui/sliders.js";
import { connectTooltip } from "./ui/tooltip.js";

const CAMERA_ELEVATION_RADIANS = MathUtils.degToRad(22); // above the table
// How far up the view the cake sits, as a share of the view's height,
// unitless, to leave the caption and the toolbar below it more room: less
// on a guess page, which has no caption. cakeRaiseOf() caps it where the
// view has no room above the cake.
const CAKE_RAISE_SHARE = 0.1;
const GUESS_CAKE_RAISE_SHARE = 0.05;
// The share of the view's height, from its bottom, that a captioned page
// keeps clear for the caption and the toolbar, unitless: the cake is fitted
// into the rest, and centred in it, so a wide or square view shrinks it
// rather than lets the caption cover it. At 0.2, centring raises it by a
// tenth of the height, as CAKE_RAISE_SHARE does where the view is narrow
// enough for no shrinking.
const CAPTION_RESERVE_SHARE = 0.2;
// How much further up a captioned page lifts the cake in a view as square
// as 2:3 or squarer, as a share of the view's height, unitless, since
// there the cake is shrunk to fit above the caption and still looks low.
// A narrower view is already framed as wanted. A first guess, to tune by
// eye.
const CAPTION_LIFT_SHARE = 0.03;
// The narrowest view, as width over height, that gets the lift: 2:3.
const CAPTION_LIFT_MIN_ASPECT = 2 / 3;
// How long frames must run steadily before the loading screen fades, in
// seconds, so the spinner is seen turning on after the stall.
const LOADING_HOLD_AFTER_FRAMES_SECONDS = 0.5;
// The page's age, in seconds, before the WebGL shader goes to the GPU, so
// the spinner is seen turning first: mobile GPUs freeze briefly on a
// compile. A start in WebGPU does not wait, as its pipelines are made
// without blocking the page.
const LOADING_MIN_SPIN_SECONDS = 0.8;
// The longest frame, in seconds, that counts as the GPU keeping up: the
// hold above starts only once a frame after the first comes this soon,
// as some GPUs stall for seconds on the first draw, which would otherwise
// use up the fade unseen.
const LOADING_STEADY_FRAME_SECONDS = 0.25;
const CAMERA_FAR_METERS = 10;
const CAMERA_FOV_DEGREES = 35; // vertical; Three.js takes degrees
const CAMERA_NEAR_METERS = 0.01;
const MILLISECONDS_PER_SECOND = 1000;
// Where the flames' flicker clock wraps back to 0, in seconds, so a 32-bit
// float in the shader keeps its precision: a one-frame jump in the
// flicker's phase once an hour.
const FLAME_CLOCK_WRAP_SECONDS = 3600;
// How long the frames are counted for each frame-rate figure the
// Performance popup shows, in seconds.
const FRAME_RATE_WINDOW_SECONDS = 0.5;
// How much larger than the sphere round the cake the camera fits,
// unitless, so the cake never touches the view's edge.
const FIT_MARGIN = 1.15;
// Where each dialog's button leads, by its page's `data-page` value: the
// id of the page to go to.
const DIALOG_TARGET_IDS = { "fun-facts": "pancake", thanks: "", welcome: "1" };
// How much slower the transition runs when Left walks back from a cake's
// first eaten step, or from an interlude, unitless: half speed, so twice
// as long, to show the change between cakes.
const BACK_WALK_TIME_SCALE = 0.5;
// The least radius of the sphere the camera fits, in metres, so a small
// cake looks small rather than filling the view as a large one does. Below
// every other cake's sphere, so only the honey cake's fit changes.
const MIN_FIT_RADIUS_METERS = 0.1;
const FULL_TURN_RADIANS = 2 * Math.PI;
// The slow turn of the turntable while nothing holds it: a lap in 30 s.
const IDLE_TURN_RADIANS_PER_SECOND = MathUtils.degToRad(12);
// How long Space takes to ease the slow turn to a stop, or back up to
// speed, in seconds.
const TURNTABLE_EASE_SECONDS = 0.3;
// The zoom's limits, as multiples of the fitted distance, unitless: near
// enough to see the crumb, and far enough to see the cake small in the
// view. First guesses, to tune by eye.
const MAX_ZOOM_RATIO = 3;
const MIN_ZOOM_RATIO = 0.375;
// The pan's limit, as a multiple of the radius of the sphere the camera
// fits round the cake, unitless: the view's centre never passes the cake's
// edge, on any cake.
const PAN_LIMIT_RATIO = 1;
// Caps the render scale's ceiling, in drawing-buffer pixels per reference
// CSS pixel (the CSS pixel at 100 % browser zoom), on high-density
// screens: the shader runs once per pixel of each pass, so a device pixel
// ratio of 3 costs over twice the work of 2, for detail the eye barely
// sees. At 2, the Black Forest took 24.0 ms a frame on the M4, against
// 16.7 ms at 1: Auto raises the resolution from `full` to `max`, the
// ceiling, only while frames keep about 30 a second.
const MAX_PIXEL_RATIO = 2;

// The tilt stops where the view looks straight down or straight up the
// cake's vertical axis. Past either limit, a drag right would carry the
// cake's near surface left.
const MAX_PITCH_RADIANS = Math.PI / 2 - CAMERA_ELEVATION_RADIANS;
const MIN_PITCH_RADIANS = -(Math.PI / 2 + CAMERA_ELEVATION_RADIANS);
const MAX_ZOOM_LOG = Math.log(MAX_ZOOM_RATIO);
const MIN_ZOOM_LOG = Math.log(MIN_ZOOM_RATIO);

const canvas = document.querySelector("canvas.scene");
const webgpuCanvas = document.querySelector("canvas.scene-webgpu");
const controls = document.querySelector(".controls");
const favicon = connectFavicon(document.querySelector("link[rel=icon]"));

// An `alpha` canvas clears to transparent, so the page shows through where
// the shader draws nothing. Antialiasing stays off: it smooths only the
// edges of triangles, and the quad's lie off screen.
const renderer = new WebGLRenderer({ alpha: true, antialias: false, canvas });
renderer.toneMapping = NeutralToneMapping;

const scene = new Scene();
const camera = new PerspectiveCamera(
  CAMERA_FOV_DEGREES,
  1, // replaced by the canvas's aspect before the first frame
  CAMERA_NEAR_METERS,
  CAMERA_FAR_METERS,
);
// Raised above the rig's centre on the +Z side, looking down at it.
camera.rotation.x = -CAMERA_ELEVATION_RADIANS;

// The camera and the lights ride one rig, which turns round the cake by
// the inverse of the cake's turn, so the field stays put in the shader and
// the march costs nothing more, yet the picture is the cake turning under
// lights that keep their place beside the viewer.
const rig = new Group();
const lights = createLights();
// The key, back, plate and plate fill lights are directional indices 0, 1, 2
// and 3.
rig.add(
  camera,
  lights.key,
  lights.back,
  lights.plate,
  lights.plateFill,
  lights.fill,
);
const quad = createRaymarchQuad(camera);
scene.add(rig, quad);

// The quality: the mode and every lever's level, at first what the query
// string asks for, and the passes that draw it in WebGL, both replaced
// whenever the mode or a level changes.
const hasSplitFrame = isSplitSupported(renderer);
let quality = qualityOfQuery(hasSplitFrame, location.search);
let framePasses = framePassesOf(hasSplitFrame, quality);
const frameTargets = createFrameTargets();
// Auto's controller for each engine, whose levers differ but for the
// resolution, which they share. In Auto, `autoState` holds the state of the
// one for `autoEngine`, made by the first frame that engine draws; both are
// `null` until then, and in Manual.
const autoControllers = {
  webgl: {
    createState: createAutoState,
    qualityOf: qualityOfAuto,
    settle: settleAuto,
    step: (ceiling, frameSeconds, state) =>
      stepAuto(ceiling, frameSeconds, hasSplitFrame, state),
  },
  webgpu: {
    createState: createAutoDetailState,
    qualityOf: qualityOfAutoDetail,
    settle: settleAutoDetail,
    step: stepAutoDetail,
  },
};
let autoEngine = null;
let autoState = null;

// The engine: the one wanted, which a query, R or a radio sets and Help
// shows at once, and the one that drew the last frame, `null` before the
// first, which `data-engine` on `<html>` names. They differ while the engine
// wanted is being made ready, so a switch never shows a blank canvas. Each
// engine is available until it fails, or the browser proves to lack WebGPU,
// which is for good. WebGL is ready once its shader has linked, and WebGPU
// once `webgpuRenderer` is not `null`. `webglStart` and `webgpuStart` are the
// promises of the one attempt ever made to ready each, `null` until then.
let isWebglAvailable = true;
let isWebglReady = false;
let isWebgpuAvailable = navigator.gpu !== undefined;
let engineWanted = engineOfQuery(isWebgpuAvailable, location.search);
let engineDrawing = null;
let webglStart = null;
let webgpuRenderer = null;
let webgpuStart = null;
// Whether a model is being exported, and the object URL of the last one
// offered, `null` before the first, which the next export revokes.
let isExporting = false;
let downloadUrl = null;
// Which of its views the WebGPU engine draws, and what its canvas's
// `data-detail` says, `null` until written, and its counts, such as
// `data-remesh-count`, each with no entry until written.
const webgpuView = viewOfQuery(location.search);
let shownDetail = null;
const shownCounts = {};

// Light Mode lights the scene brighter and flatter than Dark Mode. The mode,
// System, Light or Dark, is the one kept in `localStorage`, read here, before
// the shader compiles, and written to `<html>` as `data-color-scheme`, which
// the page's CSS turns into `color-scheme`; System follows the preferred
// scheme live. The blend starts at its scheme, so the page loads with no
// fade, and a switch fades it over COLOR_SCHEME_TRANSITION_SECONDS in the
// animation loop.
const darkScheme = matchMedia("(prefers-color-scheme: dark)");
let colorSchemeMode = loadColorSchemeMode(() => localStorage);
document.documentElement.dataset.colorScheme = colorSchemeMode;
// The phone's address bar takes the page's own background colour, which
// `--page-color` sets, so the CSS stays its one source. Computed style is
// read only here, on a scheme change, never per frame.
const themeColorMeta = document.querySelector('meta[name="theme-color"]');
const syncThemeColor = () => {
  themeColorMeta.content = getComputedStyle(document.body).backgroundColor;
};
syncThemeColor();
let isLightScheme = isLightSchemeOf(colorSchemeMode, darkScheme.matches);
let colorSchemeBlend = isLightScheme ? 1 : 0; // 0 Dark Mode to 1 Light Mode
darkScheme.addEventListener("change", (event) => {
  isLightScheme = isLightSchemeOf(colorSchemeMode, event.matches);
  syncThemeColor();
});
setLightsForColorScheme(lights, colorSchemeBlend, quad.material.uniforms);

/** #### Sets the colour scheme's mode
 * - Writes the mode to `<html>` and to `localStorage`, which may fail
 *   silently, so the choice then holds for the session only. The lights
 *   fade to the new scheme in the animation loop.
 * @param mode The mode, `"system"`, `"light"` or `"dark"`.
 */
const setColorSchemeMode = (mode) => {
  colorSchemeMode = mode;
  document.documentElement.dataset.colorScheme = colorSchemeMode;
  isLightScheme = isLightSchemeOf(colorSchemeMode, darkScheme.matches);
  syncThemeColor();
  saveColorSchemeMode(() => localStorage, colorSchemeMode);
};

/** Steps the colour scheme's mode: System, Light, Dark, System. */
const cycleColorScheme = () => {
  setColorSchemeMode(nextColorSchemeMode(colorSchemeMode));
};

/** #### Compiles the WebGL shader, and logs its budget
 * - Runs once, when WebGL is first wanted: at the start, or at a later
 *   switch, while the loop runs and WebGPU draws.
 * - First waits until the page is `LOADING_MIN_SPIN_SECONDS` old, if it is
 *   not already, so the spinner is seen turning before a compile that may
 *   freeze the page. The wait is a deliberate delay.
 * - Waits for the compile and link through Three.js's compileAsync(),
 *   which polls without blocking the page where the browser offers
 *   KHR_parallel_shader_compile, so the loading screen's spinner turns.
 * - Where the device can draw the split frame, compiles the variant that
 *   draws to a target too, as Three.js builds one with no tone mapping and
 *   a linear colour space. Auto or a Manual level may ask for a split frame
 *   at any moment, and a compile then would stall the page. It comes after
 *   the canvas's, so `renderer.info.programs[0]` is the canvas's.
 * - Logs the fragment uniform vectors the program uses beside the
 *   device's limit, and the time each compile and link took, in
 *   milliseconds, with `console.warn()` when the count is over. Where a
 *   program failed to link, nothing can be listed, so it logs nothing, and
 *   neither does Three.js: the caller must say so.
 * @returns Whether every program linked, `false` where the context is lost.
 */
const compileShader = async () => {
  const spinWaitSeconds = spinWaitSecondsOf({
    minSpinSeconds: LOADING_MIN_SPIN_SECONDS,
    nowSeconds: performance.now() / MILLISECONDS_PER_SECOND,
  });
  if (spinWaitSeconds > 0) {
    // A deliberate delay, not a workaround: it lets the spinner turn.
    await new Promise((resolve) => {
      setTimeout(resolve, spinWaitSeconds * MILLISECONDS_PER_SECOND);
    });
  }
  const gl = renderer.getContext();
  // Some browsers may throw from making a program on a lost context.
  if (gl.isContextLost()) return false;
  const startMs = performance.now();
  await renderer.compileAsync(scene, camera);
  const { program } = renderer.info.programs[0];
  // Reading the link status waits for any link still under way.
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
  const compileMs = Math.round(performance.now() - startMs);
  const uniforms = [];
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let index = 0; index < count; index++) {
    uniforms.push(gl.getActiveUniform(program, index));
  }
  const vectors = uniformVectorsOf(uniforms);
  const limit = renderer.capabilities.maxFragmentUniforms;
  let message =
    `Fragment uniforms: ${vectors} of ${limit} vectors; ` +
    `compiled and linked in ${compileMs} ms`;
  if (hasSplitFrame) {
    const splitStartMs = performance.now();
    renderer.setRenderTarget(targetOf("surface", frameTargets));
    await renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    const split = renderer.info.programs.at(-1).program;
    if (!gl.getProgramParameter(split, gl.LINK_STATUS)) return false;
    const splitMs = Math.round(performance.now() - splitStartMs);
    message += `, and the variant for targets in ${splitMs} ms`;
  }
  if (vectors > limit) console.warn(message);
  else console.info(message);
  return true;
};

/** #### Shows the loading screen's apology in place of its spinner, for good
 * - For a page with no engine left to draw. Brings the screen back where it
 *   has faded, and ends the loading, so it never fades again.
 */
const showLoadFailure = () => {
  isLoading = false;
  delete loading.dataset.loaded;
  loading.dataset.failed = "";
};

// The loading screen covers the page until frames come steadily from the
// engine the page starts in, or the one it falls back to. A page that starts
// in WebGL and loses its context while loading keeps the screen, with its
// apology; one that starts in WebGPU has no need of that context yet.
const loading = document.querySelector(".loading");
let isLoading = true;
const loadingState = createLoadingState({
  holdSeconds: LOADING_HOLD_AFTER_FRAMES_SECONDS,
  steadyFrameSeconds: LOADING_STEADY_FRAME_SECONDS,
});
canvas.addEventListener("webglcontextlost", () => {
  if (isLoading && engineWanted === "webgl") showLoadFailure();
});

/** #### Resolves a recipe and places its decorations
 * - Placement is deterministic, so a cake always decorates the same way.
 * @param recipe A recipe, as src/cake/recipes.js holds them.
 * @returns The resolved cake, with its `decorations`: its `slots` and its
 *   `scatter`.
 */
const resolveCake = (recipe) => {
  const cake = resolveRecipe(recipe);
  cake.decorations = {
    scatter: placeScatter(recipe),
    slots: placeDecorations(recipe),
  };
  return cake;
};

/** Gives a recipe's greatest reveal stop, the whole cake. */
const revealMaxOf = (recipe) => revealPartsOf(recipe).length - 1;

/** Tells whether a page shows a cake: a `guess` or `presentation` page. */
const isCakePage = (page) =>
  page.kind === "guess" || page.kind === "presentation";

/** Gives a `presentation` page's script, or `null` if it has none. */
const scriptFor = (page) =>
  page.kind === "presentation"
    ? (SCRIPTS.find((script) => script.pageId === page.id) ?? null)
    : null;

/** #### Gives a recipe's index in `RECIPES` for a cake page
 * - A page that shows no cake holds the current recipe, `heldIndex`.
 */
const recipeIndexOf = (page, heldIndex) =>
  isCakePage(page)
    ? RECIPES.findIndex((recipe) => recipe.id === page.id)
    : heldIndex;

// The page the hash names, and its cake at its first eaten step and its
// least reveal stop, the plate alone, in motion from load: its values are
// written into the material's own uniforms every frame. A page that shows
// no cake holds the first recipe, with nothing shown.
let pageIndex = pageIndexForHash(location.hash, PAGES);
let cakeIndex = recipeIndexOf(PAGES[pageIndex], 0);
let eatenStep = 0;
let revealStop = 0;
// The current recipe's greatest reveal stop, kept so the per-frame path
// allocates nothing.
let revealMax = revealMaxOf(RECIPES[cakeIndex]);
// The guess flow on a `guess` page, created afresh on each arrival, else
// `null`.
let guess =
  PAGES[pageIndex].kind === "guess"
    ? createGuess(isLastGuessPage(pageIndex, PAGES))
    : null;
// The current page's script, and its autoplay, created afresh on each
// arrival at a page with a script, else `null`.
let script = scriptFor(PAGES[pageIndex]);
let autoplay = script === null ? null : createAutoplay();
// The current script's autoplay path, which the visitor's moves keep to,
// built afresh on each arrival at a page with a script, else `null`.
let path = script === null ? null : pathOf(script.beats);
// The current script's timing along its path, for the Play/Pause button's
// progress ring, built afresh with the path, else `null`.
let timeline = path === null ? null : timelineOf(script.beats, path);
// The hint a blocked move shows, as hintOf() gives it, until the sliders
// next move or the page changes, else `null`.
let hint = null;
// How fast the cake's motion and the camera's fit run, unitless: 1 but
// while a walk back runs slower, until the next change.
let transitionTimeScale = 1;

/** #### Resolves a recipe at the current eaten step and reveal stop
 * - Its eaten angle is the step's, and the stop's presence mask is applied
 *   to it, so hidden parts have zero size. On a page that shows no cake,
 *   every part is hidden, the plate included.
 * @param recipe A recipe, as src/cake/recipes.js holds them.
 * @returns The resolved, masked cake, with its `decorations`.
 */
const stageCake = (recipe) => {
  const cake = resolveCake(recipe);
  cake.eatenAngleRadians = eatenAngleForStep(recipe.eaten, eatenStep);
  const mask = isCakePage(PAGES[pageIndex])
    ? presenceMaskFor(recipe, revealStop)
    : emptyMaskFor(recipe);
  return maskResolvedCake(cake, mask);
};

/** Gives a presence mask that hides every part of a recipe. */
const emptyMaskFor = (recipe) => ({
  plate: 0,
  layers: recipe.layers.map(() => 0),
  topping: 0,
  decorations: 0,
});

const motion = createCakeMotion(stageCake(RECIPES[cakeIndex]));

// The camera's distance from the rig, before the zoom, and the rig's
// height, each springing to fit the sphere round the cake's bounding
// cylinders. The rig sits on the cake's axis at the sphere's centre, so
// the camera looks at it and the turn is about the axis. Both jump to
// their targets on the first frame, and after a change under reduced
// motion.
const cameraDistance = createSpring(0);
const rigHeight = createSpring(0);
// The cake's raise up the view, as a share of its height, unitless, which
// springs between a guess page's and the others'.
const cakeRaise = createSpring(0);
// The share of the view's height kept clear along its bottom, a spring so
// a page change eases it, 0 or `CAPTION_RESERVE_SHARE`.
const bottomReserve = createSpring(0);
// The extra lift of a captioned cake in a square or wide view, as a share
// of the view's height, a spring so a resize across the aspect eases it.
const captionLift = createSpring(0);
const sphere = { centerMeters: 0, radiusMeters: 0 };
let isCameraJumping = true;

// The view a drag, a zoom, a pan and a double-click change, and its ease
// back to the view at load; done at load. The pan is the camera's offset in
// its own plane, in metres at the cake's depth: right and up.
const view = {
  panXMeters: 0,
  panYMeters: 0,
  pitchRadians: 0,
  yawRadians: 0,
  zoomLog: 0,
};
const viewReset = {
  fromPanXMeters: 0,
  fromPanYMeters: 0,
  fromPitchRadians: 0,
  fromYawRadians: 0,
  fromZoomLog: 0,
  progress: 1,
};
// The pan springs back to its limit, towards the clamped pan, kept apart
// from `view` so the view may pass the limit while held. The clamped pan is
// a scratch object, so the per-frame path allocates nothing.
const panXSpring = createSpring(0);
const panYSpring = createSpring(0);
const clampedPan = { panXMeters: 0, panYMeters: 0 };

// With reduced motion, the turntable holds still instead of turning slowly;
// a drag still turns it.
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let idleYawRadians = 0; // the slow turn's share of the cake's yaw
let isHeld = false; // a press holds the cake, which pauses the slow turn
let isTurntableOn = true; // Space stops and starts the slow turn
// How far the slow turn is through its ease, 0 stopped to 1 at full speed,
// linear in time.
let turntableShare = 1;

/** #### Sets both sliders' values and `max`es to the current cake's
 * - Tells the arrows where the sliders are, for their tooltips.
 */
const showSliders = () => {
  const lastEatenStep = stepCountOf(RECIPES[cakeIndex]) - 1;
  sliders.setEaten(eatenStep, lastEatenStep);
  arrows.setEaten(eatenStep, lastEatenStep);
  arrows.setReveal(revealStop, revealMax);
  sliders.setReveal(revealStop, revealMax);
  // On a page with a script, a slider autoplay's path leaves no way to
  // move is disabled, and with the eaten one, Next.
  const isEatenLocked =
    path !== null && isSliderLocked(eatenStep, path, revealStop, "eaten");
  sliders.setLocked(
    isEatenLocked,
    path !== null && isSliderLocked(eatenStep, path, revealStop, "reveal"),
  );
  arrows.setEatenLocked(isEatenLocked);
};

/** #### Sets the controls and the dialog to suit the current page
 * - A page that shows no cake disables the sliders and the Right arrow,
 *   and the welcome page the Left arrow too; a dialog's page shows its
 *   dialog, and every other page none.
 * - Tells the arrows the page's kind and the kinds of the pages they walk
 *   to, for their tooltips, and how it was reached, which decides whether
 *   the Previous Track button shows.
 * @param arrival How the page was reached: `"chord"` for Shift + Left,
 *   `"previous-track"` for the Previous Track button, else `"other"`.
 */
const showPageControls = (arrival) => {
  const page = PAGES[pageIndex];
  const isCake = isCakePage(page);
  sliders.setDisabled(!isCake);
  sliders.setRevealShown(isCake);
  arrows.setNextDisabled(!isCake);
  const nextIndex = nextPageIndex(pageIndex, PAGES);
  const previousIndex = previousPageIndex(pageIndex, PAGES);
  arrows.setPage({
    arrival,
    isCake,
    kind: page.kind,
    nextKind: nextIndex === null ? null : PAGES[nextIndex].kind,
    previousKind: previousIndex === null ? null : PAGES[previousIndex].kind,
  });
  arrows.setPreviousDisabled(page.kind === "welcome");
  dialogs.showDialog(
    page.kind === "welcome" ? "welcome" : isCake ? null : page.id,
  );
  syncDownloadButton();
};

/** #### Enables the Download 3D model button where a model can be made
 * - Disabled where WebGPU is not available, on a page with no cake, and
 *   while an export runs.
 */
const syncDownloadButton = () => {
  helpDialog.setDownloadDisabled(
    !isWebgpuAvailable || isExporting || !isCakePage(PAGES[pageIndex]),
  );
};

/** #### Starts the transition to a page, and writes its id as the hash
 * - A cake page's cake arrives at its first eaten step. Coming from
 *   another cake, the reveal stop snaps to the new cake's slider by
 *   snapRevealStop(), so the cake arrives taken apart as far as the last
 *   one was; coming from a page that shows no cake, it starts at stop 0,
 *   so the plate grows from nothing.
 * - On a page with a script, the reveal stop is capped by
 *   startRevealMaxOf(), so a walk back lands on autoplay's path.
 * - A page that shows no cake holds the current recipe with every part
 *   hidden, so the cake and its plate shrink away.
 * - Retargets the motion from where it is; under reduced motion the cake
 *   and the camera go straight to the new fit.
 * - A cake reached from a page with none starts Auto settling and measuring
 *   afresh, so nothing measured before is judged.
 * - The welcome page writes the bare path, with no `#`.
 * - Tells the arrows the page before the sliders' values, since the Previous
 *   Track button's state starts afresh on each page and the eaten step then
 *   adds to it.
 * @param index The page's index in `PAGES`.
 * @param timeScale How fast the transition and the camera's fit run,
 *   unitless: 1 as usual, below 1 slower.
 * @param arrival How the page was reached: `"chord"`, `"previous-track"` or
 *   `"other"`.
 */
const goToPage = (index, timeScale = 1, arrival = "other") => {
  transitionTimeScale = timeScale;
  const wasCake = isCakePage(PAGES[pageIndex]);
  const oldRevealMax = revealMax;
  pageIndex = index;
  const page = PAGES[index];
  if (!wasCake && isCakePage(page) && autoState !== null) {
    autoControllers[autoEngine].settle(autoState);
  }
  if (isCakePage(page)) {
    cakeIndex = recipeIndexOf(page, cakeIndex);
    revealMax = revealMaxOf(RECIPES[cakeIndex]);
    eatenStep = 0;
    revealStop = wasCake
      ? snapRevealStop(revealStop, oldRevealMax, revealMax)
      : 0;
  }
  guess =
    page.kind === "guess" ? createGuess(isLastGuessPage(index, PAGES)) : null;
  script = scriptFor(page);
  autoplay = script === null ? null : createAutoplay();
  path = script === null ? null : pathOf(script.beats);
  timeline = path === null ? null : timelineOf(script.beats, path);
  playButton.setProgressMarkers(timeline === null ? [] : timeline.markers);
  hint = null;
  favicon.retarget(isCakePage(page) ? RECIPES[cakeIndex] : null);
  // The cap holds on arrival too, since snapRevealStop() can give the top.
  revealStop = Math.min(revealStop, revealCapNow());
  if (path !== null) revealStop = Math.min(revealStop, startRevealMaxOf(path));
  retargetCakeMotion(motion, stageCake(RECIPES[cakeIndex]), {
    reducedMotion: reducedMotion.matches,
  });
  isCameraJumping ||= reducedMotion.matches;
  showPageControls(arrival);
  showSliders();
  writeHash();
};

/** #### Writes the current page's id as the location hash
 * - The welcome page writes the bare path, with no `#`, so a load on an
 *   unknown hash, which names the welcome page, drops it.
 * - Uses history.replaceState(), which adds no history entry and fires no
 *   `hashchange`, so browser Back leaves the app.
 */
const writeHash = () => {
  const { id } = PAGES[pageIndex];
  history.replaceState(
    null,
    "",
    id === "" ? location.pathname + location.search : `#${id}`,
  );
};

/** #### Sets the eaten step within the current cake, easing the slice
 * - Ends any hint, as the sliders have moved.
 */
const setEatenStep = (step) => {
  transitionTimeScale = 1;
  eatenStep = step;
  hint = null;
  retargetSlice(motion, eatenAngleForStep(RECIPES[cakeIndex].eaten, step), {
    reducedMotion: reducedMotion.matches,
  });
  showSliders();
};

/** #### Sets the reveal stop within the current cake, easing the parts
 * - Ends any hint, as the sliders have moved.
 */
const setRevealStop = (stop) => {
  transitionTimeScale = 1;
  revealStop = stop;
  hint = null;
  retargetPresence(motion, stageCake(RECIPES[cakeIndex]), {
    reducedMotion: reducedMotion.matches,
  });
  showSliders();
};

/** #### Steps the eaten slider, walking along the tour from its ends
 * - Past step 0 it goes to the previous page, its transition slowed by
 *   `BACK_WALK_TIME_SCALE`; past the last step, to the next page with the
 *   reveal slider at its least stop. The tour does not wrap.
 * - On a `guess` page, past the last step walks on only once canWalkOn()
 *   allows it; until then it notes the block, which prompts for Reveal.
 * @param delta The steps to move, −1 or 1.
 */
const stepEaten = (delta) => {
  const step = eatenStep + delta;
  if (step < 0) {
    const previous = previousPageIndex(pageIndex, PAGES);
    if (previous !== null) goToPage(previous, BACK_WALK_TIME_SCALE);
  } else if (step > stepCountOf(RECIPES[cakeIndex]) - 1) {
    if (guess !== null && !canWalkOn(guess)) {
      noteBlocked(guess);
      return;
    }
    const next = nextPageIndex(pageIndex, PAGES);
    if (next === null) return;
    // Walking on resets the reveal slider to its least stop, the plate
    // alone, which snapRevealStop() keeps at 0 on the next cake.
    revealStop = 0;
    goToPage(next);
  } else {
    setEatenStep(step);
  }
};

/** #### Gives the highest reveal stop allowed now
 * - On a `guess` page, revealCapOf() holds it one below the top until the
 *   visitor's first Right; elsewhere it is the top.
 */
const revealCapNow = () =>
  guess === null ? revealMax : revealCapOf(guess, revealMax);

/** #### Steps the reveal slider, doing nothing past either end or the cap
 * @param delta The stops to move, −1 or 1.
 * @returns Whether the stop changed.
 */
const stepReveal = (delta) => {
  const stop = revealStop + delta;
  if (stop < 0 || stop > revealCapNow()) return false;
  setRevealStop(stop);
  return true;
};

/** #### Gives the stops a visitor's slider move may take now
 * - On a page with a script, gateMove() keeps it to autoplay's path, one
 *   stop at a time, and a blocked move sets the hint for the key that
 *   works; elsewhere every move passes whole.
 * @param delta The stops asked for, negative for back.
 * @param slider The slider to move, `"eaten"` or `"reveal"`.
 * @returns The stops to move.
 */
const gatedDeltaOf = (delta, slider) => {
  if (path === null || delta === 0) return delta;
  const allowed = gateMove(delta, eatenStep, path, revealStop, slider);
  if (allowed === 0) hint = hintOf(delta, eatenStep, path, revealStop);
  return allowed;
};

/** #### Steps the reveal slider for the visitor's Up or Down
 * - Does nothing on a page that shows no cake. Pauses autoplay first, then
 *   keeps to autoplay's path by gatedDeltaOf(); on a `guess` page, a
 *   change is noted as the visitor's, which ends the Up prompt.
 * @param delta The stops to move, −1 or 1.
 */
const revealByVisitor = (delta) => {
  if (!isCakePage(PAGES[pageIndex])) return;
  if (autoplay !== null) pause(autoplay);
  if (gatedDeltaOf(delta, "reveal") === 0) return;
  if (stepReveal(delta) && guess !== null) noteRevealByVisitor(guess);
};

/** #### Handles the visitor's Left key
 * - Does nothing, and leaves autoplay playing, on a cake page's first
 *   eaten step: the key never walks to the previous cake, which
 *   goPreviousPage() does, for the Previous Track button and Shift + Left.
 *   Elsewhere it is goPrevious()'s.
 */
const goLeft = () => {
  if (isCakePage(PAGES[pageIndex]) && eatenStep === 0) return;
  goPrevious();
};

/** #### Handles the visitor's Previous button, and the Left key past step 0
 * - Pauses autoplay first, so a walk back leaves the page it reaches
 *   autoplaying afresh.
 * - Does nothing on the welcome page; on an interlude, goes back one page,
 *   slowly; on a cake page, steps the eaten slider back, if gatedDeltaOf()
 *   allows it. The button is disabled at the first step, and goLeft()
 *   returns there, so neither reaches the walk back that stepEaten() makes
 *   from it.
 */
const goPrevious = () => {
  if (autoplay !== null) pause(autoplay);
  const page = PAGES[pageIndex];
  if (page.kind === "welcome") return;
  if (isCakePage(page)) {
    if (gatedDeltaOf(-1, "eaten") !== 0) stepEaten(-1);
    return;
  }
  const previous = previousPageIndex(pageIndex, PAGES);
  if (previous !== null) goToPage(previous, BACK_WALK_TIME_SCALE);
};

/** #### Handles the visitor's Shift + Left and Previous Track button
 * - Pauses autoplay, then walks to the previous page, slowly, from any
 *   eaten step and past autoplay's path. Does nothing on the first page.
 * @param arrival Which of the two asked: `"chord"` or `"previous-track"`.
 */
const goPreviousPage = (arrival) => {
  if (autoplay !== null) pause(autoplay);
  const previous = previousPageIndex(pageIndex, PAGES);
  if (previous !== null) goToPage(previous, BACK_WALK_TIME_SCALE, arrival);
};

/** #### Handles the visitor's Right, by key or button
 * - Does nothing on a page that shows no cake. It is noted first: on a
 *   `guess` page, so it lifts the reveal cap; with autoplay, which it
 *   pauses, so at the end it dismisses the end prompt, and a walk on
 *   leaves the next cake autoplaying afresh. Then it steps the eaten
 *   slider, if gatedDeltaOf() allows it.
 */
const goRight = () => {
  if (!isCakePage(PAGES[pageIndex])) return;
  if (guess !== null) noteRight(guess);
  if (autoplay !== null) {
    pause(autoplay);
    noteRightAtEnd(autoplay);
  }
  if (gatedDeltaOf(1, "eaten") !== 0) stepEaten(1);
};

/** #### Gives the prompt to show now
 * - The guess flow's on a `guess` page; else a blocked move's hint; else,
 *   once autoplay's end prompt is due, `"end-last"` on the last
 *   presentation cake and `"end"` on any other; else `null`, for none.
 */
const promptKindNow = () => {
  if (guess !== null) return promptOf(guess, revealStop, revealMax);
  if (hint !== null) return hint;
  if (autoplay === null || !isEndPromptDue(autoplay)) return null;
  return isLastPresentationPage(pageIndex, PAGES) ? "end-last" : "end";
};

/** #### Gives the action the Play/Pause button takes now
 * - `"pause"` while autoplay plays short of the end; `"play"` while it is
 *   paused or at the end, where it has stopped; `null` with no autoplay,
 *   which hides the button.
 */
const playActionNow = () => {
  if (autoplay === null) return null;
  return autoplay.isPaused || isAtEnd(autoplay) ? "play" : "pause";
};

/** #### Toggles autoplay between play and pause, for the button and ‘p’
 * - Does nothing with no autoplay, where the button is hidden, nor at the
 *   end of a cake, where it is disabled.
 */
const togglePlayPause = () => {
  if (playActionNow() === null || isAtEnd(autoplay)) return;
  if (autoplay.isPaused) play(autoplay);
  else pause(autoplay);
};

/** #### Places the rig and the camera to show the view
 * - The rig stands at its sprung height, and the camera at its sprung
 *   distance times the zoom, offset by the pan along the camera's own
 *   right and up axes: the camera has a fixed rotation of −elevation about
 *   X, so its right is the rig's X, and its up is
 *   `(0, cos(elevation), −sin(elevation))`. The look direction does not
 *   change, so a pan slides the view in its plane and neither zooms nor
 *   turns it, and the rig carries the offset round with the turn.
 * - The cake's turn is its yaw about its vertical axis, then its pitch
 *   towards the viewer, as pureland-simulator's paper turns: Euler angles
 *   `(pitch, yaw, 0)` in the order `XYZ`. The rig takes the inverse,
 *   `(−pitch, −yaw, 0)` in the order `YXZ`.
 * - Allocates nothing, so it is safe on the per-frame path.
 */
const placeView = () => {
  rig.position.y = rigHeight.value;
  rig.rotation.set(
    -view.pitchRadians,
    -(view.yawRadians + idleYawRadians),
    0,
    "YXZ",
  );
  const distanceMeters = cameraDistance.value * Math.exp(view.zoomLog);
  const sinElevation = Math.sin(CAMERA_ELEVATION_RADIANS);
  const cosElevation = Math.cos(CAMERA_ELEVATION_RADIANS);
  camera.position.set(
    view.panXMeters,
    distanceMeters * sinElevation + view.panYMeters * cosElevation,
    distanceMeters * cosElevation - view.panYMeters * sinElevation,
  );
};

/** #### Pans the view by a drag, cancelling a reset under way where it is
 * - One CSS pixel moves the view by panMetersPerPixel() at the camera's
 *   distance now, zoom included, so the cake follows the pointer.
 * @param deltaXPixels The drag's change to the right, in CSS pixels.
 * @param deltaYPixels The drag's change downwards, in CSS pixels.
 */
const panBy = (deltaXPixels, deltaYPixels) => {
  viewReset.progress = 1;
  const metersPerPixel = panMetersPerPixel(
    cameraDistance.value * Math.exp(view.zoomLog),
    CAMERA_FOV_DEGREES,
    camera.view.fullHeight,
  );
  panView(deltaXPixels, deltaYPixels, metersPerPixel, view);
};

/** Zooms the view, cancelling a reset under way where it is. */
const zoomBy = (deltaZoomLog) => {
  viewReset.progress = 1;
  zoomView(deltaZoomLog, MAX_ZOOM_LOG, MIN_ZOOM_LOG, view);
};

/** #### Offsets the camera's view downwards by the cake's raise
 * - An off-centre frustum, so the cake draws higher while it still turns
 *   and zooms about its own centre.
 * - Sets the camera's aspect, and updates its inverse projection, which
 *   the quad reads by reference. Allocates nothing.
 * @param width The view's width, in CSS pixels.
 * @param height The view's height, in CSS pixels.
 */
const offsetView = (width, height) => {
  camera.setViewOffset(
    width,
    height,
    0,
    cakeRaiseOf(width, height, cakeRaise.value) +
      reservedRaiseOf(height, bottomReserve.value) +
      captionLift.value * height,
    width,
    height,
  );
};

// The reference ratio, held from the first read, then lowered by each new
// low: the ratio at 100 % browser zoom, as far as the page can tell.
let zoomState = null;

// Reads the device pixel ratio, the only place that does, and steps the
// zoom state with it.
const readPixelRatio = () => {
  const ratio = window.devicePixelRatio;
  if (zoomState === null) zoomState = createZoomState(ratio);
  stepLowestRatio(ratio, zoomState);
  return ratio;
};

// The render scale's ceiling, in pixels per reference CSS pixel: the
// reference ratio, capped. Call it after readPixelRatio().
const renderScaleCeilingNow = () =>
  renderScaleCeilingOf(zoomState.lowestRatio, MAX_PIXEL_RATIO);

// The pixel ratio to draw at for the resolution's level, in pixels per CSS
// pixel. Takes the device pixel ratio that readPixelRatio() gave.
const pixelRatioToDraw = (ratio) =>
  drawnPixelRatioOf(
    zoomState.lowestRatio,
    ratio,
    renderScaleOf(renderScaleCeilingNow(), quality.resolution),
  );

// The pixel ratio the renderer draws at, set by resize().
let drawnPixelRatio;

/** Fits the camera and both renderers to the canvas's size, in CSS pixels. */
const resize = (width, height) => {
  offsetView(width, height);
  drawnPixelRatio = pixelRatioToDraw(readPixelRatio());
  renderer.setPixelRatio(drawnPixelRatio);
  // CSS sizes the canvas, so Three.js must not set its style.
  renderer.setSize(width, height, false);
  webgpuRenderer?.resize(width, height, drawnPixelRatio);
  quad.material.uniforms.viewportAspect.value = width / height;
};

resize(canvas.clientWidth, canvas.clientHeight);
// A new size waits for the next frame, which takes it before it draws. The
// observer runs after a frame's draw and before its paint, and setting a
// canvas's size clears it, so resizing here would paint a blank frame. Until
// that frame, the CSS stretches the last picture to the new size.
const observedSize = { width: 0, height: 0 }; // CSS pixels
let isResizeDue = false;
new ResizeObserver(([entry]) => {
  observedSize.width = entry.contentRect.width;
  observedSize.height = entry.contentRect.height;
  isResizeDue = true;
}).observe(canvas);

// Checks the Performance popup's radios for the quality, and disables
// those it leaves no choice of.
const syncPerformanceDialog = () => {
  performanceDialog.sync({ isSplitSupported: hasSplitFrame, quality });
};
// Takes a new mode or levels, works out the passes that draw them, and shows
// them in the Performance popup. The next frame draws them.
const setQuality = (next) => {
  quality = next;
  framePasses = framePassesOf(hasSplitFrame, quality);
  syncPerformanceDialog();
};
// Takes a changed radio of the Performance popup. A switch to Auto starts
// afresh, at the next frame, from the levels Manual had set, and a switch to
// Manual keeps those Auto had reached.
const onQualityRadio = (name, value) => {
  if (name === "quality-mode") {
    autoEngine = null;
    autoState = null;
    setQuality({ ...quality, mode: value });
  } else {
    setQuality({ ...quality, [name]: value });
  }
};
// Checks the Help and Settings modal's radios for the app's settings.
const syncHelpDialog = () => {
  helpDialog.sync({
    controlsShown: controlsToggle.areControlsShown(),
    engine: engineWanted,
    schemeMode: colorSchemeMode,
    turntableOn: isTurntableOn,
  });
};

/** #### Gives WebGL up for good, and returns to WebGPU where it draws
 * - Says why once, with `console.warn()`, and disables the WebGL radio.
 * - With no WebGPU renderer, no engine is left, so it shows the apology.
 * @param reason Why it cannot draw, with no full stop.
 */
const giveUpWebgl = (reason) => {
  isWebglAvailable = false;
  helpDialog.disableEngine("webgl");
  console.warn(`WebGL cannot draw: ${reason}`);
  if (webgpuRenderer === null) showLoadFailure();
  else wantEngine("webgpu");
};

/** #### Gives WebGPU up for good, and returns to WebGL
 * - Says why once, with `console.info()`, as a browser without WebGPU is no
 *   fault of the page, and disables the WebGPU radio.
 * - Compiles the WebGL shader where nothing has yet. Where WebGL was given
 *   up before, no engine is left, so it shows the apology.
 * @param reason Why it cannot draw, with no full stop.
 */
const giveUpWebgpu = (reason) => {
  isWebgpuAvailable = false;
  webgpuRenderer = null;
  helpDialog.disableEngine("webgpu");
  syncDownloadButton();
  console.info(`WebGPU is not available: ${reason}`);
  if (isWebglAvailable) wantEngine("webgl");
  else showLoadFailure();
};

/** #### Compiles the WebGL shader, which readies the engine or gives it up
 * - A compile throws where the context is lost part way through it, as
 *   Three.js then has no shader or no program to work on.
 */
const loadWebglShader = async () => {
  let reason = "its shader did not compile and link";
  try {
    isWebglReady = await compileShader();
  } catch (error) {
    reason = error.message;
  }
  if (!isWebglReady) giveUpWebgl(reason);
};

// Writes the WebGPU renderer's counts to its canvas, where they have changed.
const showCounts = () => {
  const { counts } = webgpuRenderer;
  for (const name in counts) {
    if (counts[name] === shownCounts[name]) continue;
    shownCounts[name] = counts[name];
    webgpuCanvas.dataset[name] = counts[name];
  }
};

// Writes the level of detail drawn to the WebGPU canvas, where it has changed.
// The march view draws none, so it leaves the attribute unset.
const showDetail = () => {
  if (webgpuView !== "mesh" || quality.detail === shownDetail) return;
  shownDetail = quality.detail;
  webgpuCanvas.dataset.detail = shownDetail;
};

/** #### Loads the WebGPU renderer's code and makes the renderer
 * - Its first frame is the next one the loop draws while WebGPU is wanted.
 * - A failure at any point gives WebGPU up, whichever engine is wanted by
 *   then; so does a later loss of the device.
 */
const loadWebgpuRenderer = async () => {
  try {
    const { createWebgpuRenderer } = await import("./webgpu/renderer.js");
    const loaded = await createWebgpuRenderer({
      camera,
      canvas: webgpuCanvas,
      costs: costsOfQuery(location.search),
      detail: quality.detail,
      lights,
      onDeviceLost: (message) => {
        if (isWebgpuAvailable) giveUpWebgpu(`the device was lost, ${message}`);
      },
      scene,
      uniforms: quad.material.uniforms,
      view: webgpuView,
    });
    // The device may have been lost while the pipelines were being made.
    if (!isWebgpuAvailable) return;
    loaded.resize(
      camera.view.fullWidth,
      camera.view.fullHeight,
      drawnPixelRatio,
    );
    webgpuCanvas.dataset.view = webgpuView;
    webgpuRenderer = loaded;
    showCounts();
  } catch (error) {
    if (isWebgpuAvailable) giveUpWebgpu(error.message);
  }
};

/** #### Asks for an engine, which the loop draws with once it is ready
 * - Does nothing for an engine that is not available.
 * - Starts readying it the first time. The engine wanted is set before that,
 *   so a start that fails at once can set it back.
 * @param engine The engine, as `ENGINES` in src/scene/engine.js names them.
 */
const wantEngine = (engine) => {
  if (!(engine === "webgl" ? isWebglAvailable : isWebgpuAvailable)) return;
  engineWanted = engine;
  syncHelpDialog();
  if (engine === "webgl") webglStart ??= loadWebglShader();
  else webgpuStart ??= loadWebgpuRenderer();
};

/** #### Offers a file for download, by a temporary link
 * - The object URL is revoked when the next file replaces it, not at once:
 *   the browser starts the download after click() returns, and only a request
 *   already started outlives revocation, https://w3c.github.io/FileAPI/.
 * @param buffer The file's ArrayBuffer, a GLB.
 * @param fileName The name to save it as.
 */
const offerDownload = (buffer, fileName) => {
  if (downloadUrl !== null) URL.revokeObjectURL(downloadUrl);
  downloadUrl = URL.createObjectURL(
    new Blob([buffer], { type: "model/gltf-binary" }),
  );
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = fileName;
  link.click();
};

/** #### Downloads the cake as it stands as a GLB file
 * - The page's id and a copy of the cake's values are taken at the click, and
 *   the file is made from the copy, so a visitor who walks on changes
 *   nothing. The copy's topping is opaque.
 * - In WebGL it first loads the WebGPU renderer, leaving the engine wanted,
 *   and so the picture, as it was.
 * - Auto judges no frame while it runs, and settles after.
 * - A failure downloads nothing, and says why once, with `console.error()`.
 */
const downloadModel = async () => {
  const page = PAGES[pageIndex];
  if (!isWebgpuAvailable || isExporting || !isCakePage(page)) return;
  const values = createCakeUniforms();
  writeCakeUniforms(values, motion.values);
  values.toppingTranslucency.value = 0;
  isExporting = true;
  syncDownloadButton();
  try {
    webgpuStart ??= loadWebgpuRenderer();
    await webgpuStart;
    if (webgpuRenderer === null) throw new Error("WebGPU is not available");
    const buffer = await webgpuRenderer.exportGlb(values);
    if (buffer !== null) offerDownload(buffer, `sdf-cake-${page.id}.glb`);
  } catch (error) {
    console.error(`The 3D model was not downloaded: ${error.message}`);
  } finally {
    isExporting = false;
    syncDownloadButton();
    if (autoState !== null) autoControllers[autoEngine].settle(autoState);
  }
};

const tooltip = connectTooltip(controls);
// The same test the CSS uses to show a prompt's touch wording.
const touchScreen = matchMedia("(hover: none) and (pointer: coarse)");
// The Help and Settings modal's radios call the same code as their keys.
const helpDialog = connectHelpDialog({
  isTouch: () => touchScreen.matches,
  onClose: tooltip.hide,
  onControlsChange: (shown) => controlsToggle.setControlsShown(shown),
  onDownload: downloadModel,
  onEngineChange: wantEngine,
  onOpen: tooltip.hide,
  onPerformance: () => performanceDialog.open(),
  onSchemeChange: setColorSchemeMode,
  onTurntableChange: (on) => {
    isTurntableOn = on;
  },
  tooltip,
});
const performanceDialog = connectPerformanceDialog({
  isTouch: () => touchScreen.matches,
  onChange: onQualityRadio,
  onClose: tooltip.hide,
  onOpen: tooltip.hide,
  tooltip,
});
syncPerformanceDialog();
const controlsToggle = connectControlsToggle({ onChange: syncHelpDialog });

// The Menu button is inert for the wait, so no dialog opens over the loading
// screen. The page waits on the engine it starts in, and only that one:
// nothing below runs, no other listener, dialog or autoplay, until it can
// draw, or has failed.
const menuButton = document.querySelector(".menu-button");
menuButton.inert = true;
if (isWebgpuAvailable) wantEngine(engineWanted);
else giveUpWebgpu("the browser does not offer it");
if (engineWanted === "webgpu") await webgpuStart;
// Not `else`: a WebGPU start that fails has fallen back by now.
if (engineWanted === "webgl") await webglStart;
menuButton.inert = false;

// A drag turns the cake; with Shift held it pans the view, and with the
// modifier held, Cmd on Apple devices and Ctrl on others, it zooms by its up
// and down, Shift winning over the modifier. Each cancels a reset under way
// where it is. A pinch zooms by the fingers' spread, so the cake keeps pace
// with them, and pans by their midpoint's move. Both canvases take the same
// input, though only the one shown receives any.
const dragHandlers = {
  onDrag: (deltaXPixels, deltaYPixels, isModified, isShifted) => {
    if (isShifted) {
      panBy(deltaXPixels, deltaYPixels);
      return;
    }
    if (isModified) {
      zoomBy(deltaYPixels * VIEW_ZOOM_LOG_PER_PIXEL);
      return;
    }
    viewReset.progress = 1;
    turnView(
      deltaXPixels,
      deltaYPixels,
      MAX_PITCH_RADIANS,
      MIN_PITCH_RADIANS,
      view,
    );
  },
  onHold: () => {
    isHeld = true;
  },
  onPinch: (spreadRatio, midDeltaXPixels, midDeltaYPixels) => {
    zoomBy(-Math.log(spreadRatio));
    panBy(midDeltaXPixels, midDeltaYPixels);
  },
  onRelease: () => {
    isHeld = false;
  },
};
for (const element of [canvas, webgpuCanvas]) {
  connectDrag(element, dragHandlers);
  connectZoom(element, zoomBy);
  element.addEventListener("dblclick", () => startViewReset(viewReset, view));
}

// The sliders' `input` events, from a key, a click or a drag, retarget
// within the cake; neither walks to another cake. Only the visitor fires
// them, so each pauses autoplay first, and a reveal change is noted as the
// visitor's. On a `guess` page, an eaten change counts as a Right, so it
// lifts the reveal cap. On a page with a script, gatedDeltaOf() takes each
// event at most one stop along autoplay's path. A click or drag past the
// reveal cap or the path snaps the slider back.
const sliders = connectSliders(controls, {
  onEaten: (input) => {
    if (guess !== null) noteRight(guess);
    if (autoplay !== null) pause(autoplay);
    const step = eatenStep + gatedDeltaOf(input - eatenStep, "eaten");
    if (step === eatenStep) {
      showSliders();
      return;
    }
    setEatenStep(step);
  },
  onReveal: (input) => {
    if (autoplay !== null) pause(autoplay);
    const stop = Math.min(
      revealStop + gatedDeltaOf(input - revealStop, "reveal"),
      revealCapNow(),
    );
    if (stop === revealStop) {
      showSliders();
      return;
    }
    setRevealStop(stop);
    if (guess !== null) noteRevealByVisitor(guess);
  },
});

// The arrow keys on the welcome page and the interludes are gated here,
// since src/ui/keys.js cancels them before any dialog sees them.
connectKeys({
  isModalOpen: () => helpDialog.isOpen(),
  isPopupFocused: () => performanceDialog.hasFocus(),
  onDismiss: dismissModalByKey,
  onDown: () => revealByVisitor(-1),
  onEngineToggle: () => {
    wantEngine(engineWanted === "webgpu" ? "webgl" : "webgpu");
  },
  onHelp: () => helpDialog.open(),
  onLeft: () => {
    arrows.pressPrevious();
    goLeft();
  },
  onPerformanceToggle: () => {
    // A popup still closing counts as closed, so this opens it again.
    if (performanceDialog.isOpen()) performanceDialog.close();
    else performanceDialog.open();
  },
  onPlayPause: () => {
    playButton.pressPlayButton();
    togglePlayPause();
  },
  onPreviousPage: () => {
    arrows.pressPreviousTrack();
    goPreviousPage("chord");
  },
  onRight: () => {
    arrows.pressNext();
    goRight();
  },
  onSchemeCycle: () => {
    cycleColorScheme();
    syncHelpDialog();
  },
  onSpace: () => {
    isTurntableOn = !isTurntableOn;
    syncHelpDialog();
  },
  onUp: () => revealByVisitor(1),
});
const arrows = connectCakeArrows(controls, {
  isTouch: () => touchScreen.matches,
  onNext: goRight,
  onPrevious: goPrevious,
  onPreviousTrack: () => goPreviousPage("previous-track"),
  tooltip,
});
const dialogs = connectDialogs({
  onButton: (pageKey) => {
    goToPage(pageIndexForHash(DIALOG_TARGET_IDS[pageKey], PAGES));
  },
});
const tourPrompt = connectPrompt({
  onReveal: () => {
    if (guess !== null) noteReveal(guess);
  },
});
const caption = connectCaption();
// The Play/Pause button takes the action it shows, as ‘p’ does: Play
// resumes autoplay from the beat the sliders are at, and Pause pauses it.
const playButton = connectPlayButton(controls, {
  isTouch: () => touchScreen.matches,
  onPress: togglePlayPause,
  tooltip,
});
playButton.setProgressMarkers(timeline === null ? [] : timeline.markers);
showPageControls("other");
showSliders();
writeHash();
// The viewer editing the hash in the URL starts a transition to the page
// it names; history.replaceState() fires no `hashchange`, so the tour's
// own writes never reach here.
window.addEventListener("hashchange", () => {
  goToPage(pageIndexForHash(location.hash, PAGES));
});

/** #### Springs the pan back to its limit while nothing holds the view
 * - The limit is `PAN_LIMIT_RATIO` times the fitted sphere's radius, so it
 *   follows the cake: a pan beyond a shrinking cake's limit eases in, and a
 *   page that shows no cake, whose sphere has radius 0, eases the pan to
 *   the centre.
 * - Runs only while no press holds the cake and no reset runs, and mirrors
 *   the view's pan into the springs every frame, so a drag, a pan and a
 *   reset own the pan the rest of the time, and a hold passes the limit
 *   freely. Uses `CAMERA_SPRING`.
 * - Allocates nothing, so it is safe on the per-frame path.
 * @param deltaSeconds The time elapsed since the last frame, in seconds.
 */
const stepPanSnapback = (deltaSeconds) => {
  clampPan(clampedPan, PAN_LIMIT_RATIO * sphere.radiusMeters, view);
  panXSpring.value = view.panXMeters;
  panYSpring.value = view.panYMeters;
  panXSpring.target = clampedPan.panXMeters;
  panYSpring.target = clampedPan.panYMeters;
  if (isHeld || viewReset.progress < 1) {
    panXSpring.velocity = 0;
    panYSpring.velocity = 0;
    return;
  }
  stepSpring(panXSpring, CAMERA_SPRING, deltaSeconds);
  stepSpring(panYSpring, CAMERA_SPRING, deltaSeconds);
  view.panXMeters = panXSpring.value;
  view.panYMeters = panYSpring.value;
};

/** #### Steps the camera's springs towards the fit of the cake's values
 * - The distance fits the sphere round the bounding cylinders, grown by
 *   `FIT_MARGIN`, to the canvas's aspect; the rig's height is the
 *   sphere's centre; the cake's raise is the page's, and offsets the
 *   view.
 * - Allocates nothing, so it is safe on the per-frame path.
 * @param deltaSeconds The time elapsed since the last frame, in seconds.
 */
const stepCameraFit = (deltaSeconds) => {
  fitSphereOfBounds(motion.values.bounds, sphere);
  // A captioned page keeps a band clear along the bottom and fits the cake
  // above it; other pages raise it by a share, which a narrow view caps.
  const isCaptioned = script !== null;
  bottomReserve.target = isCaptioned ? CAPTION_RESERVE_SHARE : 0;
  captionLift.target =
    isCaptioned && camera.aspect >= CAPTION_LIFT_MIN_ASPECT
      ? CAPTION_LIFT_SHARE
      : 0;
  cameraDistance.target = distanceToFitSphereAbove(
    camera.aspect,
    CAMERA_FOV_DEGREES,
    FIT_MARGIN * Math.max(sphere.radiusMeters, MIN_FIT_RADIUS_METERS),
    bottomReserve.target,
  );
  rigHeight.target = sphere.centerMeters;
  cakeRaise.target = isCaptioned
    ? 0
    : PAGES[pageIndex].kind === "guess"
      ? GUESS_CAKE_RAISE_SHARE
      : CAKE_RAISE_SHARE;
  if (isCameraJumping) {
    isCameraJumping = false;
    cameraDistance.value = cameraDistance.target;
    cameraDistance.velocity = 0;
    rigHeight.value = rigHeight.target;
    rigHeight.velocity = 0;
    cakeRaise.value = cakeRaise.target;
    cakeRaise.velocity = 0;
    bottomReserve.value = bottomReserve.target;
    bottomReserve.velocity = 0;
    captionLift.value = captionLift.target;
    captionLift.velocity = 0;
  } else {
    stepSpring(cameraDistance, CAMERA_SPRING, deltaSeconds);
    stepSpring(rigHeight, CAMERA_SPRING, deltaSeconds);
    stepSpring(cakeRaise, CAMERA_SPRING, deltaSeconds);
    stepSpring(bottomReserve, CAMERA_SPRING, deltaSeconds);
    stepSpring(captionLift, CAMERA_SPRING, deltaSeconds);
  }
  offsetView(camera.view.fullWidth, camera.view.fullHeight);
};

// The frames drawn since the frame rate was last worked out, and the time
// they took, in seconds.
let countedFrames = 0;
let countedSeconds = 0;

/** #### Counts a frame towards the frame rate the Performance popup shows
 * - At the end of each `FRAME_RATE_WINDOW_SECONDS` it starts the count
 *   afresh, and writes the rate while the popup is open.
 * @param deltaSeconds The time the frame took, in seconds.
 */
const countFrame = (deltaSeconds) => {
  countedFrames++;
  countedSeconds += deltaSeconds;
  if (countedSeconds < FRAME_RATE_WINDOW_SECONDS) return;
  if (performanceDialog.isOpen()) {
    performanceDialog.showFrameRate(
      Math.round(countedFrames / countedSeconds),
    );
  }
  countedFrames = 0;
  countedSeconds = 0;
};

const timer = new Timer();
timer.connect(document); // no jump after the tab is hidden and shown again
const renderFrame = (timestampMs) => {
  timer.update(timestampMs);
  const deltaSeconds = timer.getDelta();
  if (isResizeDue) {
    isResizeDue = false;
    resize(observedSize.width, observedSize.height);
  }
  // The Help and Settings modal pauses all that moves by itself: the colour
  // scheme's blend, the favicon, Auto, the frame-rate count and the loading
  // screen keep real time, so a change made in the modal still shows behind
  // it. The Performance popup pauses nothing.
  const pausedDeltaSeconds = helpDialog.isOpen() ? 0 : deltaSeconds;
  const easeStep = pausedDeltaSeconds / TURNTABLE_EASE_SECONDS;
  turntableShare = isTurntableOn
    ? Math.min(turntableShare + easeStep, 1)
    : Math.max(turntableShare - easeStep, 0);
  if (!reducedMotion.matches && !isHeld) {
    // Turns the cake clockwise, seen from above, at a speed eased in and
    // out by smoothstep as Space stops and starts it.
    const s = turntableShare;
    const turnRadians =
      IDLE_TURN_RADIANS_PER_SECOND * s * s * (3 - 2 * s) * pausedDeltaSeconds;
    idleYawRadians = (idleYawRadians - turnRadians) % FULL_TURN_RADIANS;
  }
  // The flames flicker even while the cake is held, and stand still under
  // reduced motion, as the cake does.
  if (!reducedMotion.matches) {
    const flameSeconds = quad.material.uniforms.flameSeconds;
    flameSeconds.value =
      (flameSeconds.value + pausedDeltaSeconds) % FLAME_CLOCK_WRAP_SECONDS;
  }
  // The guess flow steps the reveal slider up by itself, never as the
  // visitor, and shows the prompt it calls for.
  if (guess !== null && stepGuess(guess, pausedDeltaSeconds, revealStop)) {
    stepReveal(1);
  }
  // Autoplay moves the sliders through the setters, never as the visitor,
  // so its own moves never pause it.
  if (autoplay !== null) {
    const move = stepAutoplay(
      autoplay,
      script.beats,
      pausedDeltaSeconds,
      eatenStep,
      revealStop,
    );
    if (move === "eaten") setEatenStep(eatenStep + 1);
    else if (move === "reveal") setRevealStop(revealStop + 1);
    else if (move === "play") {
      // The page presses Play itself, so the button visibly toggles.
      playButton.pressPlayButton();
      play(autoplay);
    }
  }
  tourPrompt.showPrompt(promptKindNow(), PAGES[pageIndex].cakeName);
  arrows.setRevealNeeded(guess !== null && !guess.isRevealed);
  // A page shows no caption until its automatic start has played or the
  // visitor has acted, and none while its end prompt shows.
  caption.showCaption(
    autoplay !== null && (isStartPending(autoplay) || isEndPromptDue(autoplay))
      ? null
      : script,
    script === null ? 0 : beatIndexAt(script.beats, eatenStep, revealStop),
  );
  playButton.showPlayButton(
    playActionNow(),
    autoplay !== null && isAtEnd(autoplay),
  );
  // The progress ring shows while autoplay plays, up to the end prompt.
  const isProgressShown =
    autoplay !== null && !autoplay.isPaused && !isEndPromptDue(autoplay);
  playButton.showProgress(
    isProgressShown
      ? progressOf(autoplay, pathIndexOf(eatenStep, path, revealStop), timeline)
      : -1,
  );
  colorSchemeBlend = stepColorSchemeBlend(
    colorSchemeBlend,
    deltaSeconds,
    isLightScheme,
  );
  setLightsForColorScheme(lights, colorSchemeBlend, quad.material.uniforms);
  favicon.step(deltaSeconds);
  stepCakeMotion(motion, transitionTimeScale * pausedDeltaSeconds);
  writeCakeUniforms(quad.material.uniforms, motion.values);
  stepCameraFit(transitionTimeScale * pausedDeltaSeconds);
  stepViewReset(pausedDeltaSeconds, viewReset, view);
  stepPanSnapback(pausedDeltaSeconds);
  placeView();
  // In Auto, the levels follow the frame time once the loading screen has
  // begun to fade, so the first draw's stall never counts, and only on a
  // page with a cake, as a page without one costs too little to judge by.
  // Setting the pixel ratio resizes, and so clears, the canvas, so it comes
  // before the frame is drawn. The first frame an engine draws makes its
  // controller a state from the levels the other reached, already settling, as
  // the time it would judge is the other's. While the engine wanted is still
  // being made the levels hold: its compiling slows the frames for a reason
  // that will pass. An export does the same.
  const engine = engineToDrawOf(
    engineWanted,
    isWebglReady,
    webgpuRenderer !== null,
  );
  const isAutoDue = quality.mode === "auto" && engine === engineWanted;
  if (isAutoDue && engine !== autoEngine) {
    autoEngine = engine;
    autoState = autoControllers[engine].createState(quality);
  }
  const pixelRatio = readPixelRatio();
  if (
    isAutoDue &&
    !isLoading &&
    !isExporting &&
    isCakePage(PAGES[pageIndex]) &&
    autoControllers[engine].step(
      renderScaleCeilingNow(),
      deltaSeconds,
      autoState,
    )
  ) {
    setQuality({ ...quality, ...autoControllers[engine].qualityOf(autoState) });
  }
  const nextPixelRatio = pixelRatioToDraw(pixelRatio);
  if (nextPixelRatio !== drawnPixelRatio) {
    drawnPixelRatio = nextPixelRatio;
    renderer.setPixelRatio(nextPixelRatio);
    webgpuRenderer?.resize(
      camera.view.fullWidth,
      camera.view.fullHeight,
      nextPixelRatio,
    );
  }
  countFrame(deltaSeconds);
  if (engine === "webgpu") {
    webgpuRenderer.setDetail(quality.detail);
    webgpuRenderer.draw(deltaSeconds);
    // A frame that bakes a face's textures is slow by design, and only once
    // the cake comes to rest: judged, it would undo every raise.
    if (
      autoState !== null &&
      autoEngine === "webgpu" &&
      webgpuRenderer.counts.bakeCount !== shownCounts.bakeCount
    ) {
      autoControllers.webgpu.settle(autoState);
    }
    showCounts();
    showDetail();
  } else if (engine === "webgl") {
    drawFrame(
      camera,
      framePasses,
      renderer,
      scene,
      frameTargets,
      quad.material.uniforms,
    );
  }
  // Written after the draw, so the canvas it shows already holds a picture.
  // With no engine ready, the last one's picture stands.
  if (engine !== null && engine !== engineDrawing) {
    engineDrawing = engine;
    document.documentElement.dataset.engine = engine;
  }
  // The loading screen stays until the engine wanted draws: the one the page
  // starts in, or the one it has fallen back to.
  if (
    isLoading &&
    engine === engineWanted &&
    stepLoading(loadingState, deltaSeconds)
  ) {
    isLoading = false;
    loading.dataset.loaded = "";
  }
};
// One loop, whichever engine draws, unless neither can.
if (isWebglReady || webgpuRenderer !== null) {
  renderer.setAnimationLoop(renderFrame);
}
