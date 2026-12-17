import { bookLocks } from "./book-locks";
import { carriageFinish, enamelMap } from "./finish";
import { rigidCopies } from "./rig";
import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  bake,
  box,
  drum,
  group,
  lit,
  metal,
  part,
  radial,
  ring,
} from "./parts";
import { armLength } from "./arm";
import { engraving } from "./engraving";

// Rigid parts share draws within each moving assembly.
export function mechanism(scene: T.Scene) {
  const ceramic = metal(0xe0cdb4, 0.46, 0.38),
    gunmetal = metal(0x2b2522, 0.78, 0.28),
    copper = metal(0xb26530, 0.84, 0.24),
    brass = metal(0xf1ac54, 0.82, 0.22),
    plate = metal(0x73757b, 0.76, 0.22),
    enamel = metal(0xf66512, 0.34, 0.25),
    black = metal(0x110f10, 0.13, 0.5),
    lamp = lit(0xffd990),
    edge = lit(0xffad2c);
  ceramic.map = enamelMap();
  const footprint = carriageFinish([
    ceramic,
    gunmetal,
    brass,
    copper,
    plate,
    enamel,
    black,
  ]);
  function shell(
    g: T.Group,
    m: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    b = 0.03,
  ) {
    return part(g, new RoundedBoxGeometry(w, h, d, 1, b), m, x, y, z);
  }
  function bolt(g: T.Group, x: number, y: number, z: number, r = 0.023) {
    drum(g, black, x, y, z, r, 0.013, 8).rotation.x = Math.PI / 2;
    drum(g, plate, x, y, z + 0.007, r * 0.6, 0.014, 6).rotation.x = Math.PI / 2;
  }
  const halo = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader:
      "varying vec2 loc;void main(){loc=uv-0.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader:
      "varying vec2 loc;void main(){float a=max(0.,1.-2.*length(loc));gl_FragColor=vec4(1.,.44,.07,.58*a*a);}",
  });
  function glow(
    g: T.Group,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
  ) {
    return part(g, new T.PlaneGeometry(w, h), halo, x, y, z);
  }
  const carriage = group(scene),
    base = group(carriage);
  shell(base, gunmetal, 0, -0.84, 0, 1.52, 0.28, 1.13, 0.06);
  shell(base, ceramic, 0, -0.85, 0.57, 1.26, 0.21, 0.12);
  for (let i = 0; i < 3; i++)
    box(
      base,
      enamel,
      (i - 1) * 0.057,
      -0.85,
      0.632,
      0.038,
      0.085,
      0.006,
    ).rotation.z = -0.47;
  for (let i = 0; i < 6; i++)
    box(
      base,
      black,
      0.26 + i * 0.032,
      -0.874,
      0.634,
      0.017,
      0.052,
      0.006,
    ).rotation.z = -0.47;
  for (const s of [-1, 1]) {
    bolt(base, s * 0.45, -0.844, 0.635);
    shell(base, plate, s * 0.656, -0.825, 0, 0.165, 0.31, 1.22);
    shell(base, black, s * 0.656, -0.824, 0.611, 0.112, 0.212, 0.036, 0.018);
    shell(base, enamel, s * 0.656, -0.833, 0.639, 0.084, 0.15, 0.025, 0.012);
    for (const z of [-0.48, 0.48])
      shell(base, gunmetal, 0.67 * s, -0.664, z, 0.18, 0.086, 0.105, 0.012);
    box(base, brass, 0, -0.703, s * 0.23, 1.14, 0.05, 0.062);
  }
  box(base, lamp, 0, -0.679, 0.21, 1.08, 0.028, 0.044);
  shell(base, plate, 1.12, -0.82, 0.18, 1.06, 0.185, 0.2);
  shell(base, ceramic, 1.042, -0.82, 0.293, 0.475, 0.16, 0.084);
  for (const s of [-1, 1]) {
    bolt(base, 1.04 + s * 0.18, -0.82, 0.335);
    shell(base, black, s * 0.585, -0.96, 0, 0.075, 0.14, 0.94);
    for (const z of [-0.34, 0, 0.34])
      drum(base, brass, s * 0.744, -0.835, z, 0.051, 0.023, 10).rotation.z =
        Math.PI / 2;
  }
  // Twin clamps, stop plates and a light well underneath the book.
  for (const s of [-1, 1]) {
    shell(base, ceramic, 0.675 * s, -0.842, 0.252, 0.172, 0.275, 0.56, 0.032);
    box(base, black, 0.675 * s, -0.697, 0.354, 0.146, 0.021, 0.266);
    box(base, plate, 0.675 * s, -0.678, 0.338, 0.109, 0.022, 0.27);
    for (let j = 0; j < 5; j++)
      box(
        base,
        black,
        0.675 * s,
        -0.666,
        0.274 + j * 0.028,
        0.095,
        0.008,
        0.009,
      );
    box(base, black, 0.675 * s, -0.834, 0.657, 0.06, 0.094, 0.008);
    bolt(base, 0.675 * s, -0.83, 0.662, 0.019);
    for (const y of [-0.77, -0.935]) {
      box(base, brass, 0.23 * s, y, 0.635, 0.325, 0.006, 0.004);
    }
    bolt(base, s * 0.45, -0.91, 0.635, 0.014);
    box(base, lamp, s * 0.344, -0.675, 0.463, 0.248, 0.02, 0.02);
  }
  box(base, brass, 0, -0.691, 0.407, 0.915, 0.018, 0.09);
  box(base, lamp, 0, -0.677, 0.417, 0.709, 0.014, 0.033);
  for (const side of [-1, 1]) {
    // Guide pins in split collars and a replaceable wear strip at the
    // extreme front of the tray, just below the edge of the book.
    const x = side * 0.532;
    drum(base, gunmetal, x, -0.855, 0.645, 0.039, 0.245, 14);
    drum(base, plate, x, -0.852, 0.645, 0.042, 0.106, 14);
    for (const y of [-0.771, -0.935]) {
      drum(base, brass, x, y, 0.645, 0.046, 0.023, 14);
      box(base, gunmetal, x + side * 0.045, y, 0.634, 0.106, 0.033, 0.074);
    }
    box(base, black, side * 0.274, -0.987, 0.453, 0.46, 0.041, 0.22);
    for (let k = 0; k < 8; k++)
      box(
        base,
        plate,
        side * (0.089 + k * 0.052),
        -1.008,
        0.457,
        0.021,
        0.022,
        0.187,
      );
    box(
      base,
      black,
      side * 0.178,
      -0.85,
      0.633,
      0.005,
      0.144,
      0.004,
    ).rotation.z = -0.45;
    box(
      base,
      black,
      side * 0.031,
      side * 0.065 - 0.85,
      0.633,
      0.356,
      0.005,
      0.005,
    );
    box(base, plate, side * 0.766, -0.841, 0.242, 0.018, 0.128, 0.388);
    box(base, black, side * 0.777, -0.841, 0.242, 0.007, 0.093, 0.352);
    for (let k = 0; k < 8; k++)
      box(
        base,
        gunmetal,
        side * 0.783,
        -0.841,
        0.102 + k * 0.04,
        0.009,
        0.083,
        0.019,
      ).rotation.x = 0.34;
  }
  bake(base, "compact");
  const volume = group(carriage);
  const { texture, write } = engraving();
  // A face plate and two independently hinged backing leaves. Their
  // lower corners pivot on the same binding; a closed book fits the bay.
  const binding = group(volume);
  shell(binding, copper, 0, 0, 0, 1.056, 1.43, 0.045, 0.016);
  box(binding, edge, 0, 0.707, 0.018, 1.01, 0.012, 0.014);
  box(binding, brass, 0, -0.682, 0, 1.116, 0.065, 0.216);
  for (const s of [-1, 1]) {
    box(binding, edge, 0.519 * s, 0, 0, 0.013, 1.382, 0.024);
    box(binding, gunmetal, s * 0.47, -0.676, 0.02, 0.165, 0.081, 0.232);
    box(binding, brass, s * 0.47, -0.667, 0.136, 0.114, 0.037, 0.02);
    box(binding, lamp, s * 0.47, -0.663, 0.15, 0.052, 0.013, 0.011);
    for (let k = 0; k < 6; k++)
      box(
        binding,
        gunmetal,
        s * (0.11 + k * 0.044),
        -0.664,
        0.112,
        0.016,
        0.03,
        0.009,
      );
  }
  bake(binding, "compact");
  const glass = new T.MeshStandardMaterial({
    color: 0xf6860a,
    metalness: 0.39,
    roughness: 0.17,
    emissive: 0x703505,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const leaves = [1, 2].map((i) => {
    const pivot = group(volume, -0.44, -0.636, -i * 0.073);
    const pane = group(pivot, 0.44, 0.636, 0);
    shell(pane, glass, 0, 0, 0, 1.038, 1.4, 0.032, 0.015);
    for (const side of [-1, 1]) {
      box(pane, edge, 0, side * 0.693, 0.011, 1.018, 0.009, 0.016);
      box(pane, edge, 0.51 * side, 0, 0.011, 0.009, 1.382, 0.016);
      box(pane, edge, side * 0.467, 0.625, 0.017, 0.036, 0.006, 0.004);
      box(pane, edge, side * 0.452, 0.646, 0.017, 0.005, 0.044, 0.004);
    }
    // Etch a registration tick and the trace down to the hinge pin.
    for (let k = 0; k < 12; k++)
      box(
        pane,
        edge,
        0.34 - k * 0.024,
        0.65,
        0.017,
        0.004,
        k % 4 ? 0.014 : 0.034,
        0.003,
      );
    box(pane, edge, -0.447, 0.023, 0.017, 0.004, 1.11, 0.004);
    bake(pane, "compact");
    return pivot;
  });
  const sweep = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { open: { value: 0 } },
    vertexShader: `varying vec2 p; varying float shift;
      void main(){
        p=uv;
        vec4 view=modelViewMatrix * vec4(position,1.);
        vec3 eye=normalize(-view.xyz);
        shift=dot(eye,normalize(normalMatrix*vec3(1.,0.,0.)));
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader: `varying vec2 p; varying float shift; uniform float open;
      void main(){
        float cut=p.x+.32*p.y+.28*shift;
        float x=cut-.41;
        float reflection=.075*exp(-36.*x*x)+.093*exp(-1300.*x*x);
        float scan=p.y-open*1.26+.13;
        float highlight=.36*exp(-246.*scan*scan)+.42*exp(-16000.*scan*scan);
        gl_FragColor=vec4(1.,.60,.21,reflection+highlight);
      }`,
  });
  part(volume, new T.PlaneGeometry(1.022, 1.392), sweep, 0, 0, 0.026);
  function unfold(open: number) {
    sweep.uniforms.open.value = open;
    leaves.forEach((leaf, i) => {
      const a = (i + 1) * open;
      leaf.rotation.set(0, a * 0.24, a * 0.153, "YXZ");
    });
  }
  const face = part(
    volume,
    new T.PlaneGeometry(1.022, 1.392),
    new T.MeshBasicMaterial({ map: texture, toneMapped: false }),
    0,
    0,
    0.024,
  );
  const gleam = group(volume);
  glow(gleam, 0, 0.68, 0.04, 1.48, 0.21);
  glow(gleam, 0, -0.65, 0.075, 1.96, 0.45);
  glow(carriage, 0, -0.638, 0.66, 1.53, 0.23);
  for (const side of [-1, 1]) glow(gleam, side * 0.49, 0.01, 0.032, 0.13, 1.73);
  bake(gleam, "compact");
  const locks = bookLocks(volume);
  const arms = rigidCopies(scene, 2, (g) => {
    shell(g, black, 0, 0, 0, 0.346, 0.378, 2.45, 0.08);
    for (const side of [-1, 1]) {
      shell(g, ceramic, side * 0.19, 0, 0, 0.096, 0.424, 2.16, 0.046);
      shell(g, gunmetal, side * 0.24, 0.08, 0, 0.03, 0.076, 0.96, 0.012);
      for (let i = 0; i < 3; i++)
        box(
          g,
          enamel,
          side * 0.242,
          -0.061,
          (i - 1) * 0.078,
          0.012,
          0.112,
          0.045,
        ).rotation.x = -0.38;
      const hose = new T.CatmullRomCurve3(
        [
          [-1.1, 0.1],
          [-0.73, 0.31],
          [0, 0.345],
          [0.73, 0.31],
          [1.1, 0.1],
        ].map(([z, y]) => new T.Vector3(0.076 * side, y, z)),
      );
      part(g, new T.TubeGeometry(hose, 18, 0.046, 8, false), black, 0, 0, 0);
      const tangent = new T.Vector3(),
        axis = new T.Vector3(0, 1, 0);
      // Flexible conduit ribbing follows the hose rather than the link.
      for (let k = 0; k < 22; k++) {
        const t = 0.135 + (0.73 * k) / 21;
        const collar = part(
          g,
          new T.CylinderGeometry(
            0.051,
            0.051,
            k % 7 ? 0.016 : 0.038,
            8,
            1,
            true,
          ),
          k % 7 ? gunmetal : brass,
          0,
          0,
          0,
        );
        hose.getPointAt(t, collar.position);
        hose.getTangentAt(t, tangent);
        collar.quaternion.setFromUnitVectors(axis, tangent);
      }
      for (const z of [-0.74, 0.74]) {
        for (const edge of [-1, 1]) {
          const pin = drum(
            g,
            gunmetal,
            side * 0.242,
            edge * 0.122,
            z,
            0.021,
            0.016,
            8,
          );
          pin.rotation.z = Math.PI / 2;
        }
        box(g, enamel, 0.244 * side, 0, z, 0.009, 0.155, 0.038);
        box(g, gunmetal, 0.242 * side, 0, z * 0.87, 0.008, 0.367, 0.009);
      }
      for (const z of [-0.68, 0.68])
        drum(g, brass, side * 0.076, 0.318, z, 0.057, 0.125, 10).rotation.x =
          Math.PI / 2;
    }
  });
  for (const pivot of arms.pivots) pivot.scale.z = armLength / 2.45;
  const bearings = rigidCopies(scene, 3, (g) => {
    drum(g, gunmetal, 0, 0, 0, 0.335, 0.5, 32).rotation.z = Math.PI / 2;
    for (const s of [-1, 1]) {
      for (const band of [0.066, 0.194]) {
        const belt = group(g, band * s, 0, 0);
        belt.rotation.z = Math.PI / 2;
        ring(belt, brass, 0.335, 0, 0.011);
      }
      const hub = group(g, s * 0.26, 0, 0);
      hub.rotation.z = (-s * Math.PI) / 2;
      drum(hub, ceramic, 0, 0, 0, 0.324, 0.066, 32);
      drum(hub, copper, 0, 0.041, 0, 0.275, 0.041, 32);
      drum(hub, enamel, 0, 0.073, 0, 0.225, 0.051, 32);
      drum(hub, black, 0, 0.1, 0, 0.127, 0.06, 24);
      drum(hub, plate, 0, 0.14, 0, 0.085, 0.04, 8);
      radial(hub, 10, (o) => drum(o, black, 0, 0.036, 0.295, 0.018, 0.02, 6));
      ring(hub, brass, 0.23, 0.094, 0.012);
      drum(hub, gunmetal, 0, 0.162, 0, 0.05, 0.009, 8);
      drum(hub, black, 0, 0.168, 0, 0.033, 0.006, 6);
      drum(hub, plate, 0, 0.106, 0, 0.158, 0.014, 28);
      radial(hub, 8, (o, i) => {
        drum(o, gunmetal, 0, 0.102, 0.194, 0.017, 0.014, 6);
        box(o, i % 2 ? plate : brass, 0, 0.114, 0.14, 0.012, 0.006, 0.023);
      });
      radial(hub, 14, (o) =>
        box(o, plate, 0, -0.266, 0.338, 0.023, 0.084, 0.011),
      );
    }
  });
  function syncArm() {
    arms.update();
    bearings.update();
  }
  return {
    carriage,
    write,
    volume,
    locks,
    footprint,
    links: arms.pivots,
    joints: bearings.pivots,
    face,
    syncArm,
    unfold,
  };
}
