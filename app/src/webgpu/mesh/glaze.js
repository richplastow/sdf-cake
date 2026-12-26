/** #### The WGSL of the glaze shell: a translucent topping over the cake
 * - The shell's two faces are the topping's own surface, which mesher.js
 *   traces while isGlazed() in faces.js says so, each vertex's spare number
 *   the topping's thickness there, in metres. The faces of the stack are then
 *   traced, and drawn, without the topping, so the cake beneath is in the
 *   frame when the shell is drawn over it.
 * - `glazeVertexMain` puts the shell in place. `glazeCutMain` draws its depth
 *   alone, and `glazeFragmentMain` then the colour of the pixels whose depth
 *   is left, blended over the frame: a shader discards or shades, never
 *   both, as Metal's compiler needs.
 * - The frame holds colours already tone mapped and encoded, so the blend
 *   gives the linear light's sum where what lies beneath is as the shader
 *   estimates it, the topmost layer lit as the shell is. What lies beneath is
 *   dimmed, never bent or recoloured.
 * - Is pasted into the mesh view's shader, whose modules it needs, and whose
 *   keyShareAt() gives the shadow.
 */
export const glazeWgsl = /* wgsl */ `
  // The glaze's index of refraction, its Fresnel reflectance seen face-on,
  // and the least of its colour's channels taken as its transmittance, all
  // unitless, as src/raymarch/fragment.js has them.
  const GLAZE_IOR = 1.35;
  const GLAZE_F0 =
    ((GLAZE_IOR - 1.0) / (GLAZE_IOR + 1.0)) *
    ((GLAZE_IOR - 1.0) / (GLAZE_IOR + 1.0));
  const GLAZE_MIN_TRANSMITTANCE = 0.001;
  // The least encoded colour the light from beneath is taken as, so the
  // blend never divides by 0.0: one step of 8 bits.
  const GLAZE_MIN_BENEATH = 1.0 / 255.0;

  // As FaceVertexOutput has it, with the vertex's spare number.
  struct GlazeVertexOutput {
    @builtin(position) @invariant position: vec4f,
    @location(0) @interpolate(linear) ndc: vec2f,
    @location(1) @interpolate(perspective, centroid) normal: vec3f,
    @location(2) @interpolate(perspective, centroid) point: vec3f,
    @location(3) @interpolate(perspective, centroid) thicknessMeters: f32,
  }

  @vertex
  fn glazeVertexMain(
    @location(0) position: vec4f,
    @location(1) normal: vec4f
  ) -> GlazeVertexOutput {
    let clip = frame.viewProjectionMatrix * vec4f(position.xyz, 1.0);
    return GlazeVertexOutput(
      clip,
      clip.xy / clip.w,
      normal.xyz,
      position.xyz,
      normal.w
    );
  }

  // Discards what the slice has taken, and what is not the topping: a drip's
  // edge is therefore the field's, not the grid's.
  @fragment
  fn glazeCutMain(
    @location(2) @interpolate(perspective, centroid) point: vec3f
  ) {
    let materialId = stackFieldOf(point, HIDE_DECORATIONS, true).y;
    if (
      cutDistanceOf(point) < 0.0 ||
      abs(materialId - MATERIAL_TOPPING) >= 0.5
    ) {
      discard;
    }
  }

  // The glaze's pixel: a colour and an alpha, premultiplied, that dim what
  // the frame holds and add the shell's own light, as throughTranslucent() in
  // src/raymarch/fragment.js sums the two. It absorbs by the Beer–Lambert
  // law, https://en.wikipedia.org/wiki/Beer%E2%80%93Lambert_law, over the
  // path a refracted ray would take through the topping, and weighs what
  // lies beneath by 1.0 less Schlick's Fresnel term.
  @fragment
  fn glazeFragmentMain(input: GlazeVertexOutput) -> @location(0) vec4f {
    let normal = normalize(input.normal);
    let toViewer =
      normalize(frame.cameraWorldMatrix[3].xyz - input.point);
    let light = shadeAlbedoAt(
      MATERIAL_TOPPING,
      normal,
      input.point,
      toViewer,
      keyShareAt(normal, input.point),
      1.0,
      cake.toppingColor,
      vec3f(0.0)
    );
    let translucency = cake.toppingTranslucency;
    let diffuse = light.directDiffuse + light.indirectDiffuse;
    // The shell's own light: its sheen whole, and its colour the less the
    // more it lets through.
    let ownLight = light.directSpecular + light.indirectSpecular +
      (1.0 - translucency) * diffuse;
    // The light from beneath, as estimated: the shell's diffuse light on the
    // topmost layer's colour.
    let color = max(cake.toppingColor, vec3f(GLAZE_MIN_TRANSMITTANCE));
    let beneathLight = diffuse / color * topLayerColor();
    // The path through the topping, as long as the GLSL's refracted ray's.
    let cosV = saturate(dot(normal, toViewer));
    let cosT = sqrt(1.0 - (1.0 - cosV * cosV) / (GLAZE_IOR * GLAZE_IOR));
    let thickness =
      max(input.thicknessMeters, cake.toppingThicknessMeters);
    let transmittance = pow(
      color,
      vec3f(
        (1.0 - translucency) * thickness /
          (max(cake.toppingThicknessMeters, SURFACE_EPSILON_METERS) * cosT)
      )
    );
    let fresnel = F_Schlick(vec3f(GLAZE_F0), 1.0, cosV).x;
    let tau = translucency * (1.0 - fresnel) * transmittance;
    // Solve for the one alpha, and the colour, that give the encoded sum.
    let full = encodedColorOf(ownLight + tau * beneathLight, input.ndc);
    let own = encodedColorOf(ownLight, input.ndc);
    let base = max(
      encodedColorOf(beneathLight, input.ndc),
      vec3f(GLAZE_MIN_BENEATH)
    );
    let gain = (full - own) / base;
    // Past this the colour would be below 0.0, which the target clamps.
    let limit = full / base;
    let k = saturate(
      min(
        (gain.r + gain.g + gain.b) / 3.0,
        min(limit.r, min(limit.g, limit.b))
      )
    );
    let rgb =
      max(dithering(full - k * base, input.position.xy), vec3f(0.0));
    // The canvas is premultiplied: no colour may exceed its alpha.
    let alpha = max(1.0 - k, max(rgb.r, max(rgb.g, rgb.b)));
    return vec4f(rgb, alpha);
  }

  // outputColorOf() without its dithering: a linear light vignetted, tone
  // mapped and encoded.
  fn encodedColorOf(light: vec3f, ndc: vec2f) -> vec3f {
    let vignette = vignetteWeight(ndc);
    let vignetted = light * vignetteExposure(vignette) + vignetteGlow(vignette);
    return sRGBTransferOETF(NeutralToneMapping(vignetted));
  }

  // The colour of the topmost layer: the highest slot with any height, or
  // black for a cake with none.
  fn topLayerColor() -> vec3f {
    var color = vec3f(0.0);
    for (var slot = 0; slot < LAYER_SLOTS; slot++) {
      if (slot >= cake.layerCount) { break; }
      if (cake.layerShapes[slot].y > 0.0) {
        color = cake.layerColors[slot].rgb;
      }
    }
    return color;
  }
`;
