import * as T from "three";
import { scatter } from "./plaza-deck";
import type { skyLighting } from "./glazing";
import { blowTime, duration, vent } from "./whale-path";

// The four tiles store density and sunlight integrated through 3D noise.
// Distant banks, the wake and the two jets share one instanced quad.
function cloudSprites() {
  const random = scatter(80651);
  const center: number[] = [],
    extent: number[] = [],
    motion: number[] = [];
  function puff(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    opacity: number,
    start = -1,
    life = 1,
    vx = 0,
    vy = 0,
    vz = 0,
  ) {
    center.push(x, y, z, start);
    extent.push(w, h, Math.floor(random() * 4), opacity);
    motion.push(vx, vy, vz, life);
  }
  // Tall, sunlit towers break up the horizon. Group the larger masses
  // beyond the whale's route with smaller clouds spilling down the sides.
  for (const [a, y, w] of [
    [-0.83, 12, 45],
    [0.71, 10, 54],
    [1.66, 7, 37],
    [2.32, 11, 51],
    [-2.78, 6, 36],
    [-1.58, 9, 49],
  ]) {
    for (const [da, dy, r, size] of [
      [0, 0, 130, 1],
      [-0.119, -5, 125, 0.71],
      [0.151, -6, 124, 0.84],
    ]) {
      puff(
        Math.sin(a + da) * r,
        y + dy,
        -Math.cos(a + da) * r,
        w * size,
        w * size * 0.76,
        0.81,
      );
    }
  }
  // Far to near. Leave windows through the taller banks on the horizon.
  for (let layer = 0; layer < 3; layer++) {
    const count = [29, 26, 21][layer];
    for (let i = 0; i < count; i++) {
      const a = ((i + 0.38 * random()) * Math.PI * 2) / count;
      const r = [111, 89, 56][layer] + random() * 6;
      const peak = 0.5 + 0.5 * Math.cos(a * 7 + layer * 0.47);
      const w = [39, 32, 23][layer] * (0.78 + 0.48 * random());
      const h = w * (0.33 + 0.29 * peak + 0.22 * random());
      const y =
        [3.6, -1, -3][layer] + peak * peak * (layer === 0 ? 6 : 3.2) - h * 0.18;
      puff(r * Math.sin(a), y, -r * Math.cos(a), w, h, 0.81 + random() * 0.18);
    }
  }
  // Low broken banks appear through the island gaps. Reuse the atlas,
  // light, draw call and drift of the distant sea, below the flight path.
  for (let i = 0; i < 14; i++) {
    const a = ((i + 0.21) * Math.PI) / 7;
    const r = i % 2 ? 18 : 24;
    puff(r * Math.sin(a), -13 - (i % 3) * 2, r * Math.cos(a), 19, 11, 0.86);
  }
  const banks = center.length / 4;
  // Rolling mist pulled up as the head breaks through and the flukes
  // slip under. Positions are local to a single pass, not to the body.
  for (const entering of [true, false]) {
    for (let i = 0; i < 28; i++) {
      const f = random();
      const side = i % 2 ? 1 : -1;
      const x = (entering ? -1 : 1) * (22 + 8 * f) + random() * 6 - 3;
      puff(
        x,
        1.5 + 1.6 * random(),
        side * (1 + random() * 3),
        6 + random() * 9,
        5 + random() * 7,
        0.48 + 0.4 * random(),
        (entering ? 0.29 : 9.93) + f * 2.36 + random() * 0.46,
        (entering ? 2.3 : 1.24) + random() * (entering ? 2 : 0.92),
        (entering ? 1 : -1) * (2 + random() * 3),
        4.2 + random() * 4,
        side * (2 + random() * 6),
      );
    }
  }
  for (let j = 0; j < 32; j++) {
    const f = j / 31,
      side = j % 2 ? -1 : 1;
    const start = blowTime + f * 0.85;
    const [x, y, z] = vent(start / duration, side);
    puff(
      x,
      y,
      z,
      1.4 + 3.1 * random(),
      3 + random() * 3,
      0.13 + random() * 0.24,
      start,
      1.1 + random() * 1.12,
      -3.5 + random() * 4.3,
      4.9 + random() * 4.3,
      side * (0.5 + random() * 2.85),
    );
  }
  const g = new T.InstancedBufferGeometry();
  g.setIndex([0, 1, 2, 2, 1, 3]);
  g.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0],
      3,
    ),
  );
  for (const [key, values] of [
    ["origin", center],
    ["sizeTile", extent],
    ["flow", motion],
  ] as const)
    g.setAttribute(
      key,
      new T.InstancedBufferAttribute(new Float32Array(values), 4),
    );
  g.instanceCount = banks;
  return { geometry: g, banks, total: center.length / 4 };
}

const vertexShader = `
 attribute vec4 origin,sizeTile,flow;
 uniform float drift;
 uniform vec3 breach;
 varying vec2 tex;
 varying float opacity,jet;
 void main(){
 vec3 p=origin.xyz;
 vec2 size=sizeTile.xy;
 float tile=sizeTile.z;
 opacity=sizeTile.w;
 jet=0.;
 if(origin.w<0.){
    float seed=p.x*.17+p.z*.09;
    p.x+=sin(drift+seed)*2.35;
    p.z+=cos(.8*drift+seed)*1.61;
    p.y+=.26*sin(1.63*drift+seed);
 }else{
    float age=(breach.x-origin.w)/flow.w;
    if(age<=0.||age>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
    float rise=age*(2.-age);
    p+=vec3(flow.x*age,flow.y*rise,flow.z*age);
    bool spray=origin.y>10.;
    p.y-=(spray?2.5:4.8)*age*age;
    if(spray){
      p.x+=age*(1.-age)*4.;
      jet=1.;
    }
    size*=mix(spray ? .14 : .4,1.45,age);
    opacity*=smoothstep(0.,.045,age)*(1.-smoothstep(.26,1.,age));
    p.xz=mat2(breach.z,breach.y,-breach.y,breach.z)*p.xz + 73.*vec2(breach.y,-breach.z);
 }
 vec2 tileOrigin=vec2(mod(tile,2.),floor(tile*.5));
 tex=.5*(tileOrigin+.5+position.xy*.985);
 vec4 eye=viewMatrix*vec4(p,1.);
 eye.xy+=position.xy*size;
 gl_Position=projectionMatrix*eye;
 }`;

const fragmentShader = `
 uniform sampler2D bank;
 uniform vec3 skyWeights;
 varying vec2 tex;
 varying float opacity,jet;
 void main(){
 vec4 data=texture2D(bank,tex);
 float l=mix(smoothstep(.19,1.,data.r),1.,.72*jet);
 vec3 day=mix(vec3(.241,.362,.588),vec3(1.04,1.,.92),l);
 vec3 dusk=mix(vec3(.202,.105,.247),vec3(1.,.635,.32),l*l);
 vec3 night=mix(vec3(.011,.022,.073),vec3(.149,.27,.52),l*l);
 vec3 rgb=day*skyWeights.x+dusk*skyWeights.y+night*skyWeights.z;
 gl_FragColor=vec4(rgb,data.a*opacity);
 #include <colorspace_fragment>
 }`;

export function cloudSea(
  scene: T.Scene,
  sky: ReturnType<typeof skyLighting>,
  wake: () => void,
  loader: Pick<T.TextureLoader, "load"> = new T.TextureLoader(),
) {
  const { geometry, banks, total } = cloudSprites();
  const bank = { value: null as T.Texture | null },
    drift = { value: 0 },
    breach = { value: new T.Vector3() };
  const material = new T.ShaderMaterial({
    uniforms: { bank, drift, breach, skyWeights: sky.skyWeights },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
  });
  const sea = new T.Mesh(geometry, material);
  sea.frustumCulled = false;
  sea.visible = false;
  sea.renderOrder = -5;
  scene.add(sea);
  let disposed = false;
  material.addEventListener("dispose", () => {
    disposed = true;
    bank.value?.dispose();
  });
  // The sky dome always includes a distant cloud layer, including offline.
  loader.load("/station/nimbus.webp", (texture) => {
    if (disposed) {
      texture.dispose();
      return;
    }
    bank.value = texture;
    sea.visible = true;
    wake();
  });
  return (dt: number, seconds: number, angle: number) => {
    drift.value += dt * 0.043;
    const sprays = seconds > 0 && seconds < duration;
    geometry.instanceCount = sprays ? total : banks;
    if (sprays) breach.value.set(seconds, Math.sin(angle), Math.cos(angle));
  };
}
