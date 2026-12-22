// The standard outdoor materials all read one PMREM atlas. Keep Three's
// face conventions and roughness curve, but project each direction once.
// Face UVs are ratios, so normalising a ray before projecting is redundant.
// The probe itself has no mip chain. Its filtered tiles are all at LOD 0.
export const stationProbe = /* glsl */ `
#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV) && !defined(PHYSICAL)
  vec2 probeFace(vec3 dir,out vec2 uv){
    float id=getFace(dir);
    uv=getUV(dir,id);
    return id>2.?vec2(id-3.,1.):vec2(id,0.);
  }
  const vec2 probeStep=vec2(CUBEUV_TEXEL_WIDTH,CUBEUV_TEXEL_HEIGHT);
  vec3 probeTap(vec2 texel){
    // The banks grow upwards from the last row of the atlas.
    return textureLod(envMap,vec2(0.,1.)+probeStep*texel,0.).rgb;
  }
  vec3 getIBLIrradiance(vec3 n){
    vec2 uv;
    vec2 face=probeFace(envMapRotation*(n*mat3(viewMatrix)),uv);
    // Diffuse always reads level -2, six 48px banks to the right
    // of level 4. Each 16px tile includes a one-pixel gutter.
    vec2 at=16.*face+14.*uv+vec2(289.,-63.);
    return PI*envMapIntensity*probeTap(at);
  }
  vec3 getIBLRadiance(vec3 eye,vec3 n,float roughness){
    vec3 ray=mix(reflect(-eye,n),n,roughness*roughness);
    vec2 uv;
    vec2 face=probeFace(envMapRotation*(ray*mat3(viewMatrix)),uv);
    float mip=clamp(roughnessToMip(roughness),-2.,CUBEUV_MAX_MIP);
    // At full gloss keep both taps in bounds, weighting the last at 1.
    float level=min(floor(mip),CUBEUV_MAX_MIP-1.);
    vec2 slot=(face+uv-vec2(0.,4.))*exp2(max(level,4.));
    vec2 lo=slot+1.-2.*uv+vec2(48.*max(4.-level,0.),0.);
    // Levels -2..4 move horizontally. Above 4 the tile doubles in size.
    vec2 hi=lo+(level<4.?vec2(-48.,0.):slot);
    return envMapIntensity*mix(probeTap(lo),probeTap(hi),mip-level);
  }
#else
  #include <envmap_physical_pars_fragment>
#endif
`;
