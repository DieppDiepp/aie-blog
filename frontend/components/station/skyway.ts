import * as T from "three";
import { halfPositions, surfaceNormals } from "./float-xyz";
import {
  skyHarbour,
  railGrade,
  railHeight,
  railRadius as radius,
} from "./tour";
import { bake, box, drum, fixLocal, group, part, rigidTools } from "./parts";
import { sampleSky, type skyLighting } from "./glazing";

type Paints = Record<
  "ivory" | "ink" | "orange" | "copper" | "grey" | "amber" | "white",
  T.MeshBasicMaterial | T.MeshStandardMaterial
>;

const turn = Math.PI * 2;

// Sweep one panel at a time. Adjacent panels keep their hard bevels but
// vertices on a panel are shared all the way along the curve.
function panel(
  parent: T.Group,
  paint: T.Material,
  segments: number,
  point: (i: number, side: number) => [number, number, number],
) {
  const vertices = [];
  const indices = [];
  for (let i = 0; i <= segments; i++) {
    vertices.push(...point(i, 0), ...point(i, 1));
    const k = 2 * i;
    if (i) indices.push(k - 2, k, k + 1, k - 2, k + 1, k - 1);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geo.setAttribute(
    "uv",
    new T.BufferAttribute(new Float32Array(4 * (segments + 1)), 2),
  );
  geo.setIndex(indices);
  surfaceNormals(geo);
  part(parent, geo, paint, 0, 0, 0);
}

function viaduct(land: T.Group, p: Paints) {
  const { box } = rigidTools();
  // Cross-section from the outer crown to the dark underside of the beam.
  const edges: [number, number, T.Material][] = [
    [0.69, 0, p.grey],
    [-0.69, 0, p.copper],
    [-0.76, -0.1, p.ivory],
    [-0.76, -0.37, p.grey],
    [-0.38, -0.58, p.ink],
    [-0.38, -0.75, p.ink],
    [0.38, -0.75, p.ivory],
  ];
  const steps = 108;
  edges.forEach(([, , paint], j) => {
    panel(land, paint, steps, (i, side) => {
      const a = (turn * i) / steps;
      const [dr, dy] = edges[(j + side) % edges.length];
      const r = radius + dr;
      return [r * Math.sin(a), railHeight(a) + dy, r * Math.cos(a)];
    });
  });

  const up = new T.Vector3(0, 1, 0);
  // Each outlying garden carries a fork of the line. Keep the support
  // columns out of the cloud layer and the playable deck entirely clear.
  for (let i = 0; i < 9; i++) {
    const a = (turn * i) / 9;
    const span = group(land);
    span.rotation.y = a;
    const y = railHeight(a);
    const harbour = skyHarbour(i);
    const base = new T.Vector3(
      0,
      harbour.y - 0.25 * harbour.scale,
      harbour.foot,
    );
    const joint = new T.Vector3(0, y - 2.55, radius + 0.8);
    function brace(from: T.Vector3, to: T.Vector3, width: number) {
      const d = to.clone().sub(from);
      const mid = from.clone().lerp(to, 0.5);
      const spar = box(
        span,
        p.ivory,
        mid.x,
        mid.y,
        mid.z,
        width,
        d.length(),
        width * 0.88,
      );
      spar.quaternion.setFromUnitVectors(up, d.normalize());
    }
    brace(base, joint, 0.84);
    box(span, p.ink, 0, joint.y, joint.z, 1.03, 0.76, 0.99);
    box(span, p.orange, 0, joint.y, joint.z - 0.51, 0.63, 0.39, 0.06);
    for (const sign of [-1, 1]) {
      const wedge = sign * 0.104;
      const tip = new T.Vector3(
        radius * Math.sin(wedge),
        railHeight(a + wedge) - 0.61,
        radius * Math.cos(wedge),
      );
      brace(joint, tip, 0.46);
    }
    for (let j = 0; j < 3; j++) {
      const offset = (turn * j) / 27;
      const marker = group(span, 0, railHeight(a + offset), 0);
      marker.rotation.y = offset;
      box(marker, p.ink, 0, -0.27, radius - 0.74, 0.55, 0.38, 0.12);
      // The housing already has depth. Only its inward-facing lens is lit.
      part(
        marker,
        new T.PlaneGeometry(0.32, 0.14),
        p.amber,
        0,
        -0.24,
        radius - 0.82,
      ).rotation.y = Math.PI;
    }
  }
}

// One finish index per vertex. The rail keeps its original paint objects,
// while the moving car shares one sky lookup, fog pass and program. Each
// triangle belongs entirely to the windows, one alloy or one lamp colour.
function carriage(
  sky: ReturnType<typeof skyLighting>,
  paints: Paints[keyof Paints][],
) {
  const livery = paints.map((paint) => paint.color);
  return new T.ShaderMaterial({
    name: "Skyway cabin",
    fog: true,
    uniforms: {
      ...sky,
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      livery: { value: livery },
    },
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      attribute float finish;
      uniform vec3 livery[5];
      flat varying vec4 coat;
      varying vec3 pane, eye, axis, localEye;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        vec4 mvPosition=viewMatrix*world;
        coat=vec4(livery[max(int(finish)-1,0)],finish);
        pane=position;
        axis=mat3(modelMatrix)*normal;
        eye=cameraPosition-world.xyz;
        localEye=eye*mat3(modelMatrix);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader:
      sampleSky +
      /* glsl */ `
      #include <fog_pars_fragment>
      flat varying vec4 coat;
      varying vec3 pane, eye, axis, localEye;
      float band(float x,float size){
        float aa=max(.004, .55*fwidth(x));
        return 1.-smoothstep(size-aa,size+aa,abs(x));
      }
      // The far wall, lights and seat backs sit at different depths
      // behind a single opaque surface.
      vec3 cabinGlass(vec3 tint,float rim){
        vec2 slope=localEye.xy/max(abs(localEye.z),.38*length(eye));
        vec2 wall=pane.xy-1.45*slope;
        vec2 seat=pane.xy-.38*slope;
        float bay=abs(fract(wall.x/1.38+.5)-.5);
        float light=band(wall.y-1.92,.075)*band(bay,.39);
        float divider=band(.5-bay,.05);
        float cushion=length(vec2(fract(seat.x/1.38+.5)-.5,max(0.,seat.y-1.17)*1.55));
        float back=1.-smoothstep(.22,.34,cushion);
        float warmth=.09*skyWeights.x+.69*skyWeights.y+skyWeights.z;
        vec3 cabin=mix(vec3(.012,.036,.047),vec3(1.,.48,.125)*warmth,
          min(1.,.6*band(wall.y-1.48,.52)+light));
        // Keep the lamps warm as the window bays shrink into the
        // skyline. Below a pixel, shade the average rather than aliases.
        float resolved=1.-smoothstep(.4,1.15,fwidth(wall.x));
        float interior=mix(.27,max(divider,back),resolved);
        cabin*=1.-.81*interior;
        float border=band(pane.y-.99,.062)+band(pane.y-1.88,.052);
        float endCap=smoothstep(3.13,3.37,abs(pane.x));
        vec3 col=mix(cabin,vec3(.003,.013,.027),max(endCap,min(1.,border)));
        return col+tint*(.15+.52*rim+.2*smoothstep(1.38,1.89,pane.y));
      }
      vec3 enamel(vec3 n,vec3 reflected,float rim,float facing){
        vec3 sun=skyWeights.x*vec3(1.,.84,.59)+skyWeights.y*vec3(1.,.46,.19)+skyWeights.z*vec3(.17,.31,.65);
        vec3 fill=skyWeights.x*vec3(.44,.51,.61)+skyWeights.y*vec3(.52,.36,.37)+skyWeights.z*vec3(.09,.13,.31);
        vec3 base=coat.rgb*(fill*(.68+.32*n.y)+sun*(.83*facing));
        // Recess the running gear and pick out the joints between
        // doors. Fade the seals before they drop below a pixel.
        float joint=abs(abs(pane.x)-2.645);
        float line=band(joint-.505,.015)*(1.-smoothstep(.02,.14,fwidth(pane.x)));
        float side=step(.45,pane.y)*(1.-step(2.15,pane.y))*(1.-abs(n.y));
        base*=1.-.54*line*side;
        float clearcoat=coat.a==1. ? .055 : .12;
        return (base+reflected*(clearcoat+.29*rim))*(.54+.46*smoothstep(.22,.62,pane.y));
      }
      void main(){
        vec3 col=coat.rgb;
        if(coat.a<4.){
          vec3 n=normalize(axis), v=normalize(eye);
          vec3 ray=reflect(-v,n);
          vec3 sky=skyColor(skyProjection(ray));
          float rim=pow(1.-clamp(dot(n,v),0.,1.),3.);
          vec3 light=normalize(vec3(-16.,24.,-9.));
          if(coat.a==0.) col=cabinGlass(sky*vec3(.32,.68,.79),rim);
          else col=enamel(n,sky,rim,max(0.,dot(n,light)));
          float sun=pow(max(dot(ray,light),0.),coat.a==0. ? 180. : 64.);
          col+=vec3(1.,.83,.55)*sun*(1.-skyWeights.z);
        }else{
          col*=1.+skyWeights.y*.28+skyWeights.z*.64;
        }
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
}

function shuttle(car: T.Group, p: Paints, sky: ReturnType<typeof skyLighting>) {
  const paints = [p.ivory, p.ink, p.orange, p.white, p.amber];
  const shell = carriage(sky, paints);
  // The nose faces the negative tangent. Bend the body in plan so the
  // wheel housings stay over the beam even in a close view from the rim.
  const stations = [
    [-5.3, 0, 0],
    [-5, 0.67, 0.38],
    [-4.54, 0.93, 0.62],
    [-3.76, 1, 0.89],
    [-3.23, 1, 1],
    [0, 1, 1],
    [3.25, 1, 1],
    [3.87, 0.98, 0.92],
    [4.45, 0.9, 0.72],
    [4.84, 0.63, 0.42],
    [5.1, 0, 0],
  ];
  const skin: [number, number, T.Material][] = [
    [0.59, 2.14, p.ivory],
    [-0.59, 2.14, p.ivory],
    [-0.89, 1.97, p.ink],
    [-0.93, 1.89, shell],
    [-1.07, 0.98, p.ink],
    [-1.105, 0.92, p.ivory],
    [-1.08, 0.66, p.orange],
    [-0.99, 0.45, p.ink],
    [-0.88, 0.28, p.ink],
    [0.88, 0.28, p.orange],
    [1.08, 0.66, p.ivory],
    [1.07, 0.98, shell],
    [0.93, 1.89, p.ivory],
  ];
  skin.forEach(([, , paint], j) => {
    panel(car, paint, stations.length - 1, (i, side) => {
      const [x, breadth, rise] = stations[i];
      const [z, y] = skin[(j + side) % skin.length];
      const a = x / radius;
      const r = radius + breadth * z;
      return [
        r * Math.sin(a),
        0.96 + (y - 0.96) * rise,
        r * Math.cos(a) - radius,
      ];
    });
  });
  function section(x: number) {
    const a = x / radius;
    const node = group(
      car,
      radius * Math.sin(a),
      0,
      radius * (Math.cos(a) - 1),
    );
    node.rotation.y = a;
    return node;
  }
  for (const sign of [-1, 1]) {
    const bogie = section(sign * 2.75);
    // Exposed guide rollers and a suspended fairing follow the tangent
    // at each end to stay clear of the inside of a curved rail.
    box(bogie, p.ink, 0, 0.21, 0, 1.63, 0.37, 1.62);
    box(bogie, p.ink, 0, 0.12, -0.85, 1.37, 0.34, 0.16);
    box(bogie, p.orange, 0, 0.14, -0.95, 0.6, 0.17, 0.08);
    for (const offset of [-0.54, 0.54]) {
      drum(bogie, p.ink, offset, 0.14, -0.95, 0.205, 0.12, 10).rotation.x =
        Math.PI / 2;
      part(
        bogie,
        new T.CircleGeometry(0.116, 8),
        p.ivory,
        offset,
        0.14,
        -1.025,
      ).rotation.y = Math.PI;
    }
    const lamp = section(sign * 4.57);
    const mount = group(lamp, 0, 0.89, -0.84);
    mount.rotation.y = -sign * 0.43;
    box(mount, p.ink, 0, 0, 0, 0.63, 0.25, 0.18);
    box(mount, sign < 0 ? p.white : p.amber, 0, 0, -0.096, 0.46, 0.11, 0.05);
    box(mount, p.white, -sign * 0.21, -0.025, -0.103, 0.06, 0.12, 0.05);
    // End doors with raised jambs and a lower step.
    for (const x of [2.14, 3.15]) {
      const rib = section(sign * x);
      box(rib, p.ink, 0, 1.4, -1, 0.13, 1.04, 0.14).rotation.x = 0.15;
      box(rib, p.ink, 0, 0.71, -1.076, 0.064, 0.46, 0.09).rotation.x = -0.18;
    }
    const door = section(sign * 2.645);
    box(door, p.ivory, 0, 1.42, -1.024, 0.074, 0.98, 0.136).rotation.x = 0.15;
    box(door, p.white, 0, 1.964, -0.928, 0.66, 0.055, 0.06);
    box(door, p.orange, 0, 0.51, -1.057, 0.99, 0.069, 0.15);
  }
  for (const x of [-0.72, 0.72]) {
    const rib = section(x);
    box(rib, p.ink, 0, 1.42, -1, 0.084, 0.97, 0.14).rotation.x = 0.15;
  }
  box(car, p.ink, 0, 2.15, 0, 4.15, 0.19, 1.04);
  for (const x of [-1.5, -0.9, -0.3, 0.3, 0.9, 1.5])
    box(car, p.ivory, x, 2.25, 0, 0.38, 0.099, 0.96).rotation.z = -0.11;
  for (const x of [-0.29, 0, 0.29])
    box(car, p.orange, x, 0.79, -1.109, 0.15, 0.26, 0.05).rotation.z = -0.43;
  car.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    const slot = o.material === shell ? 0 : paints.indexOf(o.material) + 1;
    const id = new Uint8Array(o.geometry.attributes.position.count).fill(slot);
    o.geometry.setAttribute("finish", new T.BufferAttribute(id, 1));
    o.material = shell;
  });
  bake(car, "painted");
  for (const panel of car.children) {
    if (panel instanceof T.Mesh) halfPositions(panel.geometry);
    fixLocal(panel);
  }
}

export function skyway(
  scene: T.Scene,
  land: T.Group,
  palette: Paints,
  sky: ReturnType<typeof skyLighting>,
) {
  viaduct(land, palette);
  const car = group(scene);
  shuttle(car, palette, sky);
  let a = Math.PI + 0.71;
  car.rotation.order = "YXZ";
  function place() {
    car.position.set(radius * Math.sin(a), railHeight(a), radius * Math.cos(a));
    car.rotation.y = a;
    // Differentiate the grade, independent of frame rate or a paused clock.
    car.rotation.z = railGrade(a);
  }
  place();
  function move(dt: number, reduce: boolean, passengerAngle?: number) {
    car.visible = passengerAngle === undefined;
    if (passengerAngle !== undefined) {
      a = ((passengerAngle % turn) + turn) % turn;
      place();
      return;
    }
    if (reduce || dt <= 0) return;
    a -= dt * 0.066;
    if (a < 0) a += turn;
    place();
  }
  return Object.assign(move, { car });
}
