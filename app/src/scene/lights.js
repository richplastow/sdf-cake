/**
 * @fileoverview
 * The scene's lights: a key light over the viewer's right shoulder, a
 * hemisphere fill, sky above and table below, a back light behind the cake,
 * and two plate lights, behind and in front, that only metal plates see.
 * Light Mode raises their
 * intensities, and Dark Mode keeps the base ones. Each scheme tints the back
 * light and the shader's sheen.
 */

import { Color, DirectionalLight, HemisphereLight } from "three";

// The back light and the sheen take a tint per colour scheme. Light Mode
// warms them, so the chocolate keeps its warmth, and Dark Mode reddens them
// deeply, so the cake glows by a dull night light, not by a white world
// that is not there. A hex colour is sRGB, which Color converts to linear,
// the space the shader's `vec3` and the blend work in.
const DARK_MODE_BACK_LIGHT_COLOR = new Color(0x6e1c12); // a deep dull red
// In Dark Mode, the share of the red sheen and back light taken away where a
// surface is seen edge-on, which Fresnel would otherwise flare. Unitless, a
// first guess, to tune by eye; Light Mode takes none away.
const DARK_MODE_GRAZING_DIM = 0.7;
const DARK_MODE_SHEEN_TINT = new Color(0x6e1c12); // a deep dull red
const LIGHT_MODE_BACK_LIGHT_COLOR = new Color(0xffcaa6); // a reddish white
const LIGHT_MODE_SHEEN_TINT = new Color(0xffe2c4); // a warm white
// The back light, unshadowed: a rim on a dark cake, and a flat plate's
// mirror image of it at the view at load.
const BACK_LIGHT_INTENSITY = 1.2;
const BACK_LIGHT_POSITION = [-0.6, 0.45, -1]; // metres: left, above, behind
const FILL_GROUND_COLOR = 0x8c7a6b; // a warm, dark table, from below
// The fill carries a large share of the light, for a soft, diffuse look:
// with the key at 2, about as bright overall as a key of 3 and a fill of 1.
const FILL_LIGHT_INTENSITY = 1.6;
const FILL_SKY_COLOR = 0xe8e8e8; // a neutral white sky, from above
const KEY_LIGHT_COLOR = 0xfff4e6; // warm white
// The key light, gentle beside the fill, so its shading stays soft.
const KEY_LIGHT_INTENSITY = 2;
const KEY_LIGHT_POSITION = [0.5, 1, 0.8]; // metres: right, above, in front
// Light Mode multiplies the base intensities, the fill most, for a brighter,
// flatter scene. Both are unitless first guesses, to tune by eye.
const LIGHT_MODE_DIRECT_SCALE = 1.1; // the key and back lights
const LIGHT_MODE_FILL_SCALE = 1.4;
// The plate light, unshadowed and seen by metal plates alone, as the shader
// shares it out by metalness. It shines forwards from behind the cake, about
// 22 degrees up, where a flat plate seen from the view at load, 22 degrees
// above the table, mirrors it towards the viewer; a little to the right of
// centre, so it differs from the back light on the left. Unshadowed, it
// passes through the cake. The colour is the key's, in both schemes; first
// guesses, to tune by eye.
const PLATE_LIGHT_COLOR = 0xfff4e6; // warm white
const PLATE_LIGHT_INTENSITY = 2;
const PLATE_LIGHT_POSITION = [0.25, 0.4, -1]; // metres: right, above, behind
// The plate fill light, diametrically opposite the plate light and weaker,
// for the walls that face the camera, such as a tall rim: at the view at
// load a vertical wall mirrors the view down and towards the front, about
// 22 degrees below the horizon. Like the plate light, it is unshadowed,
// seen by metal plates alone, and the key's colour; a face turned from it,
// such as a flat plate's top, takes nothing from it.
const PLATE_FILL_LIGHT_INTENSITY = 0.49; // a quarter of the plate light, by eye
// metres: left, below, in front
const PLATE_FILL_LIGHT_POSITION = [-0.25, -0.4, 1];

/** #### Creates the hemisphere fill, the key, back and two plate lights
 * - The directional lights shine at their default target, the origin, where
 *   the cake sits. The shader marches the cake's own soft shadows along the
 *   key light alone: no shadow map is involved, and the back light casts
 *   none. The plate lights cast none either.
 * - The positions are relative to a viewer on the +Z side. src/main.js
 *   mounts the lights on one rig with the camera, so they keep their
 *   place beside the viewer as the cake turns. It adds the key light
 *   before the back light, the back light before the plate light and the
 *   plate light before the plate fill light, so the key is the first
 *   directional light, the one the shader shadows, and the plate light and
 *   plate fill light the third and fourth, the ones it shares out by
 *   metalness.
 * @returns The `back`, `fill`, `key`, `plate` and `plateFill` lights, to
 *   add to the scene.
 */
export const createLights = () => {
  const fill = new HemisphereLight(
    FILL_SKY_COLOR,
    FILL_GROUND_COLOR,
    FILL_LIGHT_INTENSITY,
  );
  const key = new DirectionalLight(KEY_LIGHT_COLOR, KEY_LIGHT_INTENSITY);
  key.position.set(...KEY_LIGHT_POSITION);
  const back = new DirectionalLight(
    DARK_MODE_BACK_LIGHT_COLOR,
    BACK_LIGHT_INTENSITY,
  );
  back.position.set(...BACK_LIGHT_POSITION);
  const plate = new DirectionalLight(PLATE_LIGHT_COLOR, PLATE_LIGHT_INTENSITY);
  plate.position.set(...PLATE_LIGHT_POSITION);
  const plateFill = new DirectionalLight(
    PLATE_LIGHT_COLOR,
    PLATE_FILL_LIGHT_INTENSITY,
  );
  plateFill.position.set(...PLATE_FILL_LIGHT_POSITION);
  return { back, fill, key, plate, plateFill };
};

/** #### Sets the lights and the sheen for a colour scheme blend
 * - Blends the intensities, and the back light's and the sheen's colours,
 *   in linear space, and writes the blend itself for the vignette. Allocates
 *   nothing, so it can run every frame.
 * @param lights The `back`, `fill`, `key`, `plate` and `plateFill` lights,
 *   from createLights().
 * @param blend The blend, 0 for Dark Mode to 1 for Light Mode.
 * @param uniforms The quad material's own uniforms, whose
 *   `colorSchemeBlend`, `grazingDim` and `sheenTint` this writes.
 */
export const setLightsForColorScheme = (
  { back, fill, key, plate, plateFill },
  blend,
  uniforms,
) => {
  const directScale = 1 + (LIGHT_MODE_DIRECT_SCALE - 1) * blend;
  back.intensity = BACK_LIGHT_INTENSITY * directScale;
  back.color.lerpColors(
    DARK_MODE_BACK_LIGHT_COLOR,
    LIGHT_MODE_BACK_LIGHT_COLOR,
    blend,
  );
  fill.intensity =
    FILL_LIGHT_INTENSITY * (1 + (LIGHT_MODE_FILL_SCALE - 1) * blend);
  key.intensity = KEY_LIGHT_INTENSITY * directScale;
  plate.intensity = PLATE_LIGHT_INTENSITY * directScale;
  plateFill.intensity = PLATE_FILL_LIGHT_INTENSITY * directScale;
  uniforms.colorSchemeBlend.value = blend;
  uniforms.grazingDim.value = DARK_MODE_GRAZING_DIM * (1 - blend);
  uniforms.sheenTint.value.lerpColors(
    DARK_MODE_SHEEN_TINT,
    LIGHT_MODE_SHEEN_TINT,
    blend,
  );
};
