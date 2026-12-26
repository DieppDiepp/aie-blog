import {
  courses,
  depth,
  drifts,
  innerDrain,
  outerDrain,
  plate,
} from "./court-paint";
import { brassBands, lightPanels, lightTrack } from "./stage-inlay";
import { piano } from "./piano-place";
import { table } from "./chess-place";

// The drains and the two stage inlays share their one texture read.
// Return before sampling the petals, even at the inner edge of a terrace.
const { recital, chess } = brassBands;
// Include a full pixel beyond the outermost bevel at the .15 m cutoff.
const south = (Math.min(piano.z, table.z) - 3).toFixed(3);
const far = (Math.max(piano.z, table.z) + 3).toFixed(3);
const nearX = (Math.min(piano.x, -table.x) - 3).toFixed(3);
const farX = (Math.max(piano.x, -table.x) + 3).toFixed(3);
export const courtFinish = /* glsl */ `
  vec2 apronUV(float r,float turn){
    float row=(r-${innerDrain})/${depth.toFixed(8)};
    bool middle=row>=1. && row<2.;
    float count=middle?${courses[1]}.:(row<1.?${courses[0]}.:${courses[2]}.);
    // The bearing wraps through the middle of a slab. Modulo the tile
    // coordinate as well, or the grain and reflection jump at due north.
    return vec2(mod(turn*count+(middle?0.:.5),count),row);
  }

  bool onApron(vec2 p,float r){
    return r<16. || (p.y< -14. && abs(p.x)<6. && r<23.) ||
           (p.y>${south} && p.y<${far} && abs(p.x)>${nearX} && abs(p.x)<${farX});
  }

  // Combine the original petal field and the amber drifts under the
  // elder. Only the north lookout continues beyond the outer apron.
  vec2 groundLeaves(vec2 p,float r){
    float autumn=smoothstep(14.,17.,-p.y)*(1.-smoothstep(4.5,6.,abs(p.x)));
    return vec2(max(1.-smoothstep(14.5,16.,r),autumn),autumn);
  }

  // Keep the 132 lights at their true width. One texel of the night
  // atlas spans 41 cm, over three times the whole illuminated channel.
  bool onLightTrack(float r){
    return abs(r-${lightTrack})<.32;
  }

  float courseLight(vec2 p,float r,vec2 dx,vec2 dy,float fade,
                    inout vec3 color,inout float roughness,inout vec2 slope){
    vec2 radial=p/r;
    vec2 tangent=vec2(radial.y,-radial.x);
    float dr=max(.001,abs(dot(dx,radial))+abs(dot(dy,radial)));
    float dt=max(.001,abs(dot(dx,tangent))+abs(dot(dy,tangent)));
    float v=r-${lightTrack};
    float edge=abs(v);
    float panel=clamp((.151+.5*dr-edge)/dr,0.,1.)*fade;
    // The brushed frame interrupts the glass at every joint.
    float turn=atan(p.x,p.y==0.?.000001:p.y)/6.283185307;
    float u=abs(fract(${lightPanels}.*turn+.5)-.5)*${(2 * Math.PI * lightTrack / lightPanels).toFixed(8)};
    float lens=clamp((.055+.5*dr-edge)/dr,0.,min(1.,.11/dr))*
               clamp((.345+.5*dt-u)/dt,0.,1.);
    float lip=clamp((.014+.5*dr-abs(edge-.117))/dr,0.,min(1.,.028/dr));
    float rivet=1.-smoothstep(.017,.029+.5*dt,abs(u-.393)+edge);
    vec3 housing=mix(vec3(.055,.059,.07),vec3(.62,.305,.094),max(lip,rivet));
    color=mix(color,mix(housing,vec3(.93,.54,.18),lens),panel);
    slope=mix(slope,.29*lip*sign(v)*radial,panel);
    roughness=mix(roughness,.38-.15*lip,panel);
    return panel*(.54*lens+.13*rivet);
  }

  // A 16 mm mortar line between the 1.5 m square slabs. Integrate
  // coverage along each axis before joining them at the corner. The
  // width comes from world coordinates, never the wrapped tile UV.
  float tileJoint(vec2 gap,vec2 pixel){
    vec2 w=max(pixel,vec2(.001));
    vec2 cover=clamp((.008+.5*w-gap)/w,vec2(0.),min(vec2(1.),.016/w));
    return cover.x+cover.y-cover.x*cover.y;
  }

  // Every other crossing seats a bronze socket in the stone. Keep
  // the lip, the countersink and the centre flush at the same LOD.
  void tileSocket(vec2 p,float r,float spread,
                  inout vec3 color,inout float roughness,inout vec2 slope){
    if(r<10. || r>14.3 || spread>=.066)return;
    vec2 d=p-3.*floor(p/3.+.5);
    vec2 dist=abs(d);
    float rim=max(max(dist.x,dist.y),.735*(dist.x+dist.y));
    if(rim>.13)return;
    float aa=max(.002,spread*.54);
    float fade=1.-smoothstep(.023,.066,spread);
    float cover=(1.-smoothstep(.088-aa,.088+aa,rim))*fade;
    float lip=1.-smoothstep(.073-aa,.073+aa,rim);
    float bowl=length(d);
    float well=1.-smoothstep(.044-aa,.044+aa,bowl);
    float cap=1.-smoothstep(.029-aa,.029+aa,bowl);
    vec3 graphite=vec3(.038,.045,.058);
    // A recessed slot breaks the highlight across the centre plug.
    float slot=(1.-smoothstep(.005-aa,.005+aa,abs(dot(d,vec2(.8,.6)))))*
               (1.-smoothstep(.015-aa,.015+aa,bowl));
    vec3 bronze=vec3(.53,.252,.068);
    color=mix(color,mix(graphite,bronze,lip*(1.-well)+cap*(1.-slot)),cover);
    vec2 radial=d/max(.012,bowl);
    slope=mix(slope,radial*(.41*lip-.64*well+.32*cap),cover);
    roughness=mix(roughness,.43-.17*lip+.14*well,cover);
  }

  float courtFinish(sampler2D atlas,vec2 p,float r,float turn,vec2 dx,vec2 dy,
                    float spread,inout vec3 color,inout float roughness,inout vec2 slope){
    bool inner=r<7.;
    float d=r-(inner?${innerDrain}:${outerDrain});
    float width=inner?.40:.32;
    vec2 texel=vec2(1.,-1.)/2048.;
    float fade=1.-smoothstep(.072,.15,spread);

    // Rebase only the metalwork. Loose petals still belong to their
    // original slab. The central gutter cannot touch either stage.
    bool stage=p.y>${south} && abs(p.x)>${nearX};
    bool east=p.x>0.;
    vec2 local=p;
    float radius=r;
    if(stage){
      local-=east?vec2(${piano.x},${piano.z}):vec2(${table.x},${table.z});
      radius=length(local);
      d=radius-(east?${recital.radius}:${chess.radius});
      width=east?${recital.width}:${chess.width};
    }
    // A positive distance is outside the local stage. Blend the end
    // of the track under the brass lip, never across either instrument.
    float trackGlow=0.;
    if(d>0. && onLightTrack(r))
      trackGlow=courseLight(p,r,dx,dy,fade,color,roughness,slope);
    if(abs(d)<width*.5+spread){
      vec2 outward=local/radius;
      vec2 along=vec2(outward.y,-outward.x);
      float dr=max(.001,abs(dot(outward,dx))+abs(dot(outward,dy)));
      float cover=(1.-smoothstep(width*.5-.5*dr,width*.5+.5*dr,abs(d)))*fade;
      // Unwrap 24 bays under the lamp posts, twice as many at the
      // outer gutter. Differentiate the tangent, never the wrapped UV.
      float count=inner?24.:48.;
      float row=${plate.y}.;
      vec2 size=vec2(${plate.width}.,${plate.height}.)*texel;
      if(stage){
        turn=atan(local.x,local.y==0.?.000001:local.y)/6.283185307;
        count=${brassBands.sectors}.;
        row=east?${recital.y}.:${chess.y}.;
        size=vec2(${brassBands.width}.,${brassBands.height}.)*texel;
      }
      float u=fract(turn*count+.5)-.5;
      vec2 uv=vec2(${plate.x}.,row)*texel+vec2(0.,1.)+size*vec2(u,clamp(d/width,-.5,.5));
      vec2 scale=size*vec2(count/(6.283185307*radius),1./width);
      vec4 metal=textureGrad(atlas,uv,scale*vec2(dot(dx,along),dot(dx,outward)),
                                      scale*vec2(dot(dy,along),dot(dy,outward)));
      float lip=1.-smoothstep(.012,.043+dr,abs(abs(d)-width*.37));
      slope=mix(slope,outward*sign(d)*.33*lip,cover);
      color=mix(color,metal.rgb,cover);
      roughness=mix(roughness,.41-.17*lip,cover);
      return mix(trackGlow,1.-metal.a,cover);
    }

    tileSocket(p,r,spread,color,roughness,slope);

    if(abs(r-5.97)<.4){
      // Fold each quarter-turn into a pair of waymarks either side
      // of the compass. Keep all eight signatures right-handed.
      vec2 q=abs(p.x)<abs(p.y)?p*sign(p.y):vec2(-p.y,p.x)*sign(p.x);
      float v=r-5.97;
      float x=abs(q.x*.8660254-q.y*(q.x<0.?-.5:.5)+.43*v);
      float edge=max(min(x,abs(x-.144))-.048,abs(v)-.233);
      float aa=max(.001,spread*.6);
      float ink=(1.-smoothstep(-aa,aa,edge))*fade;
      color=mix(color,vec3(.84,.127,.012),ink);
      roughness=mix(roughness,.62,ink);
      return 0.;
    }

    // Seed whole tiles so no petal straddles a seam. Two reflected
    // motifs suggest windrows without individual planes or draw calls.
    if(r<6.5 || spread>=.082 || (r>=16. && p.y>=-14.)) return trackGlow;
    vec2 tile=floor(p/1.5);
    float seed=fract(52.982*fract(dot(tile,vec2(.06711056,.00583715))+.273));
    // Wind carries the elder's amber leaves back down the outer tiles.
    // Keep the choice of stamp constant over each tile, including at dusk.
    float bank=step(10.,-tile.y)*step(1.5,abs(tile.x+.5));
    if(seed>.54-.22*bank){
      vec2 flip=step(vec2(.5),fract(seed*vec2(13.,31.)))*2.-1.;
      vec2 center=vec2(${drifts.x}.,seed>.89-.17*bank?${drifts.dense}.:${drifts.sparse}.);
      vec2 scale=flip*texel*${drifts.size}.;
      vec2 uv=vec2(0.,1.)+center*texel+scale*(p/1.5-tile-.5);
      vec4 petals=textureGrad(atlas,uv,dx*scale/1.5,dy*scale/1.5);
      float a=max(0.,(petals.a*255.-32.)/223.);
      vec2 drift=groundLeaves(p,r);
      a*=smoothstep(.25,.36,abs(d))*smoothstep(6.5,7.,r)*drift.x*(1.-smoothstep(.03,.082,spread));
      petals.rgb+=drift.y*vec3(0.,.245*petals.r,.014*petals.r);
      color=mix(color,petals.rgb,a);
      roughness=mix(roughness,.73,a);
    }
    return trackGlow;
  }
`;
