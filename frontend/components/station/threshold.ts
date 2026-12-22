import * as THREE from "three";
import { atlasOptions } from "./paint-paper";
import { landing, type Site } from "./atlas";
import { bridgeHitU, bridgePlates, stripWidth } from "./bridge-plates";
import { bridgeGlaze, bridgeView } from "./bridge-glaze";
import { deckY } from "./deck-bounds";
import { grove } from "./grove";
import { symbols } from "./landmarks";
import { zones } from "./zones";

// Preserve the full 288 px emblem, with eight pixels of ink at each
// edge. The narrower gutters leave room for the bridge panel.
const tile = 304;
const navy = "#10283d";
const tau = 2 * Math.PI;

// Stamp the common dial once, then copy it along the landing sheet.
// Use the unused alpha channel of this opaque paint as a lamp mask.
function dial(c: CanvasRenderingContext2D) {
  const arc = (
    r: number,
    width: number,
    color: string | CanvasGradient,
    start = 0,
    end = tau,
  ) => {
    c.beginPath();
    c.arc(0, 0, r, start, end);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  };
  const alloy = c.createLinearGradient(-98, -88, 95, 98);
  alloy.addColorStop(0, "#875b35");
  alloy.addColorStop(0.25, "#ffefbf");
  alloy.addColorStop(0.54, "#b77e47");
  alloy.addColorStop(0.76, "#ffedbd");
  alloy.addColorStop(1, "#98602b");
  // Inset a twelve-point compass into the porcelain centre. The two
  // faces of each point catch opposite sides of the station's key light.
  arc(98, 1.5, "#ac8863");
  arc(94, 1, "#fff3d6");
  arc(37, 1.5, "#92744d99");
  arc(34, 1, "#fff5dd");
  for (let j = 0; j < 12; j++) {
    c.save();
    c.rotate((j * tau) / 12);
    const reach = j % 6 === 0 ? 72 : j % 3 === 0 ? 46 : 39;
    for (const side of [-1, 1]) {
      c.fillStyle = side < 0 ? "#b490608e" : "#fff6dd";
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(reach, 0);
      c.lineTo(15, side * 5);
      c.fill();
    }
    c.fillStyle = "#947452b0";
    c.fillRect(96, -1, 8, 2);
    c.fillStyle = alloy;
    c.fillRect(130, -1, 10, 2);
    c.restore();
  }
  arc(8, 5, alloy);
  arc(4, 7, "#354250");
  arc(107, 3, "#62523b61");
  arc(135, 2, "#4b3528");
  arc(139, 1.4, "#fff1b6");
  // Two curved lamp covers occupy the gaps in the bearing scale.
  for (const angle of [-Math.PI / 2, Math.PI / 2]) {
    const a = angle - 0.56,
      b = angle + 0.56;
    arc(124, 10, "#081621", a, b);
    arc(124, 6, alloy, a + 0.016, b - 0.016);
    arc(124, 3, "#fff1bd", a + 0.03, b - 0.03);
    c.save();
    c.globalCompositeOperation = "destination-out";
    arc(124, 13, "#00000026", a, b);
    arc(124, 5, "#00000080", a + 0.016, b - 0.016);
    c.restore();
  }
}

function bezel(c: CanvasRenderingContext2D) {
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
    c.arc(0, y, radius, 0, tau);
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
  dial(c);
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
}

function inlay(c: CanvasRenderingContext2D, site: Site | "grove") {
  const brass = c.createLinearGradient(0, 44, 0, 118);
  brass.addColorStop(0, "#ffebba");
  brass.addColorStop(0.5, "#b87934");
  brass.addColorStop(1, "#ffe6a1");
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
  c.strokeStyle = "#fff1ca";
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

export function thresholds(
  scene: THREE.Scene,
  skyWeights: { value: THREE.Vector3 },
  stone: THREE.DataTexture,
) {
  const canvas = document.createElement("canvas");
  const pads = [...zones, grove];
  canvas.width = tile * pads.length + stripWidth;
  canvas.height = tile;
  const c = canvas.getContext("2d", atlasOptions)!;
  const positions: number[] = [];
  const uv: number[] = [];
  const indices: number[] = [];
  // Include shared vertices on both sides of a strip boundary. A small
  // portrait frustum can intersect just the very first row of a panel.
  const spans: { box: THREE.Box3; start: number; end: number }[] = [];
  let start = 0;
  const point = new THREE.Vector3();
  function finish() {
    const box = new THREE.Box3();
    const end = indices.length;
    for (let i = start; i < end; i++)
      box.expandByPoint(point.fromArray(positions, indices[i] * 3));
    spans.push({ box: box.expandByScalar(0.002), start, end });
    start = end;
  }
  // Copy before painting the unique room symbols. The destination is
  // still clear, so source-over preserves the two lamp masks exactly.
  c.save();
  c.translate(tile / 2, tile / 2);
  bezel(c);
  c.restore();
  for (let n = 1; n < pads.length; n *= 2) {
    const width = tile * Math.min(n, pads.length - n);
    c.drawImage(canvas, 0, 0, width, tile, n * tile, 0, width, tile);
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
      // Keep the raised brass rim below the contact shadow (+15 mm).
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
      const a = (j * tau) / segments;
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
  // Keep east and west approaches apart on the index buffer. One
  // contiguous draw can skip the other side of the station on a turn.
  spans.sort((a, b) => a.box.min.x + a.box.max.x - b.box.min.x - b.box.max.x);
  const order = new Uint16Array(indices.length);
  let offset = 0;
  for (const span of spans) {
    const first = offset;
    for (let i = span.start; i < span.end; i++) order[offset++] = indices[i];
    span.start = first;
    span.end = offset;
  }
  geometry.setIndex(new THREE.BufferAttribute(order, 1));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const material = new THREE.MeshBasicMaterial({
    map,
    polygonOffset: true,
    polygonOffsetUnits: -1,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.skyWeights = skyWeights;
    shader.uniforms.bridgeStone = { value: stone };
    shader.vertexShader =
      "varying vec3 vBridge;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n" + bridgeView,
      );
    shader.fragmentShader =
      "uniform vec3 skyWeights;\n" +
      bridgeGlaze(canvas.width) +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `if(vMapUv.x<0.){
             diffuseColor*=bridgeFinish(map,vMapUv);
           }else{
             #include <map_fragment>
           }`,
        )
        .replace(
          "#include <opaque_fragment>",
          `// The opaque pass resets alpha after the lamp mask is read.
           float waylight=(1.-diffuseColor.a)*dot(skyWeights,vec3(.06,.86,1.64));
           outgoingLight+=vec3(1.,.48,.125)*waylight;
           #include <opaque_fragment>`,
        );
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "Landing inlays";
  // Let the traveller, rail and fittings write depth first. The plates
  // still cover the much more expensive plaza floor (order 90).
  mesh.renderOrder = 80;
  mesh.matrixAutoUpdate = false;
  scene.add(mesh);
  function clip(lens: THREE.Frustum) {
    let first = 0,
      last = spans.length - 1;
    while (first <= last && !lens.intersectsBox(spans[first].box)) first++;
    mesh.visible = first <= last;
    if (!mesh.visible) return;
    while (last > first && !lens.intersectsBox(spans[last].box)) last--;
    const begin = spans[first].start;
    geometry.setDrawRange(begin, spans[last].end - begin);
  }
  // A map jump or pointer ray can precede the first paint at its new
  // destination. Never restrict picking to the old camera's draw range.
  const raycast = mesh.raycast;
  mesh.raycast = (caster, hits) => {
    const { start, count } = geometry.drawRange;
    try {
      geometry.setDrawRange(0, order.length);
      const first = hits.length;
      raycast.call(mesh, caster, hits);
      for (let i = first; i < hits.length; i++) {
        const coord = hits[i].uv;
        if (coord && coord.x < 0) coord.x = bridgeHitU(coord.x, canvas.width);
      }
    } finally {
      geometry.setDrawRange(start, count);
    }
  };
  return { material, clip };
}
