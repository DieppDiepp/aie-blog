import * as T from "three";
import { instanceUpdates } from "./instance-updates";
import { bridges } from "./archipelago";
import { surfaceNormals } from "./float-xyz";
import { sampleSky, type skyLighting } from "./glazing";

// Cross section of the ship, working down from the planted lip. The
// hard chines, sunken observation gallery and cooling slots are geometry,
// so the silhouette and the shadows in the reveals survive a side view.
// radius, height, finish of the following strip
const plating = [
  [30.5, -0.68, 6],
  [35.12, -0.68, 2],
  [35.42, -0.82, 6],
  [35.24, -1.36, 3],
  [35.02, -1.44, 0],
  [34.86, -1.59, 4],
  [34.77, -2.9, 3],
  [35.21, -2.98, 6],
  [35.31, -3.14, 1],
  [34.13, -4.55, 0],
  [33.88, -4.66, 5],
  [33.1, -5.56, 2],
  [32.9, -5.72, 0],
  [29, -8.4, 3],
  [28.68, -8.58, 0],
  [23.8, -12, 0],
] as const;
// The narrow spars need one warm reveal rather than the three belts on
// the full ship. Preserve the six longitudinal stations and outline.
const sparProfile = [0, 1, 2, 3, 5, 6, 8, 10, 12, 15].map((i) => plating[i]);
const tau = 2 * Math.PI;
const steps = 6;
// Each sector has independent vertices at the creases but shares them
// along the arc. A secondary sweep forms both fairings of each bridge.
function section(bridge = false) {
  const points: number[] = [],
    texture: number[] = [],
    indices: number[] = [];
  const profile = bridge ? sparProfile : plating;
  for (let j = 0; j < profile.length - 1; j++) {
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const a = (u * tau) / 8;
      const start = points.length / 3;
      for (let k = 0; k < 2; k++) {
        const [r, y] = profile[j + k];
        if (bridge) {
          const curve = Math.sin(Math.PI * u);
          const half = 1.5 + 0.16 * (r - 32) + 2.7 * (1 - curve) ** 2;
          points.push(
            half,
            -1.86 + 0.48 * y - 2.68 * (1 - curve) ** 2,
            34 - 27 * u,
          );
        } else points.push(r * Math.sin(a), y, r * Math.cos(a));
        // Exact sixths of a panel and a strip code fit in two bytes.
        texture.push(i * (bridge ? 5 : 6), profile[j][2] * 2 + k);
      }
      if (i)
        indices.push(start - 2, start - 1, start, start, start - 1, start + 1);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  g.setAttribute("uv", new T.Uint8BufferAttribute(texture, 2));
  g.setIndex(indices);
  surfaceNormals(g, 8);
  g.computeBoundingBox();
  return g;
}

// A rotated local box fills the space beside a diagonal bridge and
// inside a curved hull. Fit two world boxes to the actual strips once.
// Share the middle column so even triangles crossing the join are covered.
type SectionBounds = [T.Box3, T.Box3?];
function sectionBounds(
  geometry: T.BufferGeometry,
  pose: T.Matrix4,
): SectionBounds {
  const left = new T.Box3(),
    right = new T.Box3();
  const p = new T.Vector3();
  const positions = geometry.attributes.position;
  const middle = Math.floor(steps / 2);
  for (let i = 0; i < positions.count; i++) {
    p.fromBufferAttribute(positions, i).applyMatrix4(pose);
    const column = (i >> 1) % (steps + 1);
    if (column <= middle) left.expandByPoint(p);
    if (column >= middle) right.expandByPoint(p);
  }
  // The GPU reads single-precision instance transforms.
  return [left.expandByScalar(0.0001), right.expandByScalar(0.0001)];
}

// Rebuild only the visible prefix when a sector enters or leaves the
// lens. The island transforms never move relative to the walking deck.
export function shipSections(
  scene: T.Scene,
  geometry: T.BufferGeometry,
  paint: T.ShaderMaterial,
  poses: T.Matrix4[],
  name: string,
  bounds: (
    geometry: T.BufferGeometry,
    pose: T.Matrix4,
  ) => SectionBounds = sectionBounds,
) {
  const hull = new T.InstancedMesh(geometry, paint, poses.length);
  hull.name = name;
  hull.frustumCulled = false;
  // Fill depth with the walking deck (90) before shading the metal
  // underneath, then leave the sky (100) last. Falls blend over clouds.
  hull.renderOrder = paint.transparent ? -4 : 95;
  hull.matrixAutoUpdate = false;
  scene.add(hull);
  const boxes = poses.map((m) => bounds(geometry, m));
  const visible = new Int32Array(poses.length).fill(-1);
  hull.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const update = instanceUpdates(hull.instanceMatrix);
  hull.count = 0;
  hull.visible = false;
  return (lens: T.Frustum) => {
    let count = 0,
      first = poses.length,
      last = -1;
    for (let i = 0; i < boxes.length; i++) {
      const [left, right] = boxes[i];
      if (!lens.intersectsBox(left) && (!right || !lens.intersectsBox(right)))
        continue;
      // Retain the authored order for translucent waterfalls. Slots
      // beyond a shortened draw still contain the previous transforms.
      if (visible[count] !== i) {
        hull.setMatrixAt(count, poses[i]);
        visible[count] = i;
        first = Math.min(first, count);
        last = count;
      }
      count++;
    }
    hull.visible = count > 0;
    hull.count = count;
    update(first, last);
  };
}

export function flightHull(
  scene: T.Scene,
  sky: ReturnType<typeof skyLighting>,
  journey: { value: number },
  stone: T.DataTexture,
) {
  const paint = new T.ShaderMaterial({
    uniforms: { ...sky, journey, strata: { value: stone } },
    vertexShader: /* glsl */ `
 varying vec3 world,N;
 varying vec2 panel;
 void main(){
  panel=vec2(uv.x/6.,uv.y);
  world=(instanceMatrix*vec4(position,1.)).xyz;
  mat3 axes=mat3(instanceMatrix);
  N=axes*(normal/vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2])));
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
 }`,
    fragmentShader:
      sampleSky +
      /* glsl */ `
 uniform float journey;
 uniform sampler2D strata;
 varying vec3 world,N;
 varying vec2 panel;
 const vec3 gold=vec3(1.,.38,.078);

 // Preserve the average brightness of narrow slots in distant sectors.
 float strip(float d,float w,float aa){
   return (1.-smoothstep(w-aa,w+aa,abs(d)))*min(1.,w/aa);
 }

 vec3 gallery(vec2 pane,vec2 aa,vec3 n,vec3 view,vec3 ray){
   vec2 p=vec2(3.*pane.x,1.-pane.y);
   vec2 offset=vec2(dot(view,vec3(n.z,0.,-n.x)),view.y)/max(.3,dot(n,view));
   // Deep ceiling cans and a closer handrail move behind fixed mullions.
   vec2 wall=p-.43*offset;
   float bay=abs(fract(wall.x)-.5);
   float wear=.67+.32*cos(7.54*floor(wall.x));
   float lamp=strip(wall.y-.78,.046,aa.y)*strip(bay,.21,3.*aa.x);
   float rail=strip(p.y-.18*offset.y-.29,.019,aa.y);
   float post=strip(.5-bay,.086,3.*aa.x);
   vec3 room=vec3(.007,.019,.036)+gold*wear*
     (.19*(1.-smoothstep(.05,.72,abs(wall.y-.6)))+1.52*lamp+.055);
   room*=1.-.79*max(post,rail);
   float rim=1.-clamp(dot(n,view),0.,1.);
   vec2 coord=vec2(atan(ray.z,-ray.x+.00001)*.15915494,.5+.95492966*asin(clamp(ray.y,-1.,1.)));
   vec3 glass=skyColor(coord)*vec3(.35,.61,.78)*(.21+.53*rim*rim);
   float bar=strip(fract(p.x+.5)-.5,.026,3.*aa.x);
   float edge=smoothstep(.01,.13,min(p.y,1.-p.y));
   return (room+glass)*edge*(1.-.92*bar);
 }

 void main(){
  vec3 n=normalize(N);
  vec3 eye=cameraPosition-world;
  vec3 view=normalize(eye);
  vec3 ray=reflect(-view,n);
  float kind=floor(panel.y*.5+.1);
  float v=panel.y-2.*kind;
  float u=panel.x;
  vec2 aa=clamp(.6*fwidth(panel),vec2(.001),vec2(.5));
  float dx=fract(u+.5)-.5;
  float edge=min(v,1.-v);
  float groove=strip(dx,.006,aa.x);
  float frame=smoothstep(.01,.09,edge);
  vec3 sunDir=normalize(vec3(-16.,24.,-9.));
  float sun=max(.0,dot(n,sunDir));
  float glint=pow(max(.0,dot(ray,sunDir)),48.);
  vec3 light=skyWeights.x*vec3(1.,.93,.83)+skyWeights.y*vec3(.97,.55,.32)+skyWeights.z*vec3(.12,.22,.45);
  vec3 shell=vec3(.041,.054,.074);
  vec3 glow=vec3(0.);
  if(kind==1. || kind==6.){
    // Satin paint, runoff along the seams and the return of the lip.
    vec2 site=world.xz+world.y*vec2(.49,.73);
    vec4 grain=texture2D(strata,vec2(site.x+site.y*.67,world.y*.26-site.y*.15));
    float dirt=(grain.r-.5)*.17+(grain.a-.54)*.11;
    float joint=1.-smoothstep(.0,.037,abs(dx));
    shell=vec3(.91,.84,.73)*(.97+dirt-.14*joint+.034*cos(3.14159*u));
    if(kind==1.){
      float gasket=strip(v-.83,.009,aa.y);
      float catchPlate=strip(abs(dx)-.052,.025,aa.x)*strip(v-.72,.021,aa.y);
      shell*=1.-.49*gasket-.69*catchPlate;
      // One flight mark per sector, only on the long service panels.
      float x=u-.11*v;
      float slash=strip(fract(x*9.)-.5,.267,aa.x*9.);
      float logo=step(2.11,x)*step(x,2.444)*step(.18,v)*step(v,.73);
      shell=mix(shell,vec3(.94,.142,.026),slash*logo);
    }
  }else if(kind==2.){
    shell=vec3(.62,.26,.076)*(.57+.57*v);
    glow=gold*.3*strip(v-.86,.042,aa.y);
  }else if(kind==3.){
    float lamp=strip(v-.56,.126,aa.y);
    float gap=strip(dx,.041,aa.x);
    glow=gold*(.21*frame+1.67*lamp)*(1.-.92*gap);
  }else if(kind==4.){
    glow=gallery(vec2(u,v),aa,n,view,ray);
    shell*=.28;
  }else if(kind==5.){
    float vent=strip(fract(4.*u)-.5,.24,4.*aa.x);
    float pulse=pow(.5+.5*cos(world.z*.81-journey*6.2831853),4.);
    float fin=strip(fract(5.*v)-.5,.28,5.*aa.y);
    glow=gold*vent*frame*(.1+1.16*pulse)*(.13+.87*fin);
  }else if(kind==7.){
    // Flow lines on the tall vanes. u runs from the foot to the tip.
    float margin=min(v,1.-v);
    float flange=1.-smoothstep(.034,.063,margin);
    float lap=strip(fract(u*9.+.5)-.5,.007,9.*aa.x);
    shell=mix(vec3(.96,.908,.79),vec3(.31,.173,.082),flange);
    shell*=.97-.25*lap-.24*(1.-smoothstep(.04,.22,u))+.03*cos(18.*v);
    float mark=v+.91*u;
    float stripe=strip(fract(6.*mark)-.5,.26,6.*(aa.x+aa.y));
    float logo=step(.5,mark)*step(mark,1.)*step(.19,u)*step(u,.285);
    shell=mix(shell,vec3(1.,.127,.008),logo*stripe);
    glow=gold*strip(margin-.09,.009,aa.y)*(.17+skyWeights.z);
  }else if(kind==8.){
    vec2 coord=vec2(atan(ray.z,-ray.x+.00001)*.15915494,.5+.95492966*asin(clamp(ray.y,-1.,1.)));
    vec3 reflection=skyColor(coord);
    float ribs=max(strip(dx,.025,aa.x),strip(fract(6.*v+.5)-.5,.025,6.*aa.y));
    float garden=smoothstep(.26,.71,texture2D(strata,world.xy*.087+world.z*.14).r);
    shell=mix(vec3(.026,.088,.075)+garden*vec3(.11,.17,.012),vec3(.085,.046,.025),ribs);
    glow=(reflection*vec3(.17,.32,.41)+gold*(.064+.14*garden))*(1.-ribs);
    glint*=.18;
  }else if(kind==9.)shell=vec3(.93,.143,.024);
  float ambient=.44+.21*n.y;
  vec3 c=(shell*(ambient+.66*sun)+.46*glint)*light+glow;
  c*=(1.-.66*groove)*(.71+.29*frame);
  vec3 haze=skyWeights.x*vec3(.64,.76,.84)+skyWeights.y*vec3(.72,.41,.35)+skyWeights.z*vec3(.024,.05,.14);
  gl_FragColor=vec4(mix(haze,c,exp(-.000081*dot(eye,eye))),1.);
  #include <colorspace_fragment>
 }`,
  });
  const rings: T.Matrix4[] = [],
    arms: T.Matrix4[] = [];
  function wrap(x: number, z: number, r: number, h: number, y: number) {
    for (let j = 0; j < 8; j++)
      rings.push(
        new T.Matrix4()
          .makeRotationY((tau * j) / 8)
          .scale(new T.Vector3(r, h, r))
          .setPosition(x, y, z),
      );
  }
  for (const { site, x, z } of bridges) {
    wrap(site.x, site.z, 1, 1, 0);
    const az = Math.atan2(x, z);
    arms.push(new T.Matrix4().makeRotationY(az));
    arms.push(
      new T.Matrix4()
        .makeRotationY(az + Math.PI)
        .setPosition(41 * x, 0, 41 * z),
    );
  }
  // Two stepped collars below the well, outside the shaft camera.
  wrap(0, 0, 0.31, 0.68, -1);
  wrap(0, 0, 0.235, 0.65, -6);
  const decks = shipSections(scene, section(), paint, rings, "Skyship hull");
  const beams = shipSections(scene, section(true), paint, arms, "Bridge spars");
  return Object.assign(
    (lens: T.Frustum) => {
      decks(lens);
      beams(lens);
    },
    { paint },
  );
}
