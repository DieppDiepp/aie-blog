import * as T from "three";
import { bridges } from "./archipelago";
import type { Crosswind } from "./crosswind";
import { gardenSight } from "./island-gardens";
import { gripOffset, postInset, spans } from "./rail-contact";

// The two standards on a crossing occupy opposite sides. Mount the foot
// against an existing lamp, outside the handrail and its resting poses.
function sockets() {
  const mounts = [];
  for (const { x, z, start, length, half } of bridges) {
    const pitch = (length - 2 * postInset) / spans(length);
    for (const bank of [1, -1]) {
      const t = bank > 0 ? postInset + pitch : length - postInset - pitch;
      const side = bank * Math.sign(x);
      const dx = side * z, dz = -side * x;
      const a = x * (start + t) + dx * (half + gripOffset);
      const b = z * (start + t) + dz * (half + gripOffset);
      // Centre the box on the middle of the spar. Include the sail's
      // maximum excursion in both directions along the causeway.
      const centre = new T.Vector3(a + 0.75 * dx, 1.94, b + 0.75 * dz);
      const reach = new T.Vector3(
        0.88 * Math.abs(dx) + 0.61 * Math.abs(dz),
        2,
        0.88 * Math.abs(dz) + 0.61 * Math.abs(dx),
      );
      const box = new T.Box3().setFromCenterAndSize(centre, reach.multiplyScalar(2));
      mounts.push({ a, b, dx, dz, box });
    }
  }
  return mounts;
}

// One small pattern for the entire fleet. +X points out to sea. The
// hollow shoe follows the lamp base and bends clear of the frosted lens.
function standard() {
  const xyz: number[] = [], uv: number[] = [], faces: number[] = [];
  const bronze = 0.73, blue = 0.06;
  type Ring = [x: number, y: number, radius: number, brass: number];
  function turn(horizontal: boolean, rings: Ring[]) {
    const n = horizontal ? 4 : 6;
    for (let i = 0; i < rings.length; i++) {
      const [x, y, r, finish] = rings[i];
      const first = xyz.length / 3;
      for (let j = 0; j < n; j++) {
        const angle = (j + 0.5) * (Math.PI * 2 / n);
        const l = r * Math.cos(angle);
        xyz.push(horizontal ? x : x + l, horizontal ? y + l : y, r * Math.sin(angle));
        // Negative U holds the radial shading, V the metal or lens.
        uv.push(-0.82 - 0.45 * Math.sin(angle) + 0.12 * Math.cos(angle), finish);
        if (i === 0) continue;
        const k = first + j, next = first + (j + 1) % n;
        faces.push(k - n, next - n, k, k, next - n, next);
      }
    }
  }
  turn(false, [
    [0.059, 0.02, 0.13, blue],
    [0.083, 0.19, 0.124, blue],
    [0.156, 0.37, 0.105, bronze],
    [0.25, 0.82, 0.067, blue],
    [0.25, 1.14, 0.062, bronze],
    [0.25, 1.22, 0.047, blue],
    [0.25, 3.52, 0.034, blue],
    [0.25, 3.59, 0.085, bronze],
    [0.25, 3.68, 0.066, 1.6],
    [0.25, 3.86, 0.008, bronze],
  ]);
  turn(true, [
    [0.19, 3.55, 0.046, bronze],
    [0.35, 3.55, 0.052, bronze],
    [1.46, 3.55, 0.045, blue],
    [1.53, 3.55, 0.008, bronze],
  ]);

  // The top seam intersects the crossbar. Split the last bands into two
  // pointed tails and use a denser row at the ivory-to-red transition.
  const rows = [0, 0.12, 0.26, 0.36, 0.51, 0.66, 0.81, 0.93, 1];
  for (const v of rows) {
    for (let col = 0; col <= 6; col++) {
      const u = col / 6;
      const cut = 1.4 * Math.max(v - 0.81, 0) * (1 - Math.abs(2 * u - 1));
      const i = xyz.length / 3;
      xyz.push(0.4 + 1.01 * u, 3.54 - 2.22 * v + cut, 0);
      uv.push(u, v);
      if (col && v) faces.push(i - 8, i - 7, i, i - 8, i, i - 1);
    }
  }
  const geo = new T.InstancedBufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(faces);
  return geo;
}

const vertexShader = /* glsl */ `
  uniform float voyage;
  uniform vec2 gust;
  uniform vec3 skyWeights;
  attribute vec4 socket;
  varying vec2 printUV;
  varying vec3 light, vViewPosition;
  #include <fog_pars_vertex>
  void main(){
    vec2 outboard=socket.zw;
    vec2 fore=vec2(outboard.y,-outboard.x);
    vec3 p=position;
    vec3 sky=skyWeights.x*vec3(1.,1.,1.04)+
             skyWeights.y*vec3(1.14,.65,.47)+skyWeights.z*vec3(.19,.26,.48);
    if(uv.x<0.){
      vec3 metal=mix(vec3(.021,.042,.076),vec3(.95,.5,.16),min(1.,uv.y));
      light=sky*metal*(-uv.x)+vec3(1.6,.83,.23)*max(0.,uv.y-1.);
    }else{
      // Wind presses normal to the sheet. A wave travels down from the
      // stay while a smaller curl crosses towards the leeward corner.
      float v=uv.y, u=uv.x;
      float breeze=dot(gust,fore);
      float t=voyage*2.8+dot(socket.xy,vec2(.51,.87));
      float swell=t-5.1*v+1.3*u;
      float ripple=t*1.54-5.7*v+7.9*u;
      float fold=10.3*u+.45*sin(swell)-.74*v;
      float billow=.38*breeze+.102*sin(swell)+.044*sin(ripple);
      p.z=v*billow+.048*min(1.,4.*v)*sin(fold);
      p.x+=v*(.047*dot(gust,outboard)+.018*sin(ripple));
      p.y+=v*(.18*billow*billow+.027*(1.+cos(ripple)));
      // Shade at each fold, including the light transmitted through
      // the reverse. Only the loose edge can catch the lower lantern.
      float slope=.48*min(1.,4.*v)*cos(fold)+v*(.13*cos(swell)+.35*cos(ripple));
      vec2 sun=vec2(-.53,-.30);
      float incidence=dot(fore-slope*outboard,sun)*inversesqrt(1.+slope*slope);
      float silk=.83+.47*abs(incidence)+.21*slope+.1*sin(fold);
      light=sky*silk+skyWeights.z*vec3(.9,.31,.045)*(v*v+.6*(1.-v))*(1.-.72*u);
    }
    p.xz=socket.xy+outboard*p.x+fore*p.z;
    printUV=uv;
    vec4 mvPosition=viewMatrix*vec4(p,1.);
    vViewPosition=-mvPosition.xyz;
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }
`;

const fragmentShader = /* glsl */ `
  varying vec2 printUV;
  varying vec3 light, vViewPosition;
  #include <fog_pars_fragment>
  void main(){
    #include <clipping_planes_fragment>
    vec3 color=light;
    vec2 aa=max(vec2(.0001),.56*fwidth(printUV));
    if(printUV.x>=0.){
      // Cream yoke, three bias-cut marks and a compass on the red field.
      // Filter the fine gold lines as the bridge recedes.
      float x=printUV.x-.5, y=printUV.y;
      float w=aa.x+aa.y;
      float slash=x+(y-.165);
      float edge=abs(slash)-.253;
      float lines=abs(slash-.18*clamp(floor(slash/.18+.5),-1.,1.))-.05;
      float mark=(1.-smoothstep(-w,w,max(lines,edge)))*
                 (1.-smoothstep(.072-aa.y,.072+aa.y,abs(y-.165)));
      vec3 paper=vec3(1.,.883,.641);
      vec3 red=mix(vec3(1.,.171,.013),vec3(.54,.016,.006),y*y);
      float seam=y-.282+.114*abs(x);
      float field=smoothstep(-aa.y,aa.y,seam);
      vec3 ink=mix(mix(paper,red,mark),red,field);
      float motif=abs(x)+1.48*abs(y-.616);
      float border=min(.471-abs(x),1.96*(.961-y));
      float thread=min(min(abs(border),abs(motif-.197)),1.65*abs(seam-.028));
      float gold=(1.-smoothstep(.006-w,.012+w,thread))*
                 (1.-smoothstep(.029,.095,w));
      float star=abs(x)*abs(y-.616)*8.+.21*motif;
      ink=mix(ink,vec3(1.,.6,.146),gold);
      ink=mix(ink,paper,1.-smoothstep(.025-.44*w,.025+.44*w,star));
      color*=ink;
    }
    gl_FragColor=vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export function bridgeStandards(
  scene: T.Scene,
  air: Crosswind,
  skyWeights: { value: T.Vector3 },
) {
  const poles = sockets();
  const geo = standard();
  const socket = new T.InstancedBufferAttribute(new Float32Array(4 * poles.length), 4);
  geo.setAttribute("socket", socket.setUsage(T.DynamicDrawUsage));
  geo.instanceCount = 0;
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    fog: true,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      skyWeights,
      voyage: air.clock,
      gust: air.force,
    },
    vertexShader,
    fragmentShader,
  });
  const sight = gardenSight(material);
  const mesh = new T.Mesh(geo, material);
  mesh.name = "Bridge standards";
  mesh.renderOrder = 10;
  mesh.frustumCulled = mesh.matrixAutoUpdate = mesh.visible = false;
  scene.add(mesh);
  let last = 0;
  function clip(frustum: T.Frustum) {
    let mask = 0;
    for (let i = 0; i < poles.length; i++)
      if (frustum.intersectsBox(poles[i].box)) mask |= 1 << i;
    if (mask === last) return;
    last = mask;
    mesh.visible = mask !== 0;
    let n = 0;
    for (let i = 0; i < poles.length; i++) {
      if (!(mask & (1 << i))) continue;
      const { a, b, dx, dz } = poles[i];
      socket.setXYZW(n++, a, b, dx, dz);
    }
    geo.instanceCount = n;
    if (n) socket.needsUpdate = true;
  }
  return { clip, sight };
}
