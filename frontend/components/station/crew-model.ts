import * as T from "three";
import { deckY } from "./deck-bounds";
import { halfStride, promenadeLeg, sole, treadDepth } from "./crew-step";
import { fixLocal } from "./parts";
import { uploadPanels } from "./crew-sheet";
import {
  binding,
  carryProfile,
  crewCloth,
  forearm,
  gaiter,
  jacket,
  leather,
  marine,
  oxblood,
  plain,
  pleats,
} from "./crew-cloth";
import { crewShadow } from "./crew-shadow";
import { fadeCrew, figure, shadow as shadowLayer } from "./crew-view";
import { crewProfiles } from "./crew-profiles";
import { crewHeads, portraitScale, portraitY } from "./crew-head";

const ink = 0x252432,
  navy = 0x394153,
  linen = 0xffefd4,
  gold = 0xffb643;
const hemLength = 0.412,
  hemDrop = 0.174; // waistband to the centre of the inverted panel
const bagWidth = 0.25,
  bagHeight = 0.175,
  bagDepth = 0.12,
  bagRoll = -0.076;

// Follow the shoulder with a short lag and lift the bottom at footfall.
// Rz(roll) Rx(pitch) Ry(π) turns the clasp out. Offset by half the local
// Y axis so the top centre stays on the belt, even when a step wraps.
function swingBag(bag: T.Matrix4, weight: number, swing: number) {
  const s = bagRoll + 0.105 * weight - 0.046 * swing;
  const c = Math.sqrt(1 - s * s);
  const lift = 0.046 + 0.144 * swing * swing;
  const flat = Math.sqrt(1 - lift * lift);
  const dx = -bagHeight * s * flat,
    dy = bagHeight * c * flat,
    dz = bagHeight * lift;
  bag.set(
    -bagWidth * c, dx, -bagDepth * s * lift, -0.098 - dx / 2,
    -bagWidth * s, dy, bagDepth * c * lift, 0.2 - dy / 2,
    0, dz, -bagDepth * flat, -0.151 - dz / 2,
    0, 0, 0, 1,
  );
}

const supportHip = [-0.031, 0.035, -0.024];
const armSwing = [0.29, 0.39, 0.34, 0.32];
const uniforms = [
  // jacket, trim, skin, hair, height scale
  [0x157d7c, 0x73e1cc, 0xec996e, 0x462532, 0.98],
  [0xe58c24, 0xffd16a, 0xba7152, 0x282038, 1.015],
  [0x9e385f, 0xff977c, 0xffcdb1, 0xd5c3ed, 1],
  [linen, 0x287992, 0xe99e71, 0x44262a, 0.97],
  [0x5379ab, 0xffad52, 0x75412f, 0x1f1724, 1.03],
  [0xf3d9ab, 0x9f4541, 0xb96843, 0x2b2132, 1],
  [0x478778, 0xffcf77, 0xf6b386, 0x963c23, 0.955],
];

function joint(parent: T.Object3D, x: number, y: number, z: number) {
  const node = new T.Object3D();
  node.position.set(x, y, z);
  parent.add(node);
  return node;
}

// The free elbow needs only a pitch.
// Write the local matrix once and let the parent propagate its world pose.
function hinge(node: T.Object3D, angle: number) {
  node.matrixAutoUpdate = false;
  node.matrix.makeRotationX(angle).setPosition(node.position);
}

// Rigid accessories have an affine local transform. Most use only
// translation and scale. Write the result directly into the visible
// instance slot, including the homogeneous row of each matrix.
export function placePart(
  out: Float32Array,
  slot: number,
  parent: T.Matrix4,
  local: T.Matrix4,
  aligned: boolean,
) {
  const a = parent.elements,
    b = local.elements,
    i = slot * 16;
  if (aligned) {
    // Keep zeroes unsigned, matching the full dot product byte for byte.
    out[i] = a[0] * b[0] + 0;
    out[i + 1] = a[1] * b[0] + 0;
    out[i + 2] = a[2] * b[0] + 0;
    out[i + 4] = a[4] * b[5] + 0;
    out[i + 5] = a[5] * b[5] + 0;
    out[i + 6] = a[6] * b[5] + 0;
    out[i + 8] = a[8] * b[10] + 0;
    out[i + 9] = a[9] * b[10] + 0;
    out[i + 10] = a[10] * b[10] + 0;
  } else {
    for (let k = 0; k < 3; k++) {
      const x = a[k],
        y = a[k + 4],
        z = a[k + 8];
      out[i + k] = x * b[0] + y * b[1] + z * b[2];
      out[i + 4 + k] = x * b[4] + y * b[5] + z * b[6];
      out[i + 8 + k] = x * b[8] + y * b[9] + z * b[10];
    }
  }
  out[i + 12] = a[0] * b[12] + a[4] * b[13] + a[8] * b[14] + a[12];
  out[i + 13] = a[1] * b[12] + a[5] * b[13] + a[9] * b[14] + a[13];
  out[i + 14] = a[2] * b[12] + a[6] * b[13] + a[10] * b[14] + a[14];
  out[i + 3] = out[i + 7] = out[i + 11] = 0;
  out[i + 15] = 1;
}

// Uniform cuffs are solid colours. The side needs no UV seam and
// each planar cap can use the first rim vertex instead of a centre.
// Keep a separate rim for the flat normal, including the goggles.
function cuff(sides: number) {
  const position: number[] = [],
    normal: number[] = [],
    tri: number[] = [];
  const top = 2 * sides,
    bottom = 3 * sides;
  for (let ring = 0; ring < 4; ring++) {
    const y = ring % 2 === 0 ? 1 : -1;
    for (let i = 0; i < sides; i++) {
      const angle = (i * 2 * Math.PI) / sides;
      const x = Math.sin(angle),
        z = Math.cos(angle);
      position.push(x * 0.5, y * 0.5, z * 0.5);
      if (ring < 2) normal.push(x, 0, z);
      else normal.push(0, y, 0);
    }
  }
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    tri.push(i, i + sides, next, i + sides, next + sides, next);
    if (i > 0 && next !== 0)
      tri.push(top, top + i, top + next, bottom, bottom + next, bottom + i);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  g.setIndex(tri);
  return g;
}

// Rigid joints live off scene. Group the parts by shape across the entire
// crowd so a cuff costs one extra matrix, independent of its colour.
export function crewModel(
  scene: T.Object3D,
  count: number,
  slope?: T.Vector2,
  deck?: T.Texture | null,
  sunStrength?: T.Uniform<number>,
  wind?: T.Uniform<T.Vector2>,
) {
  const fabric = new T.MeshStandardMaterial({ roughness: 0.82 });
  const shade = crewShadow(count, slope, deck, sunStrength),
    patch = shade.geometry;
  // Soft shoulders, full through the upper sleeve and narrower at the wrist.
  function sleeve(sides: number) {
    const tailored = new T.LatheGeometry(
      [
        new T.Vector2(0, -0.5),
        new T.Vector2(0.347, -0.436),
        new T.Vector2(0.5, 0.158),
        new T.Vector2(0.365, 0.438),
        new T.Vector2(0, 0.5),
      ],
      sides,
    );
    // Both ends close at a single point. Drop the repeated triangles on
    // the axis before instancing sleeves, hands, boots and trouser legs.
    tailored.setIndex(
      Array.from(tailored.index!.array).filter((_, k) => {
        const tri = Math.floor(k / 3) % 8;
        return tri !== 0 && tri !== 7;
      }),
    );
    tailored.setAttribute("parcel", carryProfile(sides));
    return tailored;
  }
  // Balance the largest inward and outward silhouette changes relative
  // to the six-sided profile. Keep heights, UV seams and hinges unchanged.
  function remote(g: T.BufferGeometry) {
    return g.scale(1.073, 1, 1.073);
  }
  const sleeves = crewProfiles(sleeve(8), sleeve(6), remote(sleeve(4)));
  const tailored = sleeves.geometry;
  const bands = crewProfiles(cuff(8), cuff(6), remote(cuff(4)));
  const heads = crewHeads(count, wind);
  const shapes = [
    new T.BoxGeometry(),
    heads.geometry,
    bands.geometry,
    tailored,
    patch,
  ];
  const totals = shapes.map(() => 0);
  const mount = new T.Object3D();
  function makePerson(i: number) {
    const [coat, trim, skin, hair, size] = uniforms[i % uniforms.length];
    const root = new T.Object3D();
    root.scale.setScalar(size);
    const hips = joint(root, 0, 0, 0);
    const chest = joint(hips, 0, 0, 0);
    const head = joint(chest, 0, 0.619, 0.01);
    // Scale the entire head hinge so the goggles and hairpins follow it.
    head.scale.setScalar(0.923);
    const parts: {
      shape: number;
      slot: number;
      parent: T.Object3D;
      local: T.Matrix4;
      aligned: boolean;
      color: number;
      tile: number;
    }[] = [];
    // Keep both lists in the same order and share their joints and slots.
    // At island distances skip only narrow accents, never the silhouette,
    // glasses lenses, props, faces or shadow casters.
    const outline: typeof parts = [];
    function primitive(shape: number, fine = false) {
      return (
        parent: T.Object3D,
        color: number,
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        d: number,
        roll = 0,
        pitch = 0,
        tile = plain,
      ) => {
        // Rigid trim needs only a local transform. Keep it out of the
        // skeleton traversal and compose directly into the instance bank.
        mount.position.set(x, y, z);
        mount.scale.set(w, h, d);
        mount.rotation.set(pitch, 0, roll);
        mount.updateMatrix();
        totals[shape]++;
        const local = mount.matrix.clone();
        parts.push({
          shape,
          slot: 0,
          parent,
          local,
          aligned: roll === 0 && pitch === 0,
          color,
          tile,
        });
        if (!fine) outline.push(parts[parts.length - 1]);
        return local;
      };
    }
    const box = primitive(0),
      detail = primitive(0, true),
      piping = primitive(2, true),
      portrait = primitive(1),
      oval = primitive(3),
      band = primitive(2),
      cut = primitive(3),
      shadow = primitive(4);
    shadow(root, 0xffffff, 0, 0, 0, 1, 1, 1);
    const fitted = i === 0 || i === 2 || i === 3 || i === 6;
    const width = fitted ? 0.392 : 0.46;
    const neck = fitted ? 0.104 : 0.128;
    // Repeat the wearer's cuff on the rolled sleeve above the elbow.
    const sleeve = i < 3 ? i + 4 : forearm + (i % uniforms.length);
    // One continuous panel, including the embroidered edge. Pivot at the
    // waistband rather than moving the feet when a guide shifts weight.
    const flare = fitted ? 0.493 : 0.541;
    let hem: T.Matrix4 | undefined;
    if (i < 3) {
      hem = cut(
        hips,
        coat,
        0,
        0.095 - hemDrop,
        0,
        flare,
        hemLength,
        0.359,
        Math.PI,
        0,
        pleats,
      );
    } else cut(hips, navy, 0, 0, 0, width * 0.842, 0.302, 0.223);
    // Tuck the jacket into the belt even as the shoulders counter-rotate.
    cut(
      chest,
      0xffffff,
      0,
      0.326,
      0,
      width,
      0.542,
      0.292,
      0,
      0,
      jacket(i % uniforms.length),
    );
    // The belt and its pouch stay with the hips when the wearer turns.
    band(hips, ink, 0, 0.095, 0, width * 0.92, 0.058, 0.286);
    detail(hips, gold, 0, 0.095, 0.144, 0.063, 0.04, 0.018);
    detail(hips, ink, 0, 0.095, 0.154, 0.041, 0.02, 0.007);
    band(chest, skin, 0, 0.611, 0, neck, 0.193, neck);
    band(chest, ink, 0, 0.559, -0.008, 0.181, 0.077, 0.178);
    piping(chest, trim, 0, 0.585, -0.008, 0.186, 0.012, 0.184);
    // Only the three stationary guides need a raised brooch. The four
    // passing commuters wear the same enamel insignia on the jacket sheet.
    if (i < 3) {
      box(chest, gold, 0, 0.507, 0.134, 0.052, 0.052, 0.046, Math.PI / 4);
      detail(chest, coat, 0, 0.507, 0.161, 0.035, 0.035, 0.014, Math.PI / 4);
    }

    // The sculpt and its portrait share the same hinge as the headgear.
    const scale = portraitScale(i);
    portrait(head, 0xffffff, 0, portraitY, 0, scale, scale, scale);
    if (i === 0 || i === 3) {
      // Lacquer pins anchor the looped bun above the nape.
      oval(head, hair, 0, 0.316, -0.157, 0.204, 0.196, 0.184);
      piping(head, gold, 0, 0.28, -0.154, 0.212, 0.019, 0.19);
      if (!i) {
        box(head, gold, 0, 0.32, -0.138, 0.502, 0.012, 0.018, 0.27);
        detail(
          head,
          gold,
          0.247,
          0.388,
          -0.134,
          0.031,
          0.031,
          0.024,
          Math.PI / 4,
        );
        detail(head, trim, 0.247, 0.339, -0.13, 0.016, 0.065, 0.016, -0.1);
      }
    } else if (i === 2) {
      for (const side of [-1, 1]) {
        box(
          head,
          gold,
          side * 0.156,
          0.203,
          0.113,
          0.044,
          0.044,
          0.013,
          Math.PI / 4,
        );
        detail(
          head,
          0x724797,
          side * 0.156,
          0.203,
          0.122,
          0.023,
          0.023,
          0.013,
          Math.PI / 4,
        );
      }
    } else if (i === 5) {
      band(head, ink, 0, 0.286, 0, 0.371, 0.093, 0.378);
      oval(head, trim, 0, 0.342, 0, 0.393, 0.142, 0.411);
      oval(head, trim, 0, 0.251, 0.168, 0.32, 0.025, 0.227);
      for (const k of [-1, 0, 1])
        detail(
          head,
          gold,
          k * 0.02,
          0.295,
          0.191 - Math.abs(k) * 0.007,
          0.011,
          0.035,
          0.006,
          -0.46,
        );
    }
    if (i === 0) {
      // A russet cloth binding with gilded spine and a ribbon bookmark.
      detail(head, gold, 0, 0.148, 0.165, 0.032, 0.007, 0.006);
      const book = joint(chest, -0.0624, 0.305, 0.175);
      book.rotation.set(0, 0.16, -0.14);
      fixLocal(book);
      cut(book, 0xffffff, 0, 0, 0, 0.216, 0.277, 0.085, 0, 0, binding);
      detail(book, trim, 0.065, -0.138, 0.021, 0.023, 0.062, 0.006);

      // Both elbow angles are fixed in chest space. Fit the palm to the
      // cover instead of driving the cuff through the book. The shared
      // hinge keeps the fingertips on the leather through a full bow.
      oval(book, skin, 0.05, -0.078, 0.069, 0.102, 0.084, 0.053, -0.2);
      oval(book, skin, 0.039, -0.041, 0.06, 0.025, 0.068, 0.029, 0.76);
      const knuckles = joint(book, 0.021, -0.077, 0.061);
      knuckles.rotation.y = -0.175;
      fixLocal(knuckles);
      for (let k = 0; k < 4; k++) {
        const length = [0.072, 0.08, 0.074, 0.057][k];
        const width = 0.024 - k * 0.0014;
        oval(
          knuckles, skin, 0.012 - length / 2, (1.5 - k) * 0.018, 0,
          width, length, 0.024, -1.74 + k * 0.072,
        );
      }
    } else if (i === 1) {
      band(head, ink, 0, 0.278, 0, 0.383, 0.048, 0.37);
      // Brass lugs fasten the housings to the band.
      for (const side of [-1, 1])
        detail(head, gold, side * 0.147, 0.274, 0.156, 0.031, 0.022, 0.028);
      cut(
        hips, 0xffffff, 0.136, 0.08, 0.15,
        0.148, 0.154, 0.095, -0.04, 0, oxblood,
      );
    } else if (i === 2) {
      // Brass binoculars on a dark neck strap.
      box(chest, gold, 0, 0.29, 0.214, 0.16, 0.031, 0.043);
    }
    // Keep a full local transform for the two hinged bags. The initial
    // roll also keeps them out of the axis-aligned instance fast path.
    let satchel: T.Matrix4 | undefined;
    if (i === 3 || i === 5)
      satchel = cut(
        hips, 0xffffff, -0.104, 0.113, -0.153,
        bagWidth, bagHeight, bagDepth, bagRoll, 0, i === 3 ? marine : oxblood,
      );
    const limbs = [-1, 1].map((s) => {
      oval(head, skin, s * 0.141, 0.134, 0, 0.053, 0.074, 0.041);
      if (i === 1) {
        band(
          head,
          ink,
          s * 0.075,
          0.274,
          0.176,
          0.134,
          0.066,
          0.134,
          0,
          Math.PI / 2,
        );
      } else if (i === 2) {
        box(chest, ink, s * 0.092, 0.438, 0.16, 0.022, 0.26, 0.023, -s * 0.21);
        band(chest, ink, s * 0.065, 0.275, 0.211, 0.116, 0.186, 0.114);
        band(chest, gold, s * 0.065, 0.202, 0.211, 0.122, 0.033, 0.12);
        box(
          head,
          gold,
          s * 0.146,
          0.1,
          0.026,
          0.023,
          0.023,
          0.019,
          Math.PI / 4,
        );
      }
      if (i === 0) {
        // The wire fronts ride the portrait. Keep the temples in relief.
        detail(head, gold, s * 0.13, 0.149, 0.082, 0.006, 0.007, 0.12, 0, 0.04);
        detail(head, gold, s * 0.132, 0.149, 0.14, 0.023, 0.009, 0.008);
      } else if (i === 4 || i === 6) {
        oval(head, ink, s * 0.141, 0.151, 0, 0.084, 0.127, 0.122);
        oval(head, trim, s * 0.17, 0.151, 0, 0.042, 0.087, 0.089);
      }
      const thigh = joint(hips, s * (fitted ? 0.088 : 0.099), 0, 0);
      const calf = joint(thigh, 0, -0.425, 0);
      const shoe = joint(calf, 0, -0.425, 0);
      // promenadeLeg writes these rigid local matrices directly.
      thigh.matrixAutoUpdate = false;
      calf.matrixAutoUpdate = false;
      shoe.matrixAutoUpdate = false;
      // Only the commuters need a full upper leg through their stride.
      if (i < 3)
        cut(thigh, navy, 0, -0.28, 0, fitted ? 0.151 : 0.17, 0.408, 0.168);
      else cut(thigh, navy, 0, -0.205, 0, fitted ? 0.172 : 0.19, 0.544, 0.2);
      // The gaiter follows the shin, the boot rolls with the foot.
      cut(
        calf,
        0xffffff,
        0,
        -0.189,
        -0.011,
        fitted ? 0.137 : 0.154,
        0.541,
        fitted ? 0.157 : 0.177,
        0,
        0,
        gaiter + (i % uniforms.length),
      );
      // One curved boot reaches both ground pivots. Its bottom ring
      // spans local z = ±0.5 at y = -0.5, including on the far profile.
      const height = 0.142;
      cut(
        shoe,
        0xffffff,
        0,
        height / 2 - treadDepth,
        sole.center,
        fitted ? 0.137 : 0.154,
        height,
        sole.length,
        0,
        0,
        leather,
      );
      const arm = joint(chest, s * width * 0.466, 0.472, 0);
      const elbow = joint(arm, 0, -0.287, 0);
      const thick = fitted ? 0.137 : 0.159;
      cut(
        arm,
        0xffffff,
        0,
        -0.114,
        0,
        thick,
        0.446,
        thick * 1.047,
        0,
        0,
        sleeve,
      );
      cut(
        elbow,
        0xffffff,
        0,
        -0.129,
        0,
        thick * 0.78,
        0.345,
        thick * 0.891,
        0,
        0,
        forearm + (i % uniforms.length),
      );
      if (i === 2 && s === 1) {
        // The observer curls her fingers around the binocular strap.
        const palm = joint(elbow, 0, -0.296, 0.002);
        palm.rotation.z = -0.14;
        fixLocal(palm);
        oval(palm, skin, 0, 0, 0, 0.061, 0.096, 0.095);
        for (let k = 0; k < 4; k++) {
          const finger = joint(palm, 0, -0.035, (1.5 - k) * 0.021);
          finger.rotation.z = -0.25 - 0.07 * k;
          fixLocal(finger);
          const span = [0.047, 0.055, 0.05, 0.036][k];
          box(finger, skin, 0, -span / 2, 0, 0.026, span, 0.018);
          detail(
            finger,
            skin,
            -0.011,
            -span - 0.006,
            0,
            0.019,
            0.035,
            0.017,
            -0.94,
          );
        }
        oval(palm, skin, -0.024, -0.002, 0.041, 0.033, 0.071, 0.035, -0.83);
      } else if (i !== 0 || s !== 1) {
        const glove = i === 1 ? ink : skin;
        // Turn in at the little finger. The thumb follows the same
        // elbow and drops out with the other fine accents at distance.
        oval(
          elbow,
          glove,
          -s * 0.011,
          -0.334,
          0.008,
          0.05,
          0.152,
          0.077,
          -s * 0.275,
          0.15,
        );
        detail(
          elbow,
          glove,
          -s * 0.023,
          -0.323,
          0.041,
          0.02,
          0.057,
          0.022,
          -s * 0.41,
          -0.16,
        );
      }
      // Arms holding a book, a tool or binoculars stay fixed relative to the chest.
      let held = true;
      if (i === 0 && s === 1) {
        // The wrist reaches (0.085, -0.077, 0.084) in book space.
        arm.rotation.set(-0.65, 0, 0.42);
        elbow.rotation.set(-1.675, -1.428, 0, "YXZ");
      } else if (i === 1 && s === -1) {
        arm.rotation.set(0.33, 0, -0.6);
        elbow.rotation.set(-1.52, 0.72, 0, "YXZ");
      } else if (i === 2 && s === 1) {
        arm.rotation.set(-0.21, 0, 0.3);
        elbow.rotation.set(-2.14, -0.41, 0, "YXZ");
      } else held = false;
      if (held) {
        fixLocal(arm);
        fixLocal(elbow);
      }
      return { s, thigh, calf, shoe, arm, elbow, held };
    });
    // When a guide breathes or nods on the spot the legs, belt and
    // pouch keep their slots. A change in visibility forces a full write.
    function followsTorso(part: (typeof parts)[number]) {
      if (part.parent === hips) return part.local === hem;
      for (const limb of limbs)
        if (
          part.parent === limb.thigh ||
          part.parent === limb.calf ||
          part.parent === limb.shoe
        )
          return false;
      return true;
    }
    return {
      root,
      hips,
      upper: hem ? parts.filter(followsTorso) : parts,
      upperOutline: hem ? outline.filter(followsTorso) : outline,
      feetChanged: true,
      chest,
      head,
      parts,
      hem,
      satchel,
      flare,
      // Rest on one leg, opposite the book or binoculars. Keep a different
      // swing in the shoulders even when two people share the same path.
      support: supportHip[i] ?? 0,
      swingArc: armSwing[i - 3] ?? 0.33,
      full: parts,
      outline,
      limbs,
      size,
      radiansPerMetre: Math.PI / (halfStride * size),
      time: NaN,
      stride: 0,
      walk: 0,
      attention: 0,
      greeting: 0,
      glance: 0,
      coverage: 255,
      layers: 0,
    };
  }

  const people = Array.from({ length: count }, (_, i) => makePerson(i));
  const cloth = crewCloth(tailored, totals[3], uniforms);
  const fades = shapes.map((geometry, i) => {
    const coverage = new T.InstancedBufferAttribute(
      new Uint8Array(totals[i]).fill(255),
      1,
      true,
    );
    coverage.setUsage(T.DynamicDrawUsage);
    geometry.setAttribute("crewAlpha", coverage);
    return coverage;
  });
  const changed = shapes.map(() => false);
  for (const paint of [fabric, heads.material, cloth.material, shade.material])
    fadeCrew(paint, paint === shade.material);
  const batches = shapes.map((geometry, i) => {
    const batch = new T.InstancedMesh(
      geometry,
      geometry === patch
        ? shade.material
        : geometry === heads.geometry
          ? heads.material
          : geometry === tailored
            ? cloth.material
            : fabric,
      totals[i],
    );
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    batch.frustumCulled = false;
    fixLocal(batch);
    scene.add(batch);
    return batch;
  });
  // Pack visible figures in a stable order. Submitting a zero scale
  // matrix for an invisible body still runs every vertex shader.
  // Only the boxes and cylindrical trim change membership on a detail
  // switch. Keep face tiles, sleeves and shadows in their original slots.
  const trimLayer = 4;
  const layersByShape = [
    figure | trimLayer,
    figure,
    figure | trimLayer,
    figure,
    shadowLayer,
  ];
  let repack = figure | shadowLayer;
  const paint = new T.Color();
  let posed = 0,
    faded = 0;
  function hide(index: number) {
    repack |= people[index].layers;
    people[index].layers = 0;
  }
  function pose(
    index: number,
    x: number,
    z: number,
    yaw: number,
    stride: number,
    walk: number,
    attention: number,
    time: number,
    opacity = 1,
    layers = figure | shadowLayer,
    simplify = false,
    greeting = 0,
    glance = 0,
    curve?: number,
  ) {
    const person = people[index];
    const { root, hips, chest, head, limbs, size } = person;
    if (layers & figure) {
      const parts = simplify ? person.outline : person.full;
      if (parts !== person.parts) {
        person.parts = parts;
        repack |= trimLayer;
      }
    }
    repack |= person.layers ^ layers;
    person.layers = layers;
    const coverage = Math.round(255 * opacity);
    if (coverage !== person.coverage) {
      person.coverage = coverage;
      faded |= layers;
    }
    const sameBase =
      root.position.x === x && root.position.z === z && root.rotation.y === yaw;
    // A camera pan can change only the silhouette fade in photo mode,
    // a paused tour, a room or a reduced-motion walk.
    if (
      time === person.time &&
      stride === person.stride &&
      walk === person.walk &&
      attention === person.attention &&
      greeting === person.greeting &&
      glance === person.glance &&
      sameBase
    )
      return;
    const planted =
      sameBase && !walk && !person.walk && Number.isFinite(person.time);
    person.time = time;
    person.stride = stride;
    person.walk = walk;
    person.attention = attention;
    person.greeting = greeting;
    person.glance = glance;
    if (index < 3) heads.smile.setComponent(index, greeting > 0.58 ? 1 : 0);
    posed |= layers;
    const breath = Math.sin(time * 2.12 + index * 4);
    // Wrap the shared clock once, including negative phase offsets.
    const swing = walk ? Math.cos(stride) * walk : 0;
    const sine = walk ? Math.sin(stride) : 0;
    const steps = stride / Math.PI;
    const step = steps - 2 * Math.floor(steps * 0.5);
    if (!planted) {
      person.feetChanged = true;
      root.position.set(x, deckY, z);
      root.rotation.y = yaw;
      hips.position.x = person.support * (1 - walk);
      hips.position.y = 0.941 - 0.009 * walk - 0.046 * swing * swing;
    }
    // Carry the shoulders over the supporting foot at mid-stance.
    // The opposite head roll keeps the horizon steady. Greeting bends
    // only the upper body so the shoe contacts do not need a new solve.
    const weight = sine * walk;
    const settle = hips.position.x * (1 - 0.6 * attention);
    if (person.satchel) swingBag(person.satchel, weight, swing);
    if (person.hem) {
      // The collar leads the breath. The fabric follows a little later,
      // while the seam at y = 0.095 remains fixed in the pelvis frame.
      const s =
        0.78 * settle +
        0.025 * Math.sin(time * 2.12 + index * 4 - 0.85) -
        0.038 * greeting;
      const c = Math.sqrt(1 - s * s);
      const e = person.hem.elements;
      e[0] = -person.flare * c;
      e[1] = -person.flare * s;
      e[4] = hemLength * s;
      e[5] = -hemLength * c;
      e[12] = hemDrop * s;
      e[13] = 0.095 - hemDrop * c;
    }
    chest.position.y = 0.005 * breath;
    chest.rotation.set(
      0.04 * walk + 0.068 * greeting,
      0.09 * swing +
        attention * (index === 1 ? 0.21 : index === 0 ? -0.16 : -0.08),
      0.014 * breath * (1 - walk) - 0.044 * weight + settle,
    );
    head.rotation.set(
      (index === 0 ? 0.25 : index === 2 ? -0.18 : 0.02) * (1 - attention) +
        0.029 * breath +
        0.117 * greeting,
      (1 - attention) *
        (0.24 - 0.38 * Math.abs(glance)) *
        Math.sin(time * 0.8 + index) +
        glance -
        0.08 * swing +
        attention * (index === 1 ? -0.065 : index === 0 ? 0.25 : 0.235),
      (index === 2 ? -0.063 : index === 0 ? 0.065 : 0) * attention +
        0.03 * weight -
        0.65 * settle,
    );
    for (let k = 0; k < limbs.length; k++) {
      const { s, arm, elbow, held } = limbs[k];
      if (!planted) {
        const phase = s > 0 ? step : step < 1 ? step + 1 : step - 1;
        promenadeLeg(
          limbs[k],
          size,
          hips.position.y,
          phase,
          walk,
          curve,
          hips.position.x,
        );
      }
      if (!held) {
        // Lead with the upper arm. The sleeve catches up as the heel
        // rolls through, then relaxes on the way back past the pocket.
        const reach = s * (person.swingArc * swing + 0.036 * weight);
        arm.rotation.set(
          0.157 + reach - 0.082 * greeting,
          -s * (0.13 - 0.18 * reach),
          s * (0.18 + 0.014 * breath - 0.071 * walk + 0.035 * greeting),
        );
        hinge(
          elbow,
          -0.46 -
            0.043 * breath +
            0.32 * reach -
            s * 0.128 * weight -
            0.125 * greeting +
            0.062 * walk,
        );
      }
    }
    // A stationary guide can breathe and look towards the visitor
    // without solving the same ankles or traversing the legs again.
    if (planted) chest.updateMatrixWorld(true);
    else root.updateMatrixWorld(true);
  }

  // Only a membership change reassigns slots. A floor patch entering
  // view never invalidates the portrait atlas or any jacket colours.
  function actorsAffected(mask: number) {
    return mask & trimLayer ? mask | figure : mask;
  }
  function layout(dirty: number) {
    for (let i = 0; i < batches.length; i++)
      if (layersByShape[i] & repack) batches[i].count = 0;
    for (let i = 0; i < people.length; i++) {
      const { parts, layers, coverage } = people[i];
      const active = layers & actorsAffected(dirty);
      if (!active) continue;
      // The first part of each rig is its independent floor patch.
      const end = active & figure ? parts.length : 1;
      for (let j = active & shadowLayer ? 0 : 1; j < end; j++) {
        const part = parts[j],
          shape = part.shape;
        if (layersByShape[shape] & repack) {
          const batch = batches[shape];
          part.slot = batch.count++;
          // Shadow opacity travels in crewAlpha. Allocating an unused
          // instanceColor makes Three declare a 17th attribute on ANGLE
          // (mat4 + position/normal/uv + fade + eight pose channels).
          if (batch.geometry !== patch)
            batch.setColorAt(part.slot, paint.setHex(part.color));
          if (batch.geometry === heads.geometry) heads.select(part.slot, i);
          if (batch.geometry === tailored) cloth.select(part.slot, part.tile);
        }
        const channel = fades[shape];
        if (channel.array[part.slot] !== coverage) {
          channel.array[part.slot] = coverage;
          changed[shape] = true;
        }
      }
    }
  }

  function commit() {
    const writes = posed | repack;
    const dirty = faded | repack;
    if (!writes && !dirty) return;
    if (dirty) layout(dirty);
    for (let i = 0; i < people.length; i++) {
      const person = people[i];
      const active = person.layers & actorsAffected(writes);
      if (!active) continue;
      let parts = person.parts;
      const planted = !person.feetChanged && !repack;
      if (planted)
        parts = parts === person.full ? person.upper : person.upperOutline;
      person.feetChanged = false;
      if (active & shadowLayer) shade.place(parts[0].slot, person, planted);
      const end = active & figure ? parts.length : 1;
      for (let j = active & shadowLayer ? 0 : 1; j < end; j++) {
        const part = parts[j];
        placePart(
          batches[part.shape].instanceMatrix.array as Float32Array,
          part.slot,
          part.parent.matrixWorld,
          part.local,
          part.aligned,
        );
      }
    }
    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i];
      const layer = layersByShape[i];
      const writePose = writes & layer;
      batch.visible = batch.count > 0;
      if (!batch.visible) continue;
      if (writePose && batch.geometry === patch) shade.upload(batch.count);
      if (repack & layer && batch.instanceColor) {
        batch.instanceColor.needsUpdate = true;
        if (batch.geometry === heads.geometry || batch.geometry === tailored)
          uploadPanels(batch.geometry, batch.count);
      }
      if (changed[i]) {
        const channel = fades[i];
        channel.clearUpdateRanges();
        channel.addUpdateRange(0, batch.count);
        channel.needsUpdate = true;
        changed[i] = false;
      }
      if (!writePose) continue;
      const matrices = batch.instanceMatrix;
      matrices.clearUpdateRanges();
      matrices.addUpdateRange(0, batch.count * 16);
      matrices.needsUpdate = true;
    }
    repack = posed = faded = 0;
  }
  return {
    pose,
    // A taller commuter covers the same route with fewer steps.
    stride(index: number, metres: number) {
      return metres * people[index].radiansPerMetre;
    },
    hide,
    commit,
    distance(distant: boolean, remote = false) {
      heads.distance(distant);
      sleeves.distance(distant, remote);
      bands.distance(distant, remote);
    },
    paints: [fabric, cloth.material, heads.material],
  };
}
