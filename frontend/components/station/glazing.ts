import * as T from "three";
import { RigidShaderMaterial } from "./parts";

// The sky sheet already follows the camera. Reuse its linear-light samples
// instead of drawing a cube map from six separate cameras on every frame.
export const sampleSky = /* glsl */ `
  uniform sampler2D skyAtlas;
  uniform vec3 skyWeights;
  // The atlas covers only +/-30 degrees. Map a unit ray onto it in
  // turns, folding longitude into one octant. The odd polynomials fit
  // atan(t)/(2*pi) and 3*asin(y)/pi in the squared coordinates.
  // At 3072 x 512 the error is below .012 texel on either axis.
  vec2 skyProjection(vec3 ray) {
    vec2 a=abs(ray.xz);
    float t=min(a.x,a.y)/max(max(a.x,a.y),1.e-12);
    float q=t*t;
    float u=t*(.15914516+q*(-.05264296+q*(.02876257+q*(-.01351465+q*.003249873))));
    if(a.y>a.x) u=.25-u;
    if(ray.x>0.) u=.5-u;
    float y=clamp(ray.y,-.5,.5);
    float v=y*(.95498747+y*y*(.15619004+y*y*.09544058));
    return vec2(ray.z<0. ? -u : u,.5+v);
  }
  // The panorama has no mip chain. Explicit level zero also allows
  // the instrument to skip this read outside its reflective surfaces.
  vec3 skyColor(vec2 p) {
    float h=clamp(p.y,0.002,0.998);
    vec3 color=vec3(0.);
    if(skyWeights.x>0.) color+=skyWeights.x*textureLod(skyAtlas,vec2(p.x,0.6+0.4*h),0.).rgb;
    if(skyWeights.y>0.) color+=skyWeights.y*textureLod(skyAtlas,vec2(p.x,0.4+0.2*h),0.).rgb;
    if(skyWeights.z>0.) color+=skyWeights.z*textureLod(skyAtlas,vec2(p.x,0.4*h),0.).rgb;
    return color;
  }
`;

export function skyLighting(map: T.Texture, weights: T.Vector3) {
  return { skyAtlas: { value: map }, skyWeights: { value: weights } };
}

// A turn has 192 ticks for the roof and gallery, 144 for the guard
// so its 72 chords have equal widths. The two cylindrical profiles use
// spare latitude codes above the equator. Coordinates follow each door
// when it slides and survive the plaza's world-space bake.
export function paneGrid(
  g: T.SphereGeometry | T.CylinderGeometry,
  guard = false,
) {
  const dome = g instanceof T.SphereGeometry;
  const { uv } = g.attributes;
  const ticks = new Uint8Array(uv.count * 2);
  const start = dome ? g.parameters.phiStart : g.parameters.thetaStart;
  const arc = dome ? g.parameters.phiLength : g.parameters.thetaLength;
  const cols = dome ? g.parameters.widthSegments : g.parameters.radialSegments;
  for (let i = 0; i < uv.count; i++) {
    // Sphere UVs shift at the pole. Count columns to preserve the seam.
    const u = (i % (cols + 1)) / cols,
      v = uv.getY(i);
    ticks[i * 2] = Math.round(((start + u * arc) * (guard ? 72 : 96)) / Math.PI);
    ticks[i * 2 + 1] = Math.round(
      dome
        ? ((g.parameters.thetaStart + (1 - v) * g.parameters.thetaLength) *
            384) /
            Math.PI
        : (guard ? 224 : 200) + 16 * v,
    );
  }
  g.setAttribute("uv", new T.Uint8BufferAttribute(ticks, 2));
  return g;
}

// One sheet spans a whole side of the bridge. The two windings share
// their vertices so the material can stay front-sided on the domes.
// Encode four small panes per post interval in the last latitude codes.
export function windbreak(width: number, height: number, intervals: number) {
  const sheet = new T.PlaneGeometry(width, height);
  const ticks = intervals * 4 * 8;
  sheet.setAttribute(
    "uv",
    new T.Uint8BufferAttribute([0, 254, ticks, 254, 0, 242, ticks, 242], 2),
  );
  sheet.setIndex([0, 2, 1, 2, 3, 1, 0, 1, 2, 2, 1, 3]);
  return sheet;
}

export function glazing(uniforms: ReturnType<typeof skyLighting>) {
  return new RigidShaderMaterial({
    name: "Station glazing",
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), ...uniforms },
    vertexShader: /* glsl */ `
     #include <fog_pars_vertex>
     varying vec3 eyeVector,axis,grid;
     void main(){
       vec4 world=modelMatrix*vec4(position,1.);
       eyeVector=cameraPosition-world.xyz;
       axis=normalize(mat3(modelMatrix)*normal);
       // +1 dome, 0 gallery, -1 archive guard, -2 bridge windbreak.
       float shape=1.-step(200.,uv.y)-step(224.,uv.y);
       grid=shape>0.?vec3(uv/vec2(6.,24.),shape):
            vec3(uv.x/(shape<0.?6.:8.),(uv.y-200.+24.*shape)/16.,shape);
       if(uv.y>=242.)grid=vec3(uv.x/8.,(uv.y-242.)/12.,-2.);
       vec4 mvPosition=viewMatrix*world;
       gl_Position=projectionMatrix*mvPosition;
       #include <fog_vertex>
     }`,
    fragmentShader:
      sampleSky +
      /* glsl */ `
     #include <fog_pars_fragment>
     varying vec3 eyeVector,axis,grid;
     // Average a narrow strip across the pixel, keeping its total coverage
     // as the camera pulls away. Fade decoration below a single bay.
     float strip(float distanceToLine,float radius,float footprint){
       float halfPixel=max(.0001,.5*footprint);
       return clamp((radius+halfPixel-distanceToLine)/(2.*halfPixel),0.,min(1.,radius/halfPixel));
     }
     // Interpolate opacity and premultiplied light together. Multiplying
     // both by coverage again would erase the foil in a distant view.
     void plate(inout vec3 color,inout float alpha,vec3 metal,float opacity,float cover){
       alpha=mix(alpha,opacity,cover);
       color=mix(color,metal,opacity*cover/alpha);
     }
     void main(){
       bool bridge=grid.z< -1.5;
       vec2 span=fwidth(grid.xy);
       // Bend each sheet a little less than the enclosing dome. The
       // reflected image breaks at the metalwork, never at a triangle
       // diagonal. Fade to the smooth shell below a few pixels per bay.
       vec2 panel=(fract(grid.xy)-.5)*clamp(1.-span*5.,0.,1.);
       vec3 normalRay=axis;
       if(!bridge){
         normalRay.xz+=vec2(-axis.z,axis.x)*panel.x*(grid.z>.5 ? .046 : .063);
         if(grid.z>.5) normalRay.y+=.042*panel.y;
       }
       vec3 n=normalize(normalRay);
       vec3 eye=normalize(eyeVector);
       vec3 ray=reflect(-eye,n);
       vec2 skyCoord=skyProjection(ray);
       vec3 sheen=skyColor(skyCoord);
       float horizon=smoothstep(-.23,.13,ray.y);
       // Both faces of a guard or bridge sheet share one normal. Reflection
       // is sign invariant and Fresnel uses the absolute incidence.
       float fresnel=1.-min(1.,abs(dot(n,eye)));
       fresnel*=fresnel;
       fresnel*=fresnel;
       float glow=exp2(100.*(dot(ray,normalize(vec3(-16.,24.,-9.)))-1.));
       float disc=glow*glow;
       float sun=(disc*disc+.076*glow)*(1.-skyWeights.z);
       vec3 floorLight=vec3(.31,.245,.177)*skyWeights.x+vec3(.25,.104,.043)*skyWeights.y+vec3(.012,.025,.067)*skyWeights.z;
       vec3 reflection=mix(floorLight,sheen,.19+.81*horizon);
       vec3 tint=vec3(.093,.194,.245)*skyWeights.x+vec3(.29,.144,.082)*skyWeights.y+vec3(.018,.056,.126)*skyWeights.z;
       vec3 color=mix(tint,reflection,.54+.4*fresnel);
       color+=vec3(1.,.79,.49)*sun*2.3;
       float opacity=dot(skyWeights,vec3(.275,.32,.215));
       float alpha=clamp(opacity*(.36+.36*horizon)+.52*fresnel+.34*sun,.065,.87);
       vec2 cell=fract(grid.xy+.5)-.5;
       vec2 edge=abs(cell);
       float night=skyWeights.z;
       // A cool polished edge lies under the bronze seals. The low
       // windbreak already has a separate cut with brass keys.
       vec2 bevel=clamp((.032-edge)*43.,0.,1.)*clamp(1.-span*10.,0.,1.);
       float lip=bridge ? 0. : max(bevel.x,bevel.y);
       color+=vec3(.036,.155,.21)*lip;
       alpha+=.12*lip;
       vec3 brass=mix(vec3(.93,.62,.29),vec3(.47,.27,.12),night);
       if(grid.z>.5){
         float upright=strip(edge.x,.009,span.x);
         float hoop=strip(edge.y,.009,span.y);
         float ridge=strip(abs(cell.y+.006),.003,span.y);
         float radiusFade=smoothstep(.19,.78,grid.y);
         float lead=max(upright,hoop)*radiusFade;
         vec3 bronze=vec3(.066,.041,.029)+.095*reflection;
         plate(color,alpha,bronze,.91,lead);
         color+=brass*ridge*(.82*radiusFade);
         // Capped intersections catch a pinprick of warm light. At long
         // range the metal strips carry the silhouette by themselves.
         float detail=radiusFade*(1.-smoothstep(.038,.136,span.x+span.y));
         if(detail>0.){
           float joint=edge.x+edge.y;
           float cap=strip(joint,.045,span.x+span.y)*detail;
           float pin=strip(joint,.014,span.x+span.y);
           plate(color,alpha,brass*(.45+.83*pin),.94,cap);
         }
       }else{
         // Fine etched lines along the guard and the gallery sill. Keep
         // the centre clear for the book stacks, author and lab bench.
         float guard=step(.5,-grid.z);
         float y=grid.y-mix(.164,.785,guard);
         float line=strip(abs(y),mix(.0016,.006,guard),span.y);
         float echo=strip(abs(y+.012+.025*guard),mix(.0007,.002,guard),span.y);
         float trim=max(line,echo*.64);
         // The same compass cut is wider on the low archive guard.
         // Measure along each bay first so the etching keeps its shape.
         float ratio=bridge ? .39 : mix(3.6,.78,guard);
         float blur=span.x+span.y*ratio;
         float detail=1.-smoothstep(.034,.112,blur);
         if(detail>0.){
           float lozenge=(.5-edge.x)+abs(y)*ratio;
           float bezel=strip(abs(lozenge-.059),.005,blur);
           float core=strip(lozenge,.024,blur);
           trim=mix(trim,max(trim*smoothstep(.051,.068,lozenge),max(bezel,core)),detail);
         }
         if(bridge){
           // Keep the sea visible through the glass. The warm return
           // from the handrail rests above the frosted expansion cuts.
           float seam=strip(edge.x,.004,span.x);
           float glint=strip(abs(cell.x-.005),.0018,span.x);
           float lock=strip(edge.x,.017,span.x)*strip(abs(grid.y-.83),.052,span.y);
           float lamp=smoothstep(.82,1.,grid.y);
           alpha*=.78;
           color+=lamp*lamp*vec3(.74,.37,.091)*(.3+night);
           plate(color,alpha,vec3(.063,.107,.157),.49,seam);
           plate(color,alpha,brass,.89,max(glint,lock));
         }else if(guard>.5){
           // Recessed fasteners hold the edge of each pane against the
           // hexagonal castings. Resolve the pins only at walking range.
           if(detail>0. && edge.x<.15){
             float row=min(abs(grid.y-.096),abs(grid.y-.945));
             vec2 key=vec2(edge.x-.081,row*ratio);
             float seat=strip(length(vec2(max(0.,key.x),key.y)),.028,blur)*detail;
             float pin=strip(length(key),.011,blur);
             plate(color,alpha,mix(brass*.68,vec3(.025,.047,.07),pin),.96,seat);
           }
           // Split lamps at the foot of each post graze the lower glass.
           float base=1.-smoothstep(0.,.17,grid.y);
           float pool=base*base*(1.-smoothstep(.075,.244,edge.x));
           plate(color,alpha,brass,.68,strip(abs(grid.y-.025),.004,span.y));
           color+=vec3(1.,.44,.075)*(.6+1.1*night)*pool;
           alpha+=.16*pool*(1.-alpha);
         }
         plate(color,alpha,mix(color,brass,.72),.73,trim);
       }
       gl_FragColor=vec4(color,alpha);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
       #include <fog_fragment>
     }`,
  });
}

// Convex crown glass over a deep aperture. The sky glint follows the
// lens normal while the iris sits behind the glass in optical coordinates.
export function objective(uniforms: ReturnType<typeof skyLighting>) {
  const g = new T.SphereGeometry(0.47, 32, 6, 0, 2 * Math.PI, 0, Math.PI / 2);
  g.scale(1, 0.142, 1);
  // The plaza bake rewrites position into world coordinates, not UVs.
  const { uv, position } = g.attributes;
  for (let i = 0; i < position.count; i++)
    uv.setXY(i, position.getX(i) / 0.47, position.getZ(i) / 0.47);
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
   varying vec3 incident,axis;
   varying vec2 aperture;
   void main(){
     vec3 p=(modelMatrix*vec4(position,1.)).xyz;
     incident=p-cameraPosition;
     axis=mat3(modelMatrix)*normal;
     aperture=uv;
     gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
   }`,
    fragmentShader:
      sampleSky +
      /* glsl */ `
   varying vec3 incident,axis;
   varying vec2 aperture;
   void main(){
     vec3 ray=reflect(normalize(incident),normalize(axis));
     vec2 p=skyProjection(ray);
     float r=length(aperture);
     float rim=smoothstep(.39,.94,r);
     vec3 coat=mix(vec3(.028,.071,.174),vec3(.018,.492,.57),rim);
     vec3 color=vec3(.006,.01,.019)+skyColor(p)*coat*(.21+rim);
     float ripple=.5+.5*cos(124.*r);
     float grooves=ripple*(1.-smoothstep(.015,.061,fwidth(r)));
     color+=vec3(.105,.073,.048)*smoothstep(.68,.96,r)*(.34+grooves);
     float glint=pow(max(0.,dot(ray,normalize(vec3(-16.,24.,-9.)))),116.);
     color+=vec3(1.,.86,.61)*glint*(1.-skyWeights.z);
     color+=vec3(.035,.135,.166)*smoothstep(.29,.32,r)*(1.-smoothstep(.32,.36,r));
     gl_FragColor=vec4(color,1.);
     #include <colorspace_fragment>
   }`,
  });
  return new T.Mesh(g, material);
}
