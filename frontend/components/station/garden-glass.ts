import { superstructure } from "./ship-layout";

// Port botanical terraces. Project a row of planters, warm ceiling
// pendants and the inner galleries behind the glass. They have separate
// depths, so sliding along either bridge moves them against the frame.
// The foliage comes from the existing fern atlas used by the trees.
export const gardenGlass = /* glsl */ `
 uniform sampler2D orchard;

 vec3 winterGlass(float kind,vec2 panel,vec2 aa,vec3 n,vec3 view,vec3 ray,vec3 light){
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
   // Parallax on the plants and the rear wall is intentionally different.
   // Keep the projection continuous at the seam of the circular gallery.
   float sight=1./max(.41,facing);
   vec3 behind=world-view*min(1.96,1.35*sight);
   float side=dot(vec3(n.z,0.,-n.x),view)*sight;
   vec2 room=balcony ? vec2(pane-side,v-.53*view.y*sight) :
              vec2((end?behind.x:behind.z)*.86,(behind.y-5.1)*.415);
   float foot=balcony?v:(world.y-5.1)*.41;
   float row=balcony?pane-.34*side:(end?world.x-.46*view.x:world.z-.46*view.z);
   float height=balcony?v-.14*view.y:foot-.25*view.y;
   // Both terraces have thirty bays, so the same plants continue at
   // the wrap. Vary the silhouettes with height along the row.
   float rise=1.+.43*sin(row*1.256637+world.y*.56)+.17*cos(2.513274*row);
   vec2 flora=vec2(row*.3+.15,height*rise+.145);
   // Use a circular footprint for the dense leaves behind the glazing.
   // Foreshortened panes need a softer silhouette, not a long row of taps.
   vec2 footprint=max(abs(dFdx(flora)),abs(dFdy(flora)));
   float mip=log2(max(1.,512.*max(2.*footprint.x,footprint.y)));
   vec2 frondUV=vec2(abs(2.*fract(flora.x)-1.),clamp(flora.y,.02,.99));
   vec4 shrub=textureLod(orchard,frondUV,mip);
   float leaves=smoothstep(.19,.87,shrub.a)*(1.-smoothstep(.68,.99,flora.y));
   float shift=fract(room.x+.5)-.5;
   float glow=1./(1.+dot(vec2(29.,35.),vec2(shift*shift,(room.y-.81)*(room.y-.81))));
   float farPost=repeatLine(shift,.05,halfPixel.x);
   float ledge=strip(room.y-.29,.023,aa.y);
   float lamp=strip(room.y-.81,.028,aa.y)*repeatLine(shift,.087,halfPixel.x);
   float cord=repeatLine(shift,.011,halfPixel.x)*smoothstep(.81,.83,room.y);
   float louver=repeatLine(fract(room.y*5.)-.5,.18,aa.y*5.);
   vec3 nursery=vec3(.002,.011,.017)+gold*(.014+.031*louver+.35*glow);
   nursery*=1.-.89*max(farPost,cord);
   nursery+=vec3(1.,.58,.16)*(.104*ledge+4.34*lamp);
   vec3 frond=mix(vec3(.003,.014,.006),vec3(.19,.432,.028),clamp(shrub.g*2.71,0.,1.));
   float backlit=smoothstep(.36,.94,flora.y);
   vec3 garden=mix(nursery,frond*(light*.59+vec3(.41,.28,.13))*(.42+.91*backlit+1.33*glow),leaves);
   vec3 reflection=skyColor(skyProjection(ray));
   float upper=smoothstep(.19,.99,n.y);
   float streak=repeatLine(fract(pane+.184*foot+.37)-.5,.025,halfPixel.x+.184*aa.y);
   float fringe=.036+edge*edge*.24+.137*upper+.071*streak;
   vec3 glass=garden*(1.-.75*upper)+reflection*vec3(.21,.69,.97)*fringe;
   glass*=.46+.54*smoothstep(.0,.21,foot);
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
   // Rib end castings and the rounded fillet around each gable.
   float border=abs(panel.x-3.)/3.;
   vec2 curve=max(vec2(0.),(vec2(border,v)-vec2(.42,.54))/vec2(.58,.452));
   float hem=end?max(border,.58*length(curve)+.42):roof?abs(1.-2.*panel.y):0.;
   float seam=strip(hem-.967,.056,aa.y);
   vec3 metal=mix(vec3(.061,.035,.017),vec3(.87,.55,.23),strip(hem-.955,.017,aa.y));
   metal*=light*(.47+.53*upper);
   return mix(mix(glass,frame,mask)+gold*(.21*seal+.08*inlay),metal,seam);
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
        glow=winterGlass(kind,vec2(u,v),aa,n,view,ray,light);
      glint*=.55;
      frame=1.;
      groove=0.;
    }
`;
