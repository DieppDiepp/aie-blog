// Measurements in guide-local metres. Use the coat's existing
// derivatives to filter the engraving even on the far side of the lens.
export const guideLight = /* glsl */ `
     float guideLine(float distanceToLine, float radius, float aa){
       return clamp((radius+aa-distanceToLine)/max(.0001,2.*aa),0.,min(1.,radius/aa));
     }
     vec3 guideCase(vec3 N,vec3 light,vec3 footprint,float facing,float d){
       vec3 p=strand;
       vec3 R=reflect(-normalize(eye),N);
       float sky=smoothstep(-.22,.28,(R*mat3(viewMatrix)).y);
       float glint=smoothstep(.88,.999,dot(R,surface.xyz));
       vec3 chrome=mix(vec3(.16,.082,.054),vec3(.25,.37,.47),sky);
       vec3 brass=vec3(1.,.56,.18)*(.43+.66*sky)*light;
       vec3 ink=vec3(.012,.018,.029);
       float aa=max(.00036,.5*max(footprint.x,max(footprint.y,footprint.z)));
       float nearView=1.-smoothstep(.004,.02,aa);
       vec3 c=pigment*light;
       if(surface.w==-4.){
         // Porcelain plates. Return the waist seam around the pivots
         // and cut three short intake slots into the rear of each cheek.
         float belt=p.y+.065+.44*max(0.,-p.z-.073);
         float shoulder=p.z+.085+.43*max(0.,p.y-.057);
         float seam=min(abs(belt),abs(shoulder));
         float inset=guideLine(seam,.0019,aa);
         float lip=guideLine(min(abs(belt-.005),abs(shoulder+.005)),.0016,aa);
         float cavity=1.-smoothstep(.076,.115,length(p.yz));
         float vent=max(abs(p.z+.126)-.018,abs(abs(p.y-.009)-.014));
         vent=min(vent,max(abs(p.z+.126)-.018,abs(p.y-.009)));
         c*=.84+.18*sky+.1*d;
         c*=1.-.47*cavity-.24*smoothstep(.065,.12,p.z);
         c=mix(c,ink,.78*max(inset,guideLine(vent,.0033,aa)*nearView));
         c+=.2*lip+chrome*(.08+.32*(1.-facing))+.35*glint;
       }else if(surface.w==-5.){
         // Machined bezel with a warm retaining band and separated catches.
         float r=length(p.xy);
         float crosshair=min(abs(p.x),abs(p.y));
         float lock=max(crosshair-.003,abs(p.z-.147));
         float band=guideLine(abs(p.z-.116),.005,aa);
         float groove=guideLine(abs(p.z-.16),.0028,aa);
         float rim=guideLine(abs(r-.12),.0025,aa)*smoothstep(.18,.19,p.z);
         float slot=guideLine(abs(abs(p.x)-abs(p.y)),.011,aa);
         float clip=guideLine(abs(r-.132),.005,aa)*slot*nearView;
         c=c*.26+chrome*(.04+.19*sky)+.29*glint;
         c=mix(c,ink,max(groove,guideLine(lock,.021,aa)));
         c=mix(c,brass,max(max(band,rim),clip));
         c=mix(c,vec3(.98,.166,.018)*light,guideLine(lock,.015,aa));
         float bolt=guideLine(length(vec2(crosshair,p.z-.148)),.005,aa);
         c=mix(c,ink,bolt*nearView);
       }else if(surface.w==-6.){
         // Recessed bearing in each side cover, and the ribbed lower bell.
         c+=chrome*.11+.48*glint;
         if(abs(p.x)>.14){
           float r=length(p.yz);
           float centre=guideLine(r,.035,aa);
           float seal=guideLine(abs(r-.057),.002,aa);
           float pin=guideLine(length(abs(p.yz)-vec2(.032)),.004,aa);
           c=mix(c,ink,max(max(seal,pin*nearView),centre));
           c=mix(c,brass,guideLine(abs(r-.028),.004,aa));
           c+=vec3(.085,.73,.9)*guideLine(r,.012,aa);
         }else if(p.y<0.){
           float slots=abs(fract(atan(p.z,p.x)*1.90986+.5)-.5);
           float vent=guideLine(abs(p.y+.164),.014,aa)*(1.-smoothstep(.2,.29,slots));
           c=mix(c,ink,vent*nearView);
           c+=vec3(.86,.36,.053)*smoothstep(.184,.203,-p.y);
         }
       }else{
         // Both sides of the canted blade carry the station's three strokes.
         float u=p.x+.7*(p.y-.232);
         float strokes=min(abs(u),abs(abs(u)-.037));
         float mask=guideLine(max(strokes,abs(p.y-.232)-.016),.008,aa);
         c=mix(c,vec3(1.,.94,.76)*light,mask);
         c+=.32*glint;
       }
       return c;
     }`;

// The lens reflects a soft horizon and a sharp overhead light. Keep the
// status ring behind the blinking capsules, even at glancing angles.
export const visorLight = /* glsl */ `
         float r=length(q);
         vec3 reflection=reflect(-normalize(eye),N);
         float altitude=(reflection*mat3(viewMatrix)).y;
         float sky=smoothstep(.19,.28,altitude);
         float glint=smoothstep(.95,.995,dot(reflection,surface.xyz));
         float ring=guideLine(abs(r-.094),.0028,aa);
         float lip=guideLine(abs(r-.103),.001,aa);
         float fresnel=1.-facing;
         col=pigment*.48+vec3(.017,.052,.081)*sky*keyTone;
         col+=vec3(.17,.26,.32)*fresnel*fresnel+vec3(.7,.79,.83)*glint;
         float gleam=guideLine(abs(altitude-.34),.054,aa*18.);
         col+=vec3(.103,.18,.24)*gleam*keyTone;
         col+=vec3(1.26,.56,.14)*(ring+.32*lip);
         col+=vec3(.006,.136,.19)*halo;
         col=mix(col,vec3(.34,1.,1.),led);`;
