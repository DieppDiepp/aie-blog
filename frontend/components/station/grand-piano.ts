import * as T from "three";
import { keybed, KeyContact, ivory, ebony as charcoal, struck } from "./keybed";
import { instanceUpdates } from "./instance-updates";
import type { RecitalCue } from "./recital";
import { sustainAction, pedalPad } from "./sustain";
import { harmonicDial } from "./harmonic-dial";
import { bakeSteps, group, part } from "./parts";
import { assembly } from "./assembly";
import { closedCylinder } from "./closed-cylinder";
import { rigidSphere, surfaceNormals } from "./float-xyz";
import { deckY as deck } from "./deck-bounds";
import { hinge, legs, pianoOutline, seatZ } from "./piano-case";
export { deck, seatZ };
import { keyX, sharp, hingeZ, topY, keyAngle, keyPickup } from "./keyboard";
export { keyX, sharp };
// Build the five solid plates from a single rounded profile. The flat
// faces share their vertices. Each wall keeps its own hard edge normals.
function solidPlate(rim: T.Vector2[], edges: T.Vector2[]) {
  const n = rim.length;
  const positions = new Float32Array(n * 6 * 3);
  const normals = new Float32Array(positions.length);
  const indices: number[] = [];
  const position = new T.BufferAttribute(positions, 3);
  const normal = new T.BufferAttribute(normals, 3);
  for (let i = 0; i < n; i++) {
    const p = rim[i],
      q = rim[(i + 1) % n];
    position.setXYZ(i, p.x, 0, p.y);
    position.setXYZ(i + n, p.x, -1, p.y);
    normal.setXYZ(i, 0, 1, 0);
    normal.setXYZ(i + n, 0, -1, 0);
    const j = 2 * n + 4 * i;
    position.setXYZ(j, p.x, 0, p.y);
    position.setXYZ(j + 1, q.x, 0, q.y);
    position.setXYZ(j + 2, q.x, -1, q.y);
    position.setXYZ(j + 3, p.x, -1, p.y);
    const outward = edges[i];
    for (let k = j; k < j + 4; k++) normal.setXYZ(k, outward.x, 0, outward.y);
    indices.push(j, j + 1, j + 2, j, j + 2, j + 3);
  }
  for (const [a, b, c] of T.ShapeUtils.triangulateShape(rim, []))
    indices.push(c, b, a, a + n, b + n, c + n);
  return { position, normal, index: new T.Uint16BufferAttribute(indices, 1) };
}

// Each matrix is a fixed hinge and a rotation in YZ. Only lanes
// 5, 6, 9 and 10 move. Skip the large untouched middle of the keyboard
// when bass and melody are far apart. Keep at most two driver calls.
function keyTravel(keys: T.InstancedMesh) {
  const attribute = keys.instanceMatrix,
    data = attribute.array;
  const pending = attribute.updateRanges;
  const low = { start: 0, count: 0 },
    high = { start: 0, count: 0 };
  let first = 88,
    last = -1,
    bass = -1,
    treble = -1;
  function tilt(i: number, depth: number) {
    const dark = sharp(i + 21),
      offset = i * 16;
    const a = -keyAngle(dark, depth),
      sin = Math.sin(a),
      cos = Math.cos(a);
    const height = dark ? 0.019 : 0.029,
      length = dark ? 0.097 : 0.176;
    data[offset + 5] = height * cos;
    data[offset + 6] = sin ? -height * sin : 0;
    data[offset + 9] = length * sin;
    data[offset + 10] = length * cos;
  }
  // InstancedMesh starts each slot at identity.
  for (let i = 0; i < 88; i++) {
    const note = i + 21,
      dark = sharp(note),
      offset = i * 16;
    data[offset] = dark ? 0.013 : 0.0226;
    data[offset + 12] = keyX(note);
    data[offset + 13] = topY(dark);
    data[offset + 14] = hingeZ;
    tilt(i, 0);
  }
  function move(i: number, depth: number) {
    tilt(i, depth);
    if (last < 0) first = i;
    else if (i - last >= 12 && i - last > treble - bass) {
      bass = last;
      treble = i;
    }
    last = i;
  }
  function upload() {
    if (last < 0) return;
    let start = first * 16 + 5,
      end = last * 16 + 11;
    // If a camera skipped the previous upload, keep every changed
    // column until the mesh actually draws, even across a song switch.
    if (pending.length) {
      const tail = pending[pending.length - 1];
      start = Math.min(start, low.start);
      end = Math.max(end, tail.start + tail.count);
      pending.length = 1;
    } else {
      pending.push(low);
      if (bass >= 0) {
        high.start = treble * 16 + 5;
        high.count = end - high.start;
        end = bass * 16 + 11;
        pending.push(high);
      }
    }
    low.start = start;
    low.count = end - start;
    attribute.needsUpdate = true;
    last = bass = treble = -1;
  }
  return { move, upload };
}

// One instanced keyboard. Only a note change or an unfinished key attack
// touches GPU attributes. Matrices pivot about the remote end of the key.
function keyboard(
  root: T.Group,
  touch: KeyContact,
  skyWeights?: T.IUniform<T.Vector3>,
) {
  const box = new T.BoxGeometry(1, 1, 1).translate(0, -0.5, -0.5);
  const keys = new T.InstancedMesh(box, keybed(touch, skyWeights), 88);
  keys.name = "Concert keys";
  root.add(keys);
  const hingeTravel = keyTravel(keys),
    paint = new T.Color();
  const travel = new Float32Array(88),
    light = new Float32Array(88),
    pressed = new Uint8Array(88);
  function tint(i: number) {
    const dark = sharp(i + 21);
    keys.setColorAt(
      i,
      paint
        .copy(dark ? charcoal : ivory)
        .lerp(struck, light[i] * (dark ? 0.83 : 0.64)),
    );
  }
  for (let i = 0; i < 88; i++) {
    tint(i);
  }
  keys.instanceMatrix.setUsage(T.DynamicDrawUsage);
  keys.instanceColor!.setUsage(T.DynamicDrawUsage);
  keys.boundingSphere = new T.Sphere(new T.Vector3(0, 0.79, -0.58), 0.68);
  const updateTint = instanceUpdates(keys.instanceColor!);
  let resting = true;
  return (
    notes: readonly number[],
    dt: number,
    reduced: boolean,
    depth?: Float32Array,
    pressure?: Float32Array,
  ) => {
    // Direct previews and releases after an interruption have no score clock.
    if (!depth) {
      if (!notes.length && resting) return;
      pressed.fill(0);
      for (const n of notes) if (n >= 21 && n <= 108) pressed[n - 21] = 1;
    }
    let firstTint = 88,
      lastTint = -1;
    resting = true;
    const step = Math.min(0.1, Math.max(0, dt));
    for (let i = 0; i < 88; i++) {
      const old = travel[i],
        target = depth ? depth[i] : pressed[i];
      if (old !== target) {
        travel[i] =
          depth || reduced
            ? target
            : target
              ? Math.min(1, old + step * 24)
              : Math.max(0, old - step * 12);
        hingeTravel.move(i, travel[i]);
      }
      const force = pressure ? pressure[i] : target ? travel[i] : 0;
      if (light[i] !== force) {
        light[i] = force;
        tint(i);
        firstTint = Math.min(firstTint, i);
        lastTint = i;
      }
      if (travel[i] || light[i]) resting = false;
    }
    hingeTravel.upload();
    if (lastTint >= firstTint) updateTint(firstTint, lastTint);
  };
}

export function grandPiano(scene: T.Object3D, x: number, z: number) {
  const piano = assembly(buildGrand(x, z)).finish();
  scene.add(piano.root);
  return piano;
}

export function* buildGrand(
  x: number,
  z: number,
  skyWeights?: T.IUniform<T.Vector3>,
) {
  const root = new T.Group();
  root.position.set(x, deck, z);
  root.name = "Celestial grand";
  const lacquer = new T.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.27,
    roughness: 0.19,
  });
  const lamps = new T.MeshBasicMaterial({ vertexColors: true });
  const ebony = 0x111727,
    edge = 0x30415a,
    ink = 0x060914,
    brass = 0xe3a356,
    light = 0xffda91,
    flame = 0xffefba,
    ice = 0x8ee9ff;
  // Each reusable tool has one finish. Keep only its swatch until the
  // bake gives us the final vertex order, including the tilted lid.
  const finishes = new WeakMap<T.BufferGeometry, number>();
  function add(
    g: T.BufferGeometry,
    c: number,
    x: number,
    y: number,
    z: number,
    lit = false,
    parent = root,
  ) {
    finishes.set(g, c);
    return part(parent, g, lit ? lamps : lacquer, x, y, z);
  }
  const boxes = new Map<number, T.BoxGeometry>();
  function box(
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    lit = false,
  ) {
    let box = boxes.get(c);
    if (!box) {
      box = new T.BoxGeometry();
      boxes.set(c, box);
    }
    const piece = add(box, c, x, y, z, lit);
    piece.scale.set(w, h, d);
    return piece;
  }
  function strut(
    c: number,
    a: T.Vector3,
    b: T.Vector3,
    r: number,
    lit = false,
  ) {
    const mid = a.clone().lerp(b, 0.5);
    const beam = add(
      closedCylinder(r, r, a.distanceTo(b), 6),
      c,
      mid.x,
      mid.y,
      mid.z,
      lit,
    );
    beam.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
  }
  const up = new T.Vector3(0, 1, 0),
    V = T.Vector3;
  // Satin stepped soundboard and curved treble rim. Bass edge doubles
  // as the hinge line for the fully raised lid.
  const rim = pianoOutline().getPoints(10).slice(0, -1);
  const count = rim.length;
  const normals = rim.map((p, i) => {
    const q = rim[(i + 1) % count];
    return new T.Vector2(q.y - p.y, p.x - q.x).normalize();
  });
  const plate = solidPlate(rim, normals);
  function board(c: number, h: number, d: number, s = 1, parent = root) {
    // The plates share their source arrays but have different finishes.
    const g = new T.BufferGeometry();
    g.setAttribute("position", plate.position);
    g.setAttribute("normal", plate.normal);
    g.setIndex(plate.index);
    const slab = add(g, c, 0, h, 0, false, parent);
    slab.scale.set(s, d, s);
  }
  yield;
  board(ink, 0.697, 0.051);
  board(brass, 0.711, 0.016);
  board(ebony, 0.873, 0.163);
  board(0xbf723f, 0.88, 0.012, 0.947);
  // Sweep a closed rectangular section around the rim. Offset adjacent
  // faces to their miter intersection instead of overlapping many boxes.
  const miters = normals.map((n, i) => {
    const prev = normals[(i + count - 1) % count];
    return n
      .clone()
      .add(prev)
      .multiplyScalar(0.8 / (1 + n.dot(prev)));
  });
  const indices: number[] = [];
  for (let i = 0; i < count; i++)
    for (let j = 0; j < 8; j += 2) {
      const a = 8 * i + j,
        b = 8 * ((i + 1) % count) + j;
      indices.push(a, a + 1, b + 1, a, b + 1, b);
    }
  const rimIndices = new T.Uint16BufferAttribute(indices, 1);
  function binding(
    h: number,
    t: number,
    c: number,
    s = 1,
    parent = root,
    lit = false,
  ) {
    const geo = new T.BufferGeometry();
    const pos = new T.BufferAttribute(new Float32Array(count * 8 * 3), 3);
    for (let i = 0; i < count; i++)
      for (let j = 0; j < 8; j++) {
        const corner = Math.floor((j + 1) / 2) % 4,
          dx = corner < 2 ? t : -t;
        pos.setXYZ(
          8 * i + j,
          rim[i].x * s + dx * miters[i].x,
          corner === 0 || corner === 3 ? -t * 0.5 : t * 0.5,
          rim[i].y * s + dx * miters[i].y,
        );
      }
    geo.setAttribute("position", pos);
    geo.setIndex(rimIndices);
    if (!lit) surfaceNormals(geo);
    add(geo, c, 0, h, 0, lit, parent);
  }
  yield;
  binding(0.87, 0.015, light);
  binding(0.84, 0.054, edge);
  yield;
  binding(0.924, 0.074, ebony);
  binding(0.967, 0.013, brass);
  binding(0.961, 0.005, ice, 0.958, root, true);
  const lid = group(root, hinge.x, hinge.y, 0);
  lid.rotation.z = hinge.angle;
  const leaf = group(lid, -hinge.x, 0, 0);
  board(ebony, 0.041, 0.039, 1.014, leaf);
  yield;
  const dial = harmonicDial();
  add(dial.geometry, light, 0.16, 0, 0.06, true, leaf);
  yield;
  binding(0.021, 0.013, brass, 1.016, leaf);
  binding(-0.002, 0.008, brass, 0.932, leaf);
  for (const z of [-0.29, 0.17, 0.83])
    box(brass, 0.775, 0.97, z, 0.049, 0.052, 0.115);
  strut(
    brass,
    new V(-0.593, 0.883, -0.097),
    new V(-0.22, 1.748, -0.097),
    0.021,
  );
  yield;
  // Copper strings cross over the gold cast plate and angled bridges.
  for (let i = 0; i < 49; i++) {
    const x = 0.661 - i * 0.0274;
    const length =
      x > 0.01 ? 1.62 + 0.165 * Math.sin(x * 4.5) : 0.79 + 0.316 * (0.67 + x);
    box(
      i % 3 ? light : 0xffbb75,
      x,
      0.901,
      length / 2 - 0.355,
      i < 12 ? 0.006 : 0.003,
      0.004,
      length,
    );
  }
  for (const [x, length] of [
    [0.64, 1.66],
    [0.09, 1.63],
    [-0.43, 0.886],
  ])
    box(brass, x, 0.913, length / 2 - 0.365, 0.054, 0.038, length);
  box(light, 0, 0.925, -0.34, 1.39, 0.023, 0.043);
  yield;
  // Keyboard cheek blocks, fallboard, red felt and lyre inlay.
  box(ink, 0, 0.714, -0.575, 1.537, 0.084, 0.26);
  box(brass, 0, 0.7, -0.707, 1.51, 0.009, 0.008);
  box(0x872339, 0, 0.805, -0.492, 1.243, 0.012, 0.018);
  box(ebony, 0, 0.87, -0.477, 1.487, 0.15, 0.026);
  box(light, 0, 0.939, -0.496, 1.419, 0.006, 0.008);
  for (const side of [-1, 1]) {
    box(ebony, 0.695 * side, 0.79, -0.584, 0.148, 0.113, 0.236);
    box(brass, 0.695 * side, 0.84, -0.585, 0.149, 0.008, 0.24);
    box(edge, 0.695 * side, 0.849, -0.585, 0.139, 0.013, 0.23);
    box(ice, 0.695 * side, 0.857, -0.565, 0.005, 0.003, 0.127, true);
    box(brass, 0.215 * side, 0.871, -0.494, 0.306, 0.004, 0.005);
  }
  add(new T.OctahedronGeometry(0.022), flame, 0, 0.872, -0.503, true).scale.y =
    1.72;
  add(new T.TorusGeometry(0.035, 0.0035, 4, 16), light, 0, 0.872, -0.501);
  yield;
  // The three legs share every coloured part until the final bake.
  const leg = closedCylinder(0.079, 0.038, 0.492, 8);
  const caster = closedCylinder(0.042, 0.042, 0.028, 10);
  const collars = [
    [0.116, 0.046, 0.049, brass],
    [0.147, 0.046, 0.01, light],
    [0.548, 0.082, 0.012, brass],
    [0.596, 0.095, 0.07, edge],
    [0.637, 0.097, 0.018, brass],
  ].map(([y, r, d, c]) => ({ y, c, ring: closedCylinder(r, r, d, 8) }));
  for (const [px, pz] of legs) {
    add(leg, ebony, px, 0.357, pz);
    for (const { y, c, ring } of collars) add(ring, c, px, y, pz);
    for (const side of [-1, 1])
      add(caster, brass, px + 0.024 * side, 0.052, pz).rotation.z =
        Math.PI * 0.5;
    box(ink, px, 0.087, pz, 0.046, 0.064, 0.042);
    yield;
  }
  for (const s of [-1, 1]) {
    box(ebony, s * 0.091, 0.357, -0.35, 0.03, 0.562, 0.043);
    box(light, s * 0.091, 0.365, -0.373, 0.012, 0.534, 0.007);
    strut(
      ebony,
      new V(s * 0.068, 0.136, -0.327),
      new V(s * 0.091, 0.667, 0.102),
      0.013,
    );
  }
  box(ink, 0, 0.128, -0.349, 0.242, 0.082, 0.083);
  const shank = new T.BoxGeometry(0.036, 0.018, 0.168);
  const pedal = sustainAction(shank);
  for (const i of [-1, 0, 1]) {
    add(shank, brass, i * 0.061, 0.102, -0.436).rotation.x = -0.11;
    box(
      light,
      i * 0.061,
      pedalPad.y,
      pedalPad.z,
      0.042,
      pedalPad.height,
      pedalPad.length,
    );
    box(brass, i * 0.061, 0.387, -0.349, 0.008, 0.485, 0.009);
  }
  // Padded bench, rolled perimeter and a central tuning button.
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      const px = i * 0.265,
        pz = seatZ + j * 0.118;
      box(ebony, px, 0.201, pz, 0.051, 0.386, 0.051);
      box(brass, px, 0.044, pz, 0.054, 0.048, 0.054);
    }
  box(ebony, 0, 0.39, seatZ, 0.658, 0.088, 0.346);
  box(brass, 0, 0.43, seatZ, 0.668, 0.014, 0.346);
  box(0x242036, 0, 0.462, seatZ, 0.67, 0.054, 0.357);
  const button = closedCylinder(0.031, 0.031, 0.027, 12);
  for (const s of [-1, 1])
    add(button, light, s * 0.336, 0.394, seatZ).rotation.z = Math.PI / 2;
  yield;
  // Orbital brass marquetry inset flush with the plaza. Segmented
  // luminous scales and cardinal points frame the recital from above.
  add(closedCylinder(1.733, 1.738, 0.012, 72), ebony, 0, 0.002, 0);
  for (const [r, w, c] of [
    [1.707, 0.016, brass],
    [1.619, 0.007, light],
    [1.461, 0.008, brass],
    [0.884, 0.006, edge],
  ])
    add(new T.RingGeometry(r, r + w, 72), c, 0, 0.009, 0).rotation.x =
      -Math.PI * 0.5;
  yield;
  const starPoint = new T.OctahedronGeometry(0.052);
  for (let i = 0; i < 48; i++) {
    const a = (i * Math.PI) / 24;
    const major = i % 6 === 0;
    box(
      major ? ice : light,
      1.66 * Math.sin(a),
      0.01,
      1.66 * Math.cos(a),
      major ? 0.023 : 0.01,
      0.003,
      major ? 0.063 : 0.027,
      major,
    ).rotation.y = a;
    if (major) {
      const star = add(
        starPoint,
        flame,
        1.539 * Math.sin(a),
        0.009,
        1.539 * Math.cos(a),
        true,
      );
      star.scale.set(0.48, 0.075, 1.26);
      star.rotation.y = a;
    }
  }
  yield;
  // The luminous inlays need only positions and colours. The lacquer
  // still carries packed normals, including the moving pedal shank.
  yield* bakeSteps(root, "compact", (out, sources) => {
    const rgb = new Uint16Array(out.attributes.position.count * 3);
    const channel = new T.BufferAttribute(rgb, 3, true);
    let i = 0;
    function paint(c: T.Color, vertices: number) {
      const end = i + vertices * 3;
      const r = Math.round(c.r * 65535),
        g = Math.round(c.g * 65535),
        b = Math.round(c.b * 65535);
      for (; i < end; i += 3) {
        rgb[i] = r;
        rgb[i + 1] = g;
        rgb[i + 2] = b;
      }
    }
    const swatch = new T.Color();
    for (const source of sources) {
      if (source === dial.geometry) dial.bind(channel, i / 3, paint);
      else
        paint(
          swatch.setHex(finishes.get(source)!),
          source.attributes.position.count,
        );
    }
    out.setAttribute("color", channel);
    pedal.bind(out, sources);
    // The pedal moves inside the bounds of the lid and plinth. Compute
    // both spheres off the first visible frame, during idle preparation.
    rigidSphere(out);
  });
  yield;
  const touch = new KeyContact();
  const press = keyboard(root, touch, skyWeights);
  let pulse = 0;
  function play(
    keys: readonly number[],
    dt: number,
    reduce: boolean,
    cue?: Pick<
      RecitalCue,
      "pedal" | "ringing" | "depth" | "pressure" | "seconds"
    >,
  ) {
    pedal.press(reduce ? 0 : (cue?.pedal ?? 0));
    // During a change of piece the incoming score is still silent.
    // Allow the previous keys to spring back, just as on a manual stop.
    const scored = !reduce && (cue?.seconds ?? 0) >= -keyPickup;
    press(
      keys,
      dt,
      reduce,
      scored ? cue?.depth : undefined,
      scored ? cue?.pressure : undefined,
    );
    dial.play(keys, reduce, cue?.ringing);
    // Light the etched orbit with each chord using the existing enamel batch.
    const strength = Math.min(1, keys.length * 0.29);
    pulse = reduce
      ? 0
      : strength +
        (pulse - strength) * Math.exp(-dt * (strength > pulse ? 18 : 6));
    lamps.color.setRGB(1 + 0.15 * pulse, 1 + 0.48 * pulse, 1 + 0.85 * pulse);
  }
  return { root, play, touch, lacquer };
}
