import * as T from "three";
import { box, group, part, bake, drum } from "./parts";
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
function print(map: T.CanvasTexture, leaf?: Leaf) {
  const c = (map.image as HTMLCanvasElement).getContext("2d", {
    alpha: false,
  })!;
  const accent = leaf ? rust : "#225460";
  const wash = c.createLinearGradient(leaf ? 0 : 768, 0, leaf ? 768 : 0, 0);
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
    c.font = "bold 142px Georgia";
    c.fillText("Nguyên", 82, 355, 603);
    c.font = "42px monospace";
    c.fillText("AI ENGINEER BLOG", 89, 453);
    c.strokeStyle = accent;
    c.lineWidth = 4;
    for (let i = 0; i < 6; i++) {
      c.beginPath();
      c.ellipse(384, 719, 214, 66, (i * Math.PI) / 6, 0, Math.PI * 2);
      c.stroke();
    }
    c.fillStyle = rust;
    c.beginPath();
    c.arc(384, 719, 33, 0, Math.PI * 2);
    c.fill();
  } else {
    const { title, minutes } = leaf.entry;
    function lines(size: number) {
      c.font = "bold " + size + "px Georgia";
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
export function foldPage(geometry: T.PlaneGeometry, turn: number) {
  const attrs = geometry.attributes.position;
  const steps = geometry.parameters.widthSegments;
  const bend = 1.32 * Math.sin(Math.PI * turn);
  const theta = 0.15 + (Math.PI - 0.3) * turn;
  const offset = -0.016 * Math.cos(Math.PI * turn);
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
export function journal(p: T.Group, m: Binding, first?: Leaf) {
  const spine = group(p);
  const author = paper(),
    face = paper(),
    reverse = paper();
  print(author);
  print(face, first);
  let current = first;
  const covers = [-1, 1].map((side) => {
    const panel = group(spine),
      x = side * 0.302;
    box(panel, m.blue, x, 0, 0, 0.596, 0.827, 0.056);
    for (const y of [-0.38, 0.38])
      box(panel, m.gold, x, y, 0.032, 0.577, 0.024, 0.023);
    box(panel, m.ivory, x, 0, 0.067, 0.55, 0.744, 0.075);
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
    bake(panel, "compact");
    if (side > 0 && first) panel.name = "journal-article";
    const sheet = part(
      panel,
      new T.PlaneGeometry(width, height),
      new T.MeshBasicMaterial({ map: side > 0 ? face : author }),
      x,
      0,
      0.106,
    );
    return { panel, sheet };
  });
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
    change,
    get turning() {
      return leaf.visible;
    },
    animate(t: number, seconds: number, focus: number, article = false) {
      if (leaf.visible) {
        const a = T.MathUtils.smoothstep(seconds - started, 0, 0.53);
        if (a >= 1 || focus > 0) settle();
        else for (const geo of sheets) foldPage(geo, forward ? a : 1 - a);
      }
      covers.forEach(
        ({ panel }, i) =>
          (panel.rotation.y = (i ? 1 : -1) * (-1.14 + 0.99 * t) * (1 - focus)),
      );
      for (const [i, { panel }] of covers.entries()) {
        const selected = i === Number(article);
        // Release the hinge before sliding the chosen side into the lens.
        const reach = selected ? T.MathUtils.smoothstep(focus, 0.06, 0.71) : 0;
        const center = selected ? T.MathUtils.smoothstep(focus, 0.37, 1) : 0;
        panel.position.set((i ? -1 : 1) * 0.302 * center, 0, 0.34 * reach);
      }
      bookmark.visible = t > 0.97 && focus < 0.2;
      spine.rotation.x = -0.26 * t * (1 - focus);
    },
  };
}
