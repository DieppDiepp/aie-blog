import * as T from "three";
import { imprintPage } from "./book-ink";
import { sheetRoller } from "./sheet-roller";
import { bake, box, group, lit, metal, part } from "./parts";
import type { BookPort, InstrumentFrame } from "./instrument-frame";

const width = 0.548,
  height = 0.742;
const { smoothstep, lerp, clamp } = T.MathUtils;

// The archive supplies a fresh inspection camera for each sample. Track
// the moving inscription, clear both latches, then unfurl in lens space.
// Neither the walk camera nor the user's inspection orbit is overwritten.
export function pageFlight(face: T.Mesh, mount: "vault" | "library" = "vault") {
  // The same mechanism fits differently sized prints. Start exactly
  // on the supplied plane, including the smaller carousel jackets.
  const { width: printWidth, height: printHeight } =
    face.geometry instanceof T.PlaneGeometry
      ? face.geometry.parameters
      : { width: 1.022, height: 1.392 };
  const size = printHeight / 1.392;
  const source = new T.Vector3(),
    aim = new T.Vector3(),
    normal = new T.Vector3();
  const identity = new T.Quaternion();
  const orientation = new T.Quaternion(),
    offset = new T.Quaternion(),
    look = new T.Matrix4();
  return (
    camera: T.PerspectiveCamera,
    carrier: T.Group,
    frame: InstrumentFrame,
    t: number,
  ) => {
    face.getWorldPosition(source);
    face.getWorldQuaternion(orientation);
    normal.set(0, 0, 1).applyQuaternion(orientation);
    const approach = smoothstep(t, 0, 0.51);
    const pickup = smoothstep(t, 0, 0.36);
    // Pivot around the engraving and fade its original framing offset.
    // A straight slerp across the chamber loses the pane on narrow screens.
    look.lookAt(camera.position, source, camera.up);
    offset.setFromRotationMatrix(look).invert().multiply(camera.quaternion);
    // The same print carriage serves the full vault and the smaller
    // library carousel. The latter already frames its cover on phones.
    const arm =
      (mount === "vault" ? Math.max(2.7, 2.1 / camera.aspect) : 2.7) *
      size *
      Math.max(1, camera.zoom);
    aim.copy(source).addScaledVector(normal, arm + size * 0.72);
    camera.position.lerp(aim, approach);
    carrier.position.copy(source).addScaledVector(normal, size * 0.72 * pickup);
    camera.lookAt(carrier.position);
    camera.quaternion.multiply(offset.slerp(identity, approach));
    camera.updateMatrixWorld();
    const depth = 1.32 * size;
    const lensHeight = (2 * depth) / camera.projectionMatrix.elements[5];
    const fit = (lensHeight * frame.height) / height;
    const stretch =
      (frame.width * camera.aspect * height) / (width * frame.height);
    const reach = smoothstep(t, 0.47, 1);
    const roll = smoothstep(t, 0.36, 0.96);
    const spread = lerp(1, stretch, smoothstep(t, 0.51, 0.99));
    const scale = lerp(printHeight / height, fit, reach);
    aim
      .set(
        (frame.x - 0.5) * lensHeight * camera.aspect,
        (0.5 - frame.y) * lensHeight,
        -depth,
      )
      .applyMatrix4(camera.matrixWorld);
    carrier.quaternion.copy(orientation).slerp(camera.quaternion, reach);
    carrier.position.lerp(aim, reach);
    carrier.scale.set(
      lerp(printWidth / width, fit, reach) * spread,
      scale,
      scale,
    );
    return { roll, spread, stretch };
  };
}

export type ArchivePort = BookPort & {
  library?: boolean;
  attach: (page: HTMLElement) => void;
  refresh: () => void;
};

export function archivePage(
  scene: T.Object3D,
  face: T.Mesh<T.BufferGeometry, T.Material>,
  wake: () => void,
  mount: "vault" | "library" = "vault",
) {
  const carrier = group(scene);
  carrier.name = "Archive reading carriage";
  carrier.visible = false;
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 960;
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.generateMipmaps = false;
  map.minFilter = T.LinearFilter;
  const paper = part(
    carrier,
    new T.PlaneGeometry(width, height),
    new T.MeshBasicMaterial({ map, toneMapped: false }),
    0,
    0,
    0,
  );
  // Borrow the live engraving. The rigid face is hidden only while its
  // flexible copy is on the shafts, including on a reversed partial shot.
  const cover = part(
    carrier,
    new T.PlaneGeometry(width, height, 112, 1),
    face.material,
    0,
    0,
    0.001,
  );
  const m = {
    blue: metal(0x263340, 0.74),
    gold: metal(0xe7a54c, 0.8),
    ivory: metal(0xffdeb2),
    red: metal(0xd45319),
  };
  const roll = sheetRoller(carrier, cover, m);
  const rim = group(carrier);
  const light = lit(0xffc762);
  box(rim, m.blue, 0, 0, -0.014, width + 0.019, height + 0.022, 0.024);
  for (const s of [-1, 1]) {
    box(rim, m.gold, 0, s * 0.375, -0.003, width + 0.015, 0.008, 0.01);
    box(rim, light, 0, s * 0.373, 0.0025, width * 0.83, 0.002, 0.002);
    box(rim, m.gold, s * 0.277, 0, -0.004, 0.006, height, 0.011);
    for (const k of [-1, 1])
      box(rim, m.blue, s * 0.277, k * 0.351, 0.002, 0.007, 0.034, 0.006);
  }
  bake(rim, "compact");
  let flight = pageFlight(face, mount);
  let node: HTMLElement | undefined;
  let frame: InstrumentFrame | undefined;
  let viewportWidth = 0,
    viewportHeight = 0,
    aspect = 0,
    reduced = false;
  let progress = 0,
    direction = 0,
    scroll = 0,
    skip = false,
    printed = false;
  function paint(page?: HTMLElement) {
    const c = canvas.getContext("2d")!;
    const stock = c.createLinearGradient(0, 0, canvas.width, 0);
    stock.addColorStop(0, "#dbaa73");
    stock.addColorStop(0.04, "#f9e5c5");
    stock.addColorStop(0.18, "#fff2db");
    stock.addColorStop(0.86, "#fff4df");
    stock.addColorStop(0.96, "#f9e8c8");
    stock.addColorStop(1, "#dbaa73");
    c.fillStyle = stock;
    c.fillRect(0, 0, canvas.width, canvas.height);
    if (page) imprintPage(canvas, page);
    printed = !!page;
    map.needsUpdate = true;
  }
  paint();
  function interactive(on: boolean) {
    if (!node) return;
    node.toggleAttribute("data-readable", on);
    node.inert = !on;
    if (on)
      node
        .querySelector<HTMLElement>(".paper-scroll")
        ?.focus({ preventScroll: true });
  }
  const port: ArchivePort = {
    library: mount === "library",
    attach(page) {
      node = page;
      frame = undefined;
      interactive(progress === 1 && direction === 1);
      wake();
    },
    refresh() {
      if (
        direction === 1 &&
        progress > 0 &&
        progress < 0.95 &&
        node &&
        !skip &&
        !reduced
      )
        paint(node);
    },
    imprint(page) {
      if (direction === 1 && progress === 1 && !printed && !reduced)
        paint(page);
    },
    draw(pose) {
      if (
        direction !== 1 ||
        pose.read === undefined ||
        (Math.abs(scroll - pose.read) < 0.002 &&
          pose.read !== 0 &&
          pose.read !== 1) ||
        scroll === pose.read
      )
        return;
      scroll = pose.read;
      if (progress === 1) wake();
    },
  };
  function open(next = face) {
    if (!direction) {
      if (next !== face) {
        face = next;
        cover.material = face.material;
        flight = pageFlight(face, mount);
      }
      progress = scroll = 0;
      node = undefined;
      if (printed) paint();
    }
    direction = 1;
    skip = false;
    wake();
    return port;
  }
  function close() {
    if (direction !== 1) return;
    if (progress === 1 && node && !printed && !reduced) paint(node);
    interactive(false);
    direction = -1;
    wake();
  }
  function render(
    camera: T.PerspectiveCamera,
    dt: number,
    reduce: boolean,
    ready: boolean,
  ) {
    if (!direction) return;
    if (direction > 0 && (!node || !ready)) return;
    if (direction > 0 && !progress && !printed && node && !reduce && !skip)
      paint(node);
    reduced = reduce;
    progress =
      reduce || skip
        ? Number(direction > 0)
        : clamp(
            progress +
              (direction * Math.min(dt, 70)) / (direction > 0 ? 1120 : 740),
            0,
            1,
          );
    skip = false;
    if (direction < 0 && progress === 0) {
      carrier.visible = false;
      face.visible = true;
      node = undefined;
      direction = 0;
      return;
    }
    if (!node) return;
    if (
      !frame ||
      viewportWidth !== innerWidth ||
      viewportHeight !== innerHeight ||
      aspect !== camera.aspect
    ) {
      const rect = node.getBoundingClientRect();
      const screen = node.closest(".st-world")?.getBoundingClientRect();
      viewportWidth = innerWidth;
      viewportHeight = innerHeight;
      aspect = camera.aspect;
      const w = screen?.width ?? viewportWidth,
        h = screen?.height ?? viewportHeight;
      if (!rect.width || !rect.height || !w || !h) return;
      frame = {
        width: rect.width / w,
        height: rect.height / h,
        x: (rect.x - (screen?.x ?? 0) + rect.width / 2) / w,
        y: (rect.y - (screen?.y ?? 0) + rect.height / 2) / h,
      };
    }
    const result = flight(camera, carrier, frame, progress);
    face.visible = false;
    carrier.visible = true;
    rim.visible = progress > 0.09;
    paper.visible = result.roll > 0;
    cover.visible = result.roll < 0.99;
    roll(result.roll, result.spread, scroll);
    map.repeat.x = Math.min(1, result.spread / result.stretch);
    map.offset.x = 1 - map.repeat.x;
    if (progress === 1 && !node.hasAttribute("data-readable")) {
      if (printed) paint();
      interactive(true);
    }
  }
  return {
    open,
    close,
    render,
    skip() {
      skip = true;
      wake();
    },
    get active() {
      return direction !== 0;
    },
    get moving() {
      return direction < 0 || (direction > 0 && !!node && progress < 1);
    },
    get ready() {
      return direction === 1 && progress === 1;
    },
  };
}
