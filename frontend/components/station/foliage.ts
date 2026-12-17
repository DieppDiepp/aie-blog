import * as T from "three";
import { scatter, surface } from "./plaza-deck";
import { part } from "./parts";

// Layer branching fronds, then sunlit terminal clusters on the flame
// trees. The ground is visible through gaps between adjacent shoots.
function spray(seed: number, bloom: boolean) {
  const rand = scatter(seed);
  const greens =
    seed % 2
      ? [
          "#10221e",
          "#233b27",
          "#334b28",
          "#4d642b",
          "#758733",
          "#9eaa4f",
          "#d3ce79",
        ]
      : [
          "#0d2420",
          "#183729",
          "#284a2d",
          "#3f622c",
          "#627d33",
          "#90a449",
          "#c6d27a",
        ];
  const scarlet = [
    "#6c2015",
    "#a82613",
    "#da3c0b",
    "#ea5a16",
    "#ff8a22",
    "#ffc055",
  ];
  return surface(512, (c) => {
    function blade(
      x: number,
      y: number,
      length: number,
      width: number,
      a: number,
      paint: string,
    ) {
      const u = Math.cos(a),
        v = Math.sin(a);
      c.fillStyle = paint;
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(
        x + 0.48 * length * u - width * v,
        y + 0.48 * length * v + width * u,
        x + length * u,
        y + length * v,
      );
      c.quadraticCurveTo(
        x + 0.54 * length * u + width * v,
        y + 0.54 * length * v - width * u,
        x,
        y,
      );
      c.fill();
    }
    function twig(x: number, y: number, u: number, v: number, weight: number) {
      c.lineWidth = weight;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(u, v);
      c.stroke();
    }
    c.strokeStyle = "#362b21";
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4,
        d = 112 + rand() * 63;
      const x = 256 + d * Math.cos(a),
        y = 257 + d * Math.sin(a);
      twig(256, 295, x, y, 2.7);
      for (let j = -1; j <= 1; j++)
        twig(
          x,
          y,
          x + Math.cos(a + j * 0.85) * 47,
          y + Math.sin(a + j * 0.85) * 47,
          1.4,
        );
    }
    for (let k = 0; k < 166; k++) {
      const bearing = rand() * Math.PI * 2;
      const r =
        Math.sqrt(rand()) *
        (156 + 32 * Math.sin(5 * bearing) + 18 * Math.cos(7 * bearing));
      const x = 256 + r * Math.cos(bearing),
        y = 258 + r * 0.94 * Math.sin(bearing);
      const sun = (1 - y / 512) * 1.63 + 0.74 * (1 - x / 512) + rand() * 1.41;
      const level = Math.max(0, Math.floor(sun + k / 142) - 1);
      const flowering = bloom && k > 49 && rand() < 0.57;
      const rot = bearing + (rand() - 0.5) * 1.7;
      const length = Math.min(80, 232 - r) * (0.66 + rand() * 0.33);
      const spread = rand() * 0.64 + 0.48;
      for (let j = -1; j <= 1; j++) {
        const a = rot + spread * j;
        const u = length * Math.cos(a),
          v = length * Math.sin(a);
        c.strokeStyle = greens[level];
        twig(x, y, x + u, y + v, 1.48);
        for (let n = 0; n < 5; n++) {
          const t = 0.13 + n * 0.163;
          for (const s of [-1, 1]) {
            const reach = 9 + rand() * 14 - 3 * t;
            const ang = a + s * (1.08 - 0.3 * t + rand() * 0.26);
            const px = x + u * t,
              py = y + v * t;
            const tint = Math.min(
              6,
              level + Math.floor(rand() * 2.15 + t * 1.34),
            );
            blade(px, py, reach, reach * 0.39, ang, greens[tint]);
            if (n > 2 && s === -1)
              blade(
                px,
                py,
                reach * 0.87,
                reach * 0.11,
                ang - 0.074,
                greens[Math.min(tint + 1, 6)],
              );
          }
        }
        blade(
          x + u * 0.84,
          y + v * 0.84,
          14,
          5.5,
          a,
          greens[Math.min(6, level + 2)],
        );
        if (flowering) {
          for (let b = 0; b < 4; b++) {
            const px = x + u * 0.91 + rand() * 26 - 13,
              py = y + v * 0.91 + rand() * 20 - 10;
            for (let m = 0; m < 5; m++) {
              const angle = a + m * 1.257;
              const size = 6 + rand() * 8;
              const red = Math.min(
                5,
                Math.floor(
                  0.32 * level +
                    rand() * 2 +
                    (b > 1 ? 1 : 0) +
                    (Math.sin(angle) < 0 ? 1 : 0),
                ),
              );
              blade(px, py, size, size * 0.62, angle, scarlet[red]);
            }
            blade(px, py, 5, 2, -1.1, scarlet[5]);
          }
        }
      }
    }
  });
}

// Two folded sprays and one inclined layer on a branch. The packed UVs
// and the daylight multiplier survive merging with the rest of the grove.
export function foliageCanopy() {
  const rand = scatter(81234);
  const time = new T.Uniform(0);
  const foliage = [354, 291, 791].map((seed, i) => {
    const mat = new T.MeshBasicMaterial({
      map: spray(seed, i === 1),
      alphaTest: 0.39,
      side: T.DoubleSide,
      vertexColors: true,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.breeze = time;
      shader.vertexShader =
        "uniform float breeze;\n" +
        shader.vertexShader.replace(
          "#include <project_vertex>",
          `
      vec4 canopyWorld=modelMatrix*vec4(transformed,1.);
      vec3 w=canopyWorld.xyz;
      float wave=sin(w.x*.87+w.z*.54+.87*breeze)*sin(breeze*1.45-.91*w.z);
      float lift=smoothstep(.2,3.7,w.y);
      float flex=(.012+.045*lift)*uv.y;
      canopyWorld.x+=wave*flex;
      canopyWorld.y+=.44*flex*sin(breeze*2.3+.94*w.y+w.x);
      vec4 mvPosition=viewMatrix*canopyWorld;
      gl_Position=projectionMatrix*mvPosition;
    `,
        );
    };
    return mat;
  });
  // Each crown has the same two folded sprays and one plane on top. Use
  // the three tiny templates only to define vertex order and texture UVs.
  // The temporary crowns share one immutable UV and triangle stream.
  const templates = [2, 2, 1].map((n) => new T.PlaneGeometry(1, 1, n));
  const coords = new T.Uint8BufferAttribute(new Uint8Array(16 * 2), 2, true);
  const faces: number[] = [];
  let first = 0;
  for (const g of templates) {
    const uv = g.attributes.uv;
    for (let j = 0; j < uv.count; j++)
      coords.setXY(first + j, uv.getX(j), uv.getY(j));
    for (const index of g.index!.array) faces.push(first + index);
    first += uv.count;
  }
  const index = new T.Uint16BufferAttribute(faces, 1);
  const orient = new T.Euler(0, 0, 0, "YXZ"),
    turn = new T.Quaternion(),
    point = new T.Vector3();
  function crown(
    p: T.Group,
    x: number,
    y: number,
    z: number,
    r: number,
    i: number,
  ) {
    const yaw = rand() * Math.PI;
    const brightness = 0.64 + 0.36 * rand();
    const geo = new T.BufferGeometry();
    const color = new T.BufferAttribute(new Uint8Array(3 * first), 3, true);
    const position = new T.BufferAttribute(new Float32Array(3 * first), 3);
    let offset = 0;
    for (let k = 0; k < templates.length; k++) {
      const top = k === 2;
      const uv = templates[k].attributes.uv;
      const fold = (0.23 + rand() * 0.21) * r;
      for (let j = 0; j < uv.count; j++) {
        const u = uv.getX(j),
          v = uv.getY(j);
        const light = Math.min(
          1,
          brightness * (0.45 + 0.54 * v + 0.22 * rand() + (top ? 0.1 : 0)),
        );
        color.setXYZ(
          offset + j,
          light,
          light * 0.94 + 0.036,
          0.89 * light + 0.07,
        );
        position.setXYZ(
          offset + j,
          (u - 0.5) * 2.28 * r,
          (v - 0.5) * 1.56 * r,
          fold * (1 - Math.abs(u - 0.5) * 2) + r * (rand() - 0.5) * 0.19,
        );
      }
      orient.set(
        top ? 0.81 + rand() * 0.41 : (rand() - 0.5) * 0.51,
        k * 1.41 + rand() * 0.27,
        rand() * 0.61 - 0.305,
        "YXZ",
      );
      turn.setFromEuler(orient);
      for (let j = offset; j < offset + uv.count; j++) {
        point.fromBufferAttribute(position, j).applyQuaternion(turn);
        position.setXYZ(j, point.x, point.y + (top ? r * 0.18 : 0), point.z);
      }
      offset += uv.count;
    }
    geo.setAttribute("color", color);
    geo.setAttribute("uv", coords);
    geo.setAttribute("position", position);
    geo.setIndex(index);
    part(p, geo, foliage[i], x, y, z).rotation.y = yaw;
  }
  function breeze(dt: number, reduce: boolean) {
    if (!reduce) time.value += dt;
  }
  return { crown, foliage, breeze };
}
