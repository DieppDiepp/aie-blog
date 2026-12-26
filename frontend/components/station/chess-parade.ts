import * as T from "three";
import { boardY, pieceReach } from "./chess-place";

// Eight-sided profiles share a vertex order, so the entire position fits
// one instanced draw. The same profile index also selects the normal field.
// Each rank gets its own head, shoulders and height instead of a scaled cone.
type Row = [radius: number, height: number, forward?: number];
const ranks: Record<string, Row[]> = {
  p: [
    [0, 0],
    [10.8, 1],
    [10, 4],
    [8, 5],
    [6, 11],
    [8, 16],
    [5, 18],
    [6, 21],
    [4, 26],
    [0, 27.58],
  ],
  r: [
    [0, 0],
    [13.6, 1],
    [13, 4],
    [11, 6],
    [9, 18],
    [9, 25],
    [12, 27],
    [12, 30],
    [10, 34],
    [0, 36],
  ],
  n: [
    [0, 0],
    [13.6, 1],
    [13, 4],
    [11, 6],
    [8, 16, -2],
    [8, 23, 1],
    [6, 25, 10],
    [6, 31, 7],
    [5, 35, 0],
    [0, 41, -1],
  ],
  b: [
    [0, 0],
    [13.6, 1],
    [13, 4],
    [11, 6],
    [8, 21],
    [10, 26],
    [5, 32],
    [7, 36],
    [4, 41],
    [0, 46.15],
  ],
  q: [
    [0, 0],
    [13.6, 1],
    [13, 4],
    [11, 6],
    [8, 23],
    [11, 28],
    [6, 32],
    [6, 36],
    [9, 43],
    [0, 45.4],
  ],
  k: [
    [0, 0],
    [13.6, 1],
    [13, 4],
    [11, 6],
    [10, 24],
    [13, 30],
    [7, 33],
    [8, 40],
    [8, 45],
    [0, 51.06],
  ],
};

// Wrap the last sector onto the first and share a single vertex at
// each pole. Split meridians left a lighting seam down the raised
// crowns and zero-length normals at the poles.
const sectors = 8;
const rings = ranks.p.length - 2;
const top = 1 + sectors * rings;
function vertex(sector: number, row: number) {
  if (row === 0) return 0;
  if (row > rings) return top;
  return (sector % sectors) * rings + row;
}

function profile(code: string, faces: T.BufferAttribute) {
  const rows = ranks[code];
  const pos = new T.BufferAttribute(new Float32Array(3 * (top + 1)), 3);
  const crown = code === "r" || code === "q" || code === "k";
  for (let i = 0; i < sectors; i++) {
    const angle = (i * 2 * Math.PI) / sectors;
    const x = Math.sin(angle), z = Math.cos(angle);
    for (let j = 1; j <= rings; j++) {
      const [radius, y, forward = 0] = rows[j];
      const notch = crown && i % 2 === 1 && j === rings ? 3.6 : 0;
      pos.setXYZ(
        vertex(i, j),
        x * radius * 0.01,
        (y - notch) * 0.01,
        (z * radius + forward) * 0.01,
      );
    }
  }
  const [, height, offset = 0] = rows[rings + 1];
  pos.setXYZ(top, 0, height * 0.01, offset * 0.01);
  const shape = new T.BufferGeometry();
  shape.setAttribute("position", pos);
  // Use only the full shell to light all three levels. Including the
  // coarse faces would overweight the four cardinal directions.
  shape.setIndex(faces);
  shape.computeVertexNormals();
  return shape;
}

export function paradePieces() {
  // All lenses share the same lathe. Across the islands, keep the
  // cardinal samples of each tier, including the knight's muzzle.
  // Each pole needs one triangle per sector, not two coincident tips.
  const indices: number[] = [];
  function shell(rows: number[], stride = 1) {
    for (let i = 0; i < sectors; i += stride) {
      for (let j = 1; j < rows.length; j++) {
        const a = vertex(i, rows[j - 1]);
        const b = vertex(i + stride, rows[j - 1]);
        const c = vertex(i + stride, rows[j]), d = vertex(i, rows[j]);
        if (a !== b) indices.push(a, b, d);
        if (c !== d) indices.push(c, d, b);
      }
    }
  }
  const outline = [0, 1, 4, 5, 6, 8, 9];
  shell(outline, 2);
  const smallest = indices.length;
  shell(outline);
  const split = indices.length;
  shell([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const full = indices.length - split;
  const index = new T.Uint8BufferAttribute(indices, 1);
  const faces = new T.BufferAttribute(index.array.subarray(split), 1);
  const pawn = profile("p", faces);
  pawn.setIndex(index);
  const levels = new Uint8Array(top + 1);
  for (let i = 0; i < sectors; i++)
    for (let j = 1; j <= rings; j++) levels[vertex(i, j)] = j;
  levels[top] = rings + 1;
  pawn.setAttribute("tier", new T.BufferAttribute(levels, 1));
  function profileDetail(far: boolean, skyline = false) {
    if (skyline) pawn.setDrawRange(0, smallest);
    else if (far) pawn.setDrawRange(smallest, split - smallest);
    else pawn.setDrawRange(split, full);
  }
  profileDetail(false);
  const variants = "rnbqk";
  const shapes = Array.from(variants, (code) => profile(code, faces));
  pawn.morphAttributes.position = shapes.map((g) => g.attributes.position);
  pawn.morphAttributes.normal = shapes.map((g) => g.attributes.normal);
  const material = new T.MeshStandardMaterial({
    roughness: 0.45,
    metalness: 0.13,
  });
  // The foot and collar land at the same profile rows for every rank.
  // Keep the little gold rims legible without spending geometry on hoops.
  material.onBeforeCompile = (shader) => {
    const common = "varying float rankRow;\n";
    shader.vertexShader =
      "attribute float tier;\n" +
      common +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nrankRow=tier;",
      );
    shader.fragmentShader =
      common +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `
      #include <color_fragment>
      // Integrate both thin rims over the projected pixel. This
      // keeps their coverage bounded even in an aerial view.
      float span=max(.001,fwidth(rankRow));
      vec2 gap=abs(rankRow-vec2(1.82,5.58));
      vec2 bands=clamp((.18+.5*span-gap)/span,vec2(0.),vec2(min(1.,.36/span)));
      float brass=bands.x+bands.y;
      diffuseColor.rgb*=.55+.45*smoothstep(.2,1.1,rankRow);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.82,.46,.11),brass);
    `,
      ).replace(
        "#include <metalnessmap_fragment>",
        `
      #include <metalnessmap_fragment>
      roughnessFactor-=.17*brass;
      metalnessFactor+=.68*brass;
    `,
      );
  };
  const figures = new T.InstancedMesh(pawn, material, 32);
  figures.name = "Promenade chessmen";
  const sample = new T.Mesh(pawn, material);
  const weights = sample.morphTargetInfluences!;
  const color = new T.Color(),
    matrix = new T.Matrix4();
  // A union of spheres in FEN order drifts towards the first rank.
  // Use the board centre for every position, even after a capture.
  const bounds = new T.Sphere(new T.Vector3(0, boardY, 0), pieceReach);
  function place(pieces: T.Group[]) {
    let rise = 0;
    pieces.forEach((piece, i) => {
      const code: string = piece.userData.piece;
      const rank = code.toLowerCase();
      weights.fill(0);
      if (rank !== "p") weights[variants.indexOf(rank)] = 1;
      figures.setMorphAt(i, sample);
      rise = Math.max(rise, piece.position.y - boardY);
      matrix.makeRotationY(piece.rotation.y).setPosition(piece.position);
      figures.setMatrixAt(i, matrix);
      figures.setColorAt(i, color.setHex(rank === code ? 0x253956 : 0xf4e5c6));
      piece.visible = false;
    });
    figures.count = pieces.length;
    // A return to walking can catch a knight or a castle mid-hop.
    bounds.radius = pieceReach + rise;
    figures.boundingSphere = bounds;
    figures.boundingBox = null;
    figures.instanceMatrix.needsUpdate = true;
    if (figures.instanceColor) figures.instanceColor.needsUpdate = true;
    if (figures.morphTexture) figures.morphTexture.needsUpdate = true;
  }
  return { figures, place, profileDetail };
}
