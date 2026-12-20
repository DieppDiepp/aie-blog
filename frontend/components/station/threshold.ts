import * as THREE from "three";
import { landing, type Site } from "./atlas";
import { bridgePlates, stripWidth } from "./bridge-plates";
import { deckY } from "./deck-bounds";
import { grove } from "./grove";
import { symbols } from "./landmarks";
import { zones } from "./zones";

// Preserve the full 288 px emblem, with eight pixels of ink at each
// edge. The narrower gutters leave room for the bridge panel.
const tile = 304;

function inlay(c: CanvasRenderingContext2D, site: Site | "grove") {
  const navy = "#10283d";
  const ivory = "#fff1ca";
  const brass = c.createLinearGradient(-104, -110, 104, 110);
  brass.addColorStop(0, "#ae6631");
  brass.addColorStop(0.23, "#ffe5a3");
  brass.addColorStop(0.51, "#ce843a");
  brass.addColorStop(0.8, "#fff0b6");
  brass.addColorStop(1, "#935026");
  const stone = c.createLinearGradient(-30, -90, 30, 88);
  stone.addColorStop(0, "#b8b4ac");
  stone.addColorStop(1, "#f6e5cc");
  const disc = (radius: number, color: string | CanvasGradient, y = 0) => {
    c.beginPath();
    c.arc(0, y, radius, 0, 2 * Math.PI);
    c.fillStyle = color;
    c.fill();
  };
  // Offset the edges of the brass lip and recessed stone in opposite directions.
  c.fillStyle = navy;
  c.fillRect(-tile / 2, -tile / 2, tile, tile);
  disc(140, "#593c29", 2);
  disc(140, brass, -1);
  disc(133, navy);
  disc(115, brass);
  disc(111, "#635348");
  disc(109, stone, 2);
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    c.fillStyle = ivory;
    for (let i = -4; i <= 4; i++) {
      c.save();
      c.rotate((i * Math.PI) / 16);
      c.fillRect(121, -1.5, 6, 3);
      c.restore();
    }
    c.fillStyle = navy;
    c.fillRect(88, -5, 30, 10);
    c.fillStyle = brass;
    c.fillRect(92, -2, 33, 4);
    c.restore();
  }

  c.save();
  c.translate(0, -73);
  c.transform(1, 0, -0.36, 1, 0, 0);
  for (const x of [-19, 0, 19]) {
    c.fillStyle = "#954221";
    c.fillRect(x - 6, -20, 12, 43);
    c.fillStyle = "#ff6214";
    c.fillRect(x - 6, -21, 12, 41);
  }
  c.restore();

  // Place the portal's diamond on the camera side, clear of the visitor's boots.
  c.translate(0, 87);
  c.scale(1, 1.19);
  c.save();
  c.rotate(Math.PI / 4);
  c.fillStyle = navy;
  c.fillRect(-33, -33, 66, 66);
  c.strokeStyle = brass;
  c.lineWidth = 3;
  c.strokeRect(-29, -29, 58, 58);
  c.restore();
  c.scale(2, 2);
  c.translate(-12, -12);
  c.strokeStyle = ivory;
  c.lineWidth = 2.3;
  c.lineJoin = c.lineCap = "round";
  c.stroke(
    new Path2D(
      site === "grove"
        ? "M3 22 17 7 M6 18Q1 5 21 2q1 18-15 16M10 14v-4m2 2h5"
        : symbols[site],
    ),
  );
}

export function thresholds(scene: THREE.Scene) {
  const canvas = document.createElement("canvas");
  const pads = [...zones, grove];
  canvas.width = tile * pads.length + stripWidth;
  canvas.height = tile;
  const c = canvas.getContext("2d")!;
  const positions: number[] = [];
  const uv: number[] = [];
  const indices: number[] = [];
  // Keep the full index available for raycasts, including map jumps
  // outside the last camera. Only skip a completely unseen batch.
  const boxes: THREE.Box3[] = [];
  let start = 0;
  const point = new THREE.Vector3();
  function finish() {
    const box = new THREE.Box3();
    for (; start < positions.length; start += 3)
      box.expandByPoint(point.fromArray(positions, start));
    boxes.push(box.expandByScalar(0.002));
  }
  const segments = 64;
  pads.forEach((zone, i) => {
    c.save();
    c.translate((i + 0.5) * tile, tile / 2);
    inlay(c, zone.id === "pin" ? "grove" : zone.id);
    c.restore();

    const { x, z, yaw } = landing(zone);
    const center = positions.length / 3;
    const size = zone.id === "pin" || zone.id === "core" ? 1.12 : 0.74;
    const vertex = (u: number, v: number) => {
      // The far lip of a landing overlaps the last bridge plate. Keep it
      // above the plate (+7.5 mm) and below the contact shadow (+15 mm).
      positions.push(
        x + size * (u * Math.cos(yaw) + v * Math.sin(yaw)),
        deckY + 0.011,
        z + size * (v * Math.cos(yaw) - u * Math.sin(yaw)),
      );
      // Keep a navy gutter for mip filtering between adjacent atlas tiles.
      uv.push(
        ((i + 0.5) * tile + 144 * u) / canvas.width,
        0.5 - (144 * v) / tile,
      );
    };
    vertex(0, 0);
    for (let j = 0; j < segments; j++) {
      const a = (j * 2 * Math.PI) / segments;
      vertex(Math.cos(a), -Math.sin(a));
      indices.push(center, center + 1 + j, center + 1 + ((j + 1) % segments));
    }
    finish();
  });
  bridgePlates(c, canvas.width, canvas.height, positions, uv, indices, finish);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const material = new THREE.MeshBasicMaterial({
    map,
    polygonOffset: true,
    polygonOffsetUnits: -1,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "Landing inlays";
  mesh.matrixAutoUpdate = false;
  scene.add(mesh);
  function clip(lens: THREE.Frustum) {
    mesh.visible = boxes.some(lens.intersectsBox, lens);
  }
  return { material, clip };
}
