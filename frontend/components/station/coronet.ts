import * as T from "three";

// Head-space millimetres. The woven crown stays on the head; the knot
// and streamers share the animated pivot at the roots of the long locks.
export function coronet(tie?: T.Group) {
  const points: number[] = [],
    tags: number[] = [],
    indices: number[] = [];
  function vertex(
    x: number,
    y: number,
    z: number,
    u: number,
    v: number,
    finish: number,
  ) {
    if (tie)
      points.push(
        (x * 0.001 - tie.position.x) / tie.scale.x,
        (y * 0.001 - tie.position.y) / tie.scale.y,
        (z * 0.001 - tie.position.z) / tie.scale.z,
      );
    else points.push(0.001 * x, 0.001 * y, 0.001 * z);
    tags.push(Math.round(u * 100), Math.round(v * 100), 0, finish);
  }
  function quilt(
    first: number,
    columns: number,
    rows: number,
    side: number,
    loop = false,
  ) {
    for (let i = 1; i < rows; i++)
      for (let j = 0; j < (loop ? columns : columns - 1); j++) {
        const a = first + (i - 1) * columns + j,
          b = first + (i - 1) * columns + ((j + 1) % columns);
        if (side > 0)
          indices.push(a, b, a + columns, b, b + columns, a + columns);
        else indices.push(a, a + columns, b, b, a + columns, b + columns);
      }
  }
  function stone(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    pearl = false,
    pitch = 0,
    lean = 0,
  ) {
    const start = points.length / 3;
    const kind = pearl ? 111 : 109;
    for (const [u, v] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ])
      vertex(x + w * u + lean * v, y + h * v, z + pitch * v, u, v, kind);
    for (const side of [-1, 1])
      vertex(x, y, z + side * Math.min(w, h) * 0.84, 0, 0, kind);
    for (let i = 0; i < 4; i++) {
      const a = start + i,
        b = start + ((i + 1) % 4);
      indices.push(start + 4, b, a, start + 5, a, b);
    }
  }
  if (tie) {
    for (const side of [-1, 1]) {
      // Two convex satin folds with a recessed line between them.
      const loop = points.length / 3;
      for (const [x, y, z, h, t] of [
        [3, 117, -220, 13, 0],
        [52, 122, -221, 37, 0.32],
        [127, 119, -206, 66, 0.78],
        [153, 121, -185, 54, 1],
      ]) {
        for (const [u, depth] of [
          [-1, 0],
          [-0.64, 13],
          [-0.23, 2],
          [0.04, 19],
          [0.64, 12],
          [1, 0],
          [0, -17],
        ])
          vertex(side * (x + u * 6 * t), y + h * u, z - depth, u, t, 107);
      }
      quilt(loop, 7, 4, side, true);
      const edge = loop + 21;
      for (let i = 1; i <= 5; i++)
        indices.push(
          edge + 6,
          side > 0 ? edge + i - 1 : edge + i,
          side > 0 ? edge + i : edge + i - 1,
        );
      // Short tails open around the existing back clasp. Keep the
      // outer corner higher than the tip on the centre seam.
      const train = points.length / 3;
      for (const [x, y, z, w, t] of [
        [9, 114, -211, 7, 0],
        [25, 49, -219, 22, 0.25],
        [40, -43, -244, 33, 0.55],
        [58, -126, -271, 46, 0.81],
        [75, -210, -291, 59, 1],
      ]) {
        for (const [u, depth] of [
          [-1, 0],
          [-0.38, 11],
          [0.15, 4],
          [1, 0],
          [0, -6],
        ])
          vertex(side * (x + w * u), y + u * 25 * t * t, z - depth, u, t, 108);
      }
      quilt(train, 5, 5, side, true);
      // Close the cut edge of the silk and connect the crystal arms at the knot.
      const end = train + 20;
      for (let i = 0; i < 3; i++)
        indices.push(
          end + 4,
          side > 0 ? end + i : end + i + 1,
          side > 0 ? end + i + 1 : end + i,
        );
      stone(34 * side, 118, -239, 34, 14);
      stone(14 * side, 132, -241, 7, 10);
    }
    stone(0, 145, -239, 12, 27);
    stone(0, 77, -239, 13, 41);
    stone(0, 118, -246, 15, 16, true);
  } else {
    for (const side of [-1, 1]) {
      // Each lock passes over and under its partner along the temple.
      for (const twist of [-1, 1]) {
        const start = points.length / 3;
        for (let i = 0; i <= 12; i++) {
          const t = i / 12,
            a = t * 1.34;
          const r = 12 * Math.cos((i * Math.PI) / 2) * twist;
          for (const u of [-1, 0, 1]) {
            const depth = (1 - Math.abs(u)) * 8 + r * 0.55;
            const radius =
              146 + 23 * Math.sin(Math.PI * t) + 13 * t * t * t + depth;
            const offset = twist * Math.sin((i * Math.PI) / 2) * 10 + u * 15;
            vertex(
              side * radius * Math.sin(a),
              301 - 151 * t + offset - 75 * t * (1 - t),
              -radius * Math.cos(a) - 10,
              u,
              t,
              110,
            );
          }
        }
        quilt(start, 3, 13, side);
      }
      stone(side * 21, 299, -170, 18, 8, false, 4);
      // A pair of tilted comb teeth emerge at the crossing above each ear.
      stone(side * 142, 236, -125, 13, 24, false, -16, side * 13);
      // Long, faceted drops taper below the short locks.
      const x = side * 151;
      // The inner point of the mount sits in the lobe. A continuous
      // chain carries the longer drop free of the short silver curls.
      stone(side * 140, 108, 20, 19, 9);
      stone(x, 97, 20, 8, 12, true);
      stone(x, 72, 20, 6, 15);
      stone(x, 48, 20, 14, 12);
      stone(x, 1, 20, 7, 39);
    }
    stone(0, 300, -173, 16, 17, false, 8);
    for (const [y, z] of [
      [270, -173],
      [244, -178],
      [218, -181],
      [192, -181],
      [166, -181],
    ])
      stone(0, y, z, 10, 11, true);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  g.setAttribute("tailoring", new T.Int8BufferAttribute(tags, 4));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
