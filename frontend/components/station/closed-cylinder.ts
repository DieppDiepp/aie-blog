import * as T from "three";

// Closed, single-height cylinders used by rigid instruments, trim and
// furniture. Keep separate vertices for the flat caps and the UV seam.
// Each cap needs just one centre, even on the 48-sided pavilion drums.
export function closedCylinder(
  top: number,
  bottom: number,
  height: number,
  sides: number,
) {
  const n = Math.floor(sides);
  if (n < 3 || n > 16382 || top <= 0 || bottom <= 0 || height <= 0)
    return new T.CylinderGeometry(top, bottom, height, sides);
  const row = n + 1;
  const count = 4 * row + 2;
  const points = new T.BufferAttribute(new Float32Array(count * 3), 3);
  const normals = new T.BufferAttribute(new Float32Array(count * 3), 3);
  const uv = new T.BufferAttribute(new Float32Array(count * 2), 2);
  const index = new Uint16Array(n * 12);
  const upper = 2 * row,
    lower = upper + row + 1;
  const half = height / 2;
  points.setY(upper, half);
  points.setY(lower, -half);
  normals.setY(upper, 1);
  normals.setY(lower, -1);
  uv.setXY(upper, 0.5, 0.5);
  uv.setXY(lower, 0.5, 0.5);

  const slope = (bottom - top) / height;
  const normal = new T.Vector3();
  for (let i = 0; i <= n; i++) {
    const u = i / n,
      angle = u * (2 * Math.PI);
    const x = Math.sin(angle),
      z = Math.cos(angle);
    normal.set(x, slope, z).normalize();
    const a = upper + 1 + i,
      b = lower + 1 + i;
    points.setXYZ(i, x * top, half, z * top);
    points.setXYZ(i + row, x * bottom, -half, z * bottom);
    normals.setXYZ(i, normal.x, normal.y, normal.z);
    normals.setXYZ(i + row, normal.x, normal.y, normal.z);
    uv.setXY(i, u, 1);
    uv.setXY(i + row, u, 0);
    points.copyAt(a, points, i);
    points.copyAt(b, points, i + row);
    normals.setY(a, 1);
    normals.setY(b, -1);
    uv.setXY(a, 0.5 + z * 0.5, 0.5 + x * 0.5);
    uv.setXY(b, 0.5 + z * 0.5, 0.5 - x * 0.5);
    if (i === n) break;
    const k = 6 * i;
    index[k] = i;
    index[k + 1] = i + row;
    index[k + 2] = i + 1;
    index[k + 3] = i + row;
    index[k + 4] = i + row + 1;
    index[k + 5] = i + 1;
    const front = 6 * n + 3 * i,
      back = 9 * n + 3 * i;
    index[front] = a;
    index[front + 1] = a + 1;
    index[front + 2] = upper;
    index[back] = b + 1;
    index[back + 1] = b;
    index[back + 2] = lower;
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", points);
  geometry.setAttribute("normal", normals);
  geometry.setAttribute("uv", uv);
  geometry.setIndex(new T.BufferAttribute(index, 1));
  geometry.addGroup(0, 6 * n, 0);
  geometry.addGroup(6 * n, 3 * n, 1);
  geometry.addGroup(9 * n, 3 * n, 2);
  return geometry;
}
