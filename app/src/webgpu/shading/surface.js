/** #### The WGSL that shades a point on the cake, as Three.js would a mesh
 * - Mirrors shadeAt() of src/raymarch/fragment.js and the functions it
 *   calls, name for name and in its order, but for lightShareAt() and
 *   occlusionAt(), which walk the field and so live in
 *   src/webgpu/march/trace.js. The caller works those two terms out, and
 *   shadeAt() takes them as numbers.
 * - shadeAt()'s body is in two steps the GLSL has not: shadeAlbedoAt(),
 *   which takes the albedo too, for a decoration drawn as a mesh, which knows
 *   its own; and shadeMaterialAt(), which takes every property that varies
 *   across a surface, for a face drawn from textures of them, so that it
 *   reads no field.
 * - Lighting is done in world space, where `frame` keeps the lights, not in
 *   view space, where Three.js does: only the angles between directions
 *   matter, and those are the same in both.
 * - Nothing here marches, so any fragment shader that has a point, its
 *   normal and its material id can call it.
 * - Needs uniformsWgsl, the modules of src/webgpu/sdf/ and brdfWgsl beside
 *   it.
 */
export const surfaceWgsl = /* wgsl */ `
  // The directional lights in frame: key, back, plate and plate fill.
  const DIRECTIONAL_LIGHT_COUNT = 4;
  // The step either way along each axis, in metres, over which a plate
  // texture's height is read, forward, to bend the normal at a hit.
  const PLATE_BUMP_EPSILON_METERS = 0.0001;
  // The hole strength, unitless, up to which a holed layer's occlusion and
  // shade tint fade in from none, under every holed material's, so a
  // strength springing to or from 0 never switches them in one frame.
  const AO_FADE_STRENGTH = 0.1;
  // A physical material's least roughness, as Three.js's own shading sets
  // it, so a light always shows a highlight.
  const MIN_ROUGHNESS = 0.045;
  // A dielectric's specular colour at normal incidence, 4% of the light,
  // as Three.js's lights_physical_fragment sets it without an IOR.
  const DIELECTRIC_SPECULAR_COLOR = vec3f(0.04);

  // The plate's unit normal at p, bent by its texture's bumps: Blinn's
  // bump mapping, https://dl.acm.org/doi/10.1145/965139.507101, from the
  // height's forward differences along each axis, so three more reads,
  // the normal tilted against the height's gradient across the surface.
  // A texture with no bumps leaves it as it is. The height at p itself is
  // plateWear's z, as plateWearAt() gives it, so the three taps are the
  // only other reads.
  fn plateBumpNormal(normal: vec3f, p: vec3f, plateWear: vec3f) -> vec3f {
    if (!plateHasBump()) { return normal; }
    const e = PLATE_BUMP_EPSILON_METERS;
    let height = plateWear.z;
    let gradient = vec3f(
      plateHeightAt(p + vec3f(e, 0.0, 0.0)) - height,
      plateHeightAt(p + vec3f(0.0, e, 0.0)) - height,
      plateHeightAt(p + vec3f(0.0, 0.0, e)) - height
    ) / e;
    return normalize(normal - (gradient - dot(gradient, normal) * normal));
  }

  // The share of the sheen and the back light taken away where a surface is
  // seen edge-on is frame.grazingDim, written by setLightsForColorScheme():
  // Fresnel flares them there, which a red Dark Mode tint makes glaring.
  // The power keeps the dim to grazing views: 3% of it applies at 60
  // degrees from face-on, 22% at 75 and 63% at 85.
  const GRAZING_DIM_POWER = 5.0; // pow() exponent, unitless
  const ENVIRONMENT_WINDOW_RADIANCE = 1.5; // unitless, white
  const ENVIRONMENT_WINDOW_SHARPNESS = 8.0; // pow() exponent, unitless

  // A metal plate keeps this share of the sheen and the back light, which
  // would otherwise flatten its metallic look, scaled by its metalness.
  const METAL_SHEEN_SHARE = 0.05; // unitless

  // The filter, linear and unitless, that a material with a rim magenta of
  // 1 puts on the back light and the sheen: it keeps the red, takes most
  // of the green and some of the blue, so a yellow-orange rim turns
  // red-magenta, while the deep red of Dark Mode barely changes. A smaller
  // rim magenta mixes it in from white. First guess, to tune by eye.
  const RIM_MAGENTA_FILTER = vec3f(1.2, 0.5, 0.85);

  // The plate's colour bounced onto the cake, a fake: the irradiance it
  // adds per unit of the plate's linear albedo, unitless, and the height
  // above the plate, in metres, over which it falls to 1/e. Not scaled by
  // the colour scheme. First guesses, to tune by eye.
  const PLATE_BOUNCE_IRRADIANCE = 0.5;
  const PLATE_BOUNCE_HEIGHT_METERS = 0.03;

  // The environment a reflected ray sees, as radiance: the hemisphere
  // light's sky and ground mixed by the ray's height along its direction,
  // blurred towards their mean by the roughness, plus a soft window along
  // the first directional light's direction, the key light. The ray and
  // both directions are in world space, and the lights ride the rig with
  // the camera. The window's radiance does not follow the fill's
  // intensity. The whole radiance takes the colour scheme's sheen tint, a
  // linear colour. First guesses, to tune by eye.
  fn environmentRadianceAt(reflected: vec3f, roughness: f32) -> vec3f {
    var radiance = vec3f(0.0);
    let mirror = mix(
      frame.hemisphereGroundColor,
      frame.hemisphereSkyColor,
      0.5 * dot(reflected, frame.hemisphereDirection) + 0.5
    );
    let mean = 0.5 * (frame.hemisphereSkyColor + frame.hemisphereGroundColor);
    radiance += mix(mirror, mean, roughness);
    radiance += ENVIRONMENT_WINDOW_RADIANCE * pow(
      max(dot(reflected, frame.directionalLightDirections[0].xyz), 0.0),
      ENVIRONMENT_WINDOW_SHARPNESS
    );
    return radiance * frame.sheenTint;
  }

  // The light a surface point reflects towards the viewer, split as
  // Three.js's ReflectedLight: the material at it, as
  // lights_physical_fragment builds it for a mesh without maps, lit by each
  // directional light and by the hemisphere light, with a holed layer's
  // cavities warmed and occluded. It takes the material id, the unit normal
  // and the point in the world, and the unit direction from the point
  // towards the viewer. A plate hit is shaded with its normal bent by
  // plateBumpNormal(); the plate's bounce and the key light's facing test
  // keep the geometric one.
  //
  // The key light's share, from lightShareAt(), and the cavities'
  // occlusion, from occlusionAt(), each 0.0 to 1.0, come from the caller,
  // or as 1.0 to leave the term out. Either may be 1.0 where the point has
  // no such term: a face turned from the key light takes none of it
  // whatever its share, and only a layer whose holes show is occluded.
  fn shadeAt(
    materialId: f32,
    normal: vec3f,
    point: vec3f,
    toViewer: vec3f,
    keyShare: f32,
    cavityOcclusion: f32
  ) -> ReflectedLight {
    // A worn metal plate's patina, scratch and bump height, worked out once
    // for the pixel; every other pixel leaves it 0.
    var plateWear = vec3f(0.0);
    if (
      abs(materialId - MATERIAL_PLATE) < 0.5 &&
      isPlateTexture(PLATE_TEXTURE_WORN_METAL)
    ) {
      plateWear = plateWearAt(point);
    }
    return shadeAlbedoAt(
      materialId,
      normal,
      point,
      toViewer,
      keyShare,
      cavityOcclusion,
      cakeAlbedoOf(materialId, plateWear, point),
      plateWear
    );
  }

  // The light shadeAt() gives, for a caller that knows the point's albedo,
  // linear and before any cavity warms it, and a worn metal plate's
  // plateWear, vec3f(0.0) for anything else. For a decoration it reads
  // neither the cake's field nor the scatter. A plate's normal is bent by
  // its texture's bumps, for all but the terms that want the geometry.
  fn shadeAlbedoAt(
    materialId: f32,
    normal: vec3f,
    point: vec3f,
    toViewer: vec3f,
    keyShare: f32,
    cavityOcclusion: f32,
    plainAlbedo: vec3f,
    plateWear: vec3f
  ) -> ReflectedLight {
    var shadingNormal = normal;
    if (abs(materialId - MATERIAL_PLATE) < 0.5) {
      shadingNormal = plateBumpNormal(normal, point, plateWear);
    }
    return shadeMaterialAt(
      materialId,
      normal,
      shadingNormal,
      point,
      toViewer,
      keyShare,
      cavityOcclusion,
      plainAlbedo,
      cakeRoughnessOf(materialId, plateWear, point)
    );
  }

  // The light shadeAlbedoAt() gives, for a caller that knows the point's
  // roughness and its normal too, so it reads neither the cake's field nor a
  // plate's texture. The geometric normal says whether the surface faces the
  // key light, and how much of the plate's bounce it takes, and every other
  // term takes the shading normal. Both are unit vectors.
  fn shadeMaterialAt(
    materialId: f32,
    geometricNormal: vec3f,
    shadingNormal: vec3f,
    point: vec3f,
    toViewer: vec3f,
    keyShare: f32,
    cavityOcclusion: f32,
    plainAlbedo: vec3f,
    roughness: f32
  ) -> ReflectedLight {
    // A holed layer's cavities: their occlusion, faded in with the hole
    // strength up to AO_FADE_STRENGTH, warms the albedo by its depth, and
    // scales the indirect light once that is in. A layer whose holes are
    // filled, as layerDistance() reads it, has none.
    var occlusion = 1.0;
    // A sponge layer, a layer with a crumb, takes spongeShadeTint, faded in
    // with its hole strength as the occlusion is, so a layer that gains or
    // loses its holes between cakes fades its tint in or out.
    var shadeTint = vec3f(1.0);
    if (materialId < MATERIAL_PLATE - 0.5) {
      let slot = i32(materialId + 0.5);
      let holeStrength = cake.layerCrumbs[slot].x;
      shadeTint = mix(
        vec3f(1.0),
        cake.spongeShadeTint,
        min(holeStrength / AO_FADE_STRENGTH, 1.0)
      );
      if (holeStrength > 0.0 && cake.layerFinishes[slot].w <= 0.5) {
        occlusion = mix(
          1.0,
          cavityOcclusion,
          min(holeStrength / AO_FADE_STRENGTH, 1.0)
        );
      }
    }
    var albedo = plainAlbedo;
    if (occlusion < 1.0) {
      albedo = warmedCrumbAlbedo(albedo, 1.0 - occlusion);
    }
    let metalness = cakeMetalnessOf(materialId);
    let sheenShare = mix(1.0, METAL_SHEEN_SHARE, metalness);
    var material: PhysicalMaterial;
    material.diffuseColor = albedo;
    material.diffuseContribution = albedo * (1.0 - metalness);
    material.metalness = metalness;
    material.roughness = clamp(roughness, MIN_ROUGHNESS, 1.0);
    material.specularColor = DIELECTRIC_SPECULAR_COLOR;
    material.specularColorBlended = mix(
      DIELECTRIC_SPECULAR_COLOR,
      albedo,
      metalness
    );
    material.specularF90 = 1.0;

    // The multiple-scattering terms, as Three.js's lights_fragment_begin
    // fills them under STANDARD, with dfgApprox() for its lookup texture.
    let dotNV = saturate(dot(shadingNormal, toViewer));
    let grazingShare =
      1.0 - frame.grazingDim * pow(1.0 - dotNV, GRAZING_DIM_POWER);
    // The back light's share: the metal's sheen share and the grazing
    // share, and on a plate the metalness too, so a china plate, which the
    // light's red or warm tint would turn cream, never sees it.
    var backShare = sheenShare * grazingShare;
    if (abs(materialId - MATERIAL_PLATE) < 0.5) { backShare *= metalness; }
    // The back light's and the sheen's filter, for a material that rims
    // magenta.
    let rimFilter = mix(
      vec3f(1.0),
      RIM_MAGENTA_FILTER,
      cakeRimMagentaOf(materialId)
    );
    material.dfg = dfgApprox(dotNV, material.roughness);
    let singleScatterEnergy = material.dfg.x + material.dfg.y;
    material.multiScatteringCompensation =
      1.0 + material.specularColorBlended * (1.0 / singleScatterEnergy - 1.0);

    var reflectedLight =
      ReflectedLight(vec3f(0.0), vec3f(0.0), vec3f(0.0), vec3f(0.0));

    // Each directional light, in the order FRAME_UNIFORM_TABLE gives. Only
    // the first, the key, takes the shadow's share, and a face turned from
    // it takes none, by its geometric normal, so a bump on it catches no
    // light. The second, the back light, takes its own share instead,
    // filtered by the rim magenta, and the third and fourth, the plate
    // lights, the metalness itself, so only a metal sees them:
    // RE_Direct_Physical() scales every term it adds by the light's colour,
    // so where the metalness is 0 they are skipped, and would add nothing.
    for (var i = 0; i < DIRECTIONAL_LIGHT_COUNT; i++) {
      let directionToLight = frame.directionalLightDirections[i].xyz;
      var share = backShare * rimFilter;
      if (i >= 2) { share = vec3f(metalness); }
      if (i == 0) {
        let isLit = dot(geometricNormal, directionToLight) > 0.0;
        share = vec3f(select(0.0, keyShare, isLit));
      }
      if (i < 2 || metalness > 0.0) {
        RE_Direct_Physical(
          IncidentLight(
            frame.directionalLightColors[i].rgb * share,
            directionToLight
          ),
          shadingNormal,
          toViewer,
          material,
          &reflectedLight
        );
      }
    }

    // The hemisphere light, as diffuse irradiance.
    var irradiance = getHemisphereLightIrradiance(shadingNormal);
    // The plate's colour bounced onto every other part, a fake standing in
    // for the diffuse bounce a single reflected ray cannot see: weighted
    // for the normal as r187's getHemisphereLightIrradiance() weights its
    // ground colour, so a side takes half and an underside all of it, and
    // fading with the height above the plate, on which the stack stands at
    // y = 0. A cake with no plate takes none.
    if (
      cake.plateBoundRadiusMeters > 0.0 &&
      abs(materialId - MATERIAL_PLATE) >= 0.5
    ) {
      irradiance += cake.plateColor * PLATE_BOUNCE_IRRADIANCE *
        (0.5 - 0.5 * geometricNormal.y) *
        exp(-max(point.y, 0.0) / PLATE_BOUNCE_HEIGHT_METERS);
    }
    RE_IndirectDiffuse_Physical(
      irradiance * shadeTint,
      material,
      &reflectedLight
    );

    // The environment as indirect specular.
    let environmentRadiance = rimFilter * sheenShare * grazingShare *
      environmentRadianceAt(
        reflect(-toViewer, shadingNormal),
        material.roughness
      );
    RE_IndirectSpecular_Physical(
      environmentRadiance,
      material,
      &reflectedLight
    );

    // A holed layer's cavities, occluded once both indirect terms are in,
    // as Three.js's aomap_fragment chunk applies an occlusion map: the
    // diffuse scaled by the occlusion, the specular by
    // computeSpecularOcclusion().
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
  fn totalOf(light: ReflectedLight) -> vec3f {
    return light.directDiffuse + light.directSpecular +
      light.indirectDiffuse + light.indirectSpecular;
  }
`;
