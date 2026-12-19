import * as T from "three";
import { worktopApproach } from "./worktop-lens";
import { assembly } from "./assembly";
import { archivePage } from "./archive-page";
import { alloy } from "./metalwork";
import { box, drum, group, part, disposeScene, visibleHit } from "./parts";
import { spines, type Entry } from "./zones";

const { smoothstep, lerp, clamp } = T.MathUtils;
const size = 0.2,
  slots = 8,
  step = (Math.PI * 2) / slots;
const wrap = (n: number, count: number) => ((n % count) + count) % count;
const editions = ["#954229", "#154952", "#274369", "#684052", "#305647"];

// The jacket itself is the print that winds around the reading spindle.
// Reserve the lower third for a two-ink figure and the physical shelf mark.
function letter(map: T.CanvasTexture, entry: Entry, index: number) {
  const c = (map.image as HTMLCanvasElement).getContext("2d")!;
  const ink = editions[index % editions.length];
  const ivory = "#fff2d5",
    gold = "#ffc783";
  c.fillStyle = ivory;
  c.fillRect(0, 0, 450, 612);
  c.fillStyle = ink;
  c.fillRect(0, 0, 450, 83);
  c.fillRect(0, 385, 450, 227);
  c.fillRect(0, 82, 9, 304);
  c.fillStyle = gold;
  c.font = "bold 29px monospace";
  c.fillText(spines[entry.slug] ?? "AIE  /  STUDIO", 30, 53, 295);
  c.fillStyle = ivory;
  c.font = "bold 42px Georgia, serif";
  c.fillText(String(index + 1).padStart(2, "0"), 354, 56, 71);
  c.fillStyle = "#152936";
  let lines: string[] = [];
  for (let font = 46; font >= 24; font -= 2) {
    c.font = "bold " + font + 'px "Newsreader Variable", Georgia, serif';
    lines = [];
    let line = "";
    for (const word of entry.title.trim().split(/\s+/)) {
      const trial = line ? line + " " + word : word;
      if (line && c.measureText(trial).width > 386) {
        lines.push(line);
        line = word;
      } else line = trial;
    }
    lines.push(line);
    if (lines.length * font * 1.14 > 251 && font > 24) continue;
    const leading = Math.min(1.14 * font, 248 / lines.length);
    lines.forEach((line, i) =>
      c.fillText(
        line,
        33,
        245 + font * 0.29 + leading * (i - (lines.length - 1) / 2),
        386,
      ),
    );
    break;
  }
  c.save();
  c.beginPath();
  c.rect(0, 385, 450, 165);
  c.clip();
  c.translate(226, 470);
  c.lineWidth = 2;
  for (let i = 0; i < 22; i++) {
    const u = i / 21;
    c.strokeStyle = i % 4 ? gold : ivory;
    c.beginPath();
    c.ellipse(
      0,
      0,
      120 + u * 56,
      22 + 27 * u,
      ((index % 5) - 2) * 0.12 + (u - 0.5) * (1.8 + (index % 4) * 0.35),
      0,
      Math.PI * 2,
    );
    c.stroke();
  }
  c.restore();
  c.fillStyle = gold;
  c.fillRect(28, 551, 394, 2);
  c.font = "bold 21px monospace";
  c.fillText(entry.author ? "@" + entry.author : "NGUYÊN", 30, 590, 245);
  c.fillText(entry.minutes ? entry.minutes + " PHÚT" : "AIE", 302, 590, 120);
  const shadow = c.createLinearGradient(0, 0, 450, 0);
  shadow.addColorStop(0, "#33150066");
  shadow.addColorStop(0.039, "#38160316");
  shadow.addColorStop(0.052, "#fff6d633");
  shadow.addColorStop(0.077, "#30140000");
  shadow.addColorStop(0.97, "#23140000");
  shadow.addColorStop(1, "#30180830");
  c.fillStyle = shadow;
  c.fillRect(0, 0, 450, 612);
  map.needsUpdate = true;
}

export function libraryIndex(room: T.Group, entries?: () => Entry[]) {
  const hardware = assembly(drumIndex(room));
  return {
    finish: hardware.finish,
    // Give the ink its own idle slices. An early F goes straight to
    // pose(), which reconciles the live shelf without a speculative pass.
    advance() {
      if (!hardware.advance()) return false;
      const shelf = entries?.() ?? [];
      const drum = hardware.finish();
      if (!drum.prepare(shelf)) return false;
      // The closed door already shows the carousel. Park the gears, clips
      // and only the occupied carriers exactly as they will appear on F.
      drum.pose(0, 0, shelf, 0);
      return true;
    },
  };
}
function* drumIndex(room: T.Group) {
  const root = group(room, 0, 1.023, -1.16);
  root.name = "Library carousel";
  const { m, weld } = alloy();
  const base = group(root);
  drum(base, m.void, 0, 0.012, 0, 0.338, 0.024, 64);
  drum(base, m.copper, 0, 0.021, 0, 0.341, 0.005, 64);
  drum(base, m.iron, 0, 0.064, 0, 0.314, 0.013, 64);
  drum(base, m.carbon, 0, 0.227, 0, 0.163, 0.354);
  drum(base, m.copper, 0, 0.43, 0, 0.077, 0.095);
  drum(base, m.void, 0, 0.469, 0, 0.058, 0.021);
  drum(base, m.lamp, 0, 0.48, 0, 0.046, 0.003);
  for (const s of [-1, 1]) {
    drum(base, m.carbon, s * 0.385, 0.013, 0, 0.091, 0.024, 32);
    drum(base, m.chrome, s * 0.385, 0.046, 0, 0.017, 0.066, 16);
    drum(base, m.copper, s * 0.385, 0.077, 0, 0.026, 0.012, 12);
    box(base, m.carbon, s * 0.071, 0.063, 0.325, 0.021, 0.015, 0.129);
    box(base, m.iron, s * 0.071, 0.071, 0.325, 0.009, 0.002, 0.13);
    box(base, m.copper, s * 0.071, 0.064, 0.391, 0.024, 0.021, 0.012);
  }
  box(base, m.carbon, 0, 0.042, 0.345, 0.21, 0.061, 0.042);
  for (const x of [-0.023, 0, 0.023])
    box(base, m.fire, x, 0.042, 0.367, 0.012, 0.034, 0.004).rotation.z = -0.48;
  weld(base);
  yield;
  function teeth(g: T.Group, r: number, count: number) {
    drum(g, m.carbon, 0, 0.041, 0, r - 0.006, 0.026, count);
    drum(g, m.copper, 0, 0.055, 0, r - 0.009, 0.004, count);
    for (let i = 0; i < count; i++) {
      const tooth = group(g);
      tooth.rotation.y = (i * 2 * Math.PI) / count;
      box(tooth, m.copper, 0, 0.041, r - 0.001, 0.013, 0.02, 0.015);
      if (i % 2 === 0)
        box(tooth, m.iron, 0, 0.058, r - 0.022, 0.006, 0.002, 0.016);
    }
  }
  const rotor = group(root);
  rotor.name = "Library index wheel";
  teeth(rotor, 0.308, 64);
  drum(rotor, m.void, 0, 0.413, 0, 0.286, 0.018, 64);
  drum(rotor, m.copper, 0, 0.425, 0, 0.29, 0.008, 64);
  drum(rotor, m.carbon, 0, 0.432, 0, 0.267, 0.009, 64);
  for (let i = 0; i < slots; i++) {
    const arm = group(rotor);
    arm.rotation.y = i * step;
    box(arm, m.copper, 0, 0.438, 0.164, 0.023, 0.007, 0.186);
    drum(arm, m.iron, 0, 0.446, 0.244, 0.012, 0.012, 6);
    for (const x of [-0.061, 0.061]) {
      box(arm, m.carbon, x, 0.242, 0.211, 0.024, 0.278, 0.096);
      drum(arm, m.iron, x, 0.235, 0.238, 0.023, 0.087, 12).rotation.x =
        Math.PI / 2;
    }
  }
  weld(rotor);
  yield;
  const pinion = group(root);
  pinion.name = "Library pinion";
  teeth(pinion, 0.077, 16);
  weld(pinion);
  // All copies stay in one room, with independent pivots but a single
  // welded buffer for each repeating piece of hardware.
  function pair(original: T.Group, x: number) {
    const other = original.clone();
    root.add(other);
    original.position.x = -x;
    other.position.x = x;
    return [original, other];
  }
  const drivers = pair(pinion, 0.385);
  // Spring clips tuck into the guide rails before the index can turn.
  const clamp = group(root, 0, 0.065, 0.391);
  drum(clamp, m.copper, 0, 0.012, 0, 0.007, 0.027, 12);
  box(clamp, m.carbon, 0, 0.026, -0.012, 0.023, 0.014, 0.042);
  box(clamp, m.copper, 0, 0.035, 0.005, 0.022, 0.019, 0.009);
  box(clamp, m.lamp, 0, 0.035, 0.01, 0.012, 0.006, 0.002);
  weld(clamp);
  const clamps = pair(clamp, 0.071);
  yield;
  function binding() {
    const book = new T.Group();
    box(book, m.void, 0, 0, 0, 0.217, 0.304, 0.023);
    for (const s of [-1, 1]) {
      box(book, m.copper, 0, s * 0.144, 0.012, 0.214, 0.01, 0.004);
      box(book, m.iron, s * 0.106, 0, 0.012, 0.004, 0.281, 0.004);
      drum(
        book,
        m.chrome,
        s * 0.061,
        -0.008,
        -0.071,
        0.012,
        0.129,
        12,
      ).rotation.x = Math.PI / 2;
      for (const k of [-1, 1])
        box(book, m.copper, s * 0.1, k * 0.13, 0.014, 0.011, 0.019, 0.004);
    }
    weld(book);
    return book;
  }
  const frame = binding();
  const page = new T.PlaneGeometry(1.022 * size, 1.392 * size);
  const books = Array.from({ length: slots }, (_, i) => {
    const pivot = group(rotor);
    pivot.rotation.y = i * step;
    const book = frame.clone();
    book.position.set(0, 0.243, 0.291);
    pivot.add(book);
    const canvas = document.createElement("canvas");
    canvas.width = 450;
    canvas.height = 612;
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    const face = part(
      book,
      page,
      new T.MeshBasicMaterial({ map, toneMapped: false }),
      0,
      0,
      0.012,
    );
    return {
      book,
      face,
      map,
      entry: undefined as Entry | undefined,
      index: -1,
    };
  });
  function occupied(offset: number, count: number) {
    return (
      count >= slots ||
      (offset >= -Math.floor((count - 1) / 2) &&
        offset <= Math.floor(count / 2))
    );
  }
  function printCover(v: (typeof books)[number], entry: Entry, index: number) {
    if (v.entry === entry && v.index === index) return;
    letter(v.map, entry, index);
    v.entry = entry;
    v.index = index;
  }
  // Prepare the centre first. Visit each carrier at most once even
  // when Studio publishes a new list during a crossing.
  const order = [0, -1, 1, -2, 2, -3, 3, 4];
  let nextCover = 0;
  function prepare(entries: Entry[]) {
    if (!entries.length) return true;
    while (nextCover < order.length) {
      const offset = order[nextCover++];
      if (!occupied(offset, entries.length)) continue;
      const index = wrap(offset, entries.length);
      printCover(books[wrap(offset, slots)], entries[index], index);
      break;
    }
    return nextCover === order.length;
  }
  let last = -Infinity,
    previous: Entry[] | undefined;
  function pose(
    position: number,
    lift: number,
    entries: Entry[],
    bias: number,
  ) {
    const front = Math.round(position);
    rotor.rotation.y = -position * step;
    for (const gear of drivers)
      gear.rotation.y = Math.PI / 16 - 4 * rotor.rotation.y;
    for (const clip of clamps)
      clip.position.y = 0.038 + 0.026 * smoothstep(lift, 0.85, 1);
    if (front !== last || entries !== previous) {
      // Reprint only the leaves hidden behind the axle. The front three
      // retain their textures as the next cover enters the frame.
      for (let offset = -3; offset <= 4; offset++) {
        const at = front + offset;
        const v = books[wrap(at, slots)];
        const index = entries.length ? wrap(at + bias, entries.length) : -1;
        const entry = entries[index];
        v.book.visible = !!entry && occupied(offset, entries.length);
        if (!v.book.visible) continue;
        v.book.userData.volume = offset;
        printCover(v, entry, index);
      }
      last = front;
      previous = entries;
    }
    for (let i = 0; i < slots; i++)
      books[i].book.position.z =
        0.291 + (i === wrap(front, slots) ? 0.098 * lift : 0);
  }
  return {
    root,
    prepare,
    pose,
    front: (position: number) => books[wrap(Math.round(position), slots)].face,
  };
}

// The walking camera stays parked while a second lens approaches the file.
// The paper carriage lives in world space, on the very same WebGL canvas.
export function libraryCarousel(
  scene: T.Scene,
  room: T.Group,
  seat: T.PerspectiveCamera,
  getEntries: () => Entry[],
  wake: () => void,
  onPage?: (root: T.Group) => void,
  indexBuild = libraryIndex(room),
) {
  const drum = indexBuild.finish();
  const pages = group(scene);
  const eye = seat.clone();
  let guide: ReturnType<typeof worktopApproach>;
  const aim = new T.Vector3(),
    end = new T.Vector3(),
    orientation = new T.Quaternion();
  const ray = new T.Raycaster();
  let page: ReturnType<typeof archivePage> | undefined;
  let entries = getEntries();
  let position = 0,
    target = 0,
    origin = 0,
    gate = 1,
    startGate = 1,
    turn = 1,
    progress = 0,
    direction = 0;
  let bias = 0;
  const index = () =>
    entries.length ? wrap(target + bias, entries.length) : 0;
  const ready = () => progress === 1 && direction === 1 && turn === 1;
  const face = () => drum.front(position);
  function paint() {
    drum.pose(position, gate * smoothstep(progress, 0.23, 0.93), entries, bias);
  }
  paint();
  function sync() {
    const list = getEntries();
    if (entries === list || page?.active) return;
    bias = index() - target;
    entries = list;
    paint();
    wake();
  }
  function advance(delta: number) {
    if (
      direction !== 1 ||
      page?.active ||
      entries.length < 2 ||
      !Number.isInteger(delta) ||
      !delta ||
      Math.abs(delta) > 4
    )
      return false;
    // Bound the travel queued by repeated taps and reverse without a jump.
    if (Math.abs(target + delta - position) > 4) return false;
    target += delta;
    origin = position;
    startGate = gate;
    turn = 0;
    wake();
    return true;
  }
  function render(dt: number, aspect: number, reduce: boolean) {
    const elapsed = clamp(dt, 0, 0.075);
    if (direction) {
      progress = reduce
        ? Number(direction > 0)
        : clamp(
            progress + (direction * elapsed) / (direction > 0 ? 1.04 : 0.72),
            0,
            1,
          );
      turn = reduce
        ? 1
        : Math.min(
            1,
            turn + elapsed / (0.48 + 0.085 * Math.abs(target - origin)),
          );
      // Retract the moving slide completely before applying torque.
      // A reversal halfway through a stroke starts at the current throw.
      gate =
        startGate * (1 - smoothstep(turn, 0, 0.22)) + smoothstep(turn, 0.78, 1);
      position = lerp(origin, target, smoothstep(turn, 0.22, 0.78));
      if (turn === 1) position = target;
      if (direction < 0 && progress === 0) {
        direction = 0;
        gate = 1;
        position = target;
        turn = 1;
      }
    }
    paint();
    eye.copy(seat, false);
    eye.aspect = aspect;
    if (progress === 0) {
      eye.updateProjectionMatrix();
      eye.updateMatrixWorld();
      return eye;
    }
    drum.root.getWorldQuaternion(orientation);
    // Aim at the fixed reading gate rather than chasing a turning cover.
    aim.set(0, 0.243, 0.303 + 0.098 * smoothstep(progress, 0.23, 0.93));
    drum.root.localToWorld(aim);
    const travel = smoothstep(progress, 0, 0.97),
      track = smoothstep(progress, 0, 0.39);
    end.set(0, 0, 0.78).applyQuaternion(orientation).add(aim);
    eye.position.copy(end);
    guide(eye, aim, travel, track);
    const span = Math.max(0.263, 0.192 / aspect);
    const fov = T.MathUtils.radToDeg(2 * Math.atan(span / 0.78));
    const wide = T.MathUtils.radToDeg(
      2 * Math.atan(span / Math.max(0.25, eye.position.distanceTo(aim) - 0.14)),
    );
    eye.fov = lerp(seat.fov, fov, travel);
    eye.fov = lerp(
      eye.fov,
      Math.max(eye.fov, wide),
      track * (1 - smoothstep(progress, 0.72, 1)),
    );
    eye.updateProjectionMatrix();
    eye.updateMatrixWorld();
    page?.render(eye, elapsed * 1000, reduce, ready());
    return eye;
  }
  return {
    root: drum.root,
    render,
    advance,
    sync,
    open(delta = 0) {
      if (direction) return false;
      sync();
      if (!entries.length) return false;
      drum.root.getWorldQuaternion(orientation);
      const pivot = drum.root.localToWorld(new T.Vector3(0, 0.243, 0.303));
      guide = worktopApproach(seat, pivot, orientation);
      direction = 1;
      advance(delta);
      wake();
      return true;
    },
    close() {
      if (page?.active || direction !== 1) return;
      direction = -1;
      wake();
    },
    pick(point: T.Vector2) {
      if (!ready() || page?.active) return;
      drum.root.updateWorldMatrix(true, true);
      ray.setFromCamera(point, eye);
      const hit = ray.intersectObject(drum.root, true).find(visibleHit);
      return hit?.object.parent?.userData.volume as number | undefined;
    },
    get active() {
      return direction !== 0;
    },
    get ready() {
      return ready();
    },
    get moving() {
      return direction < 0 || (direction > 0 && !ready()) || !!page?.moving;
    },
    get index() {
      return index();
    },
    get entry() {
      return entries[index()];
    },
    get browsing() {
      return !ready() || !entries.length;
    },
    read() {
      if (!page) {
        page = archivePage(pages, face(), wake, "library");
        onPage?.(pages);
      }
      return page.open(face());
    },
    putBack() {
      page?.close();
    },
    skipPage() {
      page?.skip();
    },
    get reading() {
      return !!page?.active;
    },
    get readable() {
      return !!page?.ready;
    },
    dispose() {
      pages.removeFromParent();
      disposeScene(pages);
    },
  };
}
