// Two 96 x 48 inserts in the existing 4 x 4 sheet. Back wall pixels
// store radiance and a separate lamp intensity. The nearer layer uses
// premultiplied colour and coverage so thin pipes survive downsampling.
export const baySize = 48;
export function workshopSheet(bytes: Uint8Array) {
  const stride = 4 * baySize;
  let top = 0;
  function rect(x: number, y: number, w: number, h: number, rgba: number) {
    for (let j = y; j < y + h; j++) {
      let k = 4 * ((j + top) * stride + 2 * baySize + x);
      for (let i = 0; i < w; i++) {
        bytes[k++] = rgba >>> 24;
        bytes[k++] = rgba >>> 16;
        bytes[k++] = rgba >>> 8;
        bytes[k++] = rgba;
      }
    }
  }
  // Indirect light from three pools of warm ceiling lamps.
  for (let y = 0; y < 48; y++) {
    for (let x = 0; x < 96; x++) {
      const d = Math.abs((x % 32) - 15.5),
        h = 36 - y;
      const f =
        Math.max(0, 1 - Math.abs(h) / 33) *
        Math.max(0, 1 - d / (13 + Math.max(0, h) * 0.23));
      rect(
        x,
        y,
        1,
        1,
        ((21 + 108 * f) << 24) | ((31 + 60 * f) << 16) | ((45 + 17 * f) << 8),
      );
    }
  }
  for (const x of [0, 32, 64]) {
    // Side channels and a row of riveted inspection hatches.
    rect(x, 0, 3, 48, 0x0b141f00);
    rect(x + 3, 5, 1, 36, 0x9d684300);
    rect(x + 28, 0, 3, 48, 0x1a182000);
    rect(x + 27, 5, 1, 36, 0x87553c00);
    rect(x + 6, 11, 19, 18, 0x241f2100);
    rect(x + 7, 11, 8, 17, 0x53423800);
    rect(x + 16, 11, 8, 17, 0x46373300);
    for (let i = 0; i < 6; i++) rect(x + 9, i * 2 + 15, 13, 1, 0x271e1e00);
    rect(x + 6, 29, 19, 1, 0xf3904052);
    rect(x + 9, 25, 5, 1, 0xa8dfff00);
    rect(x + 7, 35, 17, 2, 0xb48349ff);
    rect(x + 5, 37, 21, 1, 0x35272800);
    rect(x + 11, 31, 10, 1, 0x604c3100);
    rect(x + 4, 10, 23, 1, 0xd7884100);
  }
  rect(0, 38, 96, 4, 0x17191e00);
  rect(0, 42, 96, 1, 0xb6845000);
  rect(0, 43, 96, 5, 0x39344200);
  rect(0, 0, 96, 8, 0x17263d00);

  // Workbench below the tracks. Clear air above this row separates it
  // from the hoist even when sampling a coarse mip.
  top = baySize * 3;
  const ink = 0x0b121cff,
    rim = 0xc18147ff,
    steel = 0x334059ff;
  rect(0, 0, 96, 10, ink);
  rect(0, 10, 96, 1, rim);
  for (const x of [5, 21, 70, 88]) {
    rect(x, 11, 3, 8, ink);
    rect(x + 1, 12, 1, 7, 0xb66729ff);
    rect(x - 1, 19, 5, 1, steel);
  }
  for (const x of [12, 63]) {
    rect(x, 11, 1, 5, ink);
    rect(x - 5, 14, 12, 9, ink);
    rect(x - 4, 15, 10, 6, 0x104361ff);
    rect(x - 3, 18, 5, 1, 0x52ddffff);
    rect(x - 3, 16, 3, 1, 0x387caaff);
    rect(x + 4, 16, 1, 4, 0x83f5ffff);
  }
  for (const x of [28, 34, 40, 78]) {
    rect(x, 11, 5, 6, ink);
    rect(x + 1, 17, 3, 1, ink);
    rect(x + 1, 12, 2, 5, 0x843d18ff);
    rect(x + 1, 15, 3, 1, rim);
  }
  // Drum and fork on the overhead traveller. The carriage occupies
  // the middle of the insert so adjacent bays never share a half-load.
  rect(0, 39, 96, 2, ink);
  rect(0, 41, 96, 1, rim);
  rect(35, 37, 26, 3, ink);
  rect(38, 36, 20, 3, 0xd2611fff);
  rect(44, 33, 8, 3, ink);
  rect(47, 30, 2, 4, rim);
  for (const x of [41, 53]) {
    rect(x, 28, 2, 8, ink);
    rect(x, 34, 2, 2, 0xffcc64ff);
  }
  rect(42, 27, 12, 4, ink);
  rect(44, 28, 8, 2, 0xe25a1fff);
  rect(47, 28, 2, 2, 0xffdc8aff);
}

// Trace two parallel planes behind the fixed pane. Optical depth is in
// metres. Each glass facet has its own normal at the jambs.
export const workshopGlass = /* glsl */ `
 vec4 workshopLayers(vec2 p,vec2 slope,bool lower,float face,float clockTime,float lod){
   vec2 offset=slope*(lower?vec2(.233,.362):vec2(.262,.505));
   vec2 rear=p-offset*(lower?1.46:1.04);
   vec2 rack=p-offset*(lower?.63:.37);
   // Adjacent tracks are out of phase. Fade before the coarsest mip
   // blends the static consoles into the moving forks across the gap.
   float phase=abs(fract(clockTime*.125+.25*face)-.5)*2.;
   float travel=(smoothstep(.1,.9,phase)-.5)*.43;
   rack.x+=rack.y>.5?travel*(1.-smoothstep(1.,2.5,lod)):0.;
   return vec4(rear,rack);
 }
 vec4 workshopUV(vec4 layers,float lod){
   // Mirror at side walls, and inset both rows by half a texel at the
   // coarser level sampled by trilinear filtering. Never read a door.
   layers.xz=1.-abs(2.*fract(layers.xz*.5)-1.);
   vec2 pad=.502*exp2(ceil(lod))/vec2(96.,48.);
   return clamp(layers,pad.xyxy,1.-pad.xyxy)*vec4(.5,.25,.5,.25)+vec4(.5,0.,.5,.75);
 }
 vec3 workshopWindow(vec2 p,vec2 pixel,vec3 plane,vec3 view,vec3 ray,
                     bool lower,vec3 daylight,out vec3 trimColor){
   float face=floor(p.x);
   p.x=fract(p.x);
   float side=abs(p.x-.5);
   float foot=min(p.y,1.-p.y);
   float width=lower?.326:.423;
   float bevel=max(0.,.23-foot);
   float opening=width-side-bevel*(lower?.38:.24);
   float slope=pixel.x+.38*pixel.y;
   float pane=strip(foot-.5,.397,pixel.y)*clamp(.5+.5*opening/slope,0.,1.);

   // Recess the glazing behind two chamfered outriggers. The orange
   // enamel only covers the raised face, leaving a dark service chase.
   float rim=strip(opening+.024,.008,slope);
   float pillar=strip(side-.482,.017,pixel.x);
   vec3 iron=vec3(.012,.021,.033);
   vec3 pearl=vec3(.88,.81,.69);
   float seat=smoothstep(.0,.36,foot);
   trimColor=mix(iron,pearl*(.52+.46*seat),pillar);
   if(lower){
     float seam=opening+.082;
     float shoulder=strip(seam,.047,slope);
     float vents=repeatLine(fract(12.*p.y)-.5,.128,pixel.y*12.)*strip(p.y-.5,.229,pixel.y);
     vec3 enamel=vec3(.88,.119,.018)*(.54+.51*p.y)*(1.-.74*vents);
     enamel+=vec3(.25,.126,.044)*strip(seam-.041,.005,slope);
     trimColor=mix(trimColor,enamel,shoulder);
   }
   trimColor+=rim*vec3(.52,.37,.2);
   float head=strip(p.y-.942,.014,pixel.y)*strip(side,width-.051,pixel.x);
   float toe=strip(p.y-.057,.006,pixel.y)*strip(side,width-.025,pixel.x);
   vec3 lamp=gold*(head*2.47+toe*.78);
   if(pane<=.001)return lamp;

   vec3 tangent=normalize(vec3(plane.z,0.,-plane.x));
   float facing=clamp(dot(plane,view),0.,1.);
   vec2 tilt=vec2(dot(tangent,view),dot(cross(plane,tangent),view))/max(.26,facing);
   float lod=clamp(log2(max(pixel.x*96.,pixel.y*48.)*1.52),0.,3.);
   vec4 uv=workshopUV(workshopLayers(p,tilt,lower,face,journey,lod),lod);
   vec4 back=textureLod(dockSheet,uv.xy,lod);
   vec4 bench=textureLod(dockSheet,uv.zw,lod);
   vec3 room=back.rgb*back.rgb+gold*back.a*2.15;
   room=room*(1.-bench.a)+bench.rgb*bench.rgb;
   float post=repeatLine(fract(4.*p.x+.5)-.5,.031,pixel.x*4.);
   float beam=strip(p.y-.773,.012,pixel.y);
   float sill=strip(p.y-.205,.007,pixel.y);
   float frame=max(max(post,beam),sill);
   // Frosted solar glass resolves the band of clouds along the horizon.
   // The clear gallery beneath still reflects the full panorama.
   float falloff=1.-facing;
   float horizon=1.-smoothstep(.0,.45,abs(ray.y-.045));
   vec3 sky=daylight*vec3(.115,.379,.57)*(.11+.48*falloff*falloff)*(.3+.7*horizon);
   vec3 glass=(sky+room*.82)*(.51+.49*seat);
   vec3 bars=vec3(.012,.021,.032)+gold*(.22*sill+.036*beam);
   return lamp+pane*mix(glass,bars,frame);
 }
`;
