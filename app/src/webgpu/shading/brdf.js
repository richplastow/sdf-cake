/** #### The WGSL of Three.js's physical shading, as far as the cake needs it
 * - Ported from the pinned release's unminified shader chunks, name for
 *   name, each function citing its chunk. What the cake never uses is left
 *   out: clearcoat, sheen, iridescence, anisotropy, transmission, area
 *   lights, and the parameters that only those read.
 * - Every direction is a unit vector in one space, whichever the caller
 *   keeps its lights in: the chunks' is view space, and
 *   src/webgpu/shading/surface.js's the world.
 * - The one formula that is not the chunks' is dfgApprox(), in place of
 *   their lookup texture.
 * - Needs uniformsWgsl and primitivesWgsl, which declares `PI`, beside it.
 */
export const brdfWgsl = /* wgsl */ `
  // From
  // https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/common.glsl.js
  const RECIPROCAL_PI = 0.3183098861837907;
  const EPSILON = 1e-6;
  // The least roughness a light shines on, so it always shows a highlight,
  // from BRDF_GGX() in the chunk it cites.
  const MIN_LIGHT_ROUGHNESS = 0.045;

  // A light as it reaches the point, its direction from the point towards
  // it, from
  // https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/common.glsl.js
  struct IncidentLight {
    color: vec3f,
    direction: vec3f,
  }

  // The light a point reflects towards the viewer, from
  // https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/common.glsl.js
  struct ReflectedLight {
    directDiffuse: vec3f,
    directSpecular: vec3f,
    indirectDiffuse: vec3f,
    indirectSpecular: vec3f,
  }

  // The material at the point, from
  // https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js
  struct PhysicalMaterial {
    diffuseColor: vec3f,
    diffuseContribution: vec3f,
    specularColor: vec3f,
    specularColorBlended: vec3f,
    roughness: f32,
    metalness: f32,
    specularF90: f32,
    dfg: vec2f,
    multiScatteringCompensation: vec3f,
  }

  // From
  // https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/common.glsl.js
  fn pow2(x: f32) -> f32 {
    return x * x;
  }

  // From
  // https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/common.glsl.js
  fn BRDF_Lambert(diffuseColor: vec3f) -> vec3f {
    return RECIPROCAL_PI * diffuseColor;
  }

  // Schlick's Fresnel term, by Epic's fit of its power, from
  // https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/common.glsl.js
  fn F_Schlick(f0: vec3f, f90: f32, dotVH: f32) -> vec3f {
    let fresnel = exp2((-5.55473 * dotVH - 6.98316) * dotVH);
    return f0 * (1.0 - fresnel) + (f90 * fresnel);
  }

  // The hemisphere light's irradiance on a surface, from its normal: the
  // ground's colour below mixed to the sky's above, from
  // https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/lights_pars_begin.glsl.js
  fn getHemisphereLightIrradiance(normal: vec3f) -> vec3f {
    let dotNL = dot(normal, frame.hemisphereDirection);
    let hemiDiffuseWeight = 0.5 * dotNL + 0.5;
    return mix(
      frame.hemisphereGroundColor,
      frame.hemisphereSkyColor,
      hemiDiffuseWeight
    );
  }

  // The visibility term, the share of microfacets neither shadowed nor
  // masked, over 4 x dotNL x dotNV, from
  // https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js
  fn V_GGX_SmithCorrelated(alpha: f32, dotNL: f32, dotNV: f32) -> f32 {
    let a2 = pow2(alpha);
    let gv = dotNL * sqrt(a2 + (1.0 - a2) * pow2(dotNV));
    let gl = dotNV * sqrt(a2 + (1.0 - a2) * pow2(dotNL));
    return 0.5 / max(gv + gl, EPSILON);
  }

  // The distribution term, how many microfacets face the half vector, from
  // https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js
  fn D_GGX(alpha: f32, dotNH: f32) -> f32 {
    let a2 = pow2(alpha);
    let denom = pow2(dotNH) * (a2 - 1.0) + 1.0;
    return RECIPROCAL_PI * a2 / pow2(denom);
  }

  // The specular lobe of one light, from
  // https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js
  fn BRDF_GGX(
    lightDir: vec3f,
    viewDir: vec3f,
    normal: vec3f,
    material: PhysicalMaterial
  ) -> vec3f {
    let f0 = material.specularColorBlended;
    let f90 = material.specularF90;
    let roughness = max(material.roughness, MIN_LIGHT_ROUGHNESS);
    let alpha = pow2(roughness);
    let halfDir = normalize(lightDir + viewDir);
    let dotNL = saturate(dot(normal, lightDir));
    let dotNV = saturate(dot(normal, viewDir));
    let dotNH = saturate(dot(normal, halfDir));
    let dotVH = saturate(dot(viewDir, halfDir));
    let F = F_Schlick(f0, f90, dotVH);
    let V = V_GGX_SmithCorrelated(alpha, dotNL, dotNV);
    let D = D_GGX(alpha, dotNH);
    return F * (V * D);
  }

  // The specular lobe's response to an even environment, split as the
  // chunk's material.dfg holds it: x, which scales the specular colour, and
  // y, which is added to it. The chunk reads a lookup texture; this is
  // Karis's fit, which needs none, so a compute shader could call it too:
  // https://www.unrealengine.com/en-US/blog/physically-based-shading-on-mobile
  // It is the formula of DFGApprox() in r160's chunk,
  // https://raw.githubusercontent.com/mrdoob/three.js/r160/src/renderers/shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js
  // Against r187's table it gives a dielectric the same sheen to within a
  // few hundredths, and a half-rough metal 11 to 21 % more direct highlight.
  fn dfgApprox(dotNV: f32, roughness: f32) -> vec2f {
    const c0 = vec4f(-1.0, -0.0275, -0.572, 0.022);
    const c1 = vec4f(1.0, 0.0425, 1.04, -0.04);
    let r = roughness * c0 + c1;
    let a004 = min(r.x * r.x, exp2(-9.28 * dotNV)) * r.x + r.y;
    return vec2f(-1.04, 1.04) * a004 + r.zw;
  }

  // Adds the light an even environment reflects after one bounce between
  // microfacets, and after more, by Fdez-Agüera's model, from
  // https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js
  fn computeMultiscattering(
    fab: vec2f,
    specularColor: vec3f,
    specularF90: f32,
    singleScatter: ptr<function, vec3f>,
    multiScatter: ptr<function, vec3f>
  ) {
    let Fr = specularColor;
    let FssEss = Fr * fab.x + specularF90 * fab.y;
    let Ess = fab.x + fab.y;
    let Ems = 1.0 - Ess;
    let Favg = Fr + (1.0 - Fr) * 0.047619; // 1/21
    let Fms = FssEss * Favg / (1.0 - Ems * Favg);
    *singleScatter += FssEss;
    *multiScatter += Fms * Ems;
  }

  // Adds one light, as it reaches the point, from
  // https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js
  fn RE_Direct_Physical(
    directLight: IncidentLight,
    geometryNormal: vec3f,
    geometryViewDir: vec3f,
    material: PhysicalMaterial,
    reflectedLight: ptr<function, ReflectedLight>
  ) {
    let dotNL = saturate(dot(geometryNormal, directLight.direction));
    let irradiance = dotNL * directLight.color;
    let specularBRDF = BRDF_GGX(
      directLight.direction,
      geometryViewDir,
      geometryNormal,
      material
    );
    (*reflectedLight).directSpecular +=
      irradiance * specularBRDF * material.multiScatteringCompensation;
    // Light the specular lobe reflects never reaches the diffuse one.
    let halfDir = normalize(directLight.direction + geometryViewDir);
    let dotVH = saturate(dot(geometryViewDir, halfDir));
    let F = F_Schlick(material.specularColor, material.specularF90, dotVH);
    let diffuseBRDF = BRDF_Lambert(material.diffuseContribution);
    (*reflectedLight).directDiffuse += irradiance * diffuseBRDF * (1.0 - F);
  }

  // Adds the light that arrives from all round, as diffuse, from
  // https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js
  fn RE_IndirectDiffuse_Physical(
    irradiance: vec3f,
    material: PhysicalMaterial,
    reflectedLight: ptr<function, ReflectedLight>
  ) {
    var singleScattering = vec3f(0.0);
    var multiScattering = vec3f(0.0);
    computeMultiscattering(
      material.dfg,
      material.specularColor,
      material.specularF90,
      &singleScattering,
      &multiScattering
    );
    let diffuse = irradiance * BRDF_Lambert(material.diffuseContribution) *
      (1.0 - singleScattering - multiScattering);
    (*reflectedLight).indirectDiffuse += diffuse;
  }

  // Adds the environment's radiance along the reflected ray, as specular,
  // from
  // https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js
  // The chunk's also takes an irradiance, which scales the multiple
  // scattering and a diffuse term; the cake's shading gives it 0, so
  // neither is here.
  fn RE_IndirectSpecular_Physical(
    radiance: vec3f,
    material: PhysicalMaterial,
    reflectedLight: ptr<function, ReflectedLight>
  ) {
    var singleScatteringDielectric = vec3f(0.0);
    var multiScatteringDielectric = vec3f(0.0);
    var singleScatteringMetallic = vec3f(0.0);
    var multiScatteringMetallic = vec3f(0.0);
    computeMultiscattering(
      material.dfg,
      material.specularColor,
      material.specularF90,
      &singleScatteringDielectric,
      &multiScatteringDielectric
    );
    computeMultiscattering(
      material.dfg,
      material.diffuseColor,
      material.specularF90,
      &singleScatteringMetallic,
      &multiScatteringMetallic
    );
    let singleScattering = mix(
      singleScatteringDielectric,
      singleScatteringMetallic,
      material.metalness
    );
    (*reflectedLight).indirectSpecular += radiance * singleScattering;
  }

  // The share of the specular light an ambient occlusion leaves, from
  // https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js
  fn computeSpecularOcclusion(
    dotNV: f32,
    ambientOcclusion: f32,
    roughness: f32
  ) -> f32 {
    return saturate(
      pow(dotNV + ambientOcclusion, exp2(-16.0 * roughness - 1.0)) -
        1.0 + ambientOcclusion
    );
  }
`;
