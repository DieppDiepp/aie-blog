import * as T from "three";
import { bridges } from "./archipelago";
import type { skyLighting } from "./glazing";

// Cross section of the ship, working down from the planted lip. The
// hard chines, sunken observation gallery and cooling slots are geometry,
// so the silhouette and the shadows in the reveals survive a side view.
// radius, height, finish of the following strip
const plating = [
  [30.5, -0.68, 1],
  [35.12, -0.68, 2],
  [35.42, -0.82, 1],
  [35.24, -1.36, 3],
  [35.02, -1.44, 0],
  [34.86, -1.59, 4],
  [34.77, -2.9, 3],
  [35.21, -2.98, 1],
  [35.31, -3.14, 1],
  [34.13, -4.55, 0],
  [33.88, -4.66, 5],
  [33.1, -5.56, 2],
  [32.9, -5.72, 0],
  [29, -8.4, 3],
  [28.68, -8.58, 0],
  [23.8, -12, 0],
] as const;
const tau = 2 * Math.PI;
// Each sector has independent vertices at the creases but shares them
// along the arc. A secondary sweep forms both fairings of each bridge.
function section(bridge = false) {
  const points: number[] = [],
    texture: number[] = [],
    indices: number[] = [];
  const steps = 6;
  for (let j = 0; j < plating.length - 1; j++) {
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const a = (u * tau) / 8;
      const start = points.length / 3;
      for (let k = 0; k < 2; k++) {
        const [r, y] = plating[j + k];
        if (bridge) {
          const curve = Math.sin(Math.PI * u);
          const half = 1.5 + 0.16 * (r - 32) + 2.7 * (1 - curve) ** 2;
          points.push(
            half,
            -1.86 + 0.48 * y - 2.68 * (1 - curve) ** 2,
            34 - 27 * u,
          );
        } else points.push(r * Math.sin(a), y, r * Math.cos(a));
        texture.push(u * (bridge ? 5 : 6), plating[j][2] * 2 + k);
      }
      if (i)
        indices.push(start - 2, start - 1, start, start, start - 1, start + 1);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(texture, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.computeBoundingBox();
  return g;
}

// Rebuild only the visible prefix when a sector enters or leaves the
// lens. The island transforms never move relative to the walking deck.
export function shipSections(
  scene: T.Scene,
  geometry: T.BufferGeometry,
  paint: T.ShaderMaterial,
  poses: T.Matrix4[],
  name: string,
  downwind = 0,
) {
  const hull = new T.InstancedMesh(geometry, paint, poses.length);
  hull.name = name;
  hull.frustumCulled = false;
  // Transparent falls sit between the cloud banks and the pavilion glass.
  hull.renderOrder = paint.transparent ? -4 : 12;
  scene.add(hull);
  const boxes = poses.map((m) => {
    const box = geometry.boundingBox!.clone().applyMatrix4(m);
    box.max.z += downwind;
    return box;
  });
  const visible = new Uint8Array(poses.length);
  hull.count = 0;
  hull.visible = false;
  return (lens: T.Frustum) => {
    let count = 0,
      changed = false;
    for (let i = 0; i < boxes.length; i++) {
      if (!lens.intersectsBox(boxes[i])) continue;
      if (count >= hull.count || visible[count] !== i) {
        hull.setMatrixAt(count, poses[i]);
        visible[count] = i;
        changed = true;
      }
      count++;
    }
    hull.visible = count > 0;
    hull.count = count;
    if (changed) {
      hull.instanceMatrix.clearUpdateRanges();
      hull.instanceMatrix.addUpdateRange(0, count * 16);
      hull.instanceMatrix.needsUpdate = true;
    }
  };
}

export function flightHull(
  scene: T.Scene,
  sky: ReturnType<typeof skyLighting>,
  journey: { value: number },
) {
  const paint = new T.ShaderMaterial({
    uniforms: { skyWeights: sky.skyWeights, journey },
    vertexShader: `
 varying vec3 world,N;
 varying vec2 panel;
 void main(){
  panel=uv;
  world=(instanceMatrix*vec4(position,1.)).xyz;
  mat3 axes=mat3(instanceMatrix);
  N=axes*(normal/vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2])));
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
 }`,
    fragmentShader: `
 uniform vec3 skyWeights;
 uniform float journey;
 varying vec3 world,N;
 varying vec2 panel;
 void main(){
  vec3 n=normalize(N);
  vec3 eye=cameraPosition-world;
  float range=length(eye);
  vec3 view=eye/max(.001,range);
  float kind=floor(panel.y*.5);
  float v=panel.y-2.*kind;
  float u=panel.x;
  float aa=clamp(fwidth(u),.002,.19);
  float seam=smoothstep(.0,aa+.005,abs(fract(u+.5)-.5));
  float frame=smoothstep(.01,.09,min(v,1.-v));
  float sun=max(.0,dot(n,normalize(vec3(-16.,24.,-9.))));
  float glint=pow(max(.0,dot(reflect(-view,n),normalize(vec3(-16.,24.,-9.)))),36.);
  vec3 light=skyWeights.x*vec3(1.,.93,.83)+skyWeights.y*vec3(.97,.55,.32)+skyWeights.z*vec3(.12,.22,.45);
  vec3 gold=vec3(1.,.42,.09);
  vec3 shell=vec3(.039,.06,.092);
  vec3 glow=vec3(0.);
  if(kind==1.){
    shell=mix(vec3(.62,.59,.55),vec3(.95,.88,.75),.5+.5*cos(3.14159*u));
    // Three diagonal orange markings on the broad service plates.
    float tick=abs(fract((u-.11*v)*9.)-.5);
    float slash=1.-smoothstep(.27,.29+aa*2.,tick);
    float logo=step(2.11,u-.11*v)*step(u-.11*v,2.444)*step(.18,v)*step(v,.78);
    shell=mix(shell,vec3(.94,.142,.026),slash*logo*(1.-smoothstep(.025,.09,aa)));
  }else if(kind==2.)shell=vec3(.64,.32,.11);
  else if(kind==3.)glow=gold*1.8;
  else if(kind==4.){
    float windowPane=smoothstep(.016,.04+aa,abs(fract(u*3.+.5)-.5));
    float lamp=smoothstep(.29,.36,v)*(1.-smoothstep(.48,.53,v));
    vec3 glass=mix(vec3(.22,.34,.41),vec3(.013,.025,.054),v);
    shell=mix(vec3(.075,.056,.045),glass,windowPane*frame);
    glow=gold*windowPane*frame*(.13+.84*lamp)*(.7+.3*cos(8.*floor(3.*u)));
  }else if(kind==5.){
    float vent=smoothstep(.16,.25,abs(fract(4.*u)-.5));
    float pulse=pow(.5+.5*cos(world.z*.81-journey*6.2831853),4.);
    glow=gold*vent*frame*(.2+1.22*pulse);
  }
  vec3 c=(shell*(.48+.67*sun)+.4*glint)*light+glow;
  c*=mix(.43,1.,seam)*(.86+.14*frame);
  vec3 haze=skyWeights.x*vec3(.64,.76,.84)+skyWeights.y*vec3(.72,.41,.35)+skyWeights.z*vec3(.024,.05,.14);
  gl_FragColor=vec4(mix(c,haze,1.-exp(-.000081*range*range)),1.);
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
  return (lens: T.Frustum) => {
    decks(lens);
    beams(lens);
  };
}
