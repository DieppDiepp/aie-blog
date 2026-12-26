import { superstructure } from "./ship-layout";

// Interpolate broad reflected light in linear colour, never the wrapped
// panorama coordinates. Only the western gallery, roofs and ends need it.
export const gardenReflection = /* glsl */ `
 varying vec3 skyFill;
 vec3 winterSky(vec2 p,vec3 w,vec3 axis){
   float kind=floor(.5*p.y);
   bool gallery=kind==12. && w.z>=${(superstructure.sails.z / 2).toFixed(1)};
   if(!gallery && kind!=8. && kind!=13.)return vec3(0.);
   vec3 ray=reflect(normalize(w-cameraPosition),normalize(axis));
   return skyColor(skyProjection(ray));
 }
`;

// Port botanical terraces. Project a row of planters, warm ceiling
// pendants and the inner galleries behind the glass. They have separate
// depths, so sliding along either bridge moves them against the frame.
// The foliage comes from the existing fern atlas used by the trees.
export const gardenGlass = /* glsl */ `
 uniform sampler2D orchard;

 varying vec3 skyFill;
 // The two glazed galleries have 15 bays, each with two windows.
 // Unwrap before differentiation. Both planes go round once, including
 // the view across zero where the rear wall can cross the seam first.
 vec4 gardenPlanes(vec2 pane,vec2 slope){
   return pane.xyxy-slope.xyxy*vec4(1.,.53,.34,.14);
 }
 // Using 17 pots for 30 panes stops the plants lining up
 // with the window frames. Offset the upper gallery by half a pot.
 vec3 gardenPot(float row,float upper){
   float x=row*(17./30.)+.21+.47*upper;
   float seed=fract((7.*floor(x)+3.5)/17.);
   return vec3(x,.71+.94*seed,fract(seed*2.3));
 }

 vec3 winterGlass(float kind,vec2 panel,vec2 aa,vec3 n,vec3 view,vec3 light){
   bool roof=kind==8.;
   bool end=kind==13.;
   bool balcony=kind==12.;
   float v=1.-panel.y;
   // Use vertical garden coordinates even on curved panes. Keep the
   // seam in the same place across the two halves of every barrel.
   float wrap=roof?panel.x*.1:0.;
   float pane=roof?8.*panel.y:panel.x*(balcony?2.:1.);
   vec2 halfPixel=roof?vec2(8.*aa.y,aa.x):vec2(aa.x*(balcony?2.:1.),aa.y);
   float facing=clamp(dot(n,view),.0,1.);
   float edge=1.-facing;
   float foot=balcony?v:(world.y-5.1)*.41;
   float sight=1./max(.41,facing);
   vec4 layers;
   if(balcony){
     vec2 slope=vec2(dot(n.zx*vec2(1.,-1.),view.xz),view.y)*sight;
     layers=gardenPlanes(vec2(pane,v),slope);
   }else{
     vec2 p=vec2(end?world.x:world.z,world.y-5.1);
     vec2 d=vec2(end?view.x:view.z,view.y);
     layers.xy=(p-d*min(1.96,1.35*sight))*vec2(.86,.415);
     layers.zw=vec2(p.x,foot)-d*vec2(.46,.25);
   }
   vec2 room=layers.xy;
   vec3 pot=gardenPot(layers.z,balcony?step(2.7,world.y):0.);
   float y=.17+layers.w*pot.y;
   // Use the continuous coordinate, not the wrapped texture address,
   // to keep both sides of each joint on the same mip.
   vec2 span=fwidth(vec2(pot.x,layers.w));
   float mip=log2(max(1.,365.*max(span.x,pot.y*span.y)));
   vec4 shrub=textureLod(orchard,vec2(fract(pot.x)*.92+.04,y),mip);
   float leaves=smoothstep(.18,.85,shrub.a);
   // The window wall is in front of the planters. The rear gallery,
   // suspended lights and ceiling slats track the deeper projection.
   float shift=fract(room.x*.5+.25)-.5;
   float lampY=room.y-.755;
   float glow=1./(1.+20.*shift*shift+28.*lampY*lampY);
   float farPost=strip(abs(shift)-.5,.06,.5*halfPixel.x);
   float ledge=strip(room.y-.35,.016,aa.y);
   float socket=abs(shift);
   float lamp=strip(lampY,.024,aa.y)*strip(socket-.105,.063,.5*halfPixel.x);
   float cord=strip(socket-.105,.008,.5*halfPixel.x)*smoothstep(.75,.77,room.y);
   float lintel=strip(room.y-.91,.018,aa.y);
   vec3 nursery=vec3(.002,.015,.026)+vec3(.57,.18,.045)*glow*glow;
   nursery*=1.-.88*max(farPost,cord);
   nursery+=vec3(1.,.52,.125)*(.195*ledge+3.1*lamp+.52*lintel);
   vec3 green=mix(vec3(.034,.26,.073),vec3(.65,.53,.034),pot.z);
   vec3 frond=green*(.026+min(1.5,shrub.g*4.05));
   vec3 garden=mix(nursery,frond*(light*.77+vec3(.42,.34,.13))*(.5+1.24*glow),leaves);
   float rim=strip(layers.w-.17,.015,aa.y);
   garden=garden*(.26+.74*smoothstep(.1,.175,layers.w))+gold*.33*rim;
   float upper=smoothstep(.19,.99,n.y);
   float streak=strip(fract(pane+.184*foot+.37)-.5,.023,halfPixel.x+.184*aa.y);
   float fresnel=.05+.5*edge*edge;
   float fringe=fresnel+.036+.15*upper+.086*streak;
   vec3 glass=garden*(1.-.72*upper)+skyFill*vec3(.35,.78,1.)*fringe;
   glass*=.4+.6*smoothstep(.025,.19,foot);
   // Dark bronze gaskets with a narrow sun-facing bead and rivets.
   float upright=fract(pane+.5)-.5;
   float mullion=repeatLine(upright,.034,halfPixel.x);
   float inlay=repeatLine(fract(pane+.518)-.5,.011,halfPixel.x);
   float arch=roof ? min(wrap,1.-wrap)*10. : v*(end?5.:3.);
   float course=repeatLine(fract(arch+.5)-.5,.027,roof?aa.x:(end?5.:3.)*aa.y);
   float seal=strip(foot-.088,.016,aa.y);
   float shoulder=roof?strip(arch-2.2,.037,aa.x):strip(v-.834,.008,aa.y);
   float mask=max(mullion,max(seal,max(course,shoulder)));
   vec3 rail=vec3(.019,.025,.034)+vec3(.067,.042,.012)*upper;
   vec3 frame=rail*light+gold*(.24*inlay+.44*course*mullion+.16*shoulder);
   vec3 paneColor=mix(glass,frame,mask)+gold*(.21*seal+.08*inlay);
   if(balcony)return paneColor;
   // Only the end frames and the roof need the rounded bronze fillet.
   float hem=abs(1.-2.*panel.y);
   if(end){
     float border=abs(panel.x-3.)/3.;
     vec2 curve=max(vec2(0.),(vec2(border,v)-vec2(.42,.54))/vec2(.58,.452));
     hem=max(border,.58*length(curve)+.42);
   }
   float seam=strip(hem-.967,.056,aa.y);
   vec3 metal=mix(vec3(.061,.035,.017),vec3(.87,.55,.23),strip(hem-.955,.017,aa.y));
   metal*=light*(.47+.53*upper);
   return mix(paneColor,metal,seam);
 }
`;

export const winterTerraces = /* glsl */ `
    if(kind==14.){
      // The return of the white ceramic lip is dark below the bronze.
      float line=strip(v-.305,.087,aa.y);
      float trim=strip(v-.16,.029,aa.y);
      float reveal=strip(v-.307,.029,aa.y);
      float joint=repeatLine(dx,.018,aa.x);
      float slot=strip(abs(dx)-.076,.024,aa.x)*strip(v-.62,.091,aa.y);
      shell=mix(vec3(.92,.86,.74),vec3(.031,.042,.059),max(line,slot));
      shell=mix(shell,vec3(.91,.52,.24),trim);
      float bottom=strip(v-.91,.084,aa.y);
      shell*=max(.13,1.22-.56*joint-.66*bottom-.45*v);
      glow=gold*(1.53*reveal+.12*trim+.11*line+.6*slot)*(1.-.96*joint);
    }else if(kind==15.){
      vec4 bed=texture2D(strata,world.xz*.4);
      shell=mix(vec3(.008,.033,.023),vec3(.18,.31,.04),smoothstep(.31,.82,bed.r));
      shell*=.34+.53*smoothstep(.04,.61,v);
      glint=0.;
      groove=0.;
    }else{
      shell=vec3(.002,.006,.009);
      // Only the two northern atria face the chart room. The west
      // terraces use the same glass finish around the fern galleries.
      if(kind==12. && world.z<${(superstructure.sails.z / 2).toFixed(1)})
        glow=compassGallery(vec2(u,1.-v),aa,n,view,ray);
      else
        glow=winterGlass(kind,vec2(u,v),aa,n,view,light);
      glint*=.55;
      frame=1.;
      groove=0.;
    }
`;
