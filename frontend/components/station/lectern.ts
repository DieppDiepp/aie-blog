import * as T from "three";
import { worktopApproach } from "./worktop-lens";
import { finishes } from "./instrument-finishes";
import { focusDepth, type InstrumentSample } from "./instrument-frame";
import { assembly } from "./assembly";
import { bindJournal, journalBoard, type Leaf } from "./journal";
import { alloy, studioSurface } from "./metalwork";
import { bake, box, drum, group, part } from "./parts";

export { journal } from "./journal";

const { clamp, lerp, smoothstep } = T.MathUtils;
const size = 0.366,
  hinge = 0.025,
  setback = 0.031;

// Two opposed pairs of folding diamonds share the centre pin. Carry the
// spine on rigid links even while the covers pitch and the pages advance.
function linkage(root: T.Group, spine: T.Group) {
  const { m, weld, stock } = alloy();
  const lift = new T.Uniform(0);
  studioSurface(stock, lift);
  const foot = group(root);
  box(foot, m.void, 0, 0.003, 0, 0.475, 0.007, 0.35);
  box(foot, m.carbon, 0, 0.008, 0, 0.47, 0.006, 0.345);
  for (const side of [-1, 1]) {
    box(foot, m.copper, 0, 0.011, side * 0.161, 0.45, 0.001, 0.002);
    box(foot, m.copper, side * 0.224, 0.011, 0, 0.002, 0.001, 0.32);
    for (const z of [-0.145, 0.145])
      drum(foot, m.copper, side * 0.206, 0.012, z, 0.005, 0.002, 8);
    drum(foot, m.copper, 0, hinge, side * 0.017, 0.015, 0.009, 16).rotation.x =
      Math.PI / 2;
  }
  box(foot, m.iron, 0, 0.018, 0, 0.07, 0.014, 0.043);
  for (const side of [-1, 1]) {
    box(foot, m.copper, side * 0.026, 0.025, 0, 0.008, 0.001, 0.041);
    box(foot, m.copper, 0, 0.017, side * 0.024, 0.064, 0.008, 0.005);
  }
  // Fountain pen and gold nib beside the binding.
  const pen = group(foot, 0.296, 0.009, -0.04);
  pen.rotation.set(Math.PI / 2, 0, -0.14);
  drum(pen, m.void, 0, 0, 0, 0.009, 0.179, 12);
  for (const y of [-0.087, -0.026, 0.06, 0.086])
    drum(pen, m.copper, 0, y, 0, 0.0096, 0.004, 12);
  box(pen, m.copper, 0, -0.059, -0.01, 0.004, 0.052, 0.003);
  part(pen, new T.ConeGeometry(0.008, 0.032, 8), m.copper, 0, 0.105, 0);
  weld(foot, "lectern");
  const saddle = group(spine, 0, 0, -setback / size);
  saddle.name = "Spine pivot";
  saddle.scale.setScalar(1 / size);
  box(saddle, m.carbon, 0, 0, 0.014, 0.074, 0.122, 0.014);
  for (const side of [-1, 1]) {
    box(saddle, m.copper, side * 0.034, 0, 0.013, 0.003, 0.12, 0.017);
    drum(saddle, m.copper, side * 0.027, 0, 0, 0.013, 0.018, 16).rotation.z =
      Math.PI / 2;
  }
  weld(saddle);
  const frame = group(root, 0, hinge);
  frame.name = "Journal pantograph";
  const length = 0.224;
  const links = Array.from({ length: 4 }, (_, i) =>
    [-1, 1].map((side) => {
      const arm = group(frame);
      const offset = side * (i % 2 ? 0.004 : 0.009);
      box(
        arm,
        i % 2 ? m.copper : m.carbon,
        length / 2,
        0,
        offset,
        length,
        0.012,
        0.004,
      );
      box(
        arm,
        i % 2 ? m.carbon : m.iron,
        length / 2,
        0,
        offset + 0.002,
        0.164,
        0.003,
        0.001,
      );
      for (const x of [0, length]) {
        drum(arm, m.iron, x, 0, offset, 0.007, 0.005, 12).rotation.x =
          Math.PI / 2;
      }
      if (i % 2 === 0 || side === 1) {
        drum(arm, m.copper, length, 0, 0, 0.005, 0.026, 12).rotation.x =
          Math.PI / 2;
        drum(arm, m.void, length, 0, 0.014, 0.003, 0.002, 6).rotation.x =
          Math.PI / 2;
      }
      weld(arm);
      return arm;
    }),
  );
  return (rise: number, travel: number) => {
    lift.value = smoothstep(rise, 0.045, 0.26);
    frame.rotation.x = Math.atan2(travel, rise);
    const h = Math.hypot(rise, travel) / links.length;
    const span = Math.sqrt(Math.max(0, length * length - h * h));
    links.forEach((row, i) =>
      row.forEach((arm, j) => {
        const dx = j ? span : -span;
        arm.position.set(i % 2 ? dx : 0, i * h, 0);
        arm.rotation.z = Math.atan2(h, i % 2 ? -dx : dx);
      }),
    );
  };
}

function deskMount(interior: T.Group) {
  return group(interior, 0.438, 0.856, -1.026);
}

// At the bank the whole journal spans only a few pixels. Keep its open
// boards, gilt trim, ribbon and pen in the furniture's paint shader. No
// screen-sized sheets or articulated links until the visitor approaches.
export function lecternWindow(interior: T.Group) {
  const rig = group(interior);
  rig.visible = false;
  const stand = deskMount(interior);
  stand.name = "Window lectern";
  const m = finishes();
  box(stand, m.dark, 0, 0.006, 0, 0.475, 0.012, 0.35);
  box(stand, m.gold, 0, 0.043, 0, 0.065, 0.068, 0.046);
  box(stand, m.dark, 0.296, 0.009, -0.04, 0.018, 0.018, 0.179).rotation.y =
    0.14;
  const spread = group(stand, 0, 0.096);
  spread.scale.setScalar(size);
  spread.rotation.x = -Math.PI / 2 + 0.226;
  for (const side of [-1, 1]) {
    const board = group(spread);
    board.rotation.y = side * -0.15;
    journalBoard(board, m, side);
  }
  box(spread, m.red, 0.48, -0.409, 0.114, 0.061, 0.189, 0.011);
  const paint = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.56,
    metalness: 0.11,
    emissive: 0x1c1210,
  });
  studioSurface(paint);
  stand.traverse((item) => {
    if (!(item instanceof T.Mesh)) return;
    const { geometry, material } = item;
    const count = geometry.attributes.position.count;
    const rgb = new T.BufferAttribute(new Uint16Array(3 * count), 3, true);
    for (let i = 0; i < count; i++)
      rgb.setXYZ(i, material.color.r, material.color.g, material.color.b);
    geometry.setAttribute("color", rgb);
    item.material = paint;
  });
  bake(stand, "painted");
  return {
    rig,
    detail(active: boolean) {
      rig.visible = active;
      stand.visible = !active;
    },
  };
}

// Preserve the original swatches and BRDF. The pages, dial lights
// and dynamic print textures are separate basic materials. A soft
// contact tint settles the bottom of the cut paper into its cover.
function bindSurfaces(model: T.Group, paper: T.Material) {
  model.traverse((item) => {
    if (!(item instanceof T.Mesh)) return;
    const { geometry, material } = item;
    if (!(material instanceof T.MeshStandardMaterial)) return;
    if (!material.vertexColors) studioSurface(material);
    const pos = geometry.attributes.position;
    const rgb = new Uint8Array(pos.count * 3).fill(255);
    if (material === paper && item.parent?.name.startsWith("journal-")) {
      for (let i = 0; i < pos.count; i++) {
        const shade = 1 - smoothstep(pos.getZ(i), 0.029, 0.105);
        rgb[3 * i] = 255 - Math.round(36 * shade);
        rgb[3 * i + 1] = 255 - Math.round(68 * shade);
        rgb[3 * i + 2] = 255 - Math.round(92 * shade);
      }
    }
    geometry.setAttribute("color", new T.BufferAttribute(rgb, 3, true));
  });
}

export function installJournal(interior: T.Group, first?: Leaf) {
  return assembly(assembleLectern(interior, first)).finish();
}
export function* assembleLectern(interior: T.Group, first?: Leaf) {
  const root = deskMount(interior);
  root.name = "Studio lectern";
  const model = group(root);
  model.scale.setScalar(size);
  const m = finishes();
  const book = yield* bindJournal(model, m, first);
  bindSurfaces(model, m.ivory);
  yield;
  const carry = linkage(root, book.spine);
  function update(
    t: number,
    seconds: number,
    focus = 0,
    article = false,
    sample?: InstrumentSample,
    _outer?: number,
    pageScale = 1,
  ) {
    book.animate(
      1,
      seconds,
      focus,
      article,
      typeof sample === "object" && "turn" in sample ? sample : undefined,
      pageScale,
    );
    // Raise the lower edge clear of the desk before tipping the journal.
    model.rotation.x =
      (-Math.PI / 2 + 0.26 + 0.226) * (1 - smoothstep(t, 0.27, 0.91));
    model.position.set(
      0,
      lerp(0.096, 0.567, smoothstep(t, 0.08, 0.86)),
      0.48 * smoothstep(t, 0.22, 0.95) +
        0.078 * focus +
        size * book.feed(seconds),
    );
    const angle = model.rotation.x + book.spine.rotation.x;
    carry(
      model.position.y - hinge + setback * Math.sin(angle),
      model.position.z +
        size * book.spine.position.z -
        setback * Math.cos(angle),
    );
  }
  update(0, 0);
  return {
    root,
    model,
    book,
    update,
    park() {
      book.settle();
      update(0, 0);
    },
  };
}

// The indoor seat can be anywhere around the desk. Follow the moving
// binding first, then register the true paper plane with the DOM frame.
export function lecternLens(
  seat: T.PerspectiveCamera,
  model: T.Group,
  orientation: T.Quaternion,
) {
  const aim = new T.Vector3(),
    end = new T.Quaternion(),
    orbit = new T.Euler(0, 0, 0, "YXZ");
  const guide = worktopApproach(
    seat,
    model.getWorldPosition(new T.Vector3()),
    orientation,
  );
  let yaw = -0.085,
    pitch = 0.22;
  function rotate(dx: number, dy: number) {
    if (!Number.isFinite(dx + dy)) return;
    yaw = clamp(yaw - dx * 0.006, -0.6, 0.6);
    pitch = clamp(pitch - dy * 0.004, -0.1, 0.55);
  }
  function align(
    view: T.PerspectiveCamera,
    t: number,
    focus = 0,
    article = false,
  ) {
    model.getWorldPosition(aim);
    // Give the spread more room across a phone, easing back as the
    // outer corner approaches the lens when the reader orbits.
    const faceOn = lerp(1.68, 2.03, smoothstep(view.aspect, 0.75, 1.46));
    const radius = lerp(
      faceOn,
      2.24,
      smoothstep(
        Math.max(Math.abs(yaw) - 0.1, Math.abs(pitch - 0.22)),
        0,
        0.42,
      ),
    );
    const travel = smoothstep(t, 0, 0.94),
      track = smoothstep(t, 0, 0.38);
    end
      .setFromEuler(
        orbit.set(-pitch * (1 - focus), yaw * (1 - focus), 0, "YXZ"),
      )
      .premultiply(orientation);
    view.position
      .set(
        article ? 0 : 0.302 * focus,
        0,
        lerp(radius, 1.48 + focusDepth.desk, focus),
      )
      .multiplyScalar(size)
      .applyQuaternion(end)
      .add(aim);
    if (t < 1) {
      guide(view, aim, travel, track);
      const clear = Math.max(0.25, view.position.distanceTo(aim) - 0.17);
      const wide = T.MathUtils.radToDeg(
        2 * Math.atan(Math.max(0.26, 0.313 / view.aspect) / clear),
      );
      const fov = lerp(seat.fov, view.fov, travel);
      view.fov = lerp(
        fov,
        Math.max(wide, fov),
        track * (1 - smoothstep(t, 0.75, 1)),
      );
      if (view.view?.enabled) view.view.offsetY *= smoothstep(t, 0.46, 0.95);
      view.updateProjectionMatrix();
    } else view.quaternion.copy(end);
    view.updateMatrixWorld();
    return view;
  }
  return { align, rotate };
}
