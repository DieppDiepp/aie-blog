// The two glazed rings at the foot of the sails share the voyage clock,
// sky atlas and filtered line functions with the hull. All local heights
// run up from the floor, unlike the packed V coordinate of the cladding.
export const compassDeck = /* glsl */ `
 // A bay spans roughly 3.6 m at the bottom and 3.1 m on the upper ring.
 // The instrument wall and the nearer writing desk sit behind fixed glass.
 vec4 chartPlanes(vec2 p,vec2 slope,float upper){
   vec2 shift=slope*mix(vec2(.38,.72),vec2(.44,.60),upper);
   return p.xyxy-shift.xyxy*vec4(1.,1.,.32,.32);
 }
 // Three plotting stations per eleven bays. Both the 22-bay facade
 // and the voyage clock wrap seamlessly (six revolutions in 48 units).
 vec3 chartBearing(float bay,float clockTime){
   float phase=mod(bay,11.);
   if(mod(3.*phase+9.,11.)<8.)return vec3(0.);
   float angle=phase*1.714+.7853981634*clockTime;
   return vec3(cos(angle),sin(angle),1.);
 }
 float chartLean(float bay,float clockTime){
   return .018*sin(2.8559933*mod(bay,11.)+clockTime*1.57079633);
 }
 vec3 compassGallery(vec2 p,vec2 aa,vec3 n,vec3 view,vec3 ray){
   float facing=clamp(dot(n,view),0.,1.);
   float upper=step(1.,world.y);
   vec2 slope=vec2(dot(view,vec3(n.z,0.,-n.x)),view.y)/max(.42,facing);
   vec4 planes=chartPlanes(p,slope,upper);
   vec2 wall=planes.xy,desk=planes.zw;
   float bay=floor(wall.x)+2.*upper;
   float x=fract(wall.x)-.5;
   float jamb=.5-abs(x);
   float beam=repeatLine(jamb,.067,aa.x);
   float ceiling=strip(wall.y-.82,.016,aa.y);
   float lamp=strip(abs(x)-.293,.079,aa.x)*strip(wall.y-.79,.034,aa.y);
   vec2 fall=vec2(4.4,6.9)*vec2(wall.y-.79,abs(x)-.293);
   float well=1./(1.+dot(fall,fall));
   float power=.53+.47*step(2.,mod(7.*bay,11.));
   vec3 aqua=vec3(.08,.78,.95);
   vec3 room=vec3(.004,.012,.026)+gold*power*(.46*well+2.12*lamp+.31*ceiling);
   // Fade the small silhouettes and dials before they become subpixel.
   float detail=1.-smoothstep(.036,.089,max(aa.x,aa.y));
   if(detail>0.){
     vec3 star=chartBearing(bay,journey);
     vec2 q=vec2(x*mix(1.85,1.39,upper),wall.y-.49);
     float line=max(aa.y,1.67*aa.x);
     if(star.z>.5){
       float r=length(q);
       float orbit=strip(r-.202,.011,line);
       float pin=strip(length(q-.202*star.xy),.036,line);
       float crossbar=strip(dot(q,vec2(-.39,.921)),.01,line)*strip(x,.214,aa.x);
       float sun=strip(r,.052,line);
       room+=detail*(aqua*(.86*orbit+.19/(1.+72.*r*r))+gold*(.65*crossbar+3.1*sun+2.3*pin));
     }else{
       float slat=repeatLine(fract(7.*wall.y)-.5,.082,7.*aa.y);
       float shelves=strip(wall.y-.48,.175,aa.y)*strip(x,.307,aa.x);
       float spine=floor(15.*x)+bay;
       float tint=mix(.5,mod(spine*3.,11.)*.1,1.-smoothstep(.017,.04,aa.x));
       float books=repeatLine(fract(15.*x)-.5,.265,15.*aa.x);
       vec3 cloth=mix(vec3(.71,.17,.024),vec3(.012,.22,.31),tint);
       room+=detail*shelves*(gold*.225*slat+cloth*books*(.14+.24*tint));
     }
     float post=strip(jamb-.096,.011,aa.x)*strip(wall.y-.54,.271,aa.y);
     room+=gold*post*detail*.74;
   }
   room*=1.-.91*beam;
   // Recessed consoles, a continuous brass rail and a blue chart light.
   float side=abs(fract(desk.x+.5)-.5);
   float screen=strip(side-.218,.075,aa.x)*strip(desk.y-.298,.037,aa.y);
   float rail=strip(desk.y-.212,.017,aa.y);
   room=mix(vec3(.009,.016,.024),room,smoothstep(.17,.23,desk.y));
   room+=gold*.55*rail+aqua*screen*(.19+upper*.26);
   // Occasional occupied desks. A seated profile overlooks the console.
   if(detail>0. && mod(floor(desk.x)+upper,2.)<1.){
     float lean=chartLean(floor(desk.x),journey);
     vec2 at=vec2((fract(desk.x)-.66)*1.65-lean,desk.y-.397);
     float radius=max(1.65*aa.x,aa.y);
     float head=strip(length(at),.061,radius);
     float back=strip(length((at+vec2(.008+lean,.172))*vec2(1.,.79)),.104,radius);
     room=mix(room,vec3(.004,.011,.02),detail*max(head,back));
   }
   vec3 glass=skyColor(skyProjection(ray))*vec3(.25,.55,.8)*(.075+.46*(1.-facing)*(1.-facing));
   float rim=min(p.y,1.-p.y);
   float seal=strip(rim-.062,.013,aa.y);
   float bar=repeatLine(fract(p.x+.5)-.5,.033,aa.x);
   float flute=strip(abs(fract(p.x)-.5)-.45,.008,aa.x);
   float sill=strip(p.y-.168,.021,aa.y);
   return (room+glass)*(.26+.74*smoothstep(.02,.12,rim))*(1.-.97*max(bar,sill))
     +gold*(.41*seal+.28*flute+.12*sill);
 }
`;
