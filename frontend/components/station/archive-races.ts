import * as T from "three";
import { fixLocal, group, part } from "./parts";
import { packPosition } from "./plaza-batches";

// Unwrap one eighth of the bearing. Each row gives distance around the
// saddle, outward reach and half height. Narrow bronze necks rise into
// enamel shoulders and a wide, chamfered lock at the centre of the bay.
const sweep = [
  [0, 0.046, 0.048],
  [0.136, 0.046, 0.048],
  [0.187, 0.081, 0.074],
  [0.34, 0.081, 0.074],
  [0.406, 0.137, 0.102],
  [0.594, 0.137, 0.102],
  [0.66, 0.081, 0.074],
  [0.813, 0.081, 0.074],
  [0.864, 0.046, 0.048],
  [1, 0.046, 0.048],
];

// Eight perimeter strips, with a sharp normal either side of a bevel.
// Store a local angular coordinate, width and finish for each vertex.
// Position packing happens once, before the hinge starts to rotate.
function bearing(radius: number) {
  const shutter = [
    0, 2, 1, 1, 2, 3, 4, 5, 6, 6, 5, 7,
    0, 1, 4, 4, 1, 5, 2, 6, 3, 3, 6, 7,
    0, 4, 2, 2, 4, 6, 1, 3, 5, 5, 3, 7,
  ];
  const count = 8 * (sweep.length * 16 + 16);
  const xyz = new Float32Array(count * 3);
  const normals = new Int8Array(count * 3);
  const dial = new Uint8Array(count * 3);
  const index = new Uint16Array(8 * ((sweep.length - 1) * 8 * 6 + 2 * shutter.length));
  let v = 0,
    k = 0;
  const inner = radius - 0.098;
  const diagonal = Math.SQRT1_2;
  // Radius and elevation normals, then the index of the surface finish.
  const strips = [
    [diagonal, -diagonal, 3],
    [1, 0, 1],
    [diagonal, diagonal, 3],
    [0, 1, 2],
    [-diagonal, diagonal, 3],
    [-1, 0, 0],
    [-diagonal, -diagonal, 3],
    [0, -1, 2],
  ];
  const rows = sweep.map(([, extension, h]) => {
    const outer = radius + extension;
    const cut = 0.37 * h;
    return [
      [outer - cut, -h],
      [outer, cut - h],
      [outer, h - cut],
      [outer - cut, h],
      [inner + cut, h],
      [inner, h - cut],
      [inner, cut - h],
      [inner + cut, -h],
    ];
  });
  // Tilt the lighting normal up the ramps of each lock. Compute the
  // derivative once per profile. At a bay boundary both rows are level.
  const normalsByRow = rows.map((section, j) => {
    const from = Math.max(0, j - 1);
    const to = Math.min(rows.length - 1, j + 1);
    const arc = (sweep[to][0] - sweep[from][0]) * (Math.PI / 4);
    return strips.map(([nr, ny], i) => {
      const [r0, y0] = rows[from][i];
      const [r1, y1] = rows[to][i];
      const slope = (nr * (r0 - r1) + ny * (y0 - y1)) / (section[i][0] * arc);
      const unit = 127 / Math.sqrt(1 + slope * slope);
      return [nr * unit, ny * unit, slope * unit];
    });
  });
  for (let sector = 0; sector < 8; sector++) {
    for (let j = 0; j < sweep.length; j++) {
      const u = sweep[j][0];
      const section = rows[j];
      const angle = ((sector + u) % 8) * (Math.PI / 4);
      const x = Math.sin(angle);
      const z = Math.cos(angle);
      for (let i = 0; i < 8; i++) {
        const [nr, ny, tangent] = normalsByRow[j][i];
        if (j) {
          // Winding follows the tangent, then the section. The last
          // vertex of each sector coincides with the next sector's first.
          index[k++] = v - 16;
          index[k++] = v;
          index[k++] = v - 15;
          index[k++] = v - 15;
          index[k++] = v;
          index[k++] = v + 1;
        }
        for (let side = 0; side < 2; side++, v++) {
          const [r, y] = section[(i + side) % 8];
          const offset = 3 * v;
          xyz[offset] = x * r;
          xyz[offset + 1] = y;
          xyz[offset + 2] = z * r;
          normals[offset] = Math.round(x * nr + z * tangent);
          normals[offset + 1] = Math.round(ny);
          normals[offset + 2] = Math.round(z * nr - x * tangent);
          dial[offset] = Math.round(u * 255);
          dial[offset + 1] = side * 255;
          dial[offset + 2] = strips[i][2] + (sector % 4 ? 0 : 4);
        }
      }
    }
    // Two captive shutters ride tangent to the flat face of each
    // lock. Their bases stay buried in the saddle at both travel stops.
    // Encode travel in steps of 1/2048 metre in the two unused dial
    // channels so the whole mechanism moves without instance uploads.
    const a = (sector + 0.5) * (Math.PI / 4);
    const x = Math.sin(a);
    const z = Math.cos(a);
    const [edge, reach] = sweep[4];
    const base = (radius + reach) * Math.cos((0.5 - edge) * (Math.PI / 4));
    for (const hand of [-1, 1]) {
      const center = hand * radius * 0.025;
      const slide = hand * radius * 0.034;
      const start = v;
      for (let corner = 0; corner < 8; corner++, v++) {
        const top = corner >= 4;
        const dx = corner & 1 ? 1 : -1;
        const dy = corner & 2 ? 1 : -1;
        const along = center + dx * radius * (top ? 0.0165 : 0.021);
        const r = base + (top ? 0.031 : -0.017);
        const offset = v * 3;
        xyz[offset] = r * x + along * z;
        xyz[offset + 1] = dy * (top ? 0.049 : 0.077);
        xyz[offset + 2] = r * z - along * x;
        const nr = top ? 114 : -42;
        const tangent = (top ? 45 : 102) * dx;
        normals[offset] = Math.round(nr * x + tangent * z);
        normals[offset + 1] = dy * (top ? 33 : 63);
        normals[offset + 2] = Math.round(nr * z - tangent * x);
        dial[offset] = 128 + Math.round(slide * z * 2048);
        dial[offset + 1] = 128 - Math.round(slide * x * 2048);
        dial[offset + 2] = top ? 9 : 8;
      }
      for (const id of shutter) index[k++] = start + id;
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(xyz, 3));
  geo.setAttribute("normal", new T.BufferAttribute(normals, 3, true));
  geo.setAttribute("dial", new T.BufferAttribute(dial, 3));
  geo.setIndex(new T.BufferAttribute(index, 1));
  return geo;
}

// Both bearings share one material. The markings and inset lamps ride
// their own moving metal, even when the camera looks through the spindle.
export function races(scene: T.Scene, charge: { value: number }) {
  const engagement = new T.Uniform(0);
  const alloy = new T.MeshStandardMaterial({
    roughness: 0.32,
    metalness: 0.57,
  });
  alloy.onBeforeCompile = (shader) => {
    shader.uniforms.coupling = engagement;
    shader.uniforms.proximity = charge;
    shader.vertexShader =
      "attribute vec3 dial; varying vec4 gauge; uniform float coupling,proximity;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        if (dial.z>=8.) {
          float slide=smoothstep(0.,1.,.62*proximity+.38*coupling);
          vec3 axle=modelMatrix[0].xyz;
          transformed.xz+=(dial.xy-128.)*(slide/2048.)*inversesqrt(dot(axle,axle));
          gauge=vec4(.39,.5,3.,0.);
        } else gauge=vec4(dial.xy/255.,mod(dial.z,4.),step(4.,dial.z));`,
      );
    shader.fragmentShader =
      `varying vec4 gauge;
      uniform float coupling,proximity;
      float inside(float x,float w,float aa){
        return 1.-smoothstep(w-aa,w+aa,x);
      }
      ` +
      shader.fragmentShader
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
          vec2 aa=clamp(.65*fwidth(gauge.xy),vec2(.001),vec2(.19,.38));
          float u=abs(gauge.x-.5), v=abs(gauge.y-.5);
          float lock=inside(u,.137,aa.x);
          float sleeve=inside(u,.332,aa.x)-lock;
          float inner=1.-step(.5,gauge.z);
          float bevel=step(2.5,gauge.z);
          float wide=1.-inner-bevel;
          float detail=1.-smoothstep(.024,.091,aa.x);
          vec3 bronze=vec3(.62,.214,.055);
          vec3 enamel=mix(vec3(.93,.806,.624),vec3(.98,.127,.013),gauge.w);
          vec3 iron=vec3(.022,.044,.069);
          vec3 finish=mix(bronze,iron,lock);
          finish=mix(finish,enamel,sleeve);
          // The chamfer catches a continuous line of polished brass.
          finish=mix(finish,vec3(.93,.51,.162),bevel*.89);
          finish*=1.-.37*v;
          float rim=inside(abs(v-.382),.026,aa.y)*wide;
          float joint=inside(abs(u-.286),.012,aa.x)*wide;
          float seam=inside(abs(u-.15),.009,aa.x)*wide;
          finish=mix(finish,iron,clamp(joint+seam+rim,0.,1.)*detail);
          // Long and short graduations in the gaps between the plates.
          float tick=inside(abs(fract(gauge.x*22.+.5)-.5),.14,aa.x*22.);
          float major=inside(abs(fract((.5-u)*5.5+.5)-.5),.09,aa.x*5.5);
          tick*=smoothstep(.325,.356,u)*inside(v,.14+.18*major,aa.y)*detail*wide;
          float socket=inside(v,.296,aa.y)*lock*wide;
          diffuseColor.rgb=mix(finish,iron,max(socket,tick));
          roughnessFactor+=.12*sleeve-.108*bevel;
          // Each pair of contacts illuminates towards the centre of
          // the lock as the races level and the jaws release.
          float band=inside(v,.112,aa.y);
          float slot=inside(u+v*.14,.092,aa.x+.14*aa.y);
          float status=slot*band*wide;
          float pilot=inside(abs(u-.223),.04,aa.x)*band*wide;
          float rail=inside(v,.217,aa.y)*inner;
          float on=smoothstep(.55-u,.85-u,coupling);
          vec3 lamp=mix(vec3(1.,.46,.094),vec3(.113,.8,1.),on);
          totalEmissiveRadiance+=lamp*(status*2.8+pilot*.8+rail*1.9)*
            (1.+.35*proximity);
          totalEmissiveRadiance+=lamp*(.12*socket+.32*inner+.048*tick);
          totalEmissiveRadiance+=vec3(.59,.43,.27)*status*inside(u,.029,aa.x);
          `,
        )
        .replace(
          "#include <metalnessmap_fragment>",
          `#include <metalnessmap_fragment>
          metalnessFactor+=.19*bevel-.38*sleeve;`,
        )
        .replace(
          "#include <opaque_fragment>",
          `vec3 view=normalize(vViewPosition);
          float edge=1.-max(dot(view,normal),0.);
          vec3 reflection=reflect(-view,normal)*mat3(viewMatrix);
          float stripe=abs(reflection.y+.16*reflection.x-.31);
          float sky=1.-smoothstep(.025,.23,stripe);
          outgoingLight+=diffuseColor.rgb*(.104+.37*edge*edge);
          outgoingLight+=vec3(.155,.193,.248)*sky*(.31+bevel+metalnessFactor);
          outgoingLight+=bevel*vec3(.095,.035,.007);
          #include <opaque_fragment>`,
        );
  };
  function rotor(radius: number, name: string) {
    const axis = group(scene);
    axis.name = name;
    const wheel = part(axis, bearing(radius), alloy, 0, 0, 0);
    packPosition(wheel);
    // Packing measures the rest pose. Include the tangential stroke
    // when the frustum grazes the outer edge of a moving catch.
    const travel = (radius * 0.034 + 0.0004) / wheel.scale.x;
    wheel.geometry.boundingSphere!.radius += travel;
    wheel.geometry.boundingBox!.expandByScalar(travel);
    fixLocal(wheel);
    return axis;
  }
  return {
    inner: rotor(1.13, "Archive inner race"),
    outer: rotor(1.58, "Archive outer race"),
    engagement,
  };
}
