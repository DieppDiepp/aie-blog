import * as T from "three";
import { align, bays, perQuadrant, reserved } from "./extraction";
import { spines, type Entry } from "./zones";

const pitch = (Math.PI * 2) / bays;
const sector = pitch * perQuadrant;
const sight = -4 * pitch;
const slots = Array.from({ length: perQuadrant }, (_, i) => i).filter(
  (i) => !reserved(i, 0),
);
const mod = (n: number, count: number) => ((n % count) + count) % count;

// Serial addresses run through the usable middle tier, skipping the
// power column and the loading gate. Keep rotations unwrapped so dragging
// through the seam never interpolates back around the long way.
export function address(serial: number) {
  const n = serial + 2;
  return (
    Math.floor(n / slots.length) * perQuadrant + slots[mod(n, slots.length)]
  );
}

function nearest(position: number) {
  const first = Math.floor(position / perQuadrant) * slots.length - 2;
  let best = first;
  for (let i = first - 1; i <= first + slots.length; i++)
    if (Math.abs(address(i) - position) < Math.abs(address(best) - position))
      best = i;
  return best;
}

export class RackDial {
  position = address(0);
  private target = 0;
  private coast = 0;
  get current() {
    return nearest(this.position);
  }
  get moving() {
    return this.position !== address(this.target);
  }
  get yaw() {
    return sight - this.position * pitch;
  }
  get registration() {
    return mod(this.yaw, sector);
  }
  destination(index: number) {
    this.target = index;
    this.coast = 0;
  }
  focus(index: number) {
    this.destination(index);
    this.position = address(index);
  }
  turn(dx: number) {
    if (!Number.isFinite(dx) || !dx) return;
    this.position -= T.MathUtils.clamp(dx, -1024, 1024) / 115;
    this.target = this.current;
    this.coast = 95;
  }
  stepSlot(delta: number) {
    if (!Number.isFinite(delta)) return;
    this.target += Math.sign(delta);
    this.coast = 0;
  }
  advance(elapsed: number, reduced: boolean) {
    const dt = T.MathUtils.clamp(elapsed, 0, 64);
    if (this.coast > 0) {
      this.coast -= dt;
      if (this.coast > 0) return;
    }
    const to = address(this.target);
    this.position = reduced
      ? to
      : T.MathUtils.lerp(this.position, to, 1 - Math.exp(-0.021 * dt));
    if (Math.abs(to - this.position) < 0.001) this.position = to;
  }
}

const width = 192,
  height = 448;
function label(
  c: CanvasRenderingContext2D,
  e: Entry,
  i: number,
  selected: boolean,
) {
  const ivory = "#ffefd2",
    brass = "#ffc372";
  const mark =
    spines[e.slug] ??
    e.title.toUpperCase().split(/\s+/).slice(0, 2).join(" ").slice(0, 12);
  const fill = c.createLinearGradient(0, 0, width, height);
  fill.addColorStop(0, selected ? "#bc4f08" : "#47372e");
  fill.addColorStop(0.45, selected ? "#6a2205" : "#171c28");
  fill.addColorStop(1, selected ? "#f6750a" : "#3d2924");
  c.fillStyle = fill;
  c.fillRect(0, 0, width, height);
  c.strokeStyle = selected ? ivory : brass;
  c.lineWidth = selected ? 7 : 3;
  c.strokeRect(5, 5, width - 10, height - 10);
  c.lineWidth = 2;
  c.strokeRect(14, 14, width - 28, height - 28);
  c.fillStyle = selected ? ivory : brass;
  c.textAlign = "center";
  c.font = "bold 45px monospace";
  c.fillText(String(i + 1).padStart(2, "0"), 96, 65, 140);
  // Station seal: two isometric faces open around the book's spine.
  c.beginPath();
  c.moveTo(96, 87);
  c.lineTo(131, 71);
  c.lineTo(131, 108);
  c.lineTo(96, 124);
  c.lineTo(61, 108);
  c.lineTo(61, 71);
  c.lineTo(96, 87);
  c.lineTo(96, 124);
  c.lineWidth = 5;
  c.stroke();
  c.fillStyle = ivory;
  c.save();
  c.translate(108, 275);
  c.rotate(-Math.PI / 2);
  c.font = "bold 53px Arial, sans-serif";
  c.fillText(mark, 0, 0, 260);
  c.restore();
  c.font = "bold 20px Arial, sans-serif";
  c.fillText(e.minutes ? e.minutes + " PHÚT" : "AIE", 96, 426, 140);
  c.fillStyle = selected ? "#fff6cf" : "#ec963e";
  for (const x of [24, 162]) {
    c.fillRect(x, 135, 6, 265);
    for (let y = 145; y < 400; y += 16)
      c.fillRect(x === 24 ? 30 : 155, y, 7, 2);
  }
}

function makeLabel(parent: T.Group, geometry: T.PlaneGeometry) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext("2d", { alpha: false })!;
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const plate = new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({ map, fog: false }),
  );
  parent.add(plate);
  let last: Entry | undefined;
  let active = false;
  let index = -1;
  return {
    plate,
    get index() {
      return index;
    },
    paint(entry: Entry, i: number, lit: boolean) {
      if (last === entry && active === lit && i === index) return;
      last = entry;
      active = lit;
      index = i;
      label(c, entry, i, lit);
      map.needsUpdate = true;
    },
  };
}

const lensPosition = new T.Vector3(
  10.2 * Math.sin(sight),
  0.32,
  10.2 * Math.cos(sight),
);
const lookAt = new T.Vector3(
  4.46 * Math.sin(sight),
  -0.19,
  4.46 * Math.cos(sight),
);
const lensRotation = new T.Quaternion().setFromRotationMatrix(
  new T.Matrix4().lookAt(lensPosition, lookAt, new T.Vector3(0, 1, 0)),
);

export function browseFrame(camera: T.PerspectiveCamera, zoom = 1, mix = 1) {
  camera.position.lerp(lensPosition, mix);
  camera.quaternion.slerp(lensRotation, mix);
  const fit = T.MathUtils.clamp(camera.aspect * 1.04, 0.33, 1);
  const optical = T.MathUtils.lerp(camera.zoom, zoom * fit, mix);
  if (camera.zoom !== optical) {
    camera.zoom = optical;
    camera.updateProjectionMatrix();
  }
  camera.updateMatrixWorld();
}

// The gate is fixed in world space. During indexing, the chosen plate
// lifts clear of the brass latches, follows the outer race to the gate,
// and slips into its socket just before the two leaves retract.
export function transfer(ms: number) {
  const glide = T.MathUtils.smootherstep(ms, 95, align - 105);
  const lift = T.MathUtils.smoothstep(ms, 0, 130);
  const dock = T.MathUtils.smoothstep(ms, align - 125, align);
  return {
    glide,
    depth: 4.67 + 0.12 * lift - 0.38 * dock,
    fold: 1 - dock,
    index: T.MathUtils.smootherstep(ms, 0, align),
  };
}

export function rackPicker(
  scene: T.Object3D,
  entryAt: (i: number) => Entry,
  count: () => number,
) {
  const dial = new RackDial();
  const labels = new T.Group();
  labels.name = "Archive addresses";
  scene.add(labels);
  // Reuse only the visible arc even when the public feed grows past one drum.
  const geometry = new T.PlaneGeometry(0.686, 1.58);
  const pool = Array.from({ length: 9 }, () => makeLabel(labels, geometry));
  const hits: T.Intersection[] = [];
  const aim = new T.Quaternion(),
    basis = new T.Matrix4(),
    target = new T.Vector3();
  let browsing = false,
    carrying = false,
    rewinding = false;
  let selected = -1;
  let first = 0;
  let serial = 0;
  const focused = () =>
    rewinding ? selected : mod(dial.current - first, Math.max(1, count()));

  function begin(index: number) {
    dial.focus(0);
    rewinding = false;
    first = -index;
    browsing = true;
    carrying = false;
    selected = -1;
  }
  function select(index: number, instant: boolean) {
    rewinding = false;
    if (browsing) {
      // Freeze the picked address, including a click before scroll settles.
      const length = Math.max(1, count());
      serial =
        dial.current +
        mod(index - focused() + Math.floor(length / 2), length) -
        Math.floor(length / 2);
      // List and keyboard requests can point beyond the resident arc.
      if (Math.abs(serial - dial.current) > Math.floor(pool.length / 2))
        serial = dial.current;
      selected = index;
      carrying = !instant;
      browsing = false;
    } else {
      selected = index;
      if (instant) carrying = false;
    }
  }
  // Reuse the picked address even if the initial tap was off centre.
  // Changes to the catalogue during reading get a fresh registration.
  function rewind(index: number) {
    if (!carrying || index !== selected) {
      begin(index);
      select(index, false);
    }
    first = serial - index;
    dial.destination(serial);
    rewinding = true;
  }
  function rewindTime(time: number, elapsed: number, reduced: boolean) {
    const next = reduced
      ? 0
      : Math.max(0, time - 3.6 * T.MathUtils.clamp(elapsed, 0, 80));
    if (next === 0) {
      browsing = true;
      rewinding = carrying = false;
    }
    return next;
  }
  function draw(
    ms: number,
    elapsed: number,
    reduced: boolean,
    frozen: boolean,
  ) {
    if (browsing && !frozen) dial.advance(elapsed, reduced);
    const picking = browsing || (carrying && ms < align);
    labels.visible = picking;
    if (!picking) return;
    const length = count();
    const mid = dial.current;
    const t = transfer(ms);
    const n = Math.min(length, pool.length);
    const base = mid - Math.floor(n / 2);
    const yaw = dial.registration - sector;
    for (let k = 0; k < pool.length; k++) {
      const tile = pool[k],
        plate = tile.plate;
      const order = base + mod(k - base, pool.length);
      const chosen = !browsing && order === serial;
      plate.visible = order < base + n && (chosen || t.index < 0.16);
      if (!plate.visible) continue;
      const i = chosen ? selected : mod(order - first, length);
      const entry = entryAt(i);
      if (!entry) {
        plate.visible = false;
        continue;
      }
      const a = (address(order) - dial.position) * pitch + sight;
      const active = chosen || (browsing && order === mid);
      const radius = chosen
        ? t.depth
        : (active ? 4.67 : 4.575) -
          0.25 * T.MathUtils.smoothstep(t.index, 0, 0.16);
      const angle = chosen ? a * (1 - t.glide) : a - yaw * t.index;
      // The far side of the cylindrical surface is never a target.
      if (!chosen && Math.abs(angle - sight) > 1.08) {
        plate.visible = false;
        continue;
      }
      tile.paint(entry, i, active);
      plate.position.set(radius * Math.sin(angle), 0, radius * Math.cos(angle));
      plate.rotation.y = angle;
      plate.scale.set(active ? 1.09 * t.fold : 1, active ? 1.06 : 1, 1);
    }
    labels.updateMatrixWorld();
  }
  function frame(camera: T.PerspectiveCamera, zoom: number, ms: number) {
    if (!browsing && (!carrying || ms >= align)) return;
    const blend = browsing ? 1 : 1 - T.MathUtils.smootherstep(ms, 0, align);
    browseFrame(camera, zoom, blend);
    if (browsing) return;
    // A turn started on the left edge can otherwise lose the card while
    // the portrait lens crosses behind the arm. Lead it into the socket.
    const selectedPlate = pool[mod(serial, pool.length)].plate;
    const follow =
      T.MathUtils.smoothstep(ms, 0, 180) *
      (1 - T.MathUtils.smoothstep(ms, 485, align));
    target.copy(selectedPlate.position);
    target.y = -0.15;
    aim.setFromRotationMatrix(basis.lookAt(camera.position, target, camera.up));
    camera.quaternion.slerp(aim, 0.88 * follow);
    camera.updateMatrixWorld();
  }
  function pick(ray: T.Raycaster) {
    if (!browsing) return;
    hits.length = 0;
    for (const { plate } of pool)
      if (plate.visible) ray.intersectObject(plate, false, hits);
    if (!hits.length) return;
    return pool.find((t) => t.plate === hits[0].object)?.index;
  }
  return {
    dial,
    frame,
    begin,
    draw,
    pick,
    select,
    focused,
    rewind,
    rewindTime,
    get rewinding() {
      return rewinding;
    },
    get browsing() {
      return browsing || rewinding;
    },
    get carrying() {
      return carrying;
    },
    clear() {
      carrying = false;
    },
    rotation(ms: number) {
      return browsing
        ? dial.yaw
        : (dial.registration - sector) * (1 - transfer(ms).index);
    },
  };
}
