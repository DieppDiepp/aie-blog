import * as T from "three";
import { boardY } from "./chess-place";

// Painted into the shared vertex buffers, independent of team colour.
export function gilding(tint: number) {
  switch (tint) {
    case 0xe9b654:
    case 0xcf955b:
    case 0xc28a46:
    case 0xf8ca73:
      return 128;
    case 0xdc3816:
    case 0x4febda:
      return 255;
    default:
      return 0;
  }
}

export function carvedStone(board?: T.DataTexture) {
  const paint = new T.MeshStandardMaterial({ vertexColors: true });
  paint.customProgramCacheKey = () =>
    board ? "Chessboard inlay" : "Carved chessmen";
  paint.onBeforeCompile = (shader) => {
    const common = "varying vec3 carving; varying float finish;\n";
    shader.vertexShader =
      "attribute float polish;\n" +
      common +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\ncarving=position; finish=polish;",
      );
    if (board) shader.uniforms.contact = { value: board };
    shader.fragmentShader =
      common +
      (board ? "uniform sampler2D contact;\n" : "") +
      shader.fragmentShader
        .replace(
          "#include <roughnessmap_fragment>",
          `
       vec3 q=carving*vec3(56.,81.,35.);
       float detail=1.-smoothstep(.51,1.8,length(fwidth(q)));
       float vein=sin(q.x*.74+q.y*.32+q.z*.64+.42*sin(1.1*q.x-.47*q.z)+.18*sin(3.*q.y+q.z));
       float gold=1.-step(.12,abs(finish-.5));
       float jewel=step(.9,finish);
       float cut=detail*(.5-smoothstep(.023,.19,abs(vein)));
       diffuseColor.rgb*=1.+(1.-gold-jewel)*.072*cut;
       float roughnessFactor=.45-.17*gold-.25*jewel+.047*cut;
     `,
        )
        .replace(
          "#include <metalnessmap_fragment>",
          "float metalnessFactor=.13+.68*gold;",
        )
        .replace(
          "#include <opaque_fragment>",
          (board
            ? `
        if(carving.y>1.048&&max(abs(carving.x),abs(carving.z))<1.44){
          float ao=texture2D(contact,carving.xz/3.+.5).r;
          outgoingLight*=1.-ao*vec3(.75,.7,.63);
        }
     `
            : `
        vec3 eyeRay=normalize(vViewPosition);
        float bevel=1.-clamp(dot(eyeRay,normal),0.,1.);
        float sheen=pow(max(0.,dot(reflect(-eyeRay,normal),normalize(vec3(-.38,.58,.72)))),36.);
        outgoingLight+=vec3(.26,.42,.62)*bevel*bevel*.23;
        outgoingLight+=diffuseColor.rgb*(.087+gold*.23+jewel*.35);
        outgoingLight+=vec3(1.,.88,.65)*sheen*(.068+gold*.41+jewel*.81);
        outgoingLight*=.70+.30*smoothstep(.001,.055,carving.y);
     `) + "\n#include <opaque_fragment>",
        );
  };
  return paint;
}

// Raised inlays lie flush against the top or side of the plinth. Keep
// the rounded ridge and its two bevels, omitting the buried half of each
// tube and the overlapping end caps. Accumulate all strokes by pigment.
export function inlayStrips() {
  const vertices: number[] = [],
    normals: number[] = [],
    indices: number[] = [];
  const point = new T.Vector3(),
    axis = new T.Vector3(),
    side = new T.Vector3(),
    normal = new T.Vector3();
  function line(
    a: [number, number, number],
    b: [number, number, number],
    front: T.Vector3,
    r: number,
  ) {
    point.fromArray(a);
    axis.fromArray(b).sub(point).normalize();
    side.crossVectors(axis, front);
    let start = vertices.length / 3;
    for (let j = -1; j <= 1; j++) {
      const angle = j * Math.PI * 0.48;
      normal
        .copy(front)
        .multiplyScalar(Math.cos(angle))
        .addScaledVector(side, Math.sin(angle));
      for (const end of [a, b]) {
        point
          .fromArray(end)
          .addScaledVector(normal, r)
          .addScaledVector(axis, (end === a ? -1 : 1) * 0.24 * r);
        vertices.push(point.x, point.y, point.z);
        normals.push(normal.x, normal.y, normal.z);
      }
      if (j < 1)
        indices.push(
          start,
          start + 2,
          start + 1,
          start + 1,
          start + 2,
          start + 3,
        );
      start += 2;
    }
  }
  function finish() {
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    geo.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
    geo.setIndex(indices);
    return geo;
  }
  return { line, finish };
}

// Each stone square sits in a shared brass bed. The bottom is buried.
// Stamp all 64 tops and the four sloping cuts separately so a distant
// view can skip the half-centimetre edges without changing square IDs.
export function chessTiles(side: number, surface: number, bevel: boolean) {
  const count = 64 * (bevel ? 4 : 1);
  const position = new T.BufferAttribute(new Float32Array(count * 12), 3);
  const normal = new T.BufferAttribute(new Float32Array(count * 12), 3);
  const color = new T.BufferAttribute(new Uint8Array(count * 12), 3, true);
  const index = new Uint16Array(count * 6);
  const palette = [new T.Color(0xe2c79b), new T.Color(0x24545a)];
  // Metres. The exposed rim rises 5.5 mm from the inlay to the top.
  const top = side / 2 - 0.0024,
    foot = side / 2 - 0.0012,
    rise = 0.0055;
  const corners = [
    [-1, -1],
    [-1, 1],
    [1, 1],
    [1, -1],
  ];
  const n = new T.Vector3();
  let cursor = 0;
  function quad(x: number, z: number, tint: T.Color, face: number) {
    const p = cursor;
    function put(i: number, r: number, y: number) {
      const [dx, dz] = corners[i];
      position.setXYZ(cursor, x + dx * r, y, z + dz * r);
      normal.setXYZ(cursor, n.x, n.y, n.z);
      color.setXYZ(cursor++, tint.r, tint.g, tint.b);
    }
    if (bevel) {
      const next = (face + 1) % 4;
      const [a, b] = corners[face],
        [c, d] = corners[next];
      n.set((a + c) * 0.5 * rise, foot - top, (b + d) * 0.5 * rise).normalize();
      put(face, top, surface);
      put(face, foot, surface - rise);
      put(next, foot, surface - rise);
      put(next, top, surface);
    } else {
      n.set(0, 1, 0);
      for (let i = 0; i < 4; i++) put(i, top, surface);
    }
    index.set([p, p + 1, p + 2, p, p + 2, p + 3], p * 1.5);
  }
  for (let file = 0; file < 8; file++)
    for (let rank = 0; rank < 8; rank++)
      for (let face = 0; face < (bevel ? 4 : 1); face++)
        quad(
          (file - 3.5) * side,
          (rank - 3.5) * side,
          palette[(file + rank) % 2],
          face,
        );
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", position);
  geometry.setAttribute("normal", normal);
  geometry.setAttribute("color", color);
  geometry.setAttribute(
    "polish",
    new T.BufferAttribute(new Uint8Array(cursor), 1, true),
  );
  geometry.setIndex(new T.BufferAttribute(index, 1));
  return geometry;
}

// Only the 3 m play surface receives these contacts. The stamp follows
// each foot, including the captured piece and both castling actors.
export function boardShade() {
  const size = 128;
  const data = new Uint8Array(size * size);
  const map = new T.DataTexture(data, size, size, T.RedFormat);
  map.magFilter = map.minFilter = T.LinearFilter;
  const material = carvedStone(map);
  material.addEventListener("dispose", () => map.dispose());
  function update(pieces: T.Group[]) {
    data.fill(0);
    for (const piece of pieces) {
      const rise = piece.position.y - boardY;
      if (rise >= 0.54 || piece.scale.x < 0.01) continue;
      const scale = size / 3;
      const cx = (piece.position.x + 0.009 + rise * 0.14) * scale + size * 0.5;
      const cy = (piece.position.z + 0.006 + rise * 0.08) * scale + size * 0.5;
      const strength = 1 - T.MathUtils.smoothstep(rise, 0, 0.54);
      const foot =
        (piece.userData.piece.toLowerCase() === "p" ? 0.108 : 0.136) *
        piece.scale.x;
      const core = Math.max(0, foot * 0.83 - rise * 0.36) * scale;
      const rim = (foot + 0.066 + rise * 0.18) * scale;
      for (
        let j = Math.max(0, Math.floor(cy - rim));
        j < Math.min(size, cy + rim);
        j++
      ) {
        for (
          let i = Math.max(0, Math.floor(cx - rim));
          i < Math.min(size, cx + rim);
          i++
        ) {
          const d = (i + 0.5 - cx) ** 2 + (j + 0.5 - cy) ** 2;
          const alpha =
            strength *
            piece.scale.x *
            (1 - T.MathUtils.smoothstep(d, core * core, rim * rim));
          const k = j * size + i;
          data[k] = Math.max(data[k], Math.round(255 * alpha));
        }
      }
    }
    map.needsUpdate = true;
  }
  return { material, update, map };
}
