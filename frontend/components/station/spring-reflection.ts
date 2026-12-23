import { deckY } from "./deck-bounds";
import { domeRadius, roomFloor } from "./pavilion-size";
import { pavilionScale } from "./zones";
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

export const pavilionReflection = /* glsl */ `
  // The pavilions share the same plinth and approach as the dry path.
  // Project in model metres from the wet deck. A grazing ray sees a
  // drum on three banks and the actual hemisphere at the observatory.
  vec4 springHall(vec2 wall,vec2 axis,vec3 ray,int island,float spread,vec3 light){
    if(ray.y<=0. || ray.y>.72 || dot(wall,ray.xz)<=0.)return vec4(0.);
    bool dome=island==1;
    vec3 center=vec3(wall.x,${(roomFloor - deckY).toFixed(4)},wall.y)/${pavilionScale};
    vec3 d=dome?ray:vec3(ray.x,0.,ray.z);
    vec3 extent=dome?center:vec3(center.x,0.,center.z);
    float r=dome?${domeRadius}:3.28;
    // Solve the same quadratic in 3D for glass and in XZ for walls.
    float inv=1./dot(d,d);
    float nearest=dot(d,extent)*inv;
    vec3 miss=extent-nearest*d;
    float chord=r*r-dot(miss,miss);
    float blur=.096+min(.68,spread*.97);
    float edge=2.*r*blur;
    if(chord<=-edge)return vec4(0.);
    float distanceToGlass=nearest-sqrt(max(0.,chord*inv));
    vec3 hit=ray*distanceToGlass-center;
    float y=hit.y;
    float cover=smoothstep(-edge,edge,chord)*smoothstep(0.,.07,ray.y);
    if(!dome)cover*=1.-smoothstep(3.43-blur,3.47+blur,y);
    if(cover<=0.)return vec4(0.);

    // Fold the eight lamp bays around the radial door axis. Brass
    // rails run across them, bending in the very same waves as the sky.
    float front=-dot(hit.xz,axis);
    float side=abs(dot(hit.xz,vec2(axis.y,-axis.x)));
    float joint=min(min(side,abs(front)),.7071*abs(side-abs(front)));
    float doorway=smoothstep(1.7,2.4,front);
    float gate=(1.-smoothstep(.68,1.16,side))*doorway;
    float column=(1.-smoothstep(.045,.11+blur,abs(side-.95)))*doorway;
    float bar=1.-smoothstep(.025,.095+blur,joint);
    float trim=abs(y-(dome?.32:.44));
    float lintel=abs(y-(dome?2.49:2.68));
    float band=1.-smoothstep(.0,.093+blur,min(trim,lintel));
    float lamps=1.-smoothstep(.04,.21+blur,abs(y-2.32));
    float glass=smoothstep(.17,.63,y)*(1.-smoothstep(2.34,2.88,y));
    vec3 enamel=light.x*vec3(.53,.54,.55)+light.y*vec3(.52,.27,.13)+light.z*vec3(.048,.083,.155);
    vec3 body=enamel*(.13+.21*glass+(dome?0.:.68*smoothstep(2.85,3.06,y)));
    vec3 amber=vec3(1.,.52,.125);
    vec3 glow=island==3?vec3(.14,.74,1.):amber;
    float lit=.22+.72*light.y+light.z;
    // Broaden small lights in the distance without adding energy.
    float ribbon=(.57*band+1.4*bar*lamps+.46*column*glass)*(.115/blur);
    float room=glass*(.028+.12*gate+.084*lamps)*(1.-.88*bar);
    vec3 color=body*(1.-.73*bar)+lit*(amber*ribbon+glow*room);
    return vec4(color,cover);
  }

  // Low-pass the reflection as the slope field loses detail. Otherwise
  // a nearly flat distant pond can resolve to a single bright moon texel.
  vec3 springSky(vec3 sky,vec3 light,float spread){
    float rough=smoothstep(.045,.48,spread);
    vec3 haze=light.x*vec3(.25,.47,.68)+light.y*vec3(.47,.22,.18)
             +light.z*vec3(.014,.039,.104);
    return mix(sky,haze+.10*sky,rough);
  }
`;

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
