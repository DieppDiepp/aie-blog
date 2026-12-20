import * as T from "three";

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
function profile(code: string) {
  const rows = ranks[code];
  const geo = new T.LatheGeometry(
    rows.map(([r, y]) => new T.Vector2(r * 0.01, y * 0.01)),
    8,
  );
  const pos = geo.attributes.position;
  for (let j = 0; j < pos.count; j++) {
    const row = j % rows.length;
    const odd = Math.floor(j / rows.length) % 2;
    const notch =
      odd && row === 8 && (code === "r" || code === "q" || code === "k")
        ? 0.036
        : 0;
    pos.setY(j, pos.getY(j) - notch);
    pos.setZ(j, pos.getZ(j) + (rows[row][2] ?? 0) * 0.01);
  }
  if (code === "n" || code === "r" || code === "q" || code === "k")
    geo.computeVertexNormals();
  return geo;
}
export function paradePieces() {
  const pawn = profile("p");
  // All lenses share the same lathe. Across the islands, keep the
  // cardinal samples of each tier, including the knight's muzzle.
  // Each pole needs one triangle per sector, not two coincident tips.
  const indices: number[] = [];
  function shell(rows: number[], stride = 1) {
    const step = ranks.p.length * stride;
    for (let i = 0; i < 8 / stride; i++) {
      for (let j = 1; j < rows.length; j++) {
        const a = i * step + rows[j - 1],
          d = i * step + rows[j];
        if (j > 1) indices.push(a, a + step, d);
        if (j < rows.length - 1) indices.push(d + step, d, a + step);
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
  // All three ranges reference only 90 vertices.
  pawn.setIndex(new T.Uint8BufferAttribute(indices, 1));
  function profileDetail(far: boolean, skyline = false) {
    if (skyline) pawn.setDrawRange(0, smallest);
    else if (far) pawn.setDrawRange(smallest, split - smallest);
    else pawn.setDrawRange(split, full);
  }
  profileDetail(false);
  const variants = "rnbqk";
  const shapes = Array.from(variants, profile);
  pawn.morphAttributes.position = shapes.map((g) => g.attributes.position);
  pawn.morphAttributes.normal = shapes.map((g) => g.attributes.normal);
  const material = new T.MeshStandardMaterial({
    roughness: 0.51,
    metalness: 0.23,
  });
  // The foot and collar land at the same profile rows for every rank.
  // Keep the little gold rims legible without spending geometry on hoops.
  material.onBeforeCompile = (shader) => {
    const common = "varying float rankRow;\n";
    shader.vertexShader =
      common +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nrankRow=9.*uv.y;",
      );
    shader.fragmentShader =
      common +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `
      #include <color_fragment>
      float band=min(abs(rankRow-1.82),abs(rankRow-5.58));
      float aa=clamp(.5*fwidth(rankRow),.02,1.);
      float brass=(1.-smoothstep(.18-aa,.18+aa,band))*min(1.,.31/aa);
      diffuseColor.rgb*=.55+.45*smoothstep(.2,1.1,rankRow);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.94,.48,.106),brass);
    `,
      );
  };
  const figures = new T.InstancedMesh(pawn, material, 32);
  figures.name = "Promenade chessmen";
  const sample = new T.Mesh(pawn, material);
  const weights = sample.morphTargetInfluences!;
  const color = new T.Color(),
    matrix = new T.Matrix4();
  function place(pieces: T.Group[]) {
    pieces.forEach((piece, i) => {
      const code: string = piece.userData.piece;
      const rank = code.toLowerCase();
      weights.fill(0);
      if (rank !== "p") weights[variants.indexOf(rank)] = 1;
      figures.setMorphAt(i, sample);
      matrix.makeRotationY(piece.rotation.y).setPosition(piece.position);
      figures.setMatrixAt(i, matrix);
      figures.setColorAt(i, color.setHex(rank === code ? 0x24344b : 0xffe4aa));
      piece.visible = false;
    });
    figures.count = pieces.length;
    figures.boundingSphere = null;
    figures.instanceMatrix.needsUpdate = true;
    if (figures.instanceColor) figures.instanceColor.needsUpdate = true;
    if (figures.morphTexture) figures.morphTexture.needsUpdate = true;
  }
  return { figures, place, profileDetail };
}
