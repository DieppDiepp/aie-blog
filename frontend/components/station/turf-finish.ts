import { bridges } from "./archipelago";
import { turf } from "./turf-paint";

// All four islands share the same approach width. Keep the paving,
// plinth trim and wet sand on their original mineral finish.
export const turfFinish = /* glsl */ `
  bool onTurf(float meadow,float radius2,float bank,vec2 local){
    return meadow==1. && radius2>74. && bank>.33 &&
           (local.y<0. || abs(local.x)>${bridges[0].half});
  }

  vec2 turfUV(vec2 slab){
    const mat2 weave=mat2(.29,.12,-.12,.29);
    const vec2 pitch=vec2(${turf.size}.,-${turf.size}.)/2048.;
    const vec2 center=vec2(${turf.x}.,${2048 - turf.y}.)/2048.;
    vec2 tile=weave*slab;
    tile+=.125*sin(tile.yx*vec2(1.61,1.93));
    return center+pitch*(fract(tile)-.5);
  }

  vec3 turfColor(vec3 ground,vec3 leaf,vec2 quadrant,float bank,float spread,float grain){
    // Trails are paler than the rust on the dune island and less
    // green than the beds everywhere else.
    float rust=quadrant.x*quadrant.y;
    float root=rust>.5 ? .68*ground.r-ground.g : ground.g-.86*ground.r;
    float cover=smoothstep(.0,.069,root)*smoothstep(.33,.88,bank)
               *(1.-smoothstep(.026,.08,spread));
    float lit=max(ground.r,max(ground.g,ground.b));
    vec3 grass=ground*(1.+1.43*(leaf.r-.503));
    grass+=lit*leaf.g*vec3(.19,.48,.041);
    // Let the underlying soil break up the repeating blossom clusters.
    // Buttercup, frost, cherry and desert poppy.
    vec3 north=mix(vec3(2.32,1.68,.44),vec3(1.31,2.45,3.4),quadrant.x);
    vec3 south=mix(vec3(2.96,1.34,1.83),vec3(2.02,.48,.19),quadrant.x);
    vec3 petal=mix(north,south,quadrant.y);
    float bloom=leaf.b*smoothstep(.45,.63,grain);
    return mix(ground,mix(grass,lit*petal,bloom),cover);
  }
`;
