/**
 * @fileoverview
 * The fragment shader that raymarches the cake's field from the camera and
 * shades the surface it hits with Three.js's physical shading chunks, lit
 * by the scene's lights, in one draw or in passes.
 */

import { WONKY_GRADIENT } from "../cake/wonky.js";
import { cakeChunk } from "../sdf/cake.js";
import { toGlslFloat } from "../sdf/decorations.js";
import { primitivesChunk } from "../sdf/primitives.js";
import { frameTermsChunk } from "./frame-terms.js";
import { vignetteChunk } from "./vignette.js";

/** #### The fragment shader of the full-screen quad
 * - Three.js prepends `viewMatrix`, `cameraPosition`, tone mapping and the
 *   output colour space. `cameraWorldMatrix` and
 *   `cameraProjectionMatrixInverse` come from src/scene/quad.js, and the
 *   light uniforms from the scene's lights, as the material has
 *   `lights: true`.
 * - The shading mirrors Three.js's own lights_fragment_begin chunk, which
 *   cannot be included as it reads a mesh's varyings: the hit point and
 *   normal found by marching are converted to view space, where Three.js
 *   keeps its lights, and handed to the same RE_Direct(),
 *   RE_IndirectDiffuse() and indirect specular chunk that
 *   MeshStandardMaterial uses. Only the first directional light, the key
 *   light, is shadowed by a march; the others are unshadowed. The indirect
 *   specular takes a procedural environment, not a map.
 * - Where a ray misses the cake the canvas stays transparent, so the page
 *   shows through: the fragment is the vignette's backdrop, which is 0
 *   beyond the band and, within it, the premultiplied colour that vignettes
 *   the assumed page colour (src/raymarch/vignette.js). The cake takes the
 *   same vignette as an exposure and a glow, before tone mapping.
 * - A ray that hits a translucent topping or layer, such as the jam, is
 *   refracted into it and marched a short way, without it, to the part
 *   beneath, which is shaded as any hit, absorbed by Beer–Lambert over the
 *   path through the part, and weighted by Schlick's Fresnel term.
 * - A ray that hits a glossy plate or topping, one whose reflection fade
 *   is above 0, is reflected and marched once more, a few fade distances
 *   at most: what it hits, shaded as any hit, or a flame's own light,
 *   takes the place of the environment in the sheen, weighted by Three.js's
 *   single scattering and by the fade, e^(-distance / fade). A reflection
 *   is never reflected, and a reflected ray that misses or runs out of
 *   steps adds nothing.
 * - A frame is one draw, `direct`, or several, told apart by `frameMode`
 *   (src/scene/frame-passes.js): the `surface` pass keeps each pixel's hit
 *   and normal, a term's pass shades one pixel a block and writes out that
 *   term, and the `composite` shades every pixel from the surface and the
 *   terms. One program does all of them, with main()'s loop keeping one
 *   call site each for the march, the normal and the shading, which is
 *   what keeps it compiling on phones: ADR 004.
 */
export const raymarchFragmentShader = /* glsl */ `
  #include <common>
  #include <lights_pars_begin>
  #include <lights_physical_pars_fragment>
  #include <dithering_pars_fragment>

  uniform mat4 cameraProjectionMatrixInverse;
  uniform mat4 cameraWorldMatrix;
  // The colour scheme blend, 0 for Dark Mode to 1 for Light Mode, written by
  // setLightsForColorScheme(), and the viewport's width over its height,
  // written on resize.
  uniform float colorSchemeBlend;
  uniform float viewportAspect;

  varying vec2 vNdc;

  // The march: its most steps, and how close to the surface, in metres,
  // counts as hitting it. It ends where its ray leaves the bound.
  //
  // A ray that runs almost parallel to a flat face, such as a cut's face
  // seen edge-on or a layer's top seen from just above it, crawls: every
  // step is the ray's own offset from that face, a few tenths of a
  // millimetre, so it needs one step per offset along the whole cake, not
  // the handful a head-on ray needs. At 96 steps such a ray ran out and
  // its fragment was discarded, which showed the page through the cake.
  // Measured in a port of this march, bare cakes with the cut seen edge-on
  // need up to 888 steps, so 768 missed up to 83 rays there, and the
  // chocolate cake, with its drips' step factor, up to 765; 1024 holds
  // both with a margin. Only a crawling ray pays for the steps, so the
  // mean over the six cakes at the view at load stays a few steps a
  // pixel. The cap scales with the frame's height in pixels, since the
  // offset a ray crawls at is about a pixel's footprint. A longer loop is
  // also a compile risk that only the browser settles: a driver may take
  // longer to compile it, or refuse it.
  const int MAX_MARCH_STEPS = 1024;
  // The share of the field's distance the march steps while any layer is
  // irregular, unitless: the displacement raises the field's gradient to
  // about 1.03 at 1 mm and 1.08 at the cap of 2 mm, so stepping 0.9 of the
  // distance never crosses the surface. It sits here, not on the layer's
  // term, since a scaled layer would also thin the topping's coat.
  const float IRREGULARITY_STEP_FACTOR = 0.9;
  // How far the wonky shapes raise the field's gradient per unit of wonky,
  // unitless, from src/cake/wonky.js: the outline's, the tops' and the
  // tear's summed, 1.26, though they peak at different points, so one step
  // factor, 1 / (1 + WONKY_GRADIENT x wonky), keeps the bound everywhere:
  // about 0.53 on the pancake and 0.94 on the Sachertorte. The shadow and
  // glaze marches take none: a shadow step is clamped short of the
  // thinnest wonky solid, and a glaze march is a few steps beneath a hit.
  const float WONKY_GRADIENT = ${toGlslFloat(WONKY_GRADIENT)};
  const float SURFACE_EPSILON_METERS = 0.0001;
  // The offset either side of a hit point over which the normal is read.
  const float NORMAL_EPSILON_METERS = 0.0005;
  // The step either way along each axis, in metres, over which a plate
  // texture's height is read, forward, to bend the normal at a hit.
  const float PLATE_BUMP_EPSILON_METERS = 0.0001;
  // The ambient occlusion of a holed layer's cavities: the hole strength,
  // unitless, up to which it fades in from none, under every holed
  // material's, so a strength springing to or from 0 never switches it in
  // one frame; how many times the layer is read along the normal, how far
  // apart, in metres; how strongly the shortfall, in steps, darkens,
  // unitless; and the depth below the plain layer, in metres, over which
  // it fades in, so only a cavity reads it. Tuning values.
  const float AO_DEPTH_FADE_METERS = 0.0002;
  const float AO_FADE_STRENGTH = 0.1;
  const int AO_SAMPLES = 4;
  const float AO_STEP_METERS = 0.001;
  const float AO_STRENGTH = 2.0;
  // The shadow march towards a light: its most steps, and how far it goes.
  const int MAX_SHADOW_STEPS = 48;
  const float SHADOW_MAX_DISTANCE_METERS = 0.5;
  // iq's light size, unitless: the penumbra's width per metre from the
  // caster. 0.027 spans a shadow edge's 10 to 90 % over the same width as
  // the linear form at a softness of 24 did: 0.8 / (24 * 1.2168).
  const float SHADOW_LIGHT_SIZE = 0.027;
  // How far along the normal the shadow march starts, in metres: ten times
  // SURFACE_EPSILON_METERS, so the start clears the surface even where the
  // light grazes it. The irregularity's lumps, about 8 cm across, curve the
  // surface no tighter than a radius of about 10 cm, even at the 2 mm cap
  // src/cake/resolve.js sets on their amplitude, so over 1 mm a wavy
  // surface is flat and the start clears it too.
  const float SHADOW_NORMAL_OFFSET_METERS = 0.001;
  // The least and most a shadow step moves, in metres: iq's 0.005 and 0.5
  // scaled to shadows that reach 0.5 m. The least bounds a crawl along a
  // face, at MAX_SHADOW_STEPS, to 24 mm, past the bound's margin, and is
  // half a wick's diameter, so no wick is stepped over; the most keeps the
  // samples dense enough not to step over a penumbra's darkest point.
  const float SHADOW_MIN_STEP_METERS = 0.0005;
  const float SHADOW_MAX_STEP_METERS = 0.025;
  // How far the shadow march's bound passes the cake's, in metres, so it
  // can end where its ray leaves the bound and still shade exactly as one
  // that runs its full distance. iq's soft shadow takes the least of
  // h / (SHADOW_LIGHT_SIZE * t) along the ray, so a ray passing near the
  // cake darkens even outside the cake's cylinders. Every part lies inside
  // its cylinder, and the cut only raises the stack's distance, so outside
  // the cylinders grown by this margin h is at least the margin; with t at
  // most SHADOW_MAX_DISTANCE_METERS, the term is then at least 1, and
  // cannot lower the share. 13.5 mm.
  const float SHADOW_BOUND_MARGIN_METERS =
    SHADOW_LIGHT_SIZE * SHADOW_MAX_DISTANCE_METERS;
  // The least a ray's direction may move along an axis, or across it, for
  // the cylinder test to divide by that movement: unitless, as the
  // direction is a unit vector. A ray that moves less is taken as level
  // with the axis's slab, or parallel to the axis; with the 2 mm margin
  // src/cake/resolve.js grows each cylinder by, no march reaches far enough
  // for the difference to show.
  const float MIN_SPAN_DIRECTION = 1e-6;
  // The span of a ray that misses a bound, in metres: an exit behind the
  // ray's origin.
  const vec2 NO_SPAN_METERS = vec2(-1.0);
  // A physical material's least roughness, as Three.js's own shading sets
  // it, so a light always shows a highlight.
  const float MIN_ROUGHNESS = 0.045;
  // A dielectric's specular colour at normal incidence, 4% of the light,
  // as lights_physical_fragment sets it without an IOR.
  const vec3 DIELECTRIC_SPECULAR_COLOR = vec3(0.04);
  // A translucent topping's or layer's index of refraction, unitless: a
  // tuning value for a fruit glaze or a jam, mostly water and sugar,
  // between water's 1.333 and a thick sugar syrup's, about 1.45. Not
  // measured.
  const float GLAZE_IOR = 1.35;
  // Its reflectance at normal incidence, unitless, from the IOR against
  // air: ((n - 1) / (n + 1))^2, about 0.022, Schlick's F0,
  // https://en.wikipedia.org/wiki/Schlick%27s_approximation.
  const float GLAZE_F0 =
    ((GLAZE_IOR - 1.0) / (GLAZE_IOR + 1.0)) *
    ((GLAZE_IOR - 1.0) / (GLAZE_IOR + 1.0));
  // The march from a translucent part's surface to the part beneath it:
  // its most steps, and how far it goes, as a multiple of its reach, a
  // topping's thickness plus its pile or a layer's height, unitless. A
  // refracted ray leaves the surface no more than 48 degrees from the
  // inward normal, so it meets the part beneath well within this, in a few
  // steps; one that does not is shaded opaque.
  const int GLAZE_MARCH_STEPS = 32;
  const float GLAZE_MAX_DISTANCE_PER_THICKNESS = 4.0;
  // The least of a translucent part colour's channels taken as its
  // transmittance through one thickness, unitless, so its logarithm stays
  // finite.
  const float GLAZE_MIN_TRANSMITTANCE = 0.001;
  // The march of the ray reflected from a glossy plate or topping: its
  // most steps, and how far it goes, in fade distances, the part's
  // reflection fade, unitless, where its weight, e^-3, is about 5%. The
  // camera march needs its many steps only for a ray crawling along a
  // face; a reflected ray crosses at most the bound, about 0.3 m, and one
  // that crawls counts as a miss, a faint gap in a reflection, never a hole
  // in the cake. First guesses, to tune by eye.
  const int REFLECTION_MARCH_STEPS = 128;
  const float REFLECTION_FADE_CUTOFF = 3.0;
  // The factor on a plate's specular weight for what its reflected ray
  // hits, unitless, capped so the weight never passes 1 per channel: a
  // look, not physics, so a china plate shows the cake even face-on.
  const float PLATE_REFLECTION_GAIN = 2.0;

  ${primitivesChunk}
  ${cakeChunk}
  ${vignetteChunk}

  // Where a ray stops: how far along it, in metres, which material it met,
  // and whether it hit at all.
  struct Hit {
    float distanceMeters;
    float materialId;
    bool isHit;
  };

  // How far along the ray, in metres, it enters and leaves the cylinder on
  // the Y axis from the bottom to the top of the radius: the slab in y
  // intersected with the quadratic in xz, after iq's capped-cylinder
  // intersector, https://iquilezles.org/articles/intersectors/. A ray
  // parallel to the axis takes the slab's test alone, and one level with
  // the slab the quadratic's alone, so neither divides by zero. A span
  // that starts behind the ray's origin starts at 0.0, as for a ray from
  // inside the cylinder. A span that ends behind it, a cylinder of zero
  // radius, and a ray that misses give NO_SPAN_METERS.
  vec2 cylinderSpan(
    float bottom,
    vec3 direction,
    vec3 origin,
    float radius,
    float top
  ) {
    if (radius <= 0.0) return NO_SPAN_METERS;
    // Unbounded until a test bounds them, as one always does: a unit
    // direction cannot be both level with the slab and parallel to the axis.
    float entryMeters = -NO_SURFACE_METERS;
    float exitMeters = NO_SURFACE_METERS;

    // The slab in y.
    if (abs(direction.y) >= MIN_SPAN_DIRECTION) {
      float toBottom = (bottom - origin.y) / direction.y;
      float toTop = (top - origin.y) / direction.y;
      entryMeters = min(toBottom, toTop);
      exitMeters = max(toBottom, toTop);
    } else if (origin.y < bottom || origin.y > top) {
      return NO_SPAN_METERS;
    }

    // The quadratic in xz: |origin.xz + t * direction.xz| = radius.
    float a = dot(direction.xz, direction.xz);
    float b = dot(origin.xz, direction.xz);
    float c = dot(origin.xz, origin.xz) - radius * radius;
    if (a >= MIN_SPAN_DIRECTION * MIN_SPAN_DIRECTION) {
      float h = b * b - a * c;
      if (h < 0.0) return NO_SPAN_METERS;
      h = sqrt(h);
      entryMeters = max(entryMeters, (-b - h) / a);
      exitMeters = min(exitMeters, (-b + h) / a);
    } else if (c > 0.0) {
      return NO_SPAN_METERS;
    }

    if (exitMeters < max(entryMeters, 0.0)) return NO_SPAN_METERS;
    return vec2(max(entryMeters, 0.0), exitMeters);
  }

  // How far along the ray, in metres, it enters and leaves the cake's
  // bound, the union of the plate's and the stack's cylinders, each grown
  // in radius and at both ends by the margin: the earlier entry to the
  // later exit, or NO_SPAN_METERS where it misses both. A cylinder of zero
  // radius, the plate's for a cake with none, is never grown, so it stays
  // a miss.
  vec2 boundSpan(vec3 direction, float marginMeters, vec3 origin) {
    float plateMargin = plateBoundRadiusMeters > 0.0 ? marginMeters : 0.0;
    float stackMargin = stackBoundRadiusMeters > 0.0 ? marginMeters : 0.0;
    vec2 plate = cylinderSpan(
      plateBoundBottomMeters - plateMargin,
      direction,
      origin,
      plateBoundRadiusMeters + plateMargin,
      plateBoundTopMeters + plateMargin
    );
    vec2 stack = cylinderSpan(
      stackBoundBottomMeters - stackMargin,
      direction,
      origin,
      stackBoundRadiusMeters + stackMargin,
      stackBoundTopMeters + stackMargin
    );
    if (plate.y < 0.0) return stack;
    if (stack.y < 0.0) return plate;
    return vec2(min(plate.x, stack.x), max(plate.y, stack.y));
  }

  // The share of a light that reaches p, from 0.0 in full shadow to 1.0 in
  // none, by marching towards the light from just off the surface, along
  // its unit normal: iq's clamped-step soft shadow,
  // https://iquilezles.org/articles/rmshadows/. The hit point lies within
  // SURFACE_EPSILON_METERS of the surface, so a start along the light
  // alone can still lie within it where the light grazes the surface, and
  // shadow the point itself. The share is the least of h / (w * t), which
  // turns negative inside a caster: the ray carries on through it, so the
  // inner penumbra shades smoothly rather than in bands where samples miss
  // its darkest point between steps, and nothing ends on a hit. Each step
  // is clamped, so the march neither crawls along a face nor skips a thin
  // caster, and it ends once the shadow is full. The share from -1 to 1 is
  // then remapped by a smoothstep to 0 to 1. The march also ends where its
  // ray, measured from its own start, leaves the bound grown by
  // SHADOW_BOUND_MARGIN_METERS, past which nothing can lower the share, or
  // at SHADOW_MAX_DISTANCE_METERS. The part beneath a translucent part is
  // shadowed with what cakeFieldOf() hides left out, as that part would
  // otherwise hide it from every light. The field is read as a shadow
  // ray's: a holed layer's inside then lies deep enough below 0 for the
  // march to reach full shadow, where its holes, no more than a few
  // millimetres apart, would keep it near 0 and let light through.
  float lightShareAt(
    vec3 directionToLight,
    int hidden,
    vec3 normal,
    vec3 p
  ) {
    vec3 origin = p + normal * SHADOW_NORMAL_OFFSET_METERS;
    float endMeters = min(
      boundSpan(directionToLight, SHADOW_BOUND_MARGIN_METERS, origin).y,
      SHADOW_MAX_DISTANCE_METERS
    );
    float share = 1.0;
    float t = SHADOW_MIN_STEP_METERS;
    for (int i = 0; i < MAX_SHADOW_STEPS; i++) {
      float h = cakeFieldOf(origin + directionToLight * t, hidden, true).x;
      share = min(share, h / (SHADOW_LIGHT_SIZE * t));
      t += clamp(h, SHADOW_MIN_STEP_METERS, SHADOW_MAX_STEP_METERS);
      if (share < -1.0 || t > endMeters) break;
    }
    share = max(share, -1.0);
    return 0.25 * (1.0 + share) * (1.0 + share) * (2.0 - share);
  }

  // The step factor of the march from the camera, unitless:
  // IRREGULARITY_STEP_FACTOR while any layer or the plate has an
  // irregularity, and that over 1 + WONKY_GRADIENT x wonky.
  float marchStepFactor() {
    float stepFactor = 1.0;
    for (int slot = 0; slot < LAYER_SLOTS; slot++) {
      if (slot >= layerCount) break;
      if (layerCrumbs[slot].w > 0.0) stepFactor = IRREGULARITY_STEP_FACTOR;
    }
    if (plateCrumb.w > 0.0) stepFactor = IRREGULARITY_STEP_FACTOR;
    return stepFactor / (1.0 + WONKY_GRADIENT * wonky);
  }

  // Marches the ray from the start distance until it hits the cake, runs
  // out of steps or passes the end distance, stepping the step factor
  // times the field, with what is hidden left out, as cakeFieldOf() reads
  // the field. Both of main()'s passes march through its one call site.
  Hit march(
    vec3 origin,
    vec3 direction,
    float startMeters,
    float endMeters,
    int hidden,
    float stepFactor,
    int maxSteps
  ) {
    Hit hit = Hit(startMeters, 0.0, false);
    for (int i = 0; i < maxSteps; i++) {
      vec2 field = cakeFieldOf(
        origin + direction * hit.distanceMeters,
        hidden,
        false
      );
      if (field.x < SURFACE_EPSILON_METERS) {
        hit.materialId = field.y;
        hit.isHit = true;
        break;
      }
      hit.distanceMeters += stepFactor * field.x;
      if (hit.distanceMeters > endMeters) break;
    }
    return hit;
  }

  // The surface's unit normal at p, from four field reads at the corners
  // of a tetrahedron: iq's technique,
  // https://iquilezles.org/articles/normalsSDF/. With what is hidden left
  // out, as cakeFieldOf() reads the field. The loop starts at a zero the
  // compiler cannot prove, as decorationCount is never negative, so it
  // cannot unroll the loop and inline the field four times, which crashes
  // some WebGL shader compilers (the same article, "An important
  // implementation detail"). Corner i is (1,-1,-1), (-1,-1,1), (-1,1,-1),
  // then (1,1,1).
  vec3 normalAt(vec3 p, int hidden) {
    const float e = NORMAL_EPSILON_METERS;
    vec3 sum = vec3(0.0);
    for (int i = min(decorationCount, 0); i < 4; i++) {
      vec3 k = 2.0 * vec3(((i + 3) >> 1) & 1, (i >> 1) & 1, i & 1) - 1.0;
      sum += k * cakeFieldOf(p + k * e, hidden, false).x;
    }
    return normalize(sum);
  }

  // The eaten cut as a term to take the max() of with a layer's distance,
  // positive inside the cut, torn as eatenTearAt() tears it: the half-space
  // beyond the slice's face on p's side, or, as biteShare goes
  // from 0 to 1, the bite's oval, which biteDistance() gives, so a bitten
  // cake's holes are occluded wherever its crumb remains. With nothing
  // eaten, the face's offset puts the bite too far off to cut anything.
  float eatenFaceTermAt(vec3 q, vec2 faceNormal, float faceOffset) {
    float face = dot(q.xz, faceNormal) + faceOffset;
    float bite = eatenAngleRadians > 0.0 ? -biteDistance(q.xz) : faceOffset;
    return mix(face, bite, biteShare) + eatenTearAt(q);
  }

  // The ambient occlusion of a holed layer's cavities at p, 0 fully
  // occluded to 1 open, from AO_SAMPLES reads along its unit normal,
  // AO_STEP_METERS apart: each read's shortfall from its own distance
  // along the normal, in steps, weighted by 1 / 2^i, summed, scaled by
  // AO_STRENGTH and taken from 1. iq's SDF ambient occlusion, from his
  // Rendering Worlds with Two Triangles,
  // https://iquilezles.org/articles/nvscene2008/.
  //
  // It reads the slot's own layer alone, the wonky layer in its frame at
  // each read, holed beneath its skin, with the half-space beyond the
  // eaten slice's face on p's side cut from it, torn as the cut is torn by
  // eatenTearAt(), so only the crumb's own holes occlude. The whole field
  // would also read the decorations' slab and the scatter's clamp, lower
  // bounds that lie millimetres short of the true distance and darkened a
  // band round the layers and the honey cake's invisible cap, and the
  // facing cut face across a narrow slice, which darkened its apex.
  //
  // Only a cavity occludes. The plain layer cut by the face is convex, but
  // for its gentle irregularity, so a point on its surface sees none of it
  // above its tangent plane. Its edges are sharp, though, where a cut face
  // meets an outer surface or a hole's rim, so the normal is blended
  // across them, and reads along it meet the corner, where max() lies
  // short of the true distance: every such edge read as a cavity. So the
  // occlusion fades in with p's depth below the plain surface over
  // AO_DEPTH_FADE_METERS, and a point on it reads none.
  float occlusionAt(vec3 normal, vec3 p, int slot) {
    // The eaten slice's face on p's side: its unit normal in xz, pointing
    // out of the cake into the slice, and, with nothing eaten, an offset
    // that puts it too far off to cut anything.
    float halfAngle = 0.5 * eatenAngleRadians;
    vec2 faceNormal = vec2(
      sin(halfAngle),
      (p.z < 0.0 ? 1.0 : -1.0) * cos(halfAngle)
    );
    float faceOffset = eatenAngleRadians > 0.0 ? 0.0 : -NO_SURFACE_METERS;
    float depth = -max(
      layerPlainDistance(p, layerFrameAt(p, slot), slot),
      eatenFaceTermAt(p, faceNormal, faceOffset)
    );
    if (depth <= 0.0) return 1.0;
    float shortfall = 0.0;
    float weight = 0.5;
    for (int i = 1; i <= AO_SAMPLES; i++) {
      float along = float(i) * AO_STEP_METERS;
      vec3 s = p + normal * along;
      float d = max(
        layerDistance(s, layerFrameAt(s, slot), slot, false),
        eatenFaceTermAt(s, faceNormal, faceOffset)
      );
      shortfall += weight * (along - d) / AO_STEP_METERS;
      weight *= 0.5;
    }
    return mix(
      1.0,
      clamp(1.0 - AO_STRENGTH * shortfall, 0.0, 1.0),
      smoothstep(0.0, AO_DEPTH_FADE_METERS, depth)
    );
  }

  // The world-space direction of the ray through the fragment: the far
  // plane's point in view space, by the inverse projection, turned into the
  // world by the camera's world matrix.
  vec3 rayDirectionAt(vec2 ndc) {
    vec4 farView = cameraProjectionMatrixInverse * vec4(ndc, 1.0, 1.0);
    vec3 directionView = farView.xyz / farView.w;
    return normalize((cameraWorldMatrix * vec4(directionView, 0.0)).xyz);
  }

  ${frameTermsChunk}

  // The plate's unit normal at p, bent by its texture's bumps: Blinn's
  // bump mapping, https://dl.acm.org/doi/10.1145/965139.507101, from the
  // height's forward differences along each axis, so three more reads,
  // the normal tilted against the height's gradient across the surface.
  // A texture with no bumps leaves it as it is. The height at p itself is
  // plateWear's z, as plateWearAt() gives it, so the three taps are the
  // only other reads.
  vec3 plateBumpNormal(vec3 normal, vec3 p, vec3 plateWear) {
    if (!plateHasBump()) return normal;
    const float e = PLATE_BUMP_EPSILON_METERS;
    float height = plateWear.z;
    vec3 gradient = vec3(
      plateHeightAt(p + vec3(e, 0.0, 0.0)) - height,
      plateHeightAt(p + vec3(0.0, e, 0.0)) - height,
      plateHeightAt(p + vec3(0.0, 0.0, e)) - height
    ) / e;
    return normalize(normal - (gradient - dot(gradient, normal) * normal));
  }

  // The environment a reflected ray sees, as radiance: the hemisphere
  // light's sky and ground mixed by the ray's height along its direction,
  // blurred towards their mean by the roughness, plus a soft window along
  // the first directional light's direction, the key light. The ray and
  // both directions are in view space, where Three.js keeps its lights, so
  // they ride the rig with the camera. The window's radiance does not
  // follow the fill's intensity. The whole radiance takes the colour scheme's
  // sheen tint, a linear colour. First guesses, to tune by eye.
  uniform vec3 sheenTint;
  // The share of the sheen and the back light taken away where a surface is
  // seen edge-on, written by setLightsForColorScheme(): Fresnel flares them
  // there, which a red Dark Mode tint makes glaring. The power keeps the dim
  // to grazing views: 3% of it applies at 60 degrees from face-on, 22% at
  // 75 and 63% at 85.
  uniform float grazingDim;
  const float GRAZING_DIM_POWER = 5.0; // pow() exponent, unitless
  const float ENVIRONMENT_WINDOW_RADIANCE = 1.5; // unitless, white
  const float ENVIRONMENT_WINDOW_SHARPNESS = 8.0; // pow() exponent, unitless

  // A metal plate keeps this share of the sheen and the back light, which
  // would otherwise flatten its metallic look, scaled by its metalness.
  const float METAL_SHEEN_SHARE = 0.05; // unitless

  // The filter, linear and unitless, that a material with a rim magenta of
  // 1 puts on the back light and the sheen: it keeps the red, takes most
  // of the green and some of the blue, so a yellow-orange rim turns
  // red-magenta, while the deep red of Dark Mode barely changes. A smaller
  // rim magenta mixes it in from white. First guess, to tune by eye.
  const vec3 RIM_MAGENTA_FILTER = vec3(1.2, 0.5, 0.85);

  // The plate's colour bounced onto the cake, a fake: the irradiance it
  // adds per unit of the plate's linear albedo, unitless, and the height
  // above the plate, in metres, over which it falls to 1/e. Not scaled by
  // the colour scheme. First guesses, to tune by eye.
  const float PLATE_BOUNCE_IRRADIANCE = 0.5;
  const float PLATE_BOUNCE_HEIGHT_METERS = 0.03;

  vec3 environmentRadianceAt(vec3 reflected, float roughness) {
    vec3 radiance = vec3(0.0);
    #if NUM_HEMI_LIGHTS > 0
      HemisphereLight sky = hemisphereLights[0];
      vec3 mirror = mix(
        sky.groundColor,
        sky.skyColor,
        0.5 * dot(reflected, sky.direction) + 0.5
      );
      vec3 mean = 0.5 * (sky.skyColor + sky.groundColor);
      radiance += mix(mirror, mean, roughness);
    #endif
    #if NUM_DIR_LIGHTS > 0
      radiance += ENVIRONMENT_WINDOW_RADIANCE * pow(
        max(dot(reflected, directionalLights[0].direction), 0.0),
        ENVIRONMENT_WINDOW_SHARPNESS
      );
    #endif
    return radiance * sheenTint;
  }

  // The light a surface point reflects towards the viewer, split as
  // Three.js's ReflectedLight: the material at it, as
  // lights_physical_fragment builds it for a mesh without maps, lit by each
  // directional light, shadowed by the cake, and by the ambient and
  // hemisphere lights, with a holed layer's cavities warmed and occluded.
  // It takes the material id, the unit normal and the point in the world,
  // the unit direction from the point towards the viewer, and what the
  // cake's shadows leave out, as cakeFieldOf() takes it. A plate hit is
  // shaded with its normal bent by plateBumpNormal(), so a plate seen
  // through a translucent part is too; the shadow march keeps the
  // geometric one. It gives back, for main()'s reflected ray, the
  // environment's radiance its sheen reflects, its unit shading normal in
  // the world, and the indirect specular's single scattering, the weight
  // Three.js gives any radiance reflected towards the viewer: the sheen it
  // adds is their product.
  //
  // The key light's share and the cavities' occlusion, each 0.0 to 1.0,
  // come in as NO_TERM to be computed here, or as a value to use: one read
  // from its pass, or 1.0 to leave the term out. They go out as the value
  // used, or still NO_TERM where the point has no such term, which is what
  // a term's pass writes.
  ReflectedLight shadeAt(
    float materialId,
    vec3 normal,
    vec3 point,
    vec3 toViewer,
    int hidden,
    inout float keyShare,
    inout float cavityOcclusion,
    out vec3 environmentRadiance,
    out vec3 shadingNormal,
    out vec3 specularWeight
  ) {
    // A holed layer's cavities: their occlusion, faded in with the hole
    // strength up to AO_FADE_STRENGTH, warms the albedo by its depth, and
    // scales the indirect light once that is in. A layer whose holes are
    // filled, as layerDistance() reads it, has none.
    float occlusion = 1.0;
    // A sponge layer, a layer with a crumb, takes spongeShadeTint, faded in
    // with its hole strength as the occlusion is, so a layer that gains or
    // loses its holes between cakes fades its tint in or out.
    vec3 shadeTint = vec3(1.0);
    if (materialId < MATERIAL_PLATE - 0.5) {
      int slot = int(materialId + 0.5);
      float holeStrength = layerCrumbs[slot].x;
      shadeTint = mix(
        vec3(1.0),
        spongeShadeTint,
        min(holeStrength / AO_FADE_STRENGTH, 1.0)
      );
      if (holeStrength > 0.0 && layerFinishes[slot].w <= 0.5) {
        if (cavityOcclusion < 0.0) {
          cavityOcclusion = occlusionAt(normal, point, slot);
        }
        occlusion = mix(
          1.0,
          cavityOcclusion,
          min(holeStrength / AO_FADE_STRENGTH, 1.0)
        );
      }
    }
    // A worn metal plate's patina, scratch and bump height, worked out once
    // for the pixel; every other pixel leaves it 0.
    vec3 plateWear = vec3(0.0);
    if (
      abs(materialId - MATERIAL_PLATE) < 0.5 &&
      isPlateTexture(PLATE_TEXTURE_WORN_METAL)
    ) {
      plateWear = plateWearAt(point);
    }
    vec3 albedo = cakeAlbedoOf(materialId, plateWear, point);
    if (occlusion < 1.0) albedo = warmedCrumbAlbedo(albedo, 1.0 - occlusion);
    float metalness = cakeMetalnessOf(materialId);
    float sheenShare = mix(1.0, METAL_SHEEN_SHARE, metalness);
    PhysicalMaterial material;
    material.diffuseColor = albedo;
    material.diffuseContribution = albedo * (1.0 - metalness);
    material.metalness = metalness;
    material.roughness = clamp(
      cakeRoughnessOf(materialId, plateWear, point),
      MIN_ROUGHNESS,
      1.0
    );
    material.specularColor = DIELECTRIC_SPECULAR_COLOR;
    material.specularColorBlended = mix(
      DIELECTRIC_SPECULAR_COLOR,
      albedo,
      metalness
    );
    material.specularF90 = 1.0;
    material.dispersion = 0.0;

    // The geometry in view space, where Three.js keeps its lights, as
    // lights_fragment_begin takes it from a mesh's varyings.
    vec3 geometryPosition = (viewMatrix * vec4(point, 1.0)).xyz;
    shadingNormal = normal;
    if (abs(materialId - MATERIAL_PLATE) < 0.5) {
      shadingNormal = plateBumpNormal(normal, point, plateWear);
    }
    vec3 geometryNormal = transformDirection(shadingNormal, viewMatrix);
    vec3 geometryViewDir = transformDirection(toViewer, viewMatrix);
    vec3 geometryClearcoatNormal = vec3(0.0);

    // The multiple-scattering terms, as lights_fragment_begin fills them
    // under STANDARD from the DFG lookup texture.
    float dotNV = saturate(dot(geometryNormal, geometryViewDir));
    float grazingShare =
      1.0 - grazingDim * pow(1.0 - dotNV, GRAZING_DIM_POWER);
    // The back light's share: the metal's sheen share and the grazing
    // share, and on a plate the metalness too, so a china plate, which the
    // light's red or warm tint would turn cream, never sees it.
    float backShare = sheenShare * grazingShare;
    if (abs(materialId - MATERIAL_PLATE) < 0.5) backShare *= metalness;
    // The back light's and the sheen's filter, for a material that rims
    // magenta.
    vec3 rimFilter = mix(
      vec3(1.0),
      RIM_MAGENTA_FILTER,
      cakeRimMagentaOf(materialId)
    );
    material.dfg = texture2D(dfgLUT, vec2(material.roughness, dotNV)).rg;
    float singleScatterEnergy = material.dfg.x + material.dfg.y;
    material.multiScatteringCompensation =
      1.0 + material.specularColorBlended * (1.0 / singleScatterEnergy - 1.0);

    ReflectedLight reflectedLight =
      ReflectedLight(vec3(0.0), vec3(0.0), vec3(0.0), vec3(0.0));
    IncidentLight directLight;
    vec3 directionToLight;
    vec3 share; // declared here: an unrolled loop body has no block of its own

    // Each directional light, shadowed by the cake itself, along the light
    // turned back into the world.
    #if NUM_DIR_LIGHTS > 0
      DirectionalLight directionalLight;
      #pragma unroll_loop_start
      for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
        directionalLight = directionalLights[i];
        getDirectionalLightInfo(directionalLight, directLight);
        directionToLight = transformDirectionByInverseViewMatrix(
          directLight.direction,
          viewMatrix
        );
        // Only the first light, the key, marches a shadow. A face turned
        // from it marches none: RE_Direct_Physical(), which RE_Direct()
        // names, scales the light by saturate(dotNL), 0 there, so its
        // share changes nothing. The second, the back light, takes its own
        // share instead, filtered by the rim magenta, and the third and
        // fourth, the plate lights, the metalness itself, so only a metal
        // sees them. RE_Direct_Physical() scales every term it adds by the
        // light's colour, 0 at a share of 0, so the plate lights' RE_Direct()
        // is skipped where the metalness is 0, and adds nothing there.
        share = backShare * rimFilter;
        if (UNROLLED_LOOP_INDEX >= 2) share = vec3(metalness);
        if (UNROLLED_LOOP_INDEX == 0) {
          bool isLit = dot(normal, directionToLight) > 0.0;
          if (isLit && keyShare < 0.0) {
            keyShare = lightShareAt(directionToLight, hidden, normal, point);
          }
          share = vec3(isLit ? keyShare : 0.0);
        }
        directLight.color *= share;
        if (UNROLLED_LOOP_INDEX < 2 || metalness > 0.0) {
          RE_Direct(
            directLight,
            geometryPosition,
            geometryNormal,
            geometryViewDir,
            geometryClearcoatNormal,
            material,
            reflectedLight
          );
        }
      }
      #pragma unroll_loop_end
    #endif

    // The ambient and hemisphere lights, as diffuse irradiance.
    vec3 irradiance = getAmbientLightIrradiance(ambientLightColor);
    #if NUM_HEMI_LIGHTS > 0
      #pragma unroll_loop_start
      for (int i = 0; i < NUM_HEMI_LIGHTS; i++) {
        irradiance += getHemisphereLightIrradiance(
          hemisphereLights[i],
          geometryNormal
        );
      }
      #pragma unroll_loop_end
    #endif
    // The plate's colour bounced onto every other part, a fake standing in
    // for the diffuse bounce a single reflected ray cannot see: weighted
    // for the normal as r187's getHemisphereLightIrradiance() weights its
    // ground colour, so a side takes half and an underside all of it, and
    // fading with the height above the plate, on which the stack stands at
    // y = 0. A cake with no plate takes none.
    if (
      plateBoundRadiusMeters > 0.0 &&
      abs(materialId - MATERIAL_PLATE) >= 0.5
    ) {
      irradiance += plateColor * PLATE_BOUNCE_IRRADIANCE *
        (0.5 - 0.5 * normal.y) *
        exp(-max(point.y, 0.0) / PLATE_BOUNCE_HEIGHT_METERS);
    }
    RE_IndirectDiffuse(
      irradiance * shadeTint,
      geometryPosition,
      geometryNormal,
      geometryViewDir,
      geometryClearcoatNormal,
      material,
      reflectedLight
    );

    // The environment as indirect specular. The hemisphere's irradiance
    // has gone to the diffuse term above, so this takes an irradiance and
    // a clearcoat radiance of 0, which adds the radiance times the single
    // scattering alone (r187's RE_IndirectSpecular_Physical()). A radiance
    // of 1, into a scratch ReflectedLight, gives that single scattering as
    // the weight, so the environment's radiance and a reflected ray's hit
    // can each be weighted by it.
    ReflectedLight unitSpecular =
      ReflectedLight(vec3(0.0), vec3(0.0), vec3(0.0), vec3(0.0));
    RE_IndirectSpecular(
      vec3(1.0),
      vec3(0.0),
      vec3(0.0),
      geometryPosition,
      geometryNormal,
      geometryViewDir,
      geometryClearcoatNormal,
      material,
      unitSpecular
    );
    specularWeight = unitSpecular.indirectSpecular;
    environmentRadiance = rimFilter * sheenShare * grazingShare *
      environmentRadianceAt(
        reflect(-geometryViewDir, geometryNormal),
        material.roughness
      );
    reflectedLight.indirectSpecular += specularWeight * environmentRadiance;

    // A holed layer's cavities, occluded once both indirect terms are in,
    // as Three.js's aomap_fragment chunk applies an occlusion map: the
    // diffuse scaled by the occlusion, the specular by
    // computeSpecularOcclusion(), from lights_physical_pars_fragment.
    if (occlusion < 1.0) {
      reflectedLight.indirectDiffuse *= occlusion;
      reflectedLight.indirectSpecular *= computeSpecularOcclusion(
        dotNV,
        occlusion,
        material.roughness
      );
    }
    return reflectedLight;
  }

  // The sum of a ReflectedLight's four terms.
  vec3 totalOf(ReflectedLight light) {
    return light.directDiffuse + light.directSpecular +
      light.indirectDiffuse + light.indirectSpecular;
  }

  // The light leaving a translucent part, the topping, a layer or a
  // decoration, towards the viewer. It takes the part's own shading, the
  // light leaving the part beneath it, the ray's unit direction, the hit's
  // unit normal, the part's colour, its thickness and the refracted path's
  // length through it, in metres, and its translucency, 0 to 1. main()'s
  // second pass refracts the ray into the part by GLAZE_IOR and marches
  // it, with the part hidden, to the part beneath, which is shaded as any
  // hit and absorbed here by Beer–Lambert over the path,
  // T = exp(-sigma * length),
  // https://en.wikipedia.org/wiki/Beer%E2%80%93Lambert_law. Sigma, per
  // metre and per channel, makes the colour its transmittance through one
  // thickness, scaled by 1 - translucency, so 0 absorbs as the colour and
  // 1 not at all: sigma = -ln(colour) / thickness * (1 - tr). The part
  // beneath is weighted by 1 - Fresnel, Three.js's F_Schlick() with
  // GLAZE_F0, and the part's own diffuse by 1 - translucency; its specular
  // stays whole. The light reaching the part beneath is not absorbed, and
  // a path that leaves the part, past a drip's edge, counts as inside it.
  vec3 throughTranslucent(
    ReflectedLight surface,
    vec3 beneathLight,
    vec3 direction,
    vec3 normal,
    vec3 partColor,
    float thicknessMeters,
    float pathMeters,
    float translucency
  ) {
    float thickness = max(thicknessMeters, SURFACE_EPSILON_METERS);
    vec3 absorptionPerMeter =
      -log(max(partColor, vec3(GLAZE_MIN_TRANSMITTANCE))) / thickness *
      (1.0 - translucency);
    vec3 transmittance = exp(-absorptionPerMeter * pathMeters);
    float fresnel = F_Schlick(
      GLAZE_F0,
      1.0,
      saturate(dot(normal, -direction))
    );
    // Scale the light from beneath by the translucency too, so a part
    // whose translucency springs towards 0 fades smoothly to opaque.
    return surface.directSpecular + surface.indirectSpecular +
      (1.0 - translucency) *
        (surface.directDiffuse + surface.indirectDiffuse) +
      translucency * (1.0 - fresnel) * transmittance * beneathLight;
  }

  // What a draw writes where its ray meets nothing: the surface's no-hit
  // distance, a term's no-value, or the vignette behind the cake. The first
  // two are data, so they return before the tone mapping, colour space and
  // dithering chunks, as every data write does.
  vec4 emptyColorAt(vec2 ndc) {
    if (frameMode == FRAME_SURFACE) {
      return vec4(NO_HIT_METERS, 0.0, 0.0, 0.0);
    }
    if (frameMode == FRAME_DIRECT || frameMode == FRAME_COMPOSITE) {
      return vignetteBackdrop(ndc);
    }
    return vec4(NO_TERM);
  }

  void main() {
    // A term's pass shades one pixel of each block, the middle one, and
    // builds its ray from that pixel, not from its own place on screen.
    int factor = passFactor();
    ivec2 pixel = blockPixelOf(ivec2(gl_FragCoord.xy), factor);
    vec2 ndc = factor > 1 ? ndcOfPixel(pixel) : vNdc;
    vec3 rayOrigin = cameraPosition;
    vec3 rayDirection = rayDirectionAt(ndc);

    // A ray that misses the cake's bound never marches, and one that meets
    // it marches only from its entry to just past its exit. A pass that
    // reads the surface takes its first hit, or its miss, from there, so
    // the camera marches once a frame for each pixel.
    bool isSurfaceRead =
      frameMode != FRAME_DIRECT && frameMode != FRAME_SURFACE;
    vec4 surfaceTexel = vec4(NO_HIT_METERS, 0.0, 0.0, 0.0);
    if (isSurfaceRead) {
      surfaceTexel = texelFetch(surfaceTexture, pixel, 0);
    }
    vec2 spanMeters = boundSpan(rayDirection, 0.0, rayOrigin);
    if (isSurfaceRead ? surfaceTexel.r < 0.0 : spanMeters.y < 0.0) {
      gl_FragColor = emptyColorAt(ndc);
      return;
    }

    // Two passes, so the march, the normal and the shading each have one
    // call site: a driver inlines a function at every call, and a copy of
    // each per pass makes a shader slow to compile, or one that crashes
    // some mobile compilers. Pass 0 marches from the camera, or reads the
    // surface, and shades the hit. Pass 1 runs only after a hit on a
    // translucent or a glossy part.
    // Beneath a translucent part it marches the refracted ray, with the
    // part hidden, at most GLAZE_MAX_DISTANCE_PER_THICKNESS reaches, and
    // shades the part beneath; where it meets nothing, the part shades
    // opaque. From a part whose reflection fade is above 0, the plate or
    // the topping, and never a translucent one, it marches the reflected
    // ray instead, and blends what it hits into the sheen. The loop starts
    // at a zero the compiler cannot prove, as in normalAt(), so it is never
    // unrolled.
    vec3 origin = rayOrigin;
    vec3 direction = rayDirection;
    float startMeters = spanMeters.x;
    float endMeters = spanMeters.y;
    int hidden = HIDE_NONE;
    float stepFactor = marchStepFactor();
    int maxSteps = MAX_MARCH_STEPS;
    ReflectedLight surface =
      ReflectedLight(vec3(0.0), vec3(0.0), vec3(0.0), vec3(0.0));
    vec3 surfaceNormal = vec3(0.0);
    vec3 partColor = vec3(0.0);
    float thicknessMeters = 0.0;
    float translucency = 0.0;
    vec3 outgoingLight = vec3(0.0);
    vec3 environmentRadiance = vec3(0.0);
    vec3 shadingNormal = vec3(0.0);
    vec3 specularWeight = vec3(0.0);
    // Pass 0's environment radiance and specular weight, kept from pass
    // 1's shading, which overwrites them, and the reflection's fade, in
    // metres, and gain, unitless, for a reflection pass.
    vec3 surfaceEnvironmentRadiance = vec3(0.0);
    vec3 surfaceSpecularWeight = vec3(0.0);
    bool isReflection = false;
    float reflectionFadeMeters = 0.0;
    float reflectionGain = 1.0;
    // The weight of what a reflected ray hits, and the reflections pass's
    // texel: the light its ray finds times its fade, and the fade, both 0
    // where it finds nothing.
    vec3 reflectionWeight = vec3(0.0);
    vec4 reflectionTexel = vec4(0.0);
    for (int pass = min(decorationCount, 0); pass < 2; pass++) {
      bool isFromSurface = pass == 0 && isSurfaceRead;
      Hit hit;
      if (isFromSurface) {
        hit = Hit(surfaceTexel.r, surfaceTexel.g, true);
      } else {
        hit = march(
          origin,
          direction,
          startMeters,
          endMeters,
          hidden,
          stepFactor,
          maxSteps
        );
      }
      if (!hit.isHit) {
        if (pass == 0) {
          gl_FragColor = emptyColorAt(ndc);
          return;
        }
        break;
      }
      vec3 point = origin + direction * hit.distanceMeters;

      // A flame emits its own light, after the lights as Three.js adds
      // totalEmissiveRadiance, and is neither shaded nor reads a normal:
      // seen from the camera, it is the fragment's colour, and seen in a
      // reflection, the reflected ray's light.
      bool isFlame = hit.materialId > MATERIAL_FLAME_FIRST - 0.5;
      if (pass == 0 && isFlame) {
        // The surface keeps a flame's distance and id, and no normal, as
        // none is ever read; a term's pass has no term for it.
        if (frameMode == FRAME_SURFACE) {
          gl_FragColor = vec4(hit.distanceMeters, hit.materialId, 0.0, 0.0);
          return;
        }
        if (frameMode != FRAME_DIRECT && frameMode != FRAME_COMPOSITE) {
          gl_FragColor = vec4(NO_TERM);
          return;
        }
        float flameVignette = vignetteWeight(vNdc);
        gl_FragColor = vec4(
          flameRadianceAt(hit.materialId, point) *
            vignetteExposure(flameVignette) +
            vignetteGlow(flameVignette),
          1.0
        );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <dithering_fragment>
        return;
      }

      vec3 hitLight = vec3(0.0);
      if (isReflection && isFlame) {
        hitLight = flameRadianceAt(hit.materialId, point);
      } else {
        vec3 normal;
        if (isFromSurface) {
          normal = normalOfOctahedral(surfaceTexel.ba);
        } else {
          normal = normalAt(point, hidden);
        }
        if (frameMode == FRAME_SURFACE) {
          gl_FragColor = vec4(
            hit.distanceMeters,
            hit.materialId,
            octahedralOf(normal)
          );
          return;
        }

        // Each term as shadeAt() takes it: NO_TERM to compute it, or 1.0
        // to leave it out, as an off term is, and as both are for the
        // reflections pass's first hit, which needs neither. A sampled
        // term covers the first hit alone, and comes in as NO_TERM, to be
        // computed in place, where no texel is kept.
        bool isFirstHit = pass == 0;
        bool isUnshaded = isFirstHit && frameMode == FRAME_REFLECTIONS;
        float keyShare = NO_TERM;
        if (shadowsMode == TERM_OFF || isUnshaded) {
          keyShare = 1.0;
        } else if (shadowsMode == TERM_SAMPLED && isFirstHit) {
          keyShare = upsampledTermAt(
            shadowsTexture,
            termFactors.z,
            pixel,
            hit.distanceMeters,
            normal,
            point
          ).a;
        }
        float cavityOcclusion = NO_TERM;
        if (occlusionMode == TERM_OFF || isUnshaded) {
          cavityOcclusion = 1.0;
        } else if (occlusionMode == TERM_SAMPLED && isFirstHit) {
          cavityOcclusion = upsampledTermAt(
            occlusionTexture,
            termFactors.x,
            pixel,
            hit.distanceMeters,
            normal,
            point
          ).a;
        }
        ReflectedLight light = shadeAt(
          hit.materialId,
          normal,
          point,
          -direction,
          hidden,
          keyShare,
          cavityOcclusion,
          environmentRadiance,
          shadingNormal,
          specularWeight
        );
        if (frameMode == FRAME_SHADOWS) {
          gl_FragColor = vec4(keyShare);
          return;
        }
        if (frameMode == FRAME_OCCLUSION) {
          gl_FragColor = vec4(cavityOcclusion);
          return;
        }
        hitLight = totalOf(light);
        if (pass == 0) {
          surface = light;
          surfaceNormal = normal;
        }
      }
      if (pass == 1) {
        if (isReflection) {
          // The hit replaces the sheen's environment along the reflected
          // ray by the fade, so nothing counts twice, and the sum never
          // drops below 0, as the sheen pass 0 added is the specular
          // weight times that environment, and the gain only raises the
          // hit's weight, capped at 1.
          float fade = exp(-hit.distanceMeters / reflectionFadeMeters);
          outgoingLight += fade * (
            reflectionWeight * hitLight -
            surfaceSpecularWeight * surfaceEnvironmentRadiance
          );
          reflectionTexel = vec4(fade * hitLight, fade);
        } else {
          outgoingLight = throughTranslucent(
            surface,
            hitLight,
            rayDirection,
            surfaceNormal,
            partColor,
            thicknessMeters,
            hit.distanceMeters,
            translucency
          );
        }
        break;
      }
      outgoingLight = hitLight;
      surfaceEnvironmentRadiance = environmentRadiance;
      surfaceSpecularWeight = specularWeight;

      // Only a hit on a translucent topping, its own id alone, never a
      // decoration's above it, on a translucent layer or on a translucent
      // slot's decoration refracts in the second pass.
      float reachMeters = 0.0;
      int partHidden = HIDE_NONE;
      if (abs(hit.materialId - MATERIAL_TOPPING) < 0.5) {
        translucency = toppingTranslucency;
        partColor = toppingColor;
        thicknessMeters = toppingThicknessMeters;
        reachMeters = toppingThicknessMeters + toppingPileMeters;
        partHidden = HIDE_TOPPING;
      } else if (hit.materialId < MATERIAL_PLATE - 0.5) {
        int slot = int(hit.materialId + 0.5);
        translucency = layerFinishes[slot].z;
        partColor = layerColors[slot];
        thicknessMeters = layerShapes[slot].y;
        reachMeters = layerShapes[slot].y;
        partHidden = slot;
      } else if (
        hit.materialId > MATERIAL_SLOT_FIRST - 0.5 &&
        hit.materialId < MATERIAL_SPRINKLE - 0.5
      ) {
        int slot = int(hit.materialId - MATERIAL_SLOT_FIRST + 0.5);
        int kind = int(decorationKinds[slot].x + 0.5);
        translucency = DECORATION_TRANSLUCENCIES[kind];
        partColor = decorationLooks[slot].rgb;
        thicknessMeters = 2.0 * DECORATION_HALF_HEIGHTS_METERS[kind] *
          decorationPlacements[slot].w;
        reachMeters = thicknessMeters;
        partHidden = HIDE_DECORATION_FIRST + slot;
      }
      if (translucency > 0.0) {
        // A translucent part casts no reflected ray, and its refracted
        // ray is the composite's alone.
        if (frameMode == FRAME_REFLECTIONS) break;
        origin = point;
        direction = refract(rayDirection, surfaceNormal, 1.0 / GLAZE_IOR);
        startMeters = 0.0;
        endMeters = GLAZE_MAX_DISTANCE_PER_THICKNESS *
          max(reachMeters, SURFACE_EPSILON_METERS);
        hidden = partHidden;
        stepFactor = 1.0; // the glaze's march has always stepped the field
        maxSteps = GLAZE_MARCH_STEPS;
        continue;
      }

      // Only an opaque hit on the plate or the topping, its own id alone,
      // reflects, and only where its reflection fade is above 0. The ray
      // reflects about the shading normal, so a worn plate's bumps bend
      // it, and starts off the surface along the geometric normal, as the
      // shadow march does; a direction the bumps turn below the geometric
      // normal's tangent plane marches nothing. It takes the camera march's
      // step factor, and ends where it leaves the bound or a few fade
      // distances out, whichever is nearer.
      if (abs(hit.materialId - MATERIAL_PLATE) < 0.5) {
        reflectionFadeMeters = plateReflectionFadeMeters;
        reflectionGain = PLATE_REFLECTION_GAIN;
      } else if (abs(hit.materialId - MATERIAL_TOPPING) < 0.5) {
        reflectionFadeMeters = toppingReflectionFadeMeters;
      }
      vec3 reflected = reflect(rayDirection, shadingNormal);
      if (
        reflectionsMode == TERM_OFF ||
        reflectionFadeMeters <= 0.0 ||
        dot(reflected, surfaceNormal) < 0.0
      ) {
        break;
      }
      reflectionWeight =
        min(surfaceSpecularWeight * reflectionGain, vec3(1.0));
      // The composite adds what the reflections pass found as the second
      // pass adds its own hit, but with its own pixel's weights, so only
      // the light found is shared. Where no texel is kept, it marches.
      if (reflectionsMode == TERM_SAMPLED) {
        vec4 found = upsampledTermAt(
          reflectionsTexture,
          termFactors.y,
          pixel,
          hit.distanceMeters,
          surfaceNormal,
          point
        );
        if (found.a >= 0.0) {
          outgoingLight += reflectionWeight * found.rgb -
            surfaceSpecularWeight * surfaceEnvironmentRadiance * found.a;
          break;
        }
      }
      origin = point + surfaceNormal * SHADOW_NORMAL_OFFSET_METERS;
      direction = reflected;
      startMeters = 0.0;
      endMeters = min(
        boundSpan(reflected, 0.0, origin).y,
        REFLECTION_FADE_CUTOFF * reflectionFadeMeters
      );
      hidden = HIDE_NONE;
      maxSteps = REFLECTION_MARCH_STEPS;
      isReflection = true;
    }
    if (frameMode == FRAME_REFLECTIONS) {
      // NO_TERM where the pixel cast no reflected ray.
      gl_FragColor = isReflection ? reflectionTexel : vec4(NO_TERM);
      return;
    }
    float vignette = vignetteWeight(vNdc);
    gl_FragColor = vec4(
      outgoingLight * vignetteExposure(vignette) + vignetteGlow(vignette),
      1.0
    );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <dithering_fragment>
  }
`;
