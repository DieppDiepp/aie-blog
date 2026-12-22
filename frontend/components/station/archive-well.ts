import * as T from "three";
import { crownAssembly, type Finish } from "./crown";
import {
  bake,
  box,
  drum,
  fixLocal,
  group,
  part,
  radial,
  ring,
  rigidTools,
} from "./parts";
import { wellRail } from "./well-rail";
import { paneGrid } from "./glazing";
import { packPosition } from "./plaza-batches";
import { clutchOpen } from "./shaft-flight";

const tau = 2 * Math.PI;
const depth = 6.12;
const throat = 3.02;
const rim = wellRail.radius;

// A cutaway with a continuous wall behind the projecting galleries. The
// pattern is periodic around the cylinder, including the last window bay.
function galleries(land: T.Group, m: Finish, front: { value: number }) {
  const { box, ring } = rigidTools();
  const panels = new T.ShaderMaterial({
    side: T.BackSide,
    uniforms: { front },
    vertexShader: /* glsl */ `
      varying vec2 bay;
      void main(){
        bay=uv*vec2(24.,4.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 bay;
      uniform float front;
      void main(){
        vec2 a=fract(bay);
        float lit=fract(dot(floor(bay),vec2(.37,.63)));
        vec2 aa=clamp(fwidth(bay),vec2(.002),vec2(.12));
        float span=1.-smoothstep(.37-aa.x,.37+aa.x,abs(a.x-.5));
        float shutter=1.-smoothstep(.27-aa.y,.27+aa.y,abs(a.y-.49));
        float pane=span*shutter;
        vec3 copper=vec3(.54,.258,.096);
        vec3 base=mix(vec3(.014,.018,.034),copper,.44*a.y);
        vec3 glass=vec3(.027,.027,.043)+copper*lit*lit*a.y;
        float jamb=smoothstep(.02,.08+aa.x,abs(a.x-.5));
        // Recessed shelves, staggered stacks and two lines of task lights.
        vec2 slot=vec2(a.x*8.,a.y*6.);
        float rack=fract(dot(floor(slot),vec2(.731,.357))+lit);
        float books=step(.23,rack)*smoothstep(.06,.14,fract(slot.x))
                   *smoothstep(.08,.21,fract(slot.y))*(1.-smoothstep(.62,.92,fract(slot.y)));
        float focus=1.-smoothstep(.019,.086,max(aa.x,aa.y));
        glass+=focus*(vec3(.31,.115,.043)*books*rack+
          vec3(.011,.018,.044)*step(.88,fract(slot.y)));
        vec3 color=mix(base,glass,pane*jamb);
        color+=focus*vec3(1.2,.73,.32)*jamb*span*
          (1.-smoothstep(.007,.014,abs(a.y-.212)));
        color*=1.-.53*smoothstep(.37,.47,abs(a.x-.5));
        float strip=1.-smoothstep(.025,.025+aa.y,abs(a.y-.79));
        color+=vec3(2.,.88,.21)*span*strip*(.5+.8*lit);
        color+=vec3(.72,.21,.037)*span*exp2(-10.*abs(a.y-.79));
        color*=.47+.13*bay.y;
        float signal=1.-smoothstep(.08,.65,abs(front-(bay.y-4.)*1.53));
        color+=signal*vec3(.34,1.23,1.5)*span*(strip+.23*pane);
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  part(
    land,
    new T.CylinderGeometry(throat, throat, depth, 96, 1, true),
    panels,
    0,
    -depth / 2,
    0,
  );
  // Leave the annulus between the last service landing and the rotor
  // open. The descent follows the light shaft through this opening.
  part(
    land,
    new T.RingGeometry(2.67, throat + 0.02, 64),
    m.ink,
    0,
    -depth,
    0,
  ).rotation.x = -Math.PI / 2;
  // One continuous bent flange per floor. Open centre all the way down.
  const profile = [
    [3.05, -0.21],
    [2.86, -0.17],
    [2.8, -0.03],
    [2.86, 0.018],
    [3.05, 0.018],
  ];
  const flange = new T.LatheGeometry(
    profile.reverse().map(([r, h]) => new T.Vector2(r, h)),
    72,
  );
  for (let i = 0; i < 4; i++) {
    const y = (-i * depth) / 4;
    part(land, flange, m.grey, 0, y, 0);
    ring(land, m.amber, 2.8, y - 0.043, 0.022);
  }
  radial(land, 8, (a) => {
    box(a, m.ink, 0, -3, 2.82, 0.22, 6, 0.28);
    box(a, m.copper, 0, -3, 2.68, 0.13, 6, 0.045);
    box(a, m.white, 0, -3, 2.65, 0.043, 6, 0.02);
  });
}

// An uncapped guard, so an overhead shot sees straight through to the lamp.
function railing(land: T.Group, m: Finish, glass: T.Material) {
  const { box, ring } = rigidTools();
  const curb = new T.LatheGeometry(
    [
      [4.59, -0.13],
      [4.59, 0.08],
      [4.63, 0.125],
      [4.8, 0.125],
      [4.85, 0.067],
      [4.85, -0.13],
    ].map(([r, h]) => new T.Vector2(r, h)),
    96,
  );
  part(land, curb, m.ivory, 0, 0, 0);
  part(
    land,
    paneGrid(new T.CylinderGeometry(rim, rim, 1.06, 96, 1, true), true),
    glass,
    0,
    0.655,
    0,
  );
  ring(land, m.brass, rim, wellRail.height, 0.043);
  ring(land, m.ink, rim, wellRail.trim, 0.023);
  ring(land, m.copper, 4.83, 0.08, 0.024);
  radial(land, wellRail.posts, (post, i) => {
    box(post, m.ink, 0, 0.62, rim, 0.075, 1.1, 0.1);
    box(post, m.grey, 0, 0.205, rim, 0.146, 0.24, 0.164);
    box(post, m.brass, 0, 1.044, rim, 0.119, 0.2, 0.145);
    box(post, i % 3 ? m.copper : m.orange, 0, 1.04, 4.824, 0.077, 0.134, 0.026);
    box(post, m.ink, 0, 0.074, 4.84, 0.395, 0.14, 0.07);
    box(post, m.white, 0, wellRail.lampY, wellRail.lamp, 0.28, 0.044, 0.017);
  });
}

// One material for the vertical winding and its circular emitter. Both
// sample the same phase and proximity value as the sun above the well.
function winding(land: T.Group, clock: ReturnType<typeof miniatureSun>) {
  const plasma = new T.ShaderMaterial({
    uniforms: { phase: clock.phase, charge: clock.charge, front: clock.front },
    vertexShader: /* glsl */ `
      varying vec3 local;
      void main(){
        local=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 local;
      uniform float phase;
      uniform float charge, front;
      void main(){
        float r=length(local.xz);
        float angle=atan(local.z,local.x+.00001);
        vec3 c;
        if(local.y>.5){
          float spoke=abs(sin(angle*16.));
          float slot=smoothstep(.73,.91,spoke);
          float trim=1.-smoothstep(.005,.013,abs(r-.65));
          float arc=smoothstep(.46,.48,r)*(1.-smoothstep(.59,.603,r));
          float glow=exp2(-6.9*r*r);
          c=vec3(.044,.025,.032)+vec3(1.,.58,.18)*(arc*slot+trim);
          c+=vec3(2.2,1.33,.41)*glow+vec3(.76,.67,.56)*(1.-smoothstep(.14,.27,r));
        } else {
          float h=local.y+.44;
          float sweep=cos(h*5.28-phase*4.);
          float filaments=sin(angle*24.+sin(h*2.-phase)*1.3);
          float cell=abs(sin(angle*6.));
          float cage=1.-smoothstep(.06,.18,cell);
          float edge=smoothstep(.87,.96,cos(h*5.28));
          float heat=.51+.2*sweep+.16*filaments+.27*cell+.14*charge;
          c=vec3(1.9,.68,.079)*heat+vec3(.55,.47,.23)*smoothstep(.75,1.1,heat);
          c=mix(c,vec3(.27,.065,.021),max(cage,edge)*.94);
        }
        float band=1.-smoothstep(.06,.68,abs(front-local.y));
        c+=vec3(.5,1.24,1.48)*band*band;
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  part(
    land,
    new T.CylinderGeometry(0.51, 0.51, 4.98, 48, 1, true),
    plasma,
    0,
    -2.31,
    0,
  );
  part(land, new T.CircleGeometry(0.78, 64), plasma, 0, 0.532, 0).rotation.x =
    -Math.PI / 2;
}

function generator(land: T.Group, m: Finish) {
  const { box, ring } = rigidTools();
  drum(land, m.ink, 0, -5.52, 0, 1.35, 1.36);
  ring(land, m.amber, 1.35, -5.14, 0.062);
  drum(land, m.copper, 0, -4.9, 0, 1.4, 0.19);
  ring(land, m.brass, 1.37, -4.79, 0.069);
  ring(land, m.amber, 1.08, -4.795, 0.03);
  radial(land, 12, (a, i) => {
    box(a, i % 3 ? m.ivory : m.orange, 0, -4.82, 1.38, 0.44, 0.38, 0.41);
    box(a, m.ink, 0, -4.63, 1.38, 0.32, 0.07, 0.27);
    box(a, m.amber, 0, -4.59, 1.38, 0.24, 0.03, 0.11);
    box(a, m.copper, 0, -2.31, 0.586, 0.041, 5, 0.048);
    box(a, m.brass, 0, -2.31, 0.84, 0.059, 5, 0.067);
    for (const y of [-4.28, -3.09, -1.9, -0.71]) {
      box(a, m.ink, 0, y, 0.952, 0.138, 0.24, 0.136);
      box(a, m.grey, 0, y, 1.01, 0.117, 0.146, 0.063);
      box(a, i % 3 ? m.white : m.orange, 0, y, 1.05, 0.078, 0.047, 0.02);
      if (i % 2 === 0) box(a, m.copper, 0, y, 0.7, 0.097, 0.13, 0.37);
    }
  });
  for (const y of [-4.28, -3.09, -1.9, -0.71]) {
    ring(land, m.copper, 0.91, y, 0.081);
    ring(land, m.white, 0.91, y + 0.07, 0.035);
    ring(land, m.ink, 0.895, y - 0.087, 0.046);
  }
  drum(land, m.ink, 0, 0.25, 0, 1.25, 0.32);
  ring(land, m.brass, 1.24, 0.385, 0.057);
  drum(land, m.grey, 0, 0.46, 0, 0.89, 0.13);
  ring(land, m.amber, 0.79, 0.525, 0.045);
  radial(land, 16, (a) => {
    box(a, m.copper, 0, 0.423, 1.03, 0.068, 0.04, 0.206);
  });
}

function miniatureSun(scene: T.Scene) {
  const phase = { value: 0 },
    charge = { value: 0 };
  const plasma = new T.ShaderMaterial({
    uniforms: { phase, charge },
    vertexShader: /* glsl */ `
      varying vec3 local;
      varying vec3 gaze;
      void main(){
        local=position;
        gaze=cameraPosition-(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 local;
      varying vec3 gaze;
      uniform float phase;
      uniform float charge;
      void main(){
        vec3 n=normalize(local);
        float z=max(0.,dot(n,normalize(gaze)));
        // Braided streams convect across the sphere, continuous at the poles.
        vec3 arc=sin(n.yzx*4.+vec3(phase,-phase,phase*2.));
        vec3 f=n*8.+arc*1.8;
        vec3 cells=sin(f + 1.17*sin(f.zxy*1.6-phase));
        float value=dot(cells,vec3(.44,.28,.28));
        float ridge=1.-smoothstep(.016,.102+fwidth(value),abs(value));
        float flow=clamp(.22+.44*value+.16*arc.x+.46*ridge,0.,1.);
        float heat=clamp(flow+.64*z*z*z+.145*charge,0.,1.);
        vec3 c=mix(vec3(1.,.082,.002),vec3(1.85,.56,.015),heat);
        c+=vec3(.68,.72,.28)*smoothstep(.58,1.,heat);
        c+=vec3(1.,.78,.32)*(1.-smoothstep(.09,.39,z));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const sun = part(scene, new T.SphereGeometry(0.72, 36, 20), plasma, 0, 0, 0);
  sun.name = "Archive sun";
  return { sun, phase, charge, front: { value: 6 } };
}

function plate(geometry: T.BufferGeometry, color: number) {
  const count = geometry.attributes.position.count;
  const c = new T.Color(color);
  const colorAttribute = new T.Uint8BufferAttribute(count * 3, 3, true);
  for (let i = 0; i < count; i++) colorAttribute.setXYZ(i, c.r, c.g, c.b);
  geometry.setAttribute("color", colorAttribute);
}

// Sixteen captive shoes travel on bronze slides, in opposed pairs.
// The dark base and enamel cap pull away to reveal the ram between them
// and the housing. The two combs have overlapping travel, but the same
// final stroke. One instanced draw stays still between latch changes.
function clutch(scene: T.Scene) {
  const blank = new T.Group();
  const alloy = new T.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.46,
    roughness: 0.28,
  });
  function block(
    color: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    plate(box(blank, alloy, 0, y, z, w, h, d).geometry, color);
  }
  block(0xa56936, 0.238, -0.23, 0.116, 0.138, 0.48);
  block(0xffc971, 0.314, -0.239, 0.046, 0.018, 0.46);
  block(0x19243c, 0.235, 0, 0.314, 0.291, 0.195);
  block(0xfff2d9, 0.357, 0.021, 0.286, 0.119, 0.212);
  block(0xcb8338, 0.125, 0.008, 0.286, 0.049, 0.204);
  block(0xffdd89, 0.237, 0.102, 0.175, 0.048, 0.021);
  bake(blank, "painted");
  const jaws = new T.InstancedMesh(
    (blank.children[0] as T.Mesh).geometry,
    alloy,
    16,
  );
  jaws.name = "Archive clutch";
  jaws.instanceMatrix.setUsage(T.DynamicDrawUsage);
  jaws.boundingSphere = new T.Sphere(new T.Vector3(0, 0.26, 0), 1.8);
  jaws.matrixAutoUpdate = false;
  scene.add(jaws);
  const axis = new T.Matrix4(),
    tint = new T.Color();
  const guides = Array.from({ length: jaws.count }, (_, i) => {
    jaws.setColorAt(i, tint.setHex(i % 4 ? 0xffffff : 0xff752e));
    return new T.Matrix4().makeRotationY((i * tau) / jaws.count);
  });
  let lastInner = -1,
    lastOuter = -1;
  return (charge: number, stroke: number) => {
    // Quantize only the asymptotic approach. Always land on both end
    // stops of the mechanical stroke, even after a tiny last frame.
    const base = Math.round(520 * charge) * 0.0001;
    const inner = base + 0.283 * T.MathUtils.smootherstep(stroke, 0.19, 0.3);
    const outer =
      base + 0.283 * T.MathUtils.smootherstep(stroke, 0.222, clutchOpen);
    if (inner === lastInner && outer === lastOuter) return;
    lastInner = inner;
    lastOuter = outer;
    for (let i = 0; i < guides.length; i++) {
      const slide = 1.269 + (i % 2 ? inner : outer);
      axis.makeTranslation(0, 0, slide).premultiply(guides[i]);
      jaws.setMatrixAt(i, axis);
    }
    jaws.instanceMatrix.needsUpdate = true;
  };
}

// Copper, graphite and enamel share a single shaded batch on each axis.
// The luminous tracks are separate so they remain lit through dusk.
function gimbal(scene: T.Scene, r: number, m: Finish) {
  const axis = group(scene);
  axis.name = r < 1.4 ? "Archive inner race" : "Archive outer race";
  const alloy = new T.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.53,
    roughness: 0.31,
  });
  plate(ring(axis, alloy, r, 0, 0.067).geometry, 0xd79853);
  ring(axis, m.white, r - 0.083, 0, 0.018);
  // The eight saddles reuse two enamel finishes and one shared clamp.
  // Four sections keep chord error below 3 mm on the outer race.
  const arc = new T.LatheGeometry(
    [
      [r - 0.035, 0.081],
      [r + 0.052, 0.081],
      [r + 0.093, 0.04],
      [r + 0.093, -0.04],
      [r + 0.052, -0.081],
      [r - 0.035, -0.081],
    ]
      .reverse()
      .map(([x, y]) => new T.Vector2(x, y)),
    4,
    -0.235,
    0.47,
  );
  const orange = arc.clone(),
    clip = new T.BoxGeometry(0.196, 0.209, 0.112),
    lamp = new T.BoxGeometry(0.114, 0.06, 0.021);
  plate(arc, 0xfff3d7);
  plate(orange, 0xfd5e17);
  plate(clip, 0x213246);
  radial(axis, 8, (a, i) => {
    part(a, i % 4 ? arc : orange, alloy, 0, 0, 0);
    part(a, clip, alloy, 0, 0, r + 0.079);
    part(a, lamp, m.white, 0, 0, r + 0.142);
    a.rotation.y += Math.PI / 8;
  });
  bake(axis, "compact");
  for (const mesh of axis.children) {
    if (mesh instanceof T.Mesh) packPosition(mesh);
    fixLocal(mesh);
  }
  return axis;
}

function lightColumn(scene: T.Scene, clock: ReturnType<typeof miniatureSun>) {
  const mat = new T.ShaderMaterial({
    uniforms: {
      phase: clock.phase,
      height: { value: 0 },
      front: clock.front,
      charge: clock.charge,
    },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 p;
      void main(){
        vec2 axis=normalize(cameraPosition.xz+vec2(.00001));
        p=position.xy+modelMatrix[3].xy;
        vec2 xz=vec2(axis.y,-axis.x)*p.x+axis*.22;
        gl_Position=projectionMatrix*viewMatrix*vec4(xz.x,p.y,xz.y,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 p;
      uniform float phase;
      uniform float height,front;
      uniform float charge;
      void main(){
        float x=abs(p.x);
        float r=length(p-vec2(0.,height));
        float glow=max(0.,1.-r*.52);
        float beam=(1.-smoothstep(height-.6,height,p.y))*smoothstep(.42,.71,p.y);
        float t=phase*3.;
        float veins=.5+.5*sin(97.*p.x+2.*sin(p.y*4.-t));
        float strands=exp2(-10.*x)*(.6+.66*veins);
        float flare=exp2(-34.*x)*.85 + exp2(-4.*x)*.25;
        vec3 light=vec3(1.,.52,.12)*(1.55*glow*glow+beam*(strands+flare));
        light+=vec3(.4,.39,.22)*beam*exp2(-19.*x);
        float spark=1.-smoothstep(.03,.53,abs(p.y-front));
        light+=vec3(.29,.84,1.)*beam*spark*exp2(-7.*x);
        gl_FragColor=vec4(light,.75+.19*charge);
      }
    `,
  });
  fixLocal(part(scene, new T.PlaneGeometry(4, 5), mat, 0, 2.9, 0));
  return mat.uniforms.height;
}

export function archiveWell(
  scene: T.Scene,
  land: T.Group,
  m: Finish,
  glass: T.Material,
) {
  const clock = miniatureSun(scene);
  galleries(land, m, clock.front);
  railing(land, m, glass);
  generator(land, m);
  crownAssembly(land, m);
  winding(land, clock);
  const height = lightColumn(scene, clock);
  const inner = gimbal(scene, 1.13, m),
    outer = gimbal(scene, 1.58, m);
  const clutchStep = clutch(scene);
  function advance(dt: number, reduce: boolean, near: boolean, stroke = 0) {
    if (!reduce) clock.phase.value = (clock.phase.value + dt * 0.37) % tau;
    const target = near ? 1 : 0;
    clock.charge.value = reduce
      ? target
      : T.MathUtils.damp(clock.charge.value, target, 4.1, dt);
    const energy = clock.charge.value;
    const spin = clock.phase.value;
    // The gimbals first level into two concentric races, then separate
    // along the spindle. Seeking or reversing uses the same cam profile.
    const travel = reduce ? 0 : stroke;
    const levelled = T.MathUtils.smootherstep(travel, 0.036, 0.24);
    const tilt = 1 - levelled;
    const parting = T.MathUtils.smootherstep(travel, 0.24, 0.346);
    const level = 2.29 + energy * 0.78 + 0.08 * Math.sin(spin * 3);
    height.value = clock.sun.position.y = level + 0.37 * parting;
    inner.position.y = level - 0.67 * parting;
    outer.position.y = level + 0.46 * parting;
    clock.sun.scale.setScalar(1 + 0.14 * energy);
    inner.rotation.set(
      0.24 * tilt,
      spin * 2 + levelled * Math.PI * 0.5,
      (-0.61 - energy * 0.58) * tilt,
      "YXZ",
    );
    outer.rotation.set(
      -0.23 * tilt,
      -spin - levelled * Math.PI * 0.25,
      (0.37 + energy * 0.41) * tilt,
      "YXZ",
    );
    clutchStep(energy, travel);
    // The energy front leads the camera from the emitter to the four
    // galleries and disappears into the suspension under the last floor.
    clock.front.value = 6 - 14 * T.MathUtils.smoothstep(travel, 0.12, 0.578);
  }
  advance(0, true, false);
  return advance;
}
