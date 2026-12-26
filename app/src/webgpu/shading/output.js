/** #### The WGSL that ends a pixel: the vignette, tone mapping and encoding
 * - Mirrors src/raymarch/vignette.js and the end of main() in
 *   src/raymarch/fragment.js, with the Three.js chunks they include, ported
 *   from the pinned release's unminified source, each citing its chunk.
 * - outputColorOf() ends a hit's light and a flame's, and emptyColorAt()
 *   gives a pixel whose ray misses the cake.
 * - The vignette is a photographic darkening in Light Mode and a reddish
 *   glow in Dark Mode, and fades between the two with the colour scheme
 *   blend. The cake takes it as `colour * exposure + glow` in linear light.
 *   The canvas stays transparent, so where a ray misses the cake,
 *   vignetteBackdrop() gives the premultiplied colour that, composited over
 *   the assumed page colour, gives the vignetted page.
 * - A pixel's place comes in twice: `ndc`, its normalised device
 *   coordinates, -1 to 1 across the viewport, y up; and `position`, its
 *   place on the canvas in pixels, the first two numbers of the fragment
 *   shader's position, which only the dithering reads.
 * - Needs uniformsWgsl and primitivesWgsl, which declares `PI`, beside it.
 */
export const outputWgsl = /* wgsl */ `
  // GLSL's mod(), which floors where WGSL's % truncates.
  fn modFloor(x: f32, y: f32) -> f32 {
    return x - y * floor(x / y);
  }

  // A hash of a pixel's place, 0 to 1, from
  // https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/common.glsl.js
  fn rand(uv: vec2f) -> f32 {
    const a = 12.9898;
    const b = 78.233;
    const c = 43758.5453;
    let dt = dot(uv, vec2f(a, b));
    let sn = modFloor(dt, PI);
    return fract(sin(sn) * c);
  }

  // Shifts an encoded colour by up to half a step of 8 bits, by the pixel's
  // place, so a slow gradient does not band, from
  // https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/dithering_pars_fragment.glsl.js
  fn dithering(color: vec3f, position: vec2f) -> vec3f {
    let gridPosition = rand(position);
    const shift = vec3f(0.25 / 255.0, -0.25 / 255.0, 0.25 / 255.0);
    return color + mix(2.0 * shift, -2.0 * shift, gridPosition);
  }

  // Decodes an sRGB colour to linear light, from
  // https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/colorspace_pars_fragment.glsl.js
  fn sRGBTransferEOTF(color: vec3f) -> vec3f {
    return select(
      pow(color * 0.9478672986 + vec3f(0.0521327014), vec3f(2.4)),
      color * 0.0773993808,
      color <= vec3f(0.04045)
    );
  }

  // Encodes a linear colour as sRGB, from
  // https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/colorspace_pars_fragment.glsl.js
  fn sRGBTransferOETF(color: vec3f) -> vec3f {
    return select(
      pow(color, vec3f(0.41666)) * 1.055 - vec3f(0.055),
      color * 12.92,
      color <= vec3f(0.0031308)
    );
  }

  // Compresses a linear colour's brightest light into the display's range,
  // at an exposure of 1, from
  // https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/tonemapping_pars_fragment.glsl.js
  fn NeutralToneMapping(color: vec3f) -> vec3f {
    const StartCompression = 0.8 - 0.04;
    const Desaturation = 0.15;
    let x = min(color.r, min(color.g, color.b));
    let offset = select(0.04, x - 6.25 * x * x, x < 0.08);
    let offsetColor = color - offset;
    let peak = max(offsetColor.r, max(offsetColor.g, offsetColor.b));
    if (peak < StartCompression) { return offsetColor; }
    const d = 1.0 - StartCompression;
    let newPeak = 1.0 - d * d / (peak + d - StartCompression);
    let compressed = offsetColor * (newPeak / peak);
    let g = 1.0 - 1.0 / (Desaturation * (peak - newPeak) + 1.0);
    return mix(compressed, vec3f(newPeak), g);
  }

  // The vignette's tuning values, to tune by eye. The band's width, and the
  // corner radius of the box it hugs, in half the viewport's short side.
  const VIGNETTE_WIDTH = 0.4;
  const VIGNETTE_CORNER_RADIUS = 0.5;
  // How far the band's outer edge lies beyond the viewport's edge, in half
  // the viewport's short side: 0.0 puts full strength at the viewport's
  // edge, and more pushes the band outwards, so less of it shows and what
  // shows hugs the edges. One per scheme, blended like the strengths.
  const LIGHT_MODE_VIGNETTE_OUTSET = 0.0;
  const DARK_MODE_VIGNETTE_OUTSET = 0.15;
  // Light Mode's exposure at the band's edge, a linear multiplier, unitless.
  const LIGHT_MODE_VIGNETTE_EDGE_EXPOSURE = 0.75;
  // Dark Mode's glow at the band's edge, linear radiance added.
  const DARK_MODE_VIGNETTE_GLOW = vec3f(0.004, 0.002, 0.002);

  // The page's colour in each scheme, sRGB, unitless: #181818 and #eeeeee,
  // as --page-color in styles/main.css sets them. CSS cannot read a WGSL
  // constant, so that custom property names this file in its comment, and
  // the copies are changed together. Both stay below 1.0, so
  // vignetteBackdrop() may divide by 1.0 minus either.
  const DARK_PAGE_COLOR_SRGB = vec3f(24.0 / 255.0);
  const LIGHT_PAGE_COLOR_SRGB = vec3f(238.0 / 255.0);

  // The vignette's weight at a pixel, from 0.0 beyond the band to 1.0 at its
  // outer edge: a smoothstep over the rounded-box distance from the pixel to
  // an inner box, in half the viewport's short side. The inner box lies
  // VIGNETTE_WIDTH inside the band's outer edge, which lies the scheme's
  // outset beyond the viewport's edge, with the corner radius clamped to its
  // short half-size so it stays valid. So the band is as wide in pixels
  // along every edge and stays at its peak in the corners; at an outset of
  // 0.0 it reaches 1.0 at the middle of each edge. The rounded box is iq's,
  // from https://iquilezles.org/articles/distfunctions2d/.
  fn vignetteWeight(ndc: vec2f) -> f32 {
    let viewportHalf =
      vec2f(frame.viewportAspect, 1.0) / min(frame.viewportAspect, 1.0);
    let outset = mix(
      DARK_MODE_VIGNETTE_OUTSET,
      LIGHT_MODE_VIGNETTE_OUTSET,
      frame.colorSchemeBlend
    );
    let innerHalf = viewportHalf - VIGNETTE_WIDTH + outset;
    let radius = min(VIGNETTE_CORNER_RADIUS, min(innerHalf.x, innerHalf.y));
    let q = abs(ndc) * viewportHalf - innerHalf + radius;
    let d = length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - radius;
    return smoothstep(0.0, VIGNETTE_WIDTH, d);
  }

  // The linear multiplier at weight t: 1.0 in the middle, falling towards
  // LIGHT_MODE_VIGNETTE_EDGE_EXPOSURE as the weight and the blend rise.
  fn vignetteExposure(t: f32) -> f32 {
    return mix(
      1.0,
      LIGHT_MODE_VIGNETTE_EDGE_EXPOSURE,
      t * frame.colorSchemeBlend
    );
  }

  // The linear radiance added at weight t, rising to DARK_MODE_VIGNETTE_GLOW
  // as the weight rises and the blend falls.
  fn vignetteGlow(t: f32) -> vec3f {
    return DARK_MODE_VIGNETTE_GLOW * t * (1.0 - frame.colorSchemeBlend);
  }

  // The premultiplied colour for a pixel where the ray misses the cake.
  // Beyond the band it is vec4f(0.0), so the page shows through unchanged.
  // Inside it, the target is the assumed page colour, linearised, exposed
  // and glowed, then encoded to sRGB and dithered: te. The canvas is
  // premultiplied, so its colour must not exceed its alpha. So the alpha is
  // the least that holds both bounds, for each channel c: 1.0 - te / page
  // keeps the colour at or above 0.0 (a darkening), and
  // (te - page) / (1.0 - page) keeps it at or below the alpha (a glow). The
  // colour is then te - (1.0 - alpha) * page, and composited over the page
  // it equals te exactly. The clamps absorb rounding. These paths skip tone
  // mapping: the page is a display colour.
  fn vignetteBackdrop(ndc: vec2f, position: vec2f) -> vec4f {
    let t = vignetteWeight(ndc);
    if (t <= 0.0) { return vec4f(0.0); }
    let page = mix(
      DARK_PAGE_COLOR_SRGB,
      LIGHT_PAGE_COLOR_SRGB,
      frame.colorSchemeBlend
    );
    let targetLinear =
      sRGBTransferEOTF(page) * vignetteExposure(t) + vignetteGlow(t);
    let te = saturate(dithering(sRGBTransferOETF(targetLinear), position));
    let needed = max(1.0 - te / page, (te - page) / (1.0 - page));
    let alpha = saturate(max(needed.x, max(needed.y, needed.z)));
    let color = clamp(te - (1.0 - alpha) * page, vec3f(0.0), vec3f(alpha));
    return vec4f(color, alpha);
  }

  // What a pixel draws where its ray meets nothing: the vignette behind the
  // cake.
  fn emptyColorAt(ndc: vec2f, position: vec2f) -> vec4f {
    return vignetteBackdrop(ndc, position);
  }

  // The opaque pixel of a linear light that leaves the cake for the viewer:
  // vignetted, tone mapped, encoded and dithered.
  fn outputColorOf(light: vec3f, ndc: vec2f, position: vec2f) -> vec4f {
    let vignette = vignetteWeight(ndc);
    let vignetted = light * vignetteExposure(vignette) + vignetteGlow(vignette);
    let encoded = sRGBTransferOETF(NeutralToneMapping(vignetted));
    return vec4f(dithering(encoded, position), 1.0);
  }
`;
