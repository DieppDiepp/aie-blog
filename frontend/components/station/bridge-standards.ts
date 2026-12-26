import * as T from "three";
import { bridges } from "./archipelago";
import type { Crosswind } from "./crosswind";
import { gripOffset, postInset, spans } from "./rail-contact";

// The two standards on a crossing occupy opposite sides. Mount the foot
// against an existing lamp, outside the handrail and its resting poses.
const badges = { plaza: 0, desk: 1, lab: 2, sky: 3 } as const;

function sockets() {
  const mounts = [];
  for (const { x, z, start, length, half, site } of bridges) {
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
      mounts.push({ a, b, dx, dz, centre, box, badge: badges[site.id] });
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
        // Close both ends of the horizontal bar and the top of the
        // pole. The open base is hidden inside the lantern bracket.
        if (j > 1 && (i === rings.length - 1 || (horizontal && i === 0)))
          faces.push(first, first + j - 1, first + j);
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
  attribute float badgeIndex, visibility;
  varying vec2 printUV, weave;
  varying float crest;
  varying vec4 silk;
  #include <fog_pars_vertex>
  void main(){
    vec2 outboard=socket.zw;
    vec2 fore=vec2(outboard.y,-outboard.x);
    vec3 p=position;
    printUV=uv;
    weave=vec2(0.);
    crest=badgeIndex;
    vec3 light;
    vec3 sky=skyWeights.x*vec3(1.,1.,1.04)+
             skyWeights.y*vec3(1.14,.65,.47)+skyWeights.z*vec3(.19,.26,.48);
    if(uv.x<0.){
      float gilt=smoothstep(.42,.52,uv.y);
      vec3 metal=mix(vec3(.021,.042,.076),vec3(.88,.43,.123),gilt);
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
      float shade=.76+.51*abs(incidence)+.18*slope+.092*sin(fold);
      weave=vec2(fold,.51*ripple+6.1*u);
      // Print the insignia on both sides. Decide from the entire spar,
      // so an individual fold cannot turn a single stroke backwards.
      if(dot(cameraPosition.xz-socket.xy,fore)>0.) printUV.x=1.-uv.x;
      light=sky*shade+skyWeights.z*vec3(.9,.31,.045)*(v*v+.6*(1.-v))*(1.-.72*u);
    }
    p.xz=socket.xy+outboard*p.x+fore*p.z;
    vec4 mvPosition=viewMatrix*vec4(p,1.);
    silk=vec4(light,visibility);
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }
`;

const fragmentShader = /* glsl */ `
  varying vec2 printUV, weave;
  varying float crest;
  varying vec4 silk;
  #include <fog_pars_fragment>
  // Signed distances in cloth metres. In the middle of a span the
  // small embroidered badge should already point to the right island.
  float insignia(vec2 p){
    float x=abs(p.x), y=p.y;
    if(crest<.5){
      // Open folio, with a valley at the spine and two turned corners.
      float spread=abs(y+.014-.59*abs(x-.106))-.116;
      return max(max(x-.177,.012-x),spread);
    }
    if(crest<1.5){
      // Nib and slit in the author's seal.
      vec2 n=vec2(p.x*.8+y*.6,-p.x*.6+y*.8);
      float taper=max(abs(n.x)-.123,abs(n.x)+.61*n.y-.134);
      float vent=min(length(n)-.042,max(abs(n.x)-.012,-n.y));
      return max(max(taper,-n.y-.119),-vent);
    }
    if(crest<2.5){
      // The brass assay flask. Leave a hairline above the liquid.
      float base=max(abs(y-.082)-.087,x-.067-.7*y);
      float neck=max(x-.063,abs(y+.087)-.107);
      float wall=min(base,neck);
      return max(wall,min(-wall-.029,.059-y));
    }
    // A compass rose aligned with the telescope.
    return x*abs(y)*6.5+.21*x+.147*abs(y)-.036;
  }
  void main(){
    vec3 color=silk.rgb;
    vec2 aa=max(vec2(.0001),.56*fwidth(printUV));
    if(printUV.x>=0.){
      // Filter the three bias-cut station marks at a distance.
      float x=printUV.x-.5, y=printUV.y;
      float w=aa.x+aa.y;
      float slash=x+(y-.165);
      float edge=abs(slash)-.253;
      float lines=abs(slash-.18*clamp(floor(slash/.18+.5),-1.,1.))-.05;
      float mark=(1.-smoothstep(-w,w,max(lines,edge)))*
                 (1.-smoothstep(.072-aa.y,.072+aa.y,abs(y-.165)));
      // Ivory facing over a graduated cinnabar ground. The midnight
      // tape on the fork and the centre badge share one running seam.
      float side=abs(x);
      vec3 paper=vec3(1.,.898,.687);
      vec3 brass=vec3(1.,.55,.112);
      vec3 navy=vec3(.008,.033,.063);
      vec3 red=mix(vec3(1.,.134,.009),vec3(.37,.016,.009),y*y);
      vec2 badge=vec2(x,2.22*(y-.596));
      float motif=side+.71*abs(badge.y);
      float border=min(.5-side,2.06*(1.-y));
      float seam=y-.279+.107*side;
      float tail=y-.871+.094*side;
      float field=min(min(motif-.301,-1.8*tail),border-.059);
      vec3 ink=mix(navy,red,smoothstep(-w,w,field));
      ink=mix(mix(paper,red,mark),ink,smoothstep(-aa.y,aa.y,seam));
      float stitch=min(abs(border-.049),abs(motif-.304));
      stitch=min(stitch,1.8*min(abs(seam-.013),abs(tail+.006)));
      float trim=abs(motif-.346);
      float pin=min(side+.38*abs(abs(badge.y)-.548),.34*abs(side-.384)+abs(badge.y));
      float line=min(stitch-.012,min(trim-.004,pin-.022));
      float gold=(1.-smoothstep(-w,w,line))*(1.-smoothstep(.026,.092,w));
      float roll=cos(weave.x);
      float sheen=sin(weave.y);
      // Laid gold thread catches a narrow highlight along the moving
      // fold. Fade the individual stitches before the spacing aliases.
      float strand=abs(fract(17.*x+32.*y)-.5);
      float resolve=1.-smoothstep(.08,.23,17.*aa.x+32.*aa.y);
      float glint=max(0.,.62*roll+.38*sheen);
      brass*=.87+.52*glint*glint+.49*resolve*(strand-.25);
      ink=mix(ink,brass,gold);
      float signet=insignia(badge);
      ink=mix(ink,paper,1.-smoothstep(-w,w,signet));
      float pleat=.892+.184*roll+.154*sheen;
      float selvedge=smoothstep(.024,.068,min(y,.5-side));
      color*=ink*pleat*mix(.71,1.,selvedge);
      color+=vec3(.091,.057,.028)*silk.rgb*max(0.,sheen+.38*roll-.66);
    }
    gl_FragColor=vec4(color,silk.a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

// Treat the mast, arm and moving cloth as one obstruction. The centre
// stays fixed in the bracket as the wind changes. First clear the lens
// itself, then the segment to the traveller, including the outer zoom.
// A distant scenic target must not erase flags down the whole bridge.
function coverage(
  centre: T.Vector3,
  eye: T.Vector3,
  arm: T.Vector3,
  length2: number,
) {
  const x = centre.x - eye.x,
    y = centre.y - eye.y,
    z = centre.z - eye.z;
  const range2 = x * x + y * y + z * z;
  // Keep a banner beside the forward view solid until it fills about
  // half the frame. A turn into the shoulder line clears it earlier.
  const lens = T.MathUtils.smoothstep(range2, 3.95 ** 2, 5.95 ** 2);
  if (!lens || length2 < 0.01 || length2 >= 144 || range2 > 15 ** 2) return lens;
  const t = T.MathUtils.clamp((x * arm.x + y * arm.y + z * arm.z) / length2, 0, 1);
  const dx = x - t * arm.x, dz = z - t * arm.z;
  // The finial and foot extend beyond the embroidered area.
  const dy = Math.max(0, Math.abs(y - t * arm.y) - 1.94);
  const gap2 = dx * dx + dy * dy + dz * dz;
  const clear = T.MathUtils.smoothstep(gap2, 1.56 ** 2, 2.36 ** 2);
  const distant = T.MathUtils.smoothstep(length2, 10.4 ** 2, 144);
  return Math.min(lens, Math.max(clear, distant));
}

export function bridgeStandards(
  scene: T.Scene,
  air: Crosswind,
  skyWeights: { value: T.Vector3 },
) {
  const poles = sockets();
  const geo = standard();
  const socket = new T.InstancedBufferAttribute(new Float32Array(4 * poles.length), 4);
  const badge = new T.InstancedBufferAttribute(new Uint8Array(poles.length), 1);
  geo.setAttribute("socket", socket.setUsage(T.DynamicDrawUsage));
  geo.setAttribute("badgeIndex", badge.setUsage(T.DynamicDrawUsage));
  const opacity = new T.InstancedBufferAttribute(new Uint8Array(poles.length), 1, true);
  geo.setAttribute("visibility", opacity.setUsage(T.DynamicDrawUsage));
  geo.instanceCount = 0;
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    // A stable blend state avoids first-use pipeline work when a pole
    // enters the camera arm. Fully visible instances output alpha one.
    transparent: true,
    blending: T.NormalBlending,
    depthWrite: true,
    forceSinglePass: true,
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
  const mesh = new T.Mesh(geo, material);
  mesh.name = "Bridge standards";
  mesh.renderOrder = -1;
  mesh.frustumCulled = mesh.matrixAutoUpdate = mesh.visible = false;
  scene.add(mesh);
  const eye = new T.Vector3(), arm = new T.Vector3();
  const fades = new Uint8Array(poles.length);
  let last = 0;
  function clip(frustum: T.Frustum, camera: T.Camera, target?: T.Vector3) {
    eye.setFromMatrixPosition(camera.matrixWorld);
    const length2 = target ? arm.subVectors(target, eye).lengthSq() : 0;
    let solid = 0, fading = 0;
    for (let i = 0; i < poles.length; i++) {
      const pole = poles[i];
      if (!frustum.intersectsBox(pole.box)) continue;
      const value = Math.round(255 * coverage(pole.centre, eye, arm, length2));
      if (value === 255) solid |= 1 << i;
      else if (value) {
        fading |= 1 << i;
        fades[i] = value;
      }
    }
    // Draw opaque flags before the closer, fading ones in the same
    // instanced call. Zero coverage never writes depth or runs the shader.
    const layout = solid | (fading << poles.length);
    const changed = last !== layout;
    if (!changed && !fading) return;
    last = layout;
    // Solid fabric writes depth before the station glass (order 0).
    // When it nears the lens, let the glass show through the cloth.
    // Change sorting only. Keep the material and GPU pipeline intact.
    mesh.renderOrder = fading ? 10 : -1;
    let n = 0, dirty = false;
    for (let pass = 0; pass < 2; pass++) {
      const mask = pass ? fading : solid;
      for (let i = 0; i < poles.length; i++) {
        if (!(mask & (1 << i))) continue;
        if (changed) {
          const { a, b, dx, dz } = poles[i];
          badge.setX(n, poles[i].badge);
          socket.setXYZW(n, a, b, dx, dz);
        }
        const value = pass ? fades[i] : 255;
        if (opacity.array[n] !== value) {
          opacity.array[n] = value;
          dirty = true;
        }
        n++;
      }
    }
    mesh.visible = n !== 0;
    geo.instanceCount = n;
    if (n && changed) socket.needsUpdate = badge.needsUpdate = true;
    if (dirty) opacity.needsUpdate = true;
  }
  return { clip, mesh };
}
