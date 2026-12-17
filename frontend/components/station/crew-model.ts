import * as T from "three";

const ink = 0x252432,
  navy = 0x394153,
  linen = 0xffefd4,
  gold = 0xffb643;
const uniforms = [
  // jacket, trim, skin, hair, height scale
  [0x157d7c, 0x73e1cc, 0xbf754e, 0x291b27, 0.98],
  [0xe58c24, 0xffd16a, 0x8f5039, 0x241c23, 1.015],
  [0x9e385f, 0xff977c, 0xf4b685, 0xe1d2bd, 1],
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

// Rigid joints live off scene. Group the parts by shape across the entire
// crowd so a cuff costs one extra matrix, independent of its colour.
export function crewModel(scene: T.Object3D, count: number) {
  const fabric = new T.MeshStandardMaterial({ roughness: 0.82 });
  const shade = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    color: 0x202137,
  });
  const patch = new T.CircleGeometry(0.5, 16).rotateX(-Math.PI / 2);
  const gradient = new T.Float32BufferAttribute(
    new Float32Array(patch.attributes.position.count * 4).fill(1),
    4,
  );
  for (let i = 0; i < gradient.count; i++) gradient.setW(i, i === 0 ? 0.32 : 0);
  patch.setAttribute("color", gradient);

  // Soft shoulders, full through the upper sleeve and narrower at the wrist.
  const tailored = new T.LatheGeometry(
    [
      new T.Vector2(0, -0.5),
      new T.Vector2(0.39, -0.46),
      new T.Vector2(0.5, 0.22),
      new T.Vector2(0.4, 0.43),
      new T.Vector2(0, 0.5),
    ],
    8,
  );
  const shapes = [
    new T.BoxGeometry(),
    new T.SphereGeometry(0.5, 8, 4),
    new T.CylinderGeometry(0.5, 0.5, 1, 8),
    tailored,
    patch,
  ];
  const totals = shapes.map(() => 0);
  function makePerson(i: number) {
    const [coat, trim, skin, hair, size] = uniforms[i % uniforms.length];
    const root = new T.Object3D();
    root.scale.setScalar(size);
    const hips = joint(root, 0, 0, 0);
    const chest = joint(hips, 0, 0, 0);
    const head = joint(chest, 0, 0.59, 0.01);
    const parts: {
      shape: number;
      node: T.Object3D;
      color: number;
    }[] = [];
    function primitive(shape: number) {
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
      ) => {
        const node = joint(parent, x, y, z);
        node.scale.set(w, h, d);
        node.rotation.set(pitch, 0, roll);
        node.updateMatrix();
        node.matrixAutoUpdate = false;
        totals[shape]++;
        parts.push({ shape, node, color });
      };
    }
    const box = primitive(0),
      oval = primitive(1),
      band = primitive(2),
      cut = primitive(3),
      shadow = primitive(4);
    shadow(root, 0xffffff, 0, -0.01, 0.04, 1.03, 1, 0.81);
    // High-collared work coats with a wrap front and the station's three bars.
    cut(hips, navy, 0, 0, 0, 0.397, 0.24, 0.267);
    cut(chest, coat, 0, 0.292, 0, 0.48, 0.594, 0.321);
    band(chest, ink, 0, 0.094, 0, 0.425, 0.054, 0.298);
    box(chest, gold, 0, 0.095, 0.15, 0.072, 0.041, 0.018);
    box(chest, ink, -0.04, 0.319, 0.151, 0.014, 0.394, 0.014, 0.13);
    box(chest, linen, -0.123, 0.396, 0.131, 0.09, 0.053, 0.036);
    box(chest, trim, -0.122, 0.402, 0.152, 0.06, 0.016, 0.008);
    for (let k = -1; k <= 1; k++)
      box(chest, ink, k * 0.044, 0.377, -0.155, 0.023, 0.094, 0.014, 0.43);
    band(chest, skin, 0, 0.601, 0, 0.153, 0.147, 0.152);
    band(chest, coat, 0, 0.546, -0.011, 0.336, 0.09, 0.295);
    band(chest, trim, 0, 0.58, -0.011, 0.342, 0.029, 0.298);

    // A swept fringe with a different silhouette for each speciality.
    cut(head, skin, 0, 0.154, 0.018, 0.26, 0.273, 0.253);
    oval(head, hair, 0, 0.206, -0.044, 0.304, 0.282, 0.257);
    oval(head, hair, -0.033, 0.274, 0.062, 0.249, 0.125, 0.158, 0.27);
    oval(head, hair, 0.102, 0.234, 0.046, 0.096, 0.164, 0.151, 0.31);
    oval(head, skin, 0, 0.121, 0.139, 0.037, 0.043, 0.041);
    // Smile and pin highlights stay legible in the closer dialogue lens.
    box(head, 0x582735, 0, 0.083, 0.131, 0.031, 0.009, 0.012);
    for (const side of [-1, 1]) {
      box(
        head,
        0x582735,
        0.023 * side,
        0.087,
        0.128,
        0.019,
        0.008,
        0.012,
        0.47 * side,
      );
      if (i < 3)
        oval(
          head,
          0xffebc9,
          0.052 * side - 0.003,
          0.152,
          0.143,
          0.009,
          0.011,
          0.006,
        );
    }
    if (i === 0 || i === 3) {
      oval(head, hair, 0, 0.275, -0.165, 0.193, 0.184, 0.176);
      band(head, gold, 0, 0.25, -0.151, 0.206, 0.021, 0.191);
      if (i === 3)
        cut(head, hair, 0, 0.112, -0.179, 0.171, 0.316, 0.153, 0, 0.25);
    } else if (i === 2 || i === 6) {
      oval(head, hair, 0, 0.132, -0.078, 0.341, 0.308, 0.218);
    } else if (i === 4) {
      oval(head, hair, 0, 0.285, -0.016, 0.365, 0.251, 0.346);
    } else if (i === 5) {
      band(head, trim, 0, 0.257, 0, 0.322, 0.109, 0.324);
      oval(head, trim, 0, 0.3, 0, 0.31, 0.137, 0.303);
      oval(head, trim, 0, 0.215, 0.15, 0.286, 0.035, 0.207);
    }
    if (i === 0) {
      // A russet cloth binding with gilded spine and a ribbon bookmark.
      box(head, ink, 0, 0.151, 0.157, 0.036, 0.01, 0.007);
      const book = joint(chest, 0.073, 0.292, 0.209);
      book.rotation.z = -0.14;
      box(book, linen, 0, 0, 0, 0.191, 0.262, 0.062);
      box(book, 0x913d2e, -0.096, 0, 0, 0.031, 0.277, 0.083);
      for (const s of [-1, 1]) {
        box(book, 0x913d2e, 0, 0, s * 0.036, 0.213, 0.277, 0.012);
        box(book, gold, -0.096, s * 0.093, 0, 0.034, 0.016, 0.087);
      }
      box(book, gold, 0.012, 0.04, 0.044, 0.063, 0.063, 0.007, Math.PI / 4);
      box(book, trim, 0.065, -0.138, 0.021, 0.023, 0.062, 0.006);
    } else if (i === 1) {
      band(head, ink, 0, 0.248, 0, 0.325, 0.048, 0.303);
      box(chest, 0x794734, 0.15, 0.071, 0.126, 0.143, 0.151, 0.088);
      box(chest, ink, 0.146, 0.108, 0.174, 0.149, 0.04, 0.018);
      box(chest, gold, 0.146, 0.101, 0.187, 0.037, 0.05, 0.009);
    } else if (i === 2) {
      // Brass binoculars on a dark neck strap.
      box(chest, gold, 0, 0.29, 0.214, 0.16, 0.031, 0.043);
    }
    if (i === 3 || i === 5) {
      for (const s of [-1, 1])
        box(chest, ink, 0.028, 0.321, s * 0.156, 0.051, 0.549, 0.021, 0.53);
      box(chest, trim, -0.104, 0.113, -0.19, 0.257, 0.19, 0.111, -0.076);
      box(chest, ink, -0.104, 0.128, -0.25, 0.259, 0.023, 0.014, -0.076);
      box(chest, gold, -0.109, 0.129, -0.26, 0.046, 0.047, 0.012, -0.076);
    }
    const limbs = [-1, 1].map((s) => {
      oval(head, skin, s * 0.125, 0.139, 0, 0.059, 0.076, 0.049);
      oval(head, ink, s * 0.052, 0.146, 0.132, 0.025, 0.038, 0.023);
      box(head, ink, s * 0.053, 0.18, 0.13, 0.05, 0.009, 0.016, s * 0.105);
      if (i === 1) {
        band(
          head,
          ink,
          s * 0.075,
          0.251,
          0.135,
          0.13,
          0.064,
          0.13,
          0,
          Math.PI / 2,
        );
        band(
          head,
          0x4396ab,
          s * 0.075,
          0.251,
          0.172,
          0.093,
          0.016,
          0.093,
          0,
          Math.PI / 2,
        );
        box(
          head,
          linen,
          s * 0.075 - 0.012,
          0.264,
          0.181,
          0.016,
          0.035,
          0.004,
          -0.51,
        );
      } else if (i === 2) {
        box(chest, ink, s * 0.092, 0.438, 0.16, 0.022, 0.26, 0.023, -s * 0.21);
        band(chest, ink, s * 0.065, 0.275, 0.211, 0.116, 0.186, 0.114);
        band(chest, gold, s * 0.065, 0.202, 0.211, 0.122, 0.033, 0.12);
        box(
          head,
          gold,
          s * 0.142,
          0.079,
          0.021,
          0.047,
          0.047,
          0.022,
          Math.PI / 4,
        );
      }
      if (i === 0) {
        // Octagonal wire frames and temple arms.
        for (let j = 0; j < 8; j++) {
          const a = (j * Math.PI) / 4;
          box(
            head,
            ink,
            s * 0.057 + 0.046 * Math.cos(a),
            0.144 + 0.041 * Math.sin(a),
            0.157,
            0.009,
            0.039,
            0.009,
            a,
          );
        }
        box(head, ink, s * 0.114, 0.151, 0.084, 0.011, 0.011, 0.158, 0, 0.04);
      } else if (i === 4 || i === 6) {
        oval(head, ink, s * 0.141, 0.151, 0, 0.084, 0.127, 0.122);
        oval(head, trim, s * 0.17, 0.151, 0, 0.042, 0.087, 0.089);
      }
      const thigh = joint(hips, s * 0.108, 0, 0);
      const calf = joint(thigh, 0, -0.425, 0);
      const shoe = joint(calf, 0, -0.425, 0);
      cut(thigh, navy, 0, -0.19, 0, 0.21, 0.557, 0.235);
      cut(calf, navy, 0, -0.175, -0.009, 0.177, 0.485, 0.208);
      band(calf, ink, 0, -0.351, 0, 0.172, 0.184, 0.192);
      band(calf, trim, 0, -0.298, 0, 0.179, 0.024, 0.198);
      oval(shoe, ink, 0, -0.024, 0.053, 0.198, 0.166, 0.334);
      box(shoe, ink, 0, -0.079, 0.049, 0.157, 0.043, 0.291);
      box(shoe, trim, 0, -0.036, -0.104, 0.047, 0.053, 0.015);
      const contact = joint(root, s * 0.108, -0.009, 0.05);
      shadow(contact, 0xffffff, 0, 0, 0, 0.363, 1, 0.542);
      const arm = joint(chest, s * 0.239, 0.461, 0);
      box(arm, ink, s * 0.09, -0.054, 0, 0.016, 0.069, 0.093);
      box(arm, gold, s * 0.099, -0.048, 0, 0.009, 0.021, 0.059);
      const elbow = joint(arm, 0, -0.292, 0);
      cut(arm, coat, 0, -0.116, 0, 0.189, 0.418, 0.204);
      band(arm, trim, 0, -0.12, 0, 0.182, 0.037, 0.2);
      cut(elbow, i === 1 ? navy : coat, 0, -0.112, 0, 0.166, 0.364, 0.172);
      band(elbow, ink, 0, -0.25, 0, 0.144, 0.058, 0.151);
      oval(elbow, i === 1 ? ink : skin, 0, -0.334, 0.009, 0.121, 0.176, 0.127);
      return { s, thigh, calf, shoe, arm, elbow, contact };
    });
    return { root, hips, chest, head, parts, limbs, size, visible: false };
  }

  const people = Array.from({ length: count }, (_, i) => makePerson(i));
  const batches = shapes.map((geometry, i) => {
    const batch = new T.InstancedMesh(
      geometry,
      geometry === patch ? shade : fabric,
      totals[i],
    );
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    batch.frustumCulled = false;
    scene.add(batch);
    return batch;
  });
  // Pack visible figures in a stable order. Submitting a zero scale
  // matrix for an invisible body still runs every vertex shader.
  let paletteDirty = true;
  const paint = new T.Color();
  function hide(index: number) {
    if (!people[index].visible) return;
    people[index].visible = false;
    paletteDirty = true;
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
  ) {
    const { root, hips, chest, head, limbs, size } = people[index];
    if (!people[index].visible) {
      people[index].visible = true;
      paletteDirty = true;
    }
    const breath = Math.sin(time * 2.12 + index * 4);
    const swing = Math.cos(stride) * walk;
    root.position.set(x, -0.052, z);
    root.rotation.y = yaw;
    hips.position.y = 0.941 - 0.082 * swing * swing;
    chest.position.y = 0.005 * breath;
    chest.rotation.set(0.04 * walk, 0.09 * swing, 0.016 * breath * (1 - walk));
    head.rotation.set(
      (index === 0 ? 0.25 : index === 2 ? -0.18 : 0.02) * (1 - attention) +
        0.029 * breath,
      (1 - attention) * 0.24 * Math.sin(time * 0.8 + index) - 0.08 * swing,
      0.07 * attention,
    );
    for (let k = 0; k < limbs.length; k++) {
      const { s, thigh, calf, shoe, arm, elbow, contact } = limbs[k];
      // A planted sole travels back by half a stride. Recover over a
      // smooth arc, solving the two equal leg segments for each ankle.
      const phase =
        Math.atan2(s * Math.sin(stride), s * Math.cos(stride)) / Math.PI;
      const forward = phase >= 0 ? 1 - 2 * phase : Math.cos(Math.PI * phase);
      const reach = (0.355 * walk * forward) / size + s * 0.044 * (1 - walk);
      const lift =
        phase < 0 ? 0.134 * walk * Math.sin(Math.PI * phase) ** 2 : 0;
      contact.position.z = reach + 0.05;
      contact.scale.setScalar(1 - 4 * lift);
      const drop = hips.position.y - 0.1 - lift;
      const bend = Math.acos(Math.min(1, Math.hypot(drop, reach) / 0.85));
      thigh.rotation.x = -Math.atan2(reach, drop) - bend;
      calf.rotation.x = 2 * bend;
      shoe.rotation.x = -thigh.rotation.x - calf.rotation.x + lift * 1.8;
      if (index === 0 && s === 1) {
        arm.rotation.set(-0.105, 0, 0.06);
        elbow.rotation.set(-1.52, -0.78, 0, "YXZ");
      } else {
        arm.rotation.set(
          0.11 + s * 0.41 * swing,
          0,
          s * (0.102 + 0.024 * breath),
        );
        elbow.rotation.x = -0.29 - 0.21 * walk - 0.04 * breath;
      }
    }
    root.updateMatrixWorld(true);
  }

  function commit() {
    for (let i = 0; i < batches.length; i++) batches[i].count = 0;
    for (let i = 0; i < people.length; i++) {
      if (!people[i].visible) continue;
      const parts = people[i].parts;
      for (let j = 0; j < parts.length; j++) {
        const { shape, node, color } = parts[j];
        const batch = batches[shape];
        const slot = batch.count++;
        batch.setMatrixAt(slot, node.matrixWorld);
        if (paletteDirty) batch.setColorAt(slot, paint.setHex(color));
      }
    }
    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i];
      batch.visible = batch.count > 0;
      if (!batch.visible) continue;
      if (paletteDirty && batch.instanceColor)
        batch.instanceColor.needsUpdate = true;
      const matrices = batch.instanceMatrix;
      matrices.clearUpdateRanges();
      matrices.addUpdateRange(0, batch.count * 16);
      matrices.needsUpdate = true;
    }
    paletteDirty = false;
  }
  return { pose, hide, commit };
}
