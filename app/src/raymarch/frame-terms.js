/**
 * @fileoverview
 * The split frame's shared terms: the numbers naming each draw and each
 * term's mode, for JavaScript and GLSL alike, and the GLSL that packs a
 * normal into the surface target and reads a term, drawn at a lower
 * resolution, back at full resolution.
 */

/** What a draw is, as the `frameMode` uniform says it, keyed by a pass's
 * `kind` from src/scene/frame-passes.js. `direct` draws the whole frame. */
export const FRAME_MODES = {
  composite: 5,
  direct: 0,
  occlusion: 2,
  reflections: 3,
  shadows: 4,
  surface: 1,
};

/** How a draw takes a term, as the three term mode uniforms say it:
 * computed in place, not at all, or read from the term's own target. */
export const TERM_MODES = { inline: 0, off: 1, sampled: 2 };

/** #### The split frame's GLSL chunk, for the raymarch fragment shader
 * - Needs `cameraProjectionMatrixInverse` and rayDirectionAt() declared
 *   before it, as src/raymarch/fragment.js does.
 * - The shadows, the sponge occlusion and the reflections are soft, so each
 *   survives a lower resolution far better than the cake's outline does:
 *   a slow device can spend its pixels on the outline.
 * - upsampledTermAt() is joint bilateral upsampling with a hard geometry
 *   test, Kopf et al., 2007, https://johanneskopf.de/publications/jbu/: an
 *   outline never takes light from the far side of an edge, and where no
 *   texel passes, the composite computes the term in place.
 * - The test is two planes, not the ray distance, which drops most texels
 *   on a face seen at a shallow angle. Measured in a port of a plate disc
 *   and a cylinder, marched at 860 and 1720 rows, a ray-distance test
 *   dropped a texel on the cake's top for 45, 72 and 86 % of pixels at
 *   factors 2, 4 and 8 at the greatest zoom; a plane test dropped none. One
 *   plane alone, through the pixel's own hit, is not enough: a silhouette's
 *   tangent plane is seen edge on, so the plate behind the cake lies near
 *   it, and 501 of 38,061 taps from another face got through at factor 8 at
 *   the view at load. So the pixel must also lie near the texel's plane.
 */
export const frameTermsChunk = /* glsl */ `
  // What a draw is, frameMode, and how it takes each term, the term modes,
  // as the JavaScript constants of the same names number them.
  const int FRAME_COMPOSITE = ${FRAME_MODES.composite};
  const int FRAME_DIRECT = ${FRAME_MODES.direct};
  const int FRAME_OCCLUSION = ${FRAME_MODES.occlusion};
  const int FRAME_REFLECTIONS = ${FRAME_MODES.reflections};
  const int FRAME_SHADOWS = ${FRAME_MODES.shadows};
  const int FRAME_SURFACE = ${FRAME_MODES.surface};
  const int TERM_OFF = ${TERM_MODES.off};
  const int TERM_SAMPLED = ${TERM_MODES.sampled};

  // The surface target's distance where its ray met nothing, in metres,
  // and a term target's value where its pixel has no such term.
  const float NO_HIT_METERS = -1.0;
  const float NO_TERM = -1.0;
  // How far a texel's surface point may lie from a plane and still be kept,
  // in term-texel widths, unitless. A first guess, to tune by eye.
  const float TERM_DEPTH_TOLERANCE_TEXELS = 2.0;

  uniform int frameMode;
  uniform int occlusionMode;
  uniform int reflectionsMode;
  uniform int shadowsMode;
  // The full-resolution frame's size, in pixels.
  uniform vec2 drawingBufferSize;
  // Each term's factor, the side in pixels of the block one texel of its
  // target stands for: occlusion, reflections, then shadows.
  uniform vec3 termFactors;
  // The surface: the hit's distance along its pixel's ray, in metres, the
  // material id, and the normal, octahedrally encoded, in 32-bit floats. A
  // half float's 11 significant bits are about 0.5 mm at 0.6 m, coarser
  // than SURFACE_EPSILON_METERS.
  uniform sampler2D surfaceTexture;
  // The terms, in half floats: a shadow share or an occlusion in all four
  // channels, or the reflected light times its fade in RGB and the fade in
  // A. A is NO_TERM where the pixel has no such term.
  uniform sampler2D occlusionTexture;
  uniform sampler2D reflectionsTexture;
  uniform sampler2D shadowsTexture;

  // 1.0 for 0.0 or more, else -1.0, per component.
  vec2 signNotZero(vec2 v) {
    return vec2(v.x >= 0.0 ? 1.0 : -1.0, v.y >= 0.0 ? 1.0 : -1.0);
  }

  // A unit vector as two numbers from -1.0 to 1.0, and back: the octahedral
  // encoding of Cigolle et al., 2014,
  // https://jcgt.org/published/0003/02/01/.
  vec2 octahedralOf(vec3 normal) {
    vec2 p = normal.xy / (abs(normal.x) + abs(normal.y) + abs(normal.z));
    return normal.z <= 0.0 ? (1.0 - abs(p.yx)) * signNotZero(p) : p;
  }

  vec3 normalOfOctahedral(vec2 encoded) {
    vec3 normal = vec3(encoded, 1.0 - abs(encoded.x) - abs(encoded.y));
    if (normal.z < 0.0) {
      normal.xy = (1.0 - abs(normal.yx)) * signNotZero(normal.xy);
    }
    return normalize(normal);
  }

  // The factor of the pass being drawn: its term's in a term's pass, and 1
  // in any other draw.
  int passFactor() {
    if (frameMode == FRAME_OCCLUSION) return int(termFactors.x + 0.5);
    if (frameMode == FRAME_REFLECTIONS) return int(termFactors.y + 0.5);
    if (frameMode == FRAME_SHADOWS) return int(termFactors.z + 0.5);
    return 1;
  }

  // The full-resolution pixel a texel stands for, counted from the bottom
  // left: the middle of its block, clamped where the block hangs over the
  // frame's edge.
  ivec2 blockPixelOf(ivec2 texel, int factor) {
    return min(texel * factor + factor / 2, ivec2(drawingBufferSize) - 1);
  }

  // The normalised device coordinates of a full-resolution pixel's centre.
  vec2 ndcOfPixel(ivec2 pixel) {
    return (vec2(pixel) + 0.5) / drawingBufferSize * 2.0 - 1.0;
  }

  // A term at a full-resolution pixel, from its target: the four texels
  // whose pixels surround the pixel, each weighted by its bilinear share
  // between those pixels' centres, over the texels that have a term and
  // whose surface point passes the two-plane test against the pixel's hit,
  // its distance along the ray in metres, unit normal and point. vec4 of
  // NO_TERM where none is kept.
  vec4 upsampledTermAt(
    sampler2D termTexture,
    float termFactor,
    ivec2 pixel,
    float distanceMeters,
    vec3 normal,
    vec3 point
  ) {
    int factor = int(termFactor + 0.5);
    ivec2 lastTexel = (ivec2(drawingBufferSize) - 1) / factor;
    ivec2 low = clamp(
      ivec2(floor(vec2(pixel - factor / 2) / float(factor))),
      ivec2(0),
      lastTexel
    );
    ivec2 high = min(low + 1, lastTexel);
    ivec2 lowPixel = blockPixelOf(low, factor);
    vec2 blend = clamp(
      vec2(pixel - lowPixel) /
        vec2(max(blockPixelOf(high, factor) - lowPixel, 1)),
      0.0,
      1.0
    );
    // A term-texel width at the hit is factor pixel footprints, and a
    // footprint is 2 * distance * tan(half the field of view) / rows.
    float toleranceMeters = TERM_DEPTH_TOLERANCE_TEXELS * float(factor) *
      2.0 * distanceMeters * cameraProjectionMatrixInverse[1][1] /
      drawingBufferSize.y;
    vec4 sum = vec4(0.0);
    float weight = 0.0;
    for (int i = 0; i < 4; i++) {
      ivec2 corner = ivec2(i & 1, i >> 1);
      ivec2 texel = low + corner * (high - low);
      vec2 weights = mix(1.0 - blend, blend, vec2(corner));
      float tapWeight = weights.x * weights.y;
      vec4 term = texelFetch(termTexture, texel, 0);
      if (tapWeight <= 0.0 || term.a < 0.0) continue;
      ivec2 tapPixel = blockPixelOf(texel, factor);
      vec4 tapSurface = texelFetch(surfaceTexture, tapPixel, 0);
      vec3 toTap = cameraPosition +
        rayDirectionAt(ndcOfPixel(tapPixel)) * tapSurface.r - point;
      vec3 tapNormal = normalOfOctahedral(tapSurface.ba);
      if (
        abs(dot(toTap, normal)) > toleranceMeters ||
        abs(dot(toTap, tapNormal)) > toleranceMeters
      ) {
        continue;
      }
      sum += tapWeight * term;
      weight += tapWeight;
    }
    return weight > 0.0 ? sum / weight : vec4(NO_TERM);
  }
`;
