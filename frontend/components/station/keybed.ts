import * as T from "three";
import { sharp } from "./keyboard";

// One 32-bit word per finger. Metres in the keyboard frame, rounded
// to the nearest 1/2048 m. The two outer lanes are clamped well beyond
// the keys. Only the lighting uses this approximation, never the grip.
export class KeyContact {
  readonly right = new T.Vector4(0, 0, 0, 0);
  readonly left = new T.Vector4(0, 0, 0, 0);
  readonly thumbs = new T.Vector2();
  clear() {
    this.thumbs.set(0, 0);
  }
  place(hand: number, finger: number, x: number, y: number, z: number) {
    const u = T.MathUtils.clamp(Math.round(x * 2048) + 2048, 0, 4095);
    const v = T.MathUtils.clamp(Math.round(y * 2048) - 1280, 0, 1023);
    const w = T.MathUtils.clamp(Math.round(z * 2048) + 1792, 0, 1023);
    const value = (u | (v << 12) | (w << 22)) >>> 0;
    if (finger === 4) this.thumbs.setComponent(hand, value);
    else (hand ? this.left : this.right).setComponent(finger, value);
  }
}

export const ivory = new T.Color(0xfff7e8),
  ebony = new T.Color(0x0f1425),
  struck = new T.Color(0x65dfff);
const accidentals = Array.from({ length: 12 }, (_, i) =>
  sharp(i) ? 1 << i : 0,
).reduce((a, b) => a | b);

export function keybed(
  touch: KeyContact,
  skyWeights = { value: new T.Vector3(1, 0, 0) },
) {
  const varyings = `
    varying vec3 point,grain,finish;
    varying vec4 edge,neighbours;
    varying vec2 light,polish;
  `;
  return new T.ShaderMaterial({
    fog: true,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      skyWeights,
      rightPads: { value: touch.right },
      leftPads: { value: touch.left },
      thumbPads: { value: touch.thumbs },
    },
    vertexShader: `
      #include <fog_pars_vertex>
      ${varyings}
      uniform vec3 skyWeights;
      float raised(int note){
        return float(note>=21 && note<=108 && ((${accidentals}>>(note%12))&1)!=0);
      }
      void main(){
        int note=gl_InstanceID+21;
        float dark=raised(note);
        // Same pivot, travel and surface as the contact solver. The front
        // of a black key rakes back below the playing surface.
        vec3 p=position;
        p.z+=p.z*p.y*.064*dark;
        p.y*=1.+.26*dark;
        point=(instanceMatrix*vec4(p,1.)).xyz;
        vec4 mvPosition=modelViewMatrix*vec4(point,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
        // Distance from the centre and the front in millimetres.
        float width=1000.*instanceMatrix[0].x;
        float len=mix(176.,97.,dark);
        edge=vec4(position.x*width,width*.5,(1.+position.z)*len,-position.z*len);
        neighbours=vec4(raised(note+1),raised(note-1),normal.y,-normal.z);
        // Recover pressure from the instance colour, including a silent
        // pickup or release. No extra instance attribute or timer.
        float energy=dark>.5?(instanceColor.g-${ebony.g})/${(struck.g - ebony.g) * 0.83}:
          (1.-instanceColor.r)/${(1 - struck.r) * 0.64};
        light=vec2(dark,clamp(energy,0.,1.));
        vec3 sky=vec3(.99,.99,1.)*skyWeights.x+
          vec3(1.04,.71,.53)*skyWeights.y+vec3(.42,.55,.84)*skyWeights.z;
        float side=normal.y>.5?1.:normal.z<-.5?.65:.42;
        grain=instanceColor*sky*side*(1.+.083*position.y);
        vec3 ray=normalize(mvPosition.xyz)*mat3(viewMatrix);
        polish=vec2(ray.z+.44*ray.x,-position.y);
        finish=sky*vec3(.78,.93,1.);
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      ${varyings}
      uniform highp uvec4 rightPads,leftPads;
      uniform highp uvec2 thumbPads;
      // Four fingers in parallel. Compare the contact with the actual
      // sloping surface, so a natural below a raised sharp stays lighter.
      float handShade(uvec4 pads,uint thumb) {
        if(thumb==0u)return 0.;
        float tx=float(thumb&4095u)/2048.-1.;
        if(abs(point.x-tx)>.265)return 0.;
        vec4 x=vec4(pads&4095u)/2048.-1.;
        vec4 y=vec4((pads>>12u)&1023u)/2048.+.625;
        vec4 z=vec4(pads>>22u)/2048.-.875;
        vec4 dx=x-point.x,dz=z-point.z;
        vec4 h=abs(y-point.y);
        vec4 d=dx*dx+dz*dz*.53+h*h*.63;
        vec4 imprint=max(vec4(0.),1.-d*2400.);
        vec2 pair=max(imprint.xy,imprint.zw);
        vec3 t=vec3(tx,float((thumb>>12u)&1023u)/2048.+.625,float(thumb>>22u)/2048.-.875)-point;
        float pad=max(max(pair.x,pair.y),1.-dot(t*t,vec3(2050.,1320.,1350.)));
        vec3 palm=vec3(dot(dx,vec4(.25)),dot(h,vec4(.25)),dot(dz,vec4(.25))-.046);
        float arch=max(0.,1.-dot(palm*palm,vec3(139.,190.,148.)));
        return .44*pad*pad+.31*arch*arch;
      }
      void main(){
        float black=light.x, force=light.y;
        vec3 color=grain;
        float width=edge.y-abs(edge.x);
        vec2 pixel=max(fwidth(edge.xz),vec2(.025));
        float detail=1.-smoothstep(.74,4.9,max(pixel.x,pixel.y));
        float bevel=(1.-smoothstep(0.,1.25+pixel.x*.55,width))*detail;
        // Sky and the narrow warm reflection of the brass rail.
        float strip=polish.x+.24;
        float sky=1.-smoothstep(.015,.20,abs(strip));
        float brass=1.-smoothstep(.0,.027,abs(strip-.10));
        if(neighbours.z>.5){
          // The felt shades the heel. Each raised key occludes only its
          // actual neighbours, leaving E/F and B/C open to the sky.
          vec2 dx=max(vec2(0.),edge.y+vec2(edge.x,-edge.x)-6.);
          float over=max(0.,edge.w-97.);
          vec2 shade=1.-smoothstep(vec2(0.),vec2(238.),dx*dx+over*over);
          color*=.55+.38*smoothstep(0.,49.,edge.w);
          color*=1.-(1.-black)*dot(neighbours.xy,shade)*.33;
          float lip=(1.-smoothstep(0.,2.+pixel.y*.5,edge.z))*detail;
          float satin=sin(3.26*point.x*1000.+.47*sin(edge.w*.103+point.x*283.));
          color*=1.+detail*.021*satin-.23*bevel;
          float gleam=.014+.063*sky+black*(.032*sky+.075*bevel);
          color+=finish*gleam+vec3(.085,.051,.018)*brass*black*detail;
          color+=vec3(.25,.24,.21)*lip;
          // A glint follows the strike down to the front lip.
          color+=vec3(.10,.43,.61)*force*(.28+lip);
          if(thumbPads.x!=0u || thumbPads.y!=0u){
            float shadeR=handShade(rightPads,thumbPads.x);
            float shadeL=handShade(leftPads,thumbPads.y);
            color*=1.-max(shadeR,shadeL)*vec3(.93,.88,.78);
          }
        }else if(neighbours.w>.5){
          // Cap line stays on the key as it tips away from the player.
          float cap=1.-smoothstep(.05,.178,polish.y);
          float under=1.-smoothstep(.0,.05,abs(polish.y-.19));
          color*=.77+.22*cap-.19*bevel-under*.23*detail;
          color+=finish*(.012+.062*bevel*black+.053*cap);
          color+=vec3(.04,.27,.41)*force*(.25+cap);
        }
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
}
