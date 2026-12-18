import * as T from "three";

// Two broad tones, a soft penumbra and a thin edge light. Normals and the
// light vector are both in view space. Keep the sun fixed as the lens turns.
export function coatMaterial() {
  const bend = new T.Vector4();
  const stride = new T.Vector3();
  const key = new T.Color(),
    shade = new T.Color(),
    rim = new T.Color();
  const fabric = new T.ShaderMaterial({
    vertexColors: true,
    uniforms: {
      bend: { value: bend },
      stride: { value: stride },
      keyTone: { value: key },
      shadowTone: { value: shade },
      edgeTone: { value: rim },
    },
    vertexShader: `
     uniform vec4 bend;
     uniform vec3 stride;
     attribute vec4 tailoring;
     #ifdef OUTFIT_PARTS
       attribute float stitch;
       uniform mat4 outfitView[OUTFIT_PARTS];
       uniform mat3 outfitNormal[OUTFIT_PARTS];
     #endif
     varying vec3 pigment, n, eye, sun, strand, local;
     void main(){
       vec3 p=position, normalLocal=normal;
       strand=vec3(tailoring.xy,tailoring.w)*.01;
       if(tailoring.z==1.){
         // Only loose tips below the cheek can swing. The hairline,
         // comb and roots stay pinned to the moving skull.
         float freeEnd=1.-smoothstep(-.1,.15,p.y);
         float loose=freeEnd*strand.y*strand.y*(.83+.16*strand.z);
         p.x+=loose*(.078*bend.y+sign(p.x)*.048*bend.x);
         p.z-=loose*.094*bend.x;
         normalLocal.x+=loose*.22*bend.y;
       }
       if(tailoring.z==2.||tailoring.z==3.){
         bool lock=tailoring.z==2.;
         float w=lock?strand.y:clamp(-p.y*1.85,0.,1.);
         vec2 slope=lock?bend.xy:bend.zw;
         // Rotate around a moving pivot below the pinned edge. The
         // centre line bends gradually instead of hinging at a seam.
         vec2 angle=slope*(w*w)*(lock?1.+.19*strand.z:1.);
         vec2 c=vec2(1.)-.5*angle*angle;
         p.yz=mat2(c.x,angle.x,-angle.x,c.x)*p.yz;
         p.xy=mat2(c.y,angle.y,-angle.y,c.y)*p.xy;
         normalLocal.yz=mat2(c.x,angle.x,-angle.x,c.x)*normalLocal.yz;
         normalLocal.xy=mat2(c.y,angle.y,-angle.y,c.y)*normalLocal.xy;
       }
       if(tailoring.z==4.){
         // The two knees lift opposite parts of the hem. The waistband stays
         // sewn to the torso and nothing is streamed back to the CPU.
         float weight=strand.y*strand.y;
         float side=smoothstep(-.45,.45,strand.x);
         float knee=mix(stride.x,stride.y,side);
         float lift=max(0.,knee*strand.z);
         p.y+=weight*(.29*lift+.126*stride.z+.055*abs(bend.w));
         p.z+=weight*(.29*lift*strand.z-.11*stride.z);
         p.x+=weight*(.077*stride.z*strand.x+.135*bend.w);
         normalLocal.z+=weight*lift*strand.z*.3;
       }
       if(tailoring.z>=3.||tailoring.z==0.)strand.y=-1.;
       #ifdef OUTFIT_PARTS
         int partIndex=int(stitch);
         vec4 v=outfitView[partIndex]*vec4(p,1.);
         n=outfitNormal[partIndex]*normalLocal;
       #else
         vec4 v=modelViewMatrix*vec4(p,1.);
         n=normalMatrix*normalLocal;
       #endif
       local=position;
       eye=-v.xyz;
       sun=mat3(viewMatrix)*normalize(vec3(-16.,24.,-9.));
       pigment=color;
       gl_Position=projectionMatrix*v;
     }
   `,
    fragmentShader: `
     uniform vec3 keyTone,shadowTone,edgeTone;
     varying vec3 pigment, n, eye, sun, strand, local;
     void main(){
       vec3 N=normalize(n);
       float d=dot(N,sun);
       float band=smoothstep(-.15,.01,d);
       float facing=abs(dot(N,normalize(eye)));
       vec3 light=mix(shadowTone*(.78+.22*smoothstep(-.7,.25,d)),keyTone,band);
       vec3 col=pigment*light;
       // Filter thin strokes away on distant locks. Keep the broken
       // highlight anchored to the same strands as the lens moves.
       vec2 texel=fwidth(strand.xy);
       float width=max(texel.x,texel.y*2.);
       float detail=1.-smoothstep(.07,.30,width);
       float edgeWidth=clamp(fwidth(facing),.018,.23);
       vec3 fibre=fwidth(local);
       if(strand.y>=0.){
         float u=strand.x, t=strand.y, phase=strand.z;
         float wave=u+.085*sin(6.*t+phase*3.);
         float delta=abs(t-.563+.056*phase+.048*u*u+.018*u);
         float stroke=abs(fract(wave*3.+phase)-.5);
         float crest=.027+.017*sin(15.*wave+phase);
         float feather=max(.009,texel.y);
         float glint=(1.-smoothstep(crest-feather,crest+feather,delta))
                  *(1.-smoothstep(.35,.89,abs(wave)));
         float ink=1.-smoothstep(.75,.98,abs(u));
         float mid=1.-smoothstep(.0,.105,stroke);
         col*=mix(vec3(.49,.57,.76),vec3(1.),ink);
         col*=1.-detail*(.18*mid+.09*smoothstep(.3,.42,stroke));
         // Broken, inked arcs follow the convex crest of each lock.
         float pens=wave*9.+phase*13.+t*.53;
         float filaments=smoothstep(.76,.98,cos(pens));
         float cut=1.-.74*smoothstep(.55,.98,sin(2.53*pens));
         float silk=glint*cut*(.75+.25*filaments);
         float edge=1.-smoothstep(.012,.034,abs(delta-.043));
         float thread=filaments*edge*(1.-smoothstep(.77,.96,abs(u)));
         col+=vec3(.65,.87,1.)*(.12+.48*pigment)*(silk+.33*thread)*detail*(.41+.59*band);
       }else{
         // Fine woven lines follow each piece of cloth, fading before
         // the threads become smaller than a pixel on a moving traveller.
         float closeUp=1.-smoothstep(.0012,.004,max(fibre.x,max(fibre.y,fibre.z)));
         float thread=sin((local.x+local.z)*1090.+local.y*1690.)*(1.-smoothstep(.4,.61,pigment.r-pigment.b));
         col*=1.+.047*thread*closeUp;
       }
       float ink=smoothstep(.14-edgeWidth,.14+edgeWidth,facing);
       col*=.47+.53*ink;
       col+=edgeTone*band*.074*smoothstep(.16,.31,facing)*(1.-smoothstep(.31,.51,facing))
              *smoothstep(.01,.29,max(pigment.r,pigment.b));
       gl_FragColor=vec4(col,1.);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
     }
   `,
  });
  function illuminate(d: number, n: number) {
    const day = 1 - d - n;
    key.setRGB(
      1.1 * day + 1.49 * d + 0.66 * n,
      1.05 * day + 0.83 * d + 0.76 * n,
      0.95 * day + 0.53 * d + 1.12 * n,
    );
    shade.setRGB(
      0.77 * day + 0.66 * d + 0.34 * n,
      0.73 * day + 0.45 * d + 0.42 * n,
      0.82 * day + 0.55 * d + 0.71 * n,
    );
    rim.setRGB(0.94 - 0.62 * n, 0.69 - 0.3 * d, 0.42 + 0.57 * n);
  }
  Object.assign(fabric.defaultAttributeValues, { tailoring: [0, 0, 0, 0] });
  illuminate(0, 0);
  return { fabric, illuminate, bend, stride };
}
