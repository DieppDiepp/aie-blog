import * as T from "three";
import { scatter } from "./plaza-deck";
import type { skyLighting } from "./glazing";
import { blowTime, duration, vent } from "./whale-path";

// The whale passes through the two wide north/south bays. Its spray
// follows the same centreline, even after the sea widens.
export const whaleLane = 80.5;

// Counterclockwise outlines of the four nimbus tiles, in hundredths of a
// billboard. Their margins cover the texel footprint through mip level 3.
// One shared fan keeps the far-to-near order of the transparent instances.
// prettier-ignore
const hull01 = [
  50, -7, 50, -5,
  34, 24, 31, 32,
  6, 40, 9, 44,
  -13, 40, -8, 44,
  -32, 29, -27, 33,
  -50, -4, -49, -5,
  -50, -21, -49, -30,
  -42, -37, -46, -35,
  -27, -46, -26, -47,
  30, -46, 28, -47,
  46, -36, 44, -37,
  50, -27, 50, -23
];
// prettier-ignore
const hull23 = [
  50, -2, 50, 11,
  26, 42, 32, 45,
  14, 50, 23, 50,
  -4, 50, -3, 50,
  -35, 32, -24, 38,
  -50, 2, -49, -5,
  -50, -23, -49, -29,
  -45, -35, -44, -37,
  -25, -47, -21, -50,
  28, -47, 18, -50,
  45, -37, 45, -35,
  50, -25, 50, -23
];

// The four tiles store density and sunlight integrated through 3D noise.
// Distant banks, the wake and the two jets share one instanced mesh.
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
      [0, 0, 167, 1],
      [-0.119, -5, 164, 0.71],
      [0.151, -6, 163, 0.84],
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
      const r = [153, 137, 121][layer] + random() * 6;
      const peak = 0.5 + 0.5 * Math.cos(a * 7 + layer * 0.47);
      const w = [45, 38, 29][layer] * (0.78 + 0.48 * random());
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
    const r = i % 2 ? 27 : 36;
    puff(r * Math.sin(a), -13 - (i % 3) * 2, r * Math.cos(a), 24, 13, 0.86);
  }
  // Under the whale's two channels, below the clear walking sightline.
  for (const side of [-1, 1]) {
    for (const x of [-25, 25]) puff(x, -14, 63 * side, 42, 21, 0.9);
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
  // Small spray and distant banks use coarser mips. Fall back to the
  // original square for these, without a second pass or a buffer rewrite.
  const fan: number[] = [];
  for (let i = 1; i < 11; i++) fan.push(0, i, i + 1);
  g.setIndex(fan);
  // prettier-ignore
  g.setAttribute("position",new T.Float32BufferAttribute([
    .5,0,0, .5,.5,0, .2,.5,0, -.2,.5,0, -.5,.5,0, -.5,0,0,
    -.5,-.2,0, -.5,-.5,0, -.2,-.5,0, .2,-.5,0, .5,-.5,0, .5,-.2,0
  ],3));
  g.setAttribute("hull01", new T.Int8BufferAttribute(hull01, 4));
  g.setAttribute("hull23", new T.Int8BufferAttribute(hull23, 4));
  for (const [key, values] of [
    ["origin", center],
    ["sizeTile", extent],
    ["flow", motion],
  ] as const)
    g.setAttribute(
      key,
      new T.InstancedBufferAttribute(new Float32Array(values), 4),
    );
  // Keep the transparent banks in their original order. Each quarter
  // second needs only the prefix reaching its last potentially live puff.
  // Include the endpoints rounded by the Float32 attributes and clock.
  const active = new Uint16Array(Math.ceil(duration * 4)).fill(banks);
  for (let i = banks; i < center.length / 4; i++) {
    const start = center[i * 4 + 3],
      end = start + motion[i * 4 + 3];
    active.fill(
      i + 1,
      Math.max(0, Math.floor((start - 0.00001) * 4)),
      Math.ceil((end + 0.00001) * 4),
    );
  }
  g.instanceCount = banks;
  return { geometry: g, banks, active };
}

const vertexShader = `
 attribute vec4 origin,sizeTile,flow;
 attribute vec4 hull01,hull23;
 uniform vec4 bankViewport;
 uniform float drift,journey;
 uniform vec4 breach;
 uniform vec3 bankSun;
 varying vec2 tex;
 varying float opacity,jet,sunBias;
 void main(){
 vec3 p=origin.xyz;
 vec2 size=sizeTile.xy;
 float tile=sizeTile.z;
 opacity=sizeTile.w;
 jet=0.;
 if(origin.w<0.){
    float seed=p.x*.17+p.z*.09;
    // The deck heads towards -Z. Near banks stream past below the
    // bridges. More distant banks slide along the outer sky shell,
    // beyond the passenger railway. Fade at both ends before wrapping.
    if(origin.y<=-13. && size.x==24.){
      float lane=fract(.5+p.z/144.+journey/24.);
      p.z=(lane-.5)*144.;
      opacity*=smoothstep(.0,.14,min(lane,1.-lane));
    }else if(abs(p.x)>122. && abs(p.z)<79.){
      float r=length(p.xz);
      float lane=fract(.5+p.z/192.+journey/48.);
      p.z=(lane-.5)*192.;
      p.x=sign(p.x)*sqrt(max(0.,r*r-p.z*p.z));
      opacity*=smoothstep(.0,.08,min(lane,1.-lane));
    }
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
    p.x+=breach.w;
    p.xz=mat2(breach.z,breach.y,-breach.y,breach.z)*p.xz + ${whaleLane}*vec2(breach.y,-breach.z);
 }
 vec2 tileOrigin=vec2(mod(tile,2.),floor(tile*.5));
 vec4 eye=viewMatrix*vec4(p,1.);
 // Twice the projected pixel extent, before the perspective divide.
 vec2 extent=size*bankViewport.zw*vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
 vec2 corner=position.xy;
 // The source is 512 by 384. Keep the full fourth mip footprint
 // for smaller banks by expanding each outline toward its square.
 float scale=min(extent.x,extent.y*1.333333);
 if(scale>=-72.*eye.z){
    vec4 pair=tile<2.?hull01:hull23;
    vec2 rim=.01*(tileOrigin.x<.5?pair.xy:pair.zw);
    corner=scale>=-144.*eye.z?rim:mix(rim,corner,.75);
 }
 // Follow the painted sun as the banks drift. Their camera-facing X axis
 // is the first row of viewMatrix. Grade the lit flank and crown in tile
 // space so switching between the fan and the square keeps the same light.
 sunBias=0.;
 if(origin.w<0.){
    vec3 ray=p-cameraPosition;
    float toward=dot(ray.xz,bankSun.xy)*inversesqrt(max(dot(ray,ray),1.));
    float flank=dot(vec2(viewMatrix[0].x,viewMatrix[2].x),bankSun.xy);
    sunBias=toward+corner.y*bankSun.z+.85*corner.x*flank;
 }
 tex=.5*(tileOrigin+.5+corner*.985);
 eye.xy+=corner*size;
 gl_Position=projectionMatrix*eye;
 }`;

const fragmentShader = `
 uniform sampler2D bank;
 uniform vec3 shade,lit,glow,wash;
 varying vec2 tex;
 varying float opacity,jet,sunBias;
 void main(){
 vec4 data=texture2D(bank,tex);
 float l=mix(smoothstep(.19,1.,data.r+sunBias),1.,.72*jet);
 vec3 rgb=shade+l*(lit+l*(glow+l*wash));
 gl_FragColor=vec4(rgb,data.a*opacity);
 }`;

// SkyShell maps longitude u to (-cos(2πu), sin(2πu)) in world XZ.
// Use the sunset and daylight halo centres in the 3072px sky-paint strips.
// The third component controls the top-to-bottom light across each bank.
function halo(x: number, strength: number, crown: number) {
  const angle = (2 * Math.PI * x) / 3072;
  return new T.Vector3(
    -strength * Math.cos(angle),
    strength * Math.sin(angle),
    crown,
  );
}
const dayHalo = halo(2620, 0.048, 0.066);
const duskHalo = halo(2490, 0.073, 0.086);

// A bank covers many more pixels than vertices. Fit the entire sunlight
// response once per change of sky colour or output target. In linear
// light the curve is already quadratic. In sRGB, interpolate the four
// values at 0, 1/3, 2/3 and 1 instead of evaluating pow at every pixel.
function cloudLight(weights: T.Vector3) {
  const previous = new T.Vector3(-1, -1, -1);
  let encoded = false;
  const bankSun = new T.Vector3(),
    shade = new T.Vector3(),
    lit = new T.Vector3(),
    glow = new T.Vector3(),
    wash = new T.Vector3();
  const uniforms = {
    bankSun: { value: bankSun },
    shade: { value: shade },
    lit: { value: lit },
    glow: { value: glow },
    wash: { value: wash },
  };
  function channel(i: number, low: number, rise: number, curve: number) {
    if (!encoded) {
      shade.setComponent(i, low);
      lit.setComponent(i, rise);
      glow.setComponent(i, curve);
      wash.setComponent(i, 0);
      return;
    }
    // All three channels stay above the linear toe of sRGB, even at night.
    const sample = (x: number) =>
      1.055 * (low + x * (rise + x * curve)) ** (1 / 2.4) - 0.055;
    const a = sample(0),
      b = sample(1 / 3),
      c = sample(2 / 3),
      d = sample(1);
    const second = c - 2 * b + a,
      third = d - 3 * c + 3 * b - a;
    shade.setComponent(i, a);
    lit.setComponent(i, 3 * (b - a) - 1.5 * second + third);
    glow.setComponent(i, 4.5 * (second - third));
    wash.setComponent(i, 4.5 * third);
  }
  function update(srgb: boolean) {
    if (srgb === encoded && previous.equals(weights)) return;
    encoded = srgb;
    previous.copy(weights);
    const { x: day, y: dusk, z: night } = weights;
    bankSun.copy(dayHalo).multiplyScalar(day).addScaledVector(duskHalo, dusk);
    channel(
      0,
      0.241 * day + 0.202 * dusk + 0.011 * night,
      0.799 * day,
      0.798 * dusk + 0.138 * night,
    );
    channel(
      1,
      0.362 * day + 0.105 * dusk + 0.022 * night,
      0.638 * day,
      0.53 * dusk + 0.248 * night,
    );
    channel(
      2,
      0.588 * day + 0.247 * dusk + 0.073 * night,
      0.332 * day,
      0.073 * dusk + 0.447 * night,
    );
  }
  return { uniforms, update };
}

export function cloudSea(
  scene: T.Scene,
  sky: ReturnType<typeof skyLighting> & { journey: { value: number } },
  wake: () => void,
  loader: Pick<T.TextureLoader, "load"> = new T.TextureLoader(),
) {
  const { geometry, banks, active } = cloudSprites();
  const bank = { value: null as T.Texture | null },
    drift = { value: 0 },
    journey = sky.journey,
    breach = { value: new T.Vector4() };
  const light = cloudLight(sky.skyWeights.value);
  const bankViewport = { value: new T.Vector4() };
  const material = new T.ShaderMaterial({
    uniforms: {
      bank,
      drift,
      journey,
      breach,
      bankViewport,
      ...light.uniforms,
      skyWeights: sky.skyWeights,
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
  });
  const sea = new T.Mesh(geometry, material);
  sea.onBeforeRender = (renderer) => {
    renderer.getCurrentViewport(bankViewport.value);
    const target = renderer.getRenderTarget();
    const output = target
      ? "isXRRenderTarget" in target && target.isXRRenderTarget
        ? target.texture.colorSpace
        : T.LinearSRGBColorSpace
      : renderer.outputColorSpace;
    light.update(output === T.SRGBColorSpace);
  };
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
  function advance(dt: number, seconds: number, angle: number, offset = 0) {
    journey.value = (journey.value + dt * 0.5) % 48;
    drift.value += dt * 0.043;
    const sprays = seconds > 0 && seconds < duration;
    geometry.instanceCount = sprays ? active[Math.floor(seconds * 4)] : banks;
    if (sprays)
      breach.value.set(seconds, Math.sin(angle), Math.cos(angle), offset);
  }
  return Object.assign(advance, { journey });
}
