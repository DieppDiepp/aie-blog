import * as T from "three";
import { guideLight, visorLight } from "./guide-light";
import { atelierPrint } from "./atelier-print";
import { finger, thumb, pianoScale } from "./hand-profile";

const silkPrint = atelierPrint("/station/atelier-silk.webp");

const surfaceVaryings = `
     varying vec3 pigment, n, eye, strand;
     // Constant across each triangle: view-space sun and surface kind
     // (-7 vane, -6 bearings, -5 bezel, -4 guide shell,
     // -3 sleeve braid, -2 gilt leaf, -1 bodice, 0 woven, 1 hair, 2 painted silk, 3 star sleeves, 4 glass display, 5 jet, 6 hands, 7 sapphire, 8 pearls, 9 collar, 10 bow, 11 tails,
     // 12 crystal, 14 pearl stud, 15 epaulet, 16 wrist clasp).
     flat varying vec4 surface;
`;

// Two broad tones, a soft penumbra and a thin edge light. Normals and the
// light vector are both in view space. Keep the sun fixed as the lens turns.
export function coatMaterial(wake?: () => void) {
  // One pair per arm, in the same order as the two sleeve pivots.
  const hands = [new T.Vector4(0, 0, 0, 0), new T.Vector4(0, 0, 0, 0)];
  const fingers = [new T.Vector4(0, 0, 0, 0), new T.Vector4(0, 0, 0, 0)];
  const pianoPalm = [new T.Matrix4(), new T.Matrix4()];
  const pianoPads = Array.from({ length: 10 }, () => new T.Vector4(0, 0, 0, 0));
  // Three uploads uniform arrays on every draw. While walking send only
  // the cached switch, including the first frame away from the bench.
  function onKeys() {
    return pianoPads[0].w > 0 || pianoPads[5].w > 0;
  }
  function keyboardOnly<T>(value: T[]) {
    return {
      value,
      get needsUpdate() {
        return onKeys();
      },
    };
  }
  const bend = new T.Vector4();
  const stride = new T.Vector3();
  const flow = new T.Vector4(0, 0, 0, 0);
  const key = new T.Color(),
    shade = new T.Color(),
    rim = new T.Color();
  const fabric = new T.ShaderMaterial({
    vertexColors: true,
    uniforms: {
      gather: { value: 0 },
      temple: { value: 0 },
      guideLids: { value: 0 },
      guideThrust: { value: 0 },
      hands: { value: hands },
      fingers: { value: fingers },
      pianoPalm: keyboardOnly(pianoPalm),
      pianoNormal: keyboardOnly([new T.Matrix3(), new T.Matrix3()]),
      pianoPads: keyboardOnly(pianoPads),
      onKeys: {
        get value() {
          return onKeys();
        },
      },
      bend: { value: bend },
      flow: { value: flow },
      silkMap: { value: null },
      printed: { value: false },
      stride: { value: stride },
      keyTone: { value: key },
      shadowTone: { value: shade },
      edgeTone: { value: rim },
    },
    vertexShader: `
     uniform vec4 bend,flow,hands[2],fingers[2],tieRotation;
     uniform vec3 tieOrigin;
     uniform bool onKeys;
     uniform vec4 pianoPads[10];
     uniform mat4 pianoPalm[2];
     uniform mat3 pianoNormal[2];
     mat2 hinge(float a){
       float c=cos(a),s=sin(a);
       return mat2(c,s,-s,c);
     }
     uniform vec3 stride;
     uniform float gather,temple,guideThrust;
     attribute vec4 tailoring;
     #ifdef OUTFIT_PARTS
       attribute float stitch;
       uniform mat4 outfitView[OUTFIT_PARTS];
       uniform mat3 outfitNormal[OUTFIT_PARTS];
     #endif
     ${surfaceVaryings}
     // A common gust reaches the light tips before the heavier hem.
     // Each ribbon gets a different phase while both sides of every
     // painted panel share the same displacement.
     float ripple(float lag){
       return dot(flow.zw, vec2(cos(lag),sin(lag)));
     }
     // Shape the slit from its sewn edge. Clamping each fold to one
     // minimum X stacked the last three pleats into a line on the lee
     // side. Keep a tapered fan, with less wind at the bound edge.
     float trainSeam(float x,float t,float front,float edge,float drive,float push,float flutter){
       float slit=smoothstep(.16,.5,t)*smoothstep(.49,.96,-front);
       float spread=.11+.092*smoothstep(.0,.17,drive)-.02*drive;
       float fold=spread+.68*(1.-edge)+.16*push+.02*flutter;
       return mix(x,fold,slit);
     }
     // The lining follows the knee farther than the split panels. Give
     // the gold piping room over the loaded pleats, releasing below them.
     float trainClearance(float front,float depth,float knee){
       float load=smoothstep(.56,.79,front)*smoothstep(.015,.16,depth);
       return load*(1.-smoothstep(.24,.37,depth))*knee*(.046+.118*knee);
     }
     // Follow the three flutes authored in eveningSkirt. The magnitude
     // carries the facing of the fold and the sign still selects the print.
     float trainRidge(float u,float t,float wave){
       return 1.+(.54+.3*t)*cos(18.84956*u+.71*t+.58*t*wave);
     }
     void main(){
       vec3 p=position, normalLocal=normal;
       // Pin the hot ring to the nozzle. Only the free end of its plume
       // stretches on takeoff and during a dash.
       if(tailoring.z==0. && tailoring.w==102.)
         p.y-=guideThrust*max(0.,-p.y-.203)*.81;
       strand=vec3(tailoring.xy,tailoring.w)*.01;
       surface.w=(tailoring.z==1.||tailoring.z==2.)?1.:0.;
       if(tailoring.z==5. || tailoring.z==6.){
         float side=tailoring.x, digit=tailoring.y;
         int hand=side<0.?0:1;
         vec4 pose=hands[hand];
         bool isThumb=digit<0.;
         vec3 root=isThumb?vec3(-side*${thumb.offset},${thumb.baseY},${thumb.baseZ}):
           vec3(0.,${finger.baseY},${finger.spacing}*(digit-1.)+(${finger.outerZ}));
         vec3 axis=isThumb?vec3(0.,-cos(.53),sin(.53)):vec3(-side*sin(.27),-cos(.27),0.);
         float size=digit==1.?.77:digit==2.?.96:digit==3.?1.:.89;
         float len=isThumb?${thumb.length}:${finger.length}*size;
         float influence=onKeys?pianoPads[5*hand].w*strand.z:0.;
         // The seated grip replaces the walking curl on each digit. Keep
         // both poses for the weighted wrist seam and the seating blend.
         if(influence<1.){
           if(digit>0.){
             float curl=fingers[hand][int(digit)-1];
             // Bend each fingertip about its own middle joint before
             // rotating the whole digit. Keep the knuckle in the palm.
             vec2 crease=root.xy+axis.xy*(${finger.crease}*size);
             if(p.y<crease.y){
               mat2 tip=hinge(-side*curl*.79);
               p.xy=crease+tip*(p.xy-crease);
               normalLocal.xy=tip*normalLocal.xy;
             }
             mat2 knuckle=hinge(-side*curl*.73);
             vec2 joint=root.xy;
             p.xy=joint+knuckle*(p.xy-joint);
             normalLocal.xy=knuckle*normalLocal.xy;
             mat2 fan=hinge((2.5-digit)*pose.z);
             vec2 base=root.yz;
             p.yz=base+fan*(p.yz-base);
             normalLocal.yz=fan*normalLocal.yz;
           } else if(digit<0.){
             mat2 thumb=hinge(side*(.9*pose.x-1.15*pose.z));
             vec2 base=root.xz;
             mat2 oppose=hinge(.55*pose.x-.72*pose.z);
             p.yz=root.yz+oppose*(p.yz-root.yz);
             normalLocal.yz=oppose*normalLocal.yz;
             p.xz=base+thumb*(p.xz-base);
             normalLocal.xz=thumb*normalLocal.xz;
           }
           mat2 wrist=hinge(pose.y*strand.z);
           p.yz=vec2(-.31,0.)+wrist*(p.yz+vec2(.31,0.));
           normalLocal.yz=wrist*normalLocal.yz;
           mat2 roll=hinge(side*pose.w*strand.z);
           p.xy=vec2(0.,-.31)+roll*(p.xy+vec2(0.,.31));
           normalLocal.xy=roll*normalLocal.xy;
         }
         // Keep the knuckle attached and guide the actual distal ring to
         // the moving key in forearm space. A bowed centreline keeps the
         // middle joint above the key as the pad descends.
         if(influence>0.){
           vec3 posed=position,posedN=normal;
           if(digit!=0.){
             vec4 pad=pianoPads[5*hand+(digit<0.?4:int(digit)-1)];
             float u=clamp(dot(position-root,axis)/len,0.,1.);
             vec3 chord=pad.xyz-root;
             // A folded finger rolls forward over the middle joint.
             // Straighten the arc as the tip reaches out for an octave.
             float fold=1.-smoothstep(.048,.115,length(chord));
             float bow=4.*u*(1.-u);
             vec3 arch=isThumb?vec3(side*.009,-.004,.005):
                 vec3(side*(.01+.012*fold),-.002-.008*fold,(digit-2.5)*.0015*fold);
             // Shift the arch towards the knuckle. Both endpoints stay fixed.
             float shape=1.24-.48*u;
             // Rotate in physical units. Turning a ring before the palm's
             // nonuniform scale made its thickness change with the bend.
             const vec3 metric=vec3(${pianoScale.height},${pianoScale.length},${pianoScale.width});
             vec3 source=normalize(metric*axis);
             vec3 tangent=normalize(metric*(chord+(4.*(1.-2.*u)*shape-.48*bow)*arch));
             // Fade the angle, not the rotated vertices. The base and
             // terminal pad retain the exact orientation used by contact IK.
             float turn=smoothstep(0.,.27,u)*(1.-smoothstep(.70,1.,u));
             vec3 target=normalize(mix(source,tangent,turn));
             vec3 spin=cross(source,target);
             float k=1./max(.01,1.+dot(source,target));
             vec3 radial=metric*(position-root-axis*(len*u));
             radial+=cross(spin,radial)+k*cross(spin,cross(spin,radial));
             posed=root+u*chord+bow*shape*arch+radial/metric;
             vec3 N=normal/metric;
             N+=cross(spin,N)+k*cross(spin,cross(spin,N));
             N=normalize(N*metric);
             float join=(1.-smoothstep(.0,.34,u))*smoothstep(-.15,.7,side*N.x);
             posedN=mix(N,vec3(side,0.,0.),.57*join);
           }
           p=mix(p,(pianoPalm[hand]*vec4(posed,1.)).xyz,influence);
           normalLocal=normalize(mix(normalLocal,pianoNormal[hand]*posedN,influence));
         }
         // Keep the manicure in rest coordinates so the crescents track
         // every digit through the wrist hinge, hand poses and piano IK.
         surface.w=6.;
         strand=vec3(0.,-2.,0.);
         if(tailoring.z==6.){
           // The setting follows the wrist, but its inlay is measured
           // along the original tapered hem in forearm metres.
           surface.w=16.;
           strand=vec3(position.x*side,position.y,position.z-.002);
         }else if(digit!=0.){
           vec3 delta=position-root;
           float along=dot(delta,axis);
           float across=isThumb?dot(delta.yz,vec2(sin(.53),cos(.53))):delta.z;
           float back=side*(delta.x-axis.x*along);
           strand=vec3(across/(isThumb?.0073:.0057),
             (along-len)/(isThumb?.008:.007*size)+1.16,back*100.);
         }
       }
       if(tailoring.z==1. && tailoring.y<0.){
         // Invert the signed length before sampling the painted highlights.
         // A shared gust reaches the small flyaways before the long locks.
         float t=(-tailoring.y-1.)*.01;
         strand.y=t;
         float curl=smoothstep(.36,.43,p.y);
         float outer=smoothstep(.062,.15,abs(p.x));
         float freeEnd=smoothstep(.22,.94,t);
         float weight=freeEnd*freeEnd*(.23+.77*max(outer,curl));
         float wave=ripple(3.4*t+1.25*strand.z);
         float drift=.009*flow.x+.012*flow.y+.018*bend.y+.009*wave;
         float lift=.013*bend.x+.006*wave;
         // Feather the hair out and up around the eye line. A turning
         // head carries the high loop further than the shorter bangs.
         p.x+=weight*drift*(1.+.6*curl);
         p.y+=weight*(lift+.004*abs(flow.y));
         p.z+=weight*(.003*wave-.014*bend.x*outer);
         normalLocal.xy+=weight*vec2(3.*drift,4.*lift);
       }else if(tailoring.z==1. && p.y<.19 && strand.y!=0.){
         // Only loose tips and the lower nape move. The hairline,
         // comb and roots stay pinned to the moving skull.
         float freeEnd=1.-smoothstep(-.1,.15,p.y);
         float loose=freeEnd*strand.y*strand.y*(.83+.16*strand.z);
         p.x+=loose*(.078*bend.y+sign(p.x)*.048*bend.x);
         p.z-=loose*.094*bend.x;
         float flick = loose*ripple(3.8*strand.y+1.7*strand.z);
         p.x+=.017*flick+.012*loose*flow.x;
         p.z+=.008*flick;
         normalLocal.x+=loose*.22*bend.y+.042*flick;
         // Carry the ends covering the ties with their rotating anchor.
         // The temples, fine side locks and roots stay attached to the skull.
         if(position.z<-.07){
           float blend=smoothstep(.07,.123,-position.z)*(1.-smoothstep(.13,.19,position.y));
           vec3 q=tieRotation.xyz;
           p=mix(p,position,blend*.82);
           vec3 r=p-tieOrigin;
           p+=2.*blend*cross(q,cross(q,r)+tieRotation.w*r);
           normalLocal+=2.*blend*cross(q,cross(q,normalLocal)+tieRotation.w*normalLocal);
         }
       }
       if(temple!=0. && tailoring.z==1. && strand.y>0.){
         // Pin only the short strands underneath the hand. The roots,
         // crown loop and the opposite fringe keep their own motion.
         float side=sign(temple);
         vec3 zone=(position-vec3(.154*side,.169,.111))*vec3(13.,10.,11.);
         float hold=abs(temple)*(1.-smoothstep(.16,1.,dot(zone,zone)));
         p=mix(p,position+vec3(-.008*side,.004,-.009),hold);
         normalLocal=mix(normalLocal,normal,hold);
       }
       if(tailoring.z==2.||tailoring.z==3.){
         bool lock=tailoring.z==2.;
         float w=lock?strand.y:clamp(-p.y*1.85,0.,1.);
         vec2 slope=lock?bend.xy:bend.zw;
         // Rotate around a moving pivot below the pinned edge. The
         // centre line bends gradually instead of hinging at a seam.
         vec2 angle=slope*(w*w)*(lock?1.+.19*strand.z:1.);
         float wave=ripple(5.6*w+1.3*strand.z+sign(p.x)*.67);
         float tip=w*w*wave;
         angle.y+=tip*(lock?.088:.108);
         angle.x+=tip*(lock?.044:.071);
         // The centre of the lock trails the tie, and the curl at
         // the end can swing back before the shoulder has settled.
         p.x+=w*w*(.046*flow.x+.075*flow.y)+.055*w*(1.-w)*wave;
         p.z-=w*w*(.043*abs(flow.y)+.023*wave);
         vec2 c=vec2(1.)-.5*angle*angle;
         p.yz=mat2(c.x,angle.x,-angle.x,c.x)*p.yz;
         p.xy=mat2(c.y,angle.y,-angle.y,c.y)*p.xy;
         normalLocal.yz=mat2(c.x,angle.x,-angle.x,c.x)*normalLocal.yz;
         normalLocal.xy=mat2(c.y,angle.y,-angle.y,c.y)*normalLocal.xy;
       }
       if(tailoring.z==4.){
         // The two knees lift opposite parts of the hem. The waistband stays
         // sewn to the torso and nothing is streamed back to the CPU.
         bool panel=strand.y<0.;
         float t=panel?-strand.y-.01:strand.y;
         float weight=t*t;
         float side=smoothstep(-.07,.07,p.x);
         float knee=mix(stride.x,stride.y,side);
         float front=strand.z;
         // Spread the leading thigh's motion across the centre pleats.
         // Ease the lining out from the waistband, then let the bottom
         // rows turn down. The long split panels glide beside the knee.
         float depth=max(0.,-p.y-.027);
         float leading=max(stride.x,stride.y);
         float support=mix(leading,knee,smoothstep(.065,.205,abs(position.x)));
         float overKnee=max(0.,support)*smoothstep(.13,.79,front);
         float rear=max(0.,-knee)*smoothstep(.0,.72,-front);
         float wrap=min(1.,depth/.24);
         float arc=wrap*(2.-wrap);
         float contact=panel?1.-smoothstep(.065,.31,depth):1.;
         float lift=overKnee*overKnee;
         p.z+=contact*(arc*(.18*overKnee+.24*lift)-.24*wrap*rear);
         p.y+=contact*(.158*lift*arc+.064*rear*rear*wrap);
         if(!panel){
           // Let the last folds hang below the contact arc on the thigh.
           p.y-=.056*stride.z*wrap*wrap;
           p.z+=.034*stride.z*wrap*overKnee;
           p.z-=.085*stride.z*wrap*smoothstep(.27,.91,-front);
         }
         p.y+=weight*(.126*stride.z+.055*abs(bend.w));
         p.z-=weight*.085*stride.z;
         p.x+=weight*(.077*stride.z*sign(p.x)+.135*bend.w);
         normalLocal.y-=(overKnee+rear)*contact*(1.-wrap)*.52;
         // Keep the long panels out of the stride, even above the knee.
         if(panel){
           float edge=abs(strand.x);
           float wave=ripple(6.4*t+2.8*edge+sign(p.x)*.86);
           float sail=weight*(.09*wave+.125*flow.x+.14*flow.y);
           float flare=weight*abs(flow.y);
           float skirtSide=sign(position.x);
           // Take the wind on the outer folds first. On the lee side
           // leave clearance for the rear knee as it bends during a cut.
           float loose=smoothstep(.38,.86,t);
           p.x+=skirtSide*(max(skirtSide*sail,-.018-.085*loose)
                  +.136*flare+.024*weight*wave);
           p.z+=weight*(.061*wave-.073*abs(flow.y));
           // Stream the train back and part the centre slit around the
           // returning heels, even when a gust blows the folds inward.
           p.z-=stride.z*t*(.19+.125*t);
           p.z+=trainClearance(front,depth,overKnee);
           p.x=skirtSide*trainSeam(skirtSide*p.x,t,front,edge,stride.z,skirtSide*sail,weight*wave);
           p.y+=.038*weight*wave+.117*flare+.14*abs(sail);
           normalLocal.y+=.23*weight*wave;
           normalLocal.x-=.19*wave*t;
           p.x+=skirtSide*t*(.08+.13*max(front,0.))*stride.z;
           surface.w=2.;
           // Retain the painted panel's original UV rounding at the seam.
           float u=(edge-.01)/.99;
           strand=vec3(u,-2.-t,sign(strand.x)*trainRidge(u,t,wave));
         }
         // Both knees fold together under the short front pleats. Fit
         // a resting fold from the waistband across the lap and down
         // past the kneecaps instead of applying two running strides.
         if(gather>0.){
           float f=max(front,0.);
           float exposed=smoothstep(-.24,.64,front);
           vec3 lap=position;
           if(!panel){
             float row=-position.y/(.224+.047*(1.-front)+.062*max(0.,1.-abs(strand.x)*2.5));
             float drop=row*(.542+.03*f+.018*(1.-abs(strand.x)));
             float over=smoothstep(.01,.81,row);
             lap.y=-drop;
             lap.z+=exposed*(.285*over-.04*smoothstep(.78,1.,row));
             lap.x*=1.+.25*over;
           }else{
             float fall=smoothstep(.03,.6,t);
             lap.z+=exposed*(.273*fall-.082*smoothstep(.7,1.,t));
             lap.x*=1.+.2*fall;
             lap.y*=.91;
           }
           vec2 palm=(lap.xy-vec2(-.123,-.34))*vec2(14.,9.);
           float press=exp(-dot(palm,palm))*f;
           lap.z-=.018*press;
           lap.y-=.023*press;
           float tuck=smoothstep(.0,.85,gather);
           p=mix(p,lap,tuck);
           normalLocal=mix(normalLocal,normal,tuck);
         }
       }
       // Only the drops in front of the ear move. The stud, hair
       // clasp and crystals on the back of the knot remain fixed.
       if(tailoring.z==0. && (tailoring.w==109.||tailoring.w==111.) && position.z>0.){
         float drop=max(.0,.098-p.y);
         float sway=.14*flow.y+.086*ripple(1.7+sign(p.x)*.44);
         p.x+=drop*(.03*flow.x+.04*sway);
         p.z-=drop*sway;
         p.y+=.5*drop*sway*sway;
       }
       if(tailoring.z==0. && tailoring.w==108.){
         float t=strand.y;
         float wave=ripple(4.*t+sign(p.x)*.69);
         p.x+=t*t*(.019*flow.x+.038*flow.y+.01*wave);
         p.z-=t*t*(.034*abs(flow.y)+.009*wave);
         // The long locks fall either side of the shoulders. The shorter
         // ribbons sit over the spine and have to clear the collar when
         // the head dips. Unwind the tie around the actual sewn edge.
         float pitch=clamp(-2.*tieRotation.x-.055,0.,.72);
         if(pitch>0.&&t>0.){
           vec2 knot=vec2(-.05224,-.097);
           mat2 fold=hinge(pitch*(.71+.29*t));
           p.yz=knot+fold*(p.yz-knot);
           normalLocal.yz=fold*normalLocal.yz;
         }
       }
       #ifdef OUTFIT_PARTS
         int partIndex=int(stitch);
         vec4 v=outfitView[partIndex]*vec4(p,1.);
         n=outfitNormal[partIndex]*normalLocal;
         pigment=color*color;
       #else
         vec4 v=modelViewMatrix*vec4(p,1.);
         n=normalMatrix*normalLocal;
         pigment=color;
       #endif
       // Rigid finishes use joint coordinates. Reuse the strand
       // interpolator instead of adding another vec3 per pixel.
       if(surface.w==0.){
         strand=position;
         if(tailoring.z==0. && tailoring.w>=90.){
           surface.w=tailoring.w-97.;
           if(surface.w==-3.||surface.w==15.)strand.x*=tailoring.x;
           if(surface.w>=10.&&surface.w<=14.)strand.xy=tailoring.xy*.01;
         }
       }
       eye=-v.xyz;
       surface.xyz=mat3(viewMatrix)*normalize(vec3(-16.,24.,-9.));
       gl_Position=projectionMatrix*v;
     }
   `,
    fragmentShader: `
     uniform vec3 keyTone,shadowTone,edgeTone;
     uniform sampler2D silkMap;
     uniform bool printed;
     uniform float guideLids;
     ${surfaceVaryings}
     ${guideLight}
     void main(){
       vec3 N=normalize(n);
       float d=dot(N,surface.xyz);
       float band=surface.w==6.?smoothstep(-.48,.22,d):
         surface.w==1.?smoothstep(-.25,.14,d):smoothstep(-.15,.01,d);
       float facing=abs(dot(N,normalize(eye)));
       vec3 light=mix(shadowTone*(.78+.22*smoothstep(-.7,.25,d)),keyTone,band);
       vec3 col=pigment*light;
       // Filter thin strokes away on distant locks. Keep the broken
       // highlight anchored to the same strands as the lens moves.
       vec2 dx=dFdx(strand.xy),dy=dFdy(strand.xy);
       vec2 texel=abs(dx)+abs(dy);
       float width=max(texel.x,texel.y*2.);
       float detail=1.-smoothstep(.07,.30,width);
       float edgeWidth=clamp(fwidth(facing),.018,.23);
       // Both coordinate systems need derivatives before branching.
       vec3 fibre=vec3(texel,fwidth(strand.z));
       if(surface.w==-1.){
         // Draw the inlaid compass and seams directly in the bodice's
         // local coordinates. Filter the small gold lines at a distance.
         float x=abs(strand.x), y=strand.y;
         float aa=clamp(.56*(texel.x+texel.y),.0007,.018);
         float back=1.-smoothstep(-.06,.0,strand.z);
         float inset=.107+1.04*(y-.244)*(y-.244);
         float seam=abs(x-inset);
         float stitch=1.-smoothstep(.0014-aa,.0014+aa,seam);
         float panel=smoothstep(-aa,aa,x-inset);
         col+=light*(vec3(.012,.018,.056)*panel+vec3(.29,.20,.098)*stitch);
         if(back>0.){
           float v=abs(y-.351);
           float star=x+.52*v;
           float bezel=abs(star-.059);
           float channel=abs(x-6.2*(v-.077)*(v-.077)-.002);
           float line=min(bezel,max(channel,.109-v));
           float gold=1.-smoothstep(.0035-aa,.0035+aa,line);
           float gem=1.-smoothstep(.029-aa,.029+aa,star);
           float facet=smoothstep(-aa,aa,strand.x+.33*(y-.351));
           vec3 crystal=mix(vec3(.074,.32,.75),vec3(.62,.95,1.),facet);
           float sparks=min(x+abs(y-.203)*.68,x+abs(y-.493)*.65);
           float fill=1.-smoothstep(.014-aa,.014+aa,sparks);
           float link=1.-smoothstep(.0014-aa,.0014+aa,x);
           gold=max(gold,link*smoothstep(.11,.132,v));
           vec3 embroidery=mix(col,vec3(.99,.72,.36)*light,max(gold,fill));
           col=mix(col,mix(embroidery,crystal*light,gem),back);
         }
       }else if(surface.w==-2.){
         float crest=smoothstep(.62,.88,facing);
         col=mix(vec3(.21,.081,.036),pigment*(.81+.37*band),smoothstep(.17,.67,facing))*light;
         col+=vec3(.32,.18,.065)*crest*band;
       }else if(surface.w==-3.){
         float y=-strand.y+.176*strand.x;
         float aa=clamp(.65*texel.y+.12*texel.x,.0005,.012);
         float edge=min(y-.126,.228-y);
         float ribbon=smoothstep(-aa,aa,edge);
         float ridge=abs(mod(y-.126,.034)-.017);
         float fillet=1.-smoothstep(.009-aa,.016+aa,ridge);
         vec3 gold=mix(vec3(.24,.102,.037),vec3(1.,.74,.38),fillet);
         gold+=vec3(.3,.29,.23)*(1.-smoothstep(.002-aa,.005+aa,ridge)) * facing;
         col=mix(col,gold*light,ribbon);
       }else if(surface.w==1.){
         float u=strand.x, t=strand.y, phase=strand.z;
         float ink=1.-smoothstep(.75,.98,abs(u));
         col*=mix(vec3(.74,.8,.98),vec3(1.),ink);
         // Cool cel shadows keep silver locks distinct in warm light.
         col=mix(col,pigment*vec3(.46,.64,1.04),.68*(1.-band)*ink);
         col+=vec3(.06,.16,.24)*smoothstep(.63,.96,t)*ink*max(0.,1.-pigment.r);
         // Once the lock is only a few pixels wide, keep the base tones
         // and skip the fine comb lines and broken highlights altogether.
         if(detail>0.){
           float wave=u+.085*sin(6.*t+phase*3.);
           float delta=abs(t-.563+.056*phase+.048*u*u+.018*u);
           float stroke=abs(fract(wave*3.+phase)-.5);
           float inkAA=min(.24,1.5*width);
           float mid=(1.-smoothstep(.025-inkAA,.09+inkAA,stroke))
                       *(1.-smoothstep(.06,.19,width));
           float outline=smoothstep(.93-min(.2,texel.x),.985,abs(u));
           col=mix(col,vec3(.059,.078,.17),outline*detail*.88);
           col*=1.-detail*(.12*mid+.043*smoothstep(.3,.42,stroke));
           // Once the lock narrows, fade to a broad silver reflection
           // and skip all individual splits, slivers and broken arcs.
           float fine=1.-smoothstep(.034,.103,width);
           float crest=.029,cut=.8,thread=0.;
           if(fine>0.){
             float endFade=smoothstep(.08,.38,t)*(1.-smoothstep(.78,.99,t));
             float line=wave-.44+.22*phase+.32*t*(1.-t);
             float soft=max(.004,.58*width);
             float split=1.-smoothstep(.012-soft,.012+soft,abs(line));
             float lip=1.-smoothstep(.021-soft,.021+soft,abs(line+.038));
             float cover=fine*ink*endFade;
             col=mix(col,col*vec3(.46,.57,.79),split*cover);
             col+=vec3(.16,.22,.24)*lip*cover;
             // An ice-blue reflection tapers into the shadow at the tips.
             float streak=abs(u+.25-.18*phase-.25*t*t);
             float sheen=1.-smoothstep(.035,.17,streak);
             float glimmer=fine*ink*sheen*smoothstep(.08,.36,t)*(1.-smoothstep(.74,.98,t));
             col+=vec3(.18,.26,.31)*glimmer*(.48+.52*pigment);
             float pens=wave*9.+phase*13.+t*.53;
             float filaments=smoothstep(.76,.98,cos(pens));
             crest+=fine*(.017*sin(15.*wave+phase)-.002);
             cut=mix(.8,(1.-.74*smoothstep(.55,.98,sin(2.53*pens)))*(.75+.25*filaments),fine);
             float edge=1.-smoothstep(.012,.034,abs(delta-.043));
             thread=fine*filaments*edge*(1.-smoothstep(.77,.96,abs(u)));
           }
           col+=vec3(.068,.076,.10)*detail*ink*pigment*(1.-.76*band);
           float feather=max(.009,texel.y);
           float glint=(1.-smoothstep(crest-feather,crest+feather,delta))
                    *(1.-smoothstep(.35,.89,abs(wave)));
           col+=vec3(.65,.87,1.)*(.12+.48*pigment)*(glint*cut+.33*thread)*detail*(.41+.59*band);
         }
       }else if(surface.w==3.){
         // Stitches live in joint coordinates and disappear at walking
         // distance. No additional meshes or blended layers.
         float cuff=smoothstep(.07,.31,-strand.y);
         col=mix(vec3(.68,.73,.98),vec3(.036,.069,.25),cuff)*light;
         vec2 plane=vec2(strand.x+strand.z*.57,strand.y)*29.;
         vec2 tile=floor(plane);
         float code=fract(dot(tile,vec2(.317,.763)));
         vec2 pt=abs(fract(plane)-vec2(.21+.55*code,.56+.21*sin(code*21.)));
         float aa=clamp(width*21.,.028,.22);
         float star=1.-smoothstep(.059-aa,.077+aa,pt.x+pt.y);
         col+=vec3(.72,.88,1.)*star*cuff*(1.-smoothstep(.003,.015,width));
         float border=abs(strand.y+.277);
         float soft=clamp(.63*texel.y,.0004,.013);
         float cord=1.-smoothstep(.0028-soft,.0028+soft,border);
         col=mix(col,vec3(1.,.73,.36)*light,cord);
       }else if(surface.w==2.){
         vec2 uv=vec2(.5*strand.x,3.+strand.y);
         float seam=min(strand.x,1.-strand.x);
         float join=min(seam,uv.y);
         float aa=clamp(.55*(seam<uv.y?texel.x:texel.y),.0007,.024);
         float trim=1.-smoothstep(.014-aa,.014+aa,join);
         float twin=1.-smoothstep(.002-aa,.002+aa,abs(join-.023));
         vec3 piping=mix(vec3(.22,.091,.04),vec3(1.,.77,.4),
           1.-smoothstep(.002-aa,.007+aa,abs(join-.007)));
         vec3 cloth=pigment;
         if(printed && strand.z>0.){
           float lod=mix(.72,1.,smoothstep(.003,.016,width));
           vec2 scale=vec2(.5,1.)*lod;
           cloth=textureGrad(silkMap,uv,dx*scale,dy*scale).rgb;
           // Pick out the warm threads against the icy satin.
           float thread=smoothstep(.023,.16,cloth.r-cloth.b+.045);
           cloth=mix(cloth,cloth*vec3(1.06,.79,.46),thread);
         }
         cloth=mix(cloth,vec3(.94,.64,.29),twin*(1.-smoothstep(.003,.014,aa)));
         // Fade the satin highlight when a fold is smaller than a pixel.
         float ridge=(abs(strand.z)-1.)*detail;
         float sheen=smoothstep(.18,.8,ridge)*(.36+.64*band);
         vec3 satin=cloth*(1.-.1*detail+.28*ridge)+vec3(.046,.094,.24)*sheen;
         col=mix(satin,piping*(1.-.09*detail+.24*ridge),trim)*light;
       }else if(surface.w==16.){
         float hem=strand.y+.324+1.74*strand.z*strand.z;
         float aa=clamp(.62*(texel.y+.32*fibre.z),.0004,.006);
         float welt=1.-smoothstep(.0013-aa,.0013+aa,abs(hem-.004));
         vec2 q=vec2(strand.z,strand.y+.311);
         float lozenge=abs(q.x)+1.52*abs(q.y);
         float blur=clamp(.6*(fibre.z+1.52*texel.y),.0005,.012);
         float resolve=(1.-smoothstep(.003,.012,blur))*smoothstep(.014,.036,strand.x);
         float setting=1.-smoothstep(.017-blur,.017+blur,lozenge);
         float stone=1.-smoothstep(.012-blur,.012+blur,lozenge);
         float facet=smoothstep(-blur,blur,q.x+.54*q.y);
         vec3 ice=mix(vec3(.035,.22,.69),vec3(.29,.88,1.),facet);
         ice+=vec3(.6,.71,.8)*(1.-smoothstep(.001,.005+blur,abs(q.y-.42*q.x)));
         vec3 thread=vec3(.96,.67,.29)*light;
         col=mix(col,thread,welt*(1.-smoothstep(.002,.006,aa)));
         col=mix(col,mix(thread,ice,stone),setting*resolve);
       }else if(surface.w==6.){
         // Warm skin has no woven threads. Keep this small highlight
         // only while the nail covers several pixels.
         vec2 q=strand.xy;
         float aa=clamp(max(texel.x,texel.y)*.62,.045,.52);
         float closeUp=1.-smoothstep(.42,1.,max(texel.x,texel.y));
         float plate=length(q*vec2(1.+.12*q.y,1.));
         float polish=(1.-smoothstep(.91-aa,.99+aa,plate))*smoothstep(.14,.64,strand.z)*closeUp;
         vec3 rose=mix(vec3(.96,.55,.55),vec3(1.,.76,.71),smoothstep(-.75,.6,q.y));
         float tip=smoothstep(.60-aa,.69+aa,q.y+.22*q.x*q.x);
         vec2 gloss=(q-vec2(-.34,.07))*vec2(4.7,2.1);
         rose=mix(rose,vec3(1.,.88,.82),tip)+.28*exp(-dot(gloss,gloss));
         col=mix(col,rose*light,polish);
       }else if(surface.w==7.){
         // Two small sapphires on the collar. Cut the facets in torso
         // coordinates so a turn moves the glint, never the setting.
         bool high=strand.y>.58;
         vec2 size=high?vec2(.015,.038):vec2(.034,.034);
         vec2 q=vec2(strand.x,strand.y-(high?.625:.537))/size;
         float aa=clamp(.52*dot(texel,1./size),.027,.42);
         float rim=abs(q.x)+abs(q.y)*(high?.76:(q.y<.24?.72:1.32));
         float facet=smoothstep(-aa,aa,q.x-.44*q.y);
         float plane=smoothstep(-aa,aa,q.y+.46*q.x+.27);
         vec3 cut=mix(vec3(.035,.12,.37),vec3(.18,.52,.83),facet);
         cut=mix(cut,mix(vec3(.017,.022,.089),vec3(.06,.061,.19),facet),plane);
         vec2 spark=abs(q-vec2(-.32,.19));
         float gleam=1.-smoothstep(.17-aa,.17+aa,spark.x+spark.y*.72);
         float frame=smoothstep(.79-aa,.82+aa,rim);
         col=mix(cut,vec3(.83,.51,.19),frame)*light;
         col+=gleam*(.34+.62*facing)*(1.-smoothstep(.19,.41,aa));
       }else if(surface.w==8.){
         float glint=smoothstep(.82,.99,d);
         col=mix(vec3(.44,.52,.77),pigment,.3+.7*facing)*light+glint*.32;
       }else if(surface.w==9.){
         // Twin rolled edges and an embroidered arc on each shoulder.
         // Fade the inlay before the fine strokes merge during a walk.
         float x=abs(strand.x), y=strand.y;
         float aa=clamp(.52*(texel.x+texel.y),.00055,.014);
         float hem=abs(y-.652);
         float yoke=abs(y-.531-1.24*x*x);
         float arc=abs(y-.521-1.24*x*x);
         float leaf=abs(x-.129)+.65*abs(y-.552);
         float edge=min(hem,min(yoke,leaf));
         float lightLine=1.-smoothstep(.0014-aa,.0014+aa,edge);
         float trim=1.-smoothstep(.003-aa,.003+aa,min(arc,abs(hem-.006)));
         float fine=1.-smoothstep(.002,.008,aa);
         col=mix(col,vec3(.39,.5,.81)*light,trim*fine*.64);
         col=mix(col,vec3(.9,.62,.29)*light,lightLine*fine*.83);
       }else if(surface.w==10.||surface.w==11.){
         // Sapphire grosgrain. Broad silk folds remain legible at walking
         // distance. Taper the narrow silver inlay before it aliases.
         float u=strand.x,t=strand.y;
         bool train=surface.w==11.;
         float aa=clamp(.57*width,.009,.2);
         float fine=1.-smoothstep(.07,.23,width);
         float border=1.-abs(u);
         float piping=1.-smoothstep(.018-aa,.028+aa,border);
         float roll=smoothstep(-.55,.4,u);
         float fold=1.-smoothstep(.0,.19,abs(u+.22));
         float satin=1.-smoothstep(.03,.36,abs(u-.35-.31*t));
         vec3 silk=mix(vec3(.008,.009,.055),vec3(.024,.052,.34),roll);
         silk+=vec3(.028,.061,.24)*satin;
         silk*=1.-.54*fold;
         if(train){
           // Folded silver kite, with one bright facet and a divided stem.
           float x=u-.14;
           float kite=abs(x)*.39+abs(t-.773);
           float rim=1.-smoothstep(.139-aa*.31,.144+aa*.31,kite);
           float inset=smoothstep(.084-aa*.32,.094+aa*.32,kite);
           float split=smoothstep(-aa,aa,x+1.55*(t-.77));
           vec3 metal=mix(vec3(.21,.38,.81),vec3(.82,.96,1.),split);
           vec3 glass=mix(vec3(.038,.089,.41),vec3(.16,.36,.87),1.-split);
           silk=mix(silk,mix(glass,metal,inset),rim*fine);
           float spine=max(abs(x)-.025,4.*abs(t-.555)-.355);
           float wing=max(abs(abs(x)-1.73*(t-.527)),4.*abs(t-.622)-.37);
           float bloom=abs(x)+3.7*abs(t-.47);
           float mark=min(min(spine,wing),bloom-.134);
           silk=mix(silk,metal,(1.-smoothstep(.018-aa,.046+aa,mark))*fine);
           float star=abs(u+.65)+4.*abs(t-.31);
           silk+=vec3(.14,.21,.46)*(1.-smoothstep(.27-aa,.41+aa,star))*fine;
           if(fine>0.){
             vec2 loom=vec2(u*3.,t*11.);
             vec2 cell=floor(loom);
             float seed=fract(dot(cell,vec2(.735,.367)));
             vec2 p=abs(fract(loom)-vec2(.22+.56*seed,.47));
             float stitch=1.-smoothstep(.04,.14+aa,length(p));
             silk+=vec3(.33,.51,.8)*fine*stitch*smoothstep(.55,.89,seed);
           }
           float hem=abs(t-.955);
           silk+=vec3(.09,.17,.38)*(1.-smoothstep(.004,.018+aa,hem))*fine;
         }else{
           float pocket=max(abs(u-.27)-.51,t*2.-1.57+.25*(u-.24)*(u-.24));
           float seam=1.-smoothstep(-aa,aa,pocket);
           silk=mix(silk*.37,silk*1.19,seam);
           float crease=abs(u+.14-.27*t*(1.-t));
           silk*=.54+.46*smoothstep(0.,.12+aa,crease);
           silk+=vec3(.07,.10,.22)*(1.-smoothstep(0.,.046+aa,abs(crease-.081)))*fine;
           float rim=min(abs(u+.81),abs(u-.79));
           float edge=1.-smoothstep(.014-aa,.028+aa,rim);
           silk+=vec3(.12,.17,.46)*edge*fine;
           silk*=.58+.42*smoothstep(.04,.55,t);
         }
         col=mix(silk,vec3(.004,.005,.033),piping)*light;
       }else if(surface.w==12.||surface.w==14.){
         vec2 q=strand.xy;
         float aa=clamp(.5*width,.025,.29);
         float edge=abs(q.x)+abs(q.y);
         float bevel=smoothstep(.74-aa,.86+aa,edge);
         float flank=smoothstep(-aa,aa,q.x);
         float upper=smoothstep(-aa,aa,q.y);
         vec3 facet=mix(vec3(.075,.18,.74),vec3(.26,.72,1.),flank);
         facet=mix(facet,mix(vec3(.73,.97,1.),vec3(.23,.42,.94),flank),upper);
         facet=mix(facet,vec3(.32,.66,1.),smoothstep(-aa,aa,abs(q.x)-abs(q.y))*.44);
         if(surface.w==14.){
           facet=mix(vec3(.36,.48,.81),vec3(1.,.94,.84),smoothstep(-.75,.18,q.y-.37*q.x));
         }
         float ray=abs(q.x+q.y*.5);
         float flash=1.-smoothstep(.06,.35,length(q-vec2(-.16,.24)));
         facet+=vec3(.18,.23,.29)*(1.-smoothstep(.03,.13,ray))*(1.-bevel);
         col=mix(facet,vec3(.046,.061,.21),bevel*.79)*(.66+.34*light)+flash*.63;
       }else if(surface.w==15.){
         // Scalloped epaulet with a row of cut-glass lozenges.
         float y=strand.y-.085*strand.x;
         float u=atan(strand.z,strand.x+.00001)*2.54648;
         float d=abs(fract(u+.5)-.5);
         float aa=clamp(.6*width,.0008,.012);
         float hem=y+.054-.016*d;
         float edge=1.-smoothstep(.001-aa,.001+aa,abs(hem));
         float lozenge=d*.063+abs(y+.02);
         float gem=1.-smoothstep(.013-aa,.014+aa,lozenge);
         vec3 velvet=mix(vec3(.015,.019,.095),vec3(.043,.08,.45),smoothstep(.05,.47,d));
         float silk=smoothstep(-aa,aa,hem)*(1.-smoothstep(.006-aa,.024+aa,y));
         float thread=1.-smoothstep(.032,.12+aa*10.,abs(d-.35));
         float arch=abs(d-.30+abs(y+.018)*5.);
         float filigree=1.-smoothstep(.015,.047+aa*8.,arch);
         float resolve=1.-smoothstep(.002,.007,aa);
         velvet+=vec3(.062,.1,.3)*(thread+.75*filigree)*resolve;
         col=mix(col,velvet*light,silk);
         col=mix(col,vec3(.91,.77,.49)*light,edge);
         col=mix(col,mix(vec3(.17,.51,.97),vec3(.78,1.,1.),smoothstep(-.021,-.019,y)),gem);
       }else if(surface.w==0.){
         // Fine woven lines follow each piece of cloth, fading before
         // the threads become smaller than a pixel on a moving traveller.
         // Fade before the projected weave reaches half a cycle per pixel.
         float phaseWidth=1090.*(fibre.x+fibre.z)+1690.*fibre.y;
         float closeUp=1.-smoothstep(1.35,3.14,phaseWidth);
         vec3 local=strand;
         float thread=sin((local.x+local.z)*1090.+local.y*1690.)*(1.-smoothstep(.4,.61,pigment.r-pigment.b));
         col*=1.+.047*thread*closeUp;
       }else if(surface.w<=-4.){
         col=guideCase(N,light,fibre,facing,d);
       }
       float ink=smoothstep(.14-edgeWidth,.14+edgeWidth,facing);
       col*=.47+.53*ink;
       col+=edgeTone*band*.074*smoothstep(.16,.31,facing)*(1.-smoothstep(.31,.51,facing))
              *smoothstep(.01,.29,max(pigment.r,pigment.b));
       // Keep the light bars on the curved screen. At the end of a
       // blink the two capsules flatten into small, upturned arcs.
       if(surface.w==4.){
         vec2 q=strand.xy;
         float x=abs(q.x)-.038;
         float arch=.004+guideLids*(.006-17.*x*x);
         float smile=smoothstep(.32,.93,guideLids);
         vec2 span=vec2(.023*smile,.0185*(1.-smoothstep(.0,.58,guideLids)));
         vec2 offset=max(abs(vec2(x,q.y-arch))-span,0.);
         float dist=length(offset)-mix(.013,.0045,smile);
         float aa=clamp(width*.4,.0004,.012);
         float led=1.-smoothstep(-aa,aa,dist);
         float halo=1.-smoothstep(0.,.022,dist);
         ${visorLight}
       }else if(surface.w==5.)col=pigment;
       gl_FragColor=vec4(col,1.);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
     }
   `,
  });
  // Load asynchronously. Retain the vertex-painted lining as the
  // fallback while decoding and when a texture cannot be fetched.
  if (typeof Image !== "undefined") {
    const cloth = silkPrint(wake, (texture) => {
      fabric.uniforms.silkMap.value = texture;
      fabric.uniforms.printed.value = true;
    });
    fabric.addEventListener("dispose", () => cloth.dispose());
  }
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
  return { fabric, illuminate, bend, stride, flow, hands, fingers, pianoPads };
}
