import * as T from "three";
import { assembly } from "./assembly";
import { box, group, part, bake, drum } from "./parts";
import type { BookPose } from "./instrument-frame";
import { sheetRoller } from "./sheet-roller";
import { imprintPage } from "./book-ink";
import { makeDial, etchDial } from "./book-dial";
import { spines, type Entry } from "./zones";

// Bind the visible card to a stable article, even when the public shelf
// receives another batch while the author is being inspected.
export type Leaf = { entry: Entry; number: number; direction: 1 | -1 };
type Binding = Record<"gold" | "blue" | "ivory" | "red", T.Material>;

const width = 0.548,
  height = 0.742,
  columns = 28;
const ink = "#16273a",
  rust = "#b64418";
function paper() {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 1040;
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}
function print(map: T.CanvasTexture, leaf?: Leaf | null) {
  const c = (map.image as HTMLCanvasElement).getContext("2d", {
    alpha: false,
  })!;
  const accent = leaf ? rust : "#225460";
  const wash = c.createLinearGradient(
    leaf === undefined ? 768 : 0,
    0,
    leaf === undefined ? 0 : 768,
    0,
  );
  wash.addColorStop(0, "#aa7951");
  wash.addColorStop(0.06, "#ecd0a2");
  wash.addColorStop(0.16, "#ffebc5");
  wash.addColorStop(0.86, "#ffeac4");
  wash.addColorStop(1, "#efd19e");
  c.fillStyle = wash;
  c.fillRect(0, 0, 768, 1040);
  c.strokeStyle = "#a6713c";
  c.lineWidth = 3;
  c.strokeRect(35, 35, 698, 970);
  c.lineWidth = 1.5;
  c.strokeRect(44, 44, 680, 952);
  for (const x of [44, 724])
    for (const y of [44, 996]) {
      c.save();
      c.translate(x, y);
      c.rotate(Math.PI / 4);
      c.fillStyle = "#95602c";
      c.fillRect(-8, -8, 16, 16);
      c.restore();
    }
  if (leaf === null) {
    // Ruled endpaper remains visible through selectable text at the dock.
    c.fillStyle = "#87532713";
    for (let y = 62; y < 996; y += 28)
      for (let x = 61; x < 724; x += 28) c.fillRect(x, y, 2.7, 2.7);
    map.needsUpdate = true;
    return;
  }
  c.fillStyle = accent;
  c.font = "bold 37px monospace";
  c.fillText(
    leaf
      ? String(leaf.number).padStart(2, "0") +
          "   /   " +
          (spines[leaf.entry.slug] ?? "BÀI VIẾT")
      : "AIE   /   TÁC GIẢ",
    84,
    136,
    580,
  );
  c.fillRect(83, 173, 598, 3);
  c.fillStyle = ink;
  if (!leaf) {
    c.font = 'bold 142px "Newsreader Variable", "Times New Roman"';
    c.fillText("Nguyên", 82, 346, 603);
    c.font = "36px monospace";
    c.fillText("AI ENGINEER BLOG", 89, 421);
    etchDial(c);
  } else {
    const { title, minutes } = leaf.entry;
    function lines(size: number) {
      c.font = "bold " + size + 'px "Newsreader Variable", "Times New Roman"';
      const output: string[] = [];
      let line = "";
      for (const word of title.split(/\s+/)) {
        if (line && c.measureText(line + " " + word).width > 600) {
          output.push(line);
          line = "";
        }
        line = line ? line + " " + word : word;
      }
      return [...output, line];
    }
    let size = 76,
      rows = lines(size);
    while (size > 43 && size * (rows.length * 1.13) > 575)
      rows = lines((size -= 3));
    rows.forEach((line, i) =>
      c.fillText(line, 82, 210 + size * (0.95 + i * 1.13), 601),
    );
    c.fillStyle = rust;
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      const x = 84 + i * 48;
      c.moveTo(x, 927);
      c.lineTo(x + 46, 842);
      c.lineTo(x + 79, 842);
      c.lineTo(x + 33, 927);
      c.fill();
    }
    if (minutes) {
      c.font = "bold 36px monospace";
      c.textAlign = "right";
      c.fillText(minutes + " PHÚT ĐỌC", 684, 900, 380);
      c.textAlign = "start";
    }
  }
  map.needsUpdate = true;
}

// Integrate the tangent of a circular arc along the sheet. The crease at
// the spine remains attached and the paper keeps the same length mid-turn.
export function foldPage(geometry: T.PlaneGeometry, turn: number, tilt = 0.15) {
  const attrs = geometry.attributes.position;
  const steps = geometry.parameters.widthSegments;
  const bend = 1.32 * Math.sin(Math.PI * turn);
  const theta = tilt + (Math.PI - 2 * tilt) * turn;
  const offset = -0.016 * (tilt / 0.15) * Math.cos(Math.PI * turn);
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const half = bend * u * 0.5;
    const radius = width * u * (half > 1e-6 ? Math.sin(half) / half : 1);
    const slope = theta + bend * 0.5 - half;
    const x = offset + 0.028 * Math.cos(theta) + radius * Math.cos(slope);
    const z = 0.109 + 0.028 * Math.sin(theta) + radius * Math.sin(slope);
    attrs.setXYZ(i, x, height / 2, z);
    attrs.setXYZ(i + steps + 1, x, -height / 2, z);
  }
  attrs.needsUpdate = true;
}
// The studio window and the moving journal share the binding dimensions.
export function journalBoard(panel: T.Group, m: Binding, side: number) {
  const x = side * 0.302;
  box(panel, m.blue, x, 0, 0, 0.596, 0.827, 0.056);
  for (const y of [-0.38, 0.38])
    box(panel, m.gold, x, y, 0.032, 0.577, 0.024, 0.023);
  box(panel, m.ivory, x, 0, 0.067, 0.55, 0.744, 0.075);
  return x;
}

export function journal(p: T.Group, m: Binding, first?: Leaf) {
  return assembly(bindJournal(p, m, first)).finish();
}
export function* bindJournal(p: T.Group, m: Binding, first?: Leaf) {
  const spine = group(p);
  const author = paper(),
    face = paper(),
    reverse = paper();
  print(author);
  yield;
  print(face, first);
  let current = first;
  const covers = [-1, 1].map((side) => {
    const panel = group(spine);
    const x = journalBoard(panel, m, side);
    for (let i = 0; i < 4; i++)
      box(
        panel,
        m.gold,
        x + side * 0.275,
        0,
        0.04 + i * 0.016,
        0.004,
        0.72,
        0.003,
      );
    if (side < 0)
      for (const y of [-0.31, -0.23, 0.23, 0.31])
        drum(panel, m.gold, 0, y, 0.024, 0.041, 0.038, 16);
    for (const sign of [-1, 1]) {
      for (const edge of [-1, 1]) {
        const px = x + edge * 0.262;
        box(panel, m.gold, px, 0.395 * sign, 0.032, 0.055, 0.028, 0.012);
        box(
          panel,
          m.gold,
          x + edge * 0.287,
          0.35 * sign,
          0.032,
          0.018,
          0.101,
          0.012,
        );
        box(
          panel,
          m.blue,
          x + edge * 0.283,
          0.389 * sign,
          0.041,
          0.009,
          0.009,
          0.008,
        ).rotation.z = 0.785;
      }
    }
    bake(panel, "compact");
    panel.name = side > 0 && first ? "journal-article" : "journal-author";
    const sheet = part(
      panel,
      new T.PlaneGeometry(width, height, side > 0 ? 112 : 1, 1),
      new T.MeshBasicMaterial({ map: side > 0 ? face : author }),
      x,
      0,
      0.106,
    );
    return { panel, sheet };
  });
  yield;
  const roll = sheetRoller(covers[1].panel, covers[1].sheet, m);
  const binding = group(spine);
  drum(binding, m.blue, 0, 0, 0.022, 0.031, 0.778, 16);
  for (const y of [
    -0.337, -0.284, -0.256, -0.204, -0.09, 0.09, 0.204, 0.256, 0.284, 0.337,
  ])
    drum(binding, m.gold, 0, y, 0.022, 0.036, 0.007, 16);
  bake(binding, "compact");
  yield;
  const dial = makeDial(covers[0].panel, m);
  const right = covers[1].sheet.material as T.MeshBasicMaterial;
  const bookmark = box(spine, m.red, 0.48, -0.409, 0.114, 0.061, 0.189, 0.011);
  const leaf = group(spine);
  leaf.visible = false;
  const front = new T.MeshBasicMaterial({ map: reverse });
  const back = new T.MeshBasicMaterial({ map: author, side: T.BackSide });
  const sheets = [front, back].map((mat) => {
    const plane = new T.PlaneGeometry(width, height, columns, 1);
    (plane.attributes.position as T.BufferAttribute).setUsage(
      T.DynamicDrawUsage,
    );
    if (mat === back) {
      const uv = plane.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    }
    const mesh = part(leaf, plane, mat, 0, 0, 0);
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    return plane;
  });
  // Reuse the flexible geometry and the selected article's exact print.
  // The underside of that page becomes the left plate as the book opens.
  yield;
  const register = paper();
  print(register, null);
  let stamped = false;
  const lining = new T.MeshBasicMaterial({ map: register });
  const blank = part(
    covers[1].panel,
    new T.PlaneGeometry(width, height),
    lining,
    0.302,
    0,
    0.106,
  );
  const flap = group(spine);
  const moving = part(flap, sheets[0], right, 0, 0, 0);
  const verso = part(flap, sheets[1], back, 0, 0, 0);
  for (const sheet of [moving, verso, blank]) {
    sheet.frustumCulled = false;
    sheet.raycast = () => {};
  }
  blank.visible = flap.visible = false;
  let started = 0,
    forward = true;
  function swap() {
    const map = right.map;
    right.map = front.map;
    front.map = map;
  }
  function settle() {
    if (leaf.visible && !forward) swap();
    leaf.visible = false;
  }
  function change(next: Leaf, time: number, instant: boolean) {
    if (current?.entry.slug === next.entry.slug) return false;
    settle();
    current = next;
    covers[1].panel.name = "journal-article";
    if (instant) {
      print(right.map as T.CanvasTexture, next);
      return false;
    }
    forward = next.direction > 0;
    print(front.map as T.CanvasTexture, next);
    if (forward) swap();
    started = time;
    leaf.visible = true;
    return true;
  }
  return {
    imprint(page: HTMLElement, turning = false) {
      if (turning === false) stamped = true;
      const spare = turning ? (front.map as T.CanvasTexture) : register;
      print(spare, null);
      imprintPage(spare.image, page);
    },
    // A parked journal keeps the real binding, but the public shelf may
    // have changed or become empty while the traveller was outside.
    reopen(next?: Leaf) {
      settle();
      if (current?.entry === next?.entry && current?.number === next?.number)
        return;
      current = next;
      covers[1].panel.name = next ? "journal-article" : "journal-author";
      print(right.map as T.CanvasTexture, next);
    },
    change,
    settle,
    spine,
    feed(seconds: number) {
      if (!leaf.visible) return 0;
      const phase = T.MathUtils.smoothstep(seconds - started, 0, 0.53);
      return (forward ? 1 : -1) * 0.14 * Math.sin(Math.PI * phase);
    },
    get turning() {
      return leaf.visible;
    },
    animate(
      t: number,
      seconds: number,
      focus: number,
      article = false,
      pose?: BookPose,
      pageScale = 1,
    ) {
      if (leaf.visible) {
        const a = T.MathUtils.smoothstep(seconds - started, 0, 0.53);
        if (a >= 1 || focus > 0) settle();
        else for (const geo of sheets) foldPage(geo, forward ? a : 1 - a);
      }
      covers.forEach(
        ({ panel }, i) =>
          (panel.rotation.y = (i ? 1 : -1) * (-1.14 + 0.99 * t) * (1 - focus)),
      );
      const study = article ? 0 : T.MathUtils.smoothstep(focus, 0.09, 0.97);
      const turn =
        focus === 1 && pose
          ? pose.turn
          : T.MathUtils.smoothstep(study, 0, 0.81);
      const rise = T.MathUtils.smoothstep(study, 0.78, 1);
      dial(rise, pose?.angle ?? 0, turn);
      spine.position.z = article
        ? 0
        : 0.34 * T.MathUtils.smoothstep(focus, 0, 0.8);
      // Hand the live print to selectable DOM only at the final pose.
      if (stamped && focus === 1 && pose) {
        print(register, null);
        stamped = false;
      }
      const unfurl = article ? T.MathUtils.smoothstep(focus, 0.27, 0.98) : 0;
      const stretch = T.MathUtils.lerp(
        1,
        pageScale,
        T.MathUtils.smoothstep(unfurl, 0.3, 1),
      );
      // Reveal the underprint from the far edge instead of squeezing a
      // whole desktop page onto the still-narrow board during deployment.
      register.repeat.x = article ? Math.min(1, stretch / pageScale) : 1;
      register.offset.x = 1 - register.repeat.x;
      blank.visible = study > 0 || unfurl > 0;
      covers[1].sheet.visible = study === 0 && unfurl < 0.96;
      // Keep the underprint clear of the moving sheet, then seat it on
      // the very same focal plane for the handoff to selectable text.
      blank.position.z = covers[1].sheet.visible ? 0.105 : 0.106;
      roll(unfurl, stretch, pose?.read ?? 0);
      flap.visible = turn > 0 && turn < 1;
      if (flap.visible) {
        moving.material = focus < 1 ? right : front;
        for (const geo of sheets) foldPage(geo, turn, 0.15 * (1 - focus));
      }
      for (const [i, { panel }] of covers.entries()) {
        const selected = article && i === 1;
        // Only a single article detaches. For the portfolio lift both boards.
        const reach = selected ? T.MathUtils.smoothstep(focus, 0.06, 0.71) : 0;
        const center = selected ? T.MathUtils.smoothstep(focus, 0.37, 1) : 0;
        panel.scale.x = selected ? stretch : 1;
        panel.position.set(-0.302 * center * stretch, 0, 0.34 * reach);
      }
      bookmark.visible = t > 0.97 && (!article || focus < 0.2);
      bookmark.position.y = -0.409 - 0.037 * study;
      bookmark.position.z = 0.114 - 0.015 * study;
      spine.rotation.x = -0.26 * t * (1 - focus);
    },
  };
}
