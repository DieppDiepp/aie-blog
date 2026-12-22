import { terrainHeight, tarn } from "./terrain";
import { onIsland, woods } from "./woodland";

// A reflected eye ray can see across the pool. Keep the nearest four
// trunks, not just the ones inside the walking camera's frustum. Pack
// components together so four ray tests share a single direction.
export function springStands() {
  const stands = new Float32Array(4 * 16);
  for (const { bridge, trees } of woods) {
    const pool = tarn(bridge);
    const center = onIsland(bridge, pool.x, pool.z);
    const offset =
      16 * (Number(bridge.x > 0) + 2 * Number(bridge.z > 0));
    const nearest = [Infinity, Infinity, Infinity, Infinity];
    const order: number[] = [];
    for (let i = 0; i < trees.length; i++) {
      const tree = trees[i];
      const d = (tree.x - center.x) ** 2 + (tree.z - center.z) ** 2;
      if (d >= nearest[3]) continue;
      let j = 3;
      while (j > 0 && d < nearest[j - 1]) {
        nearest[j] = nearest[j - 1];
        order[j] = order[j - 1];
        j--;
      }
      nearest[j] = d;
      order[j] = i;
    }
    for (let j = 0; j < 4; j++) {
      const tree = trees[order[j]];
      stands[offset + j] = tree.x;
      stands[offset + j + 4] = tree.z;
      stands[offset + j + 8] = terrainHeight(tree.x, tree.z);
      stands[offset + j + 12] = 1 / tree.scale;
    }
  }
  return stands;
}

// Intersect the rippled reflection with vertical tree profiles in
// metres above the deck. The four columns hold x, z, foot and inverse
// scale. The horizon and the zenith fade out before the ray degenerates.
export const bankReflection = /* glsl */ `
  uniform mat4 springStand[4];
  float bankReflection(vec2 p,vec3 ray,int island,float spread){
    if(spread>=.135||ray.y<=.012||ray.y>=.83)return 0.;
    mat4 stand=springStand[island];
    vec4 x=stand[0]-p.x;
    vec4 z=stand[1]-p.y;
    float inv=inversesqrt(max(.001,dot(ray.xz,ray.xz)));
    vec2 direction=ray.xz*inv;
    vec4 along=direction.x*x+direction.y*z;
    vec4 high=(along*(ray.y*inv)-stand[2])*stand[3];
    vec4 gap=abs(direction.x*z-direction.y*x)*stand[3];

    // Lower boughs on the snow island. On the others the long shafts
    // open into a wider crown. Blur the edges in proportion to distance.
    float base=island==1 ? 1.76 : (island==3 ? 5.4 : 3.25);
    vec4 taper=1.-smoothstep(island==1 ? 2.8 : 7.2,11.,high);
    vec4 crown=smoothstep(base,base+1.7,high)*taper;
    vec4 width=.285+3.04*crown;
    vec4 blur=max(vec4(.075),along*(.011+spread*.29));
    vec4 hit=(1.-smoothstep(width-blur,width+blur,gap))*taper*smoothstep(-.08,.14,high);
    float cover=max(max(hit.x,hit.y),max(hit.z,hit.w));
    return cover*smoothstep(.012,.066,ray.y)*(1.-smoothstep(.62,.83,ray.y))
                *(1.-smoothstep(.052,.135,spread));
  }
`;
