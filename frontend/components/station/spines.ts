import { reserved, perQuadrant, bays } from "./extraction";
import * as T from "three";

// 200 texels per metre. Leave eight texels around each pane for mipmaps.
const columns = perQuadrant,
  width = 128,
  height = 320;

function engrave(c: CanvasRenderingContext2D, slot: number) {
  let seed = 1219 + slot * 9973;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function rect(
    paint: string | CanvasGradient,
    x: number,
    y: number,
    w: number,
    h: number,
  ) {
    c.fillStyle = paint;
    c.fillRect(x, y, w, h);
  }
  function halo(x: number, y: number, w: number, h: number, color: string) {
    c.save();
    c.translate(x, y);
    c.scale(w, h);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(1, "#ff640000");
    rect(g, -1, -1, 2, 2);
    c.restore();
  }
  function bevel(d: number, color: string, line: number) {
    const x = 56 - d,
      b = 304 - d;
    c.beginPath();
    c.moveTo(-x + 10, d);
    for (const s of [1, -1]) {
      const top = s === 1 ? d : b,
        end = s === 1 ? b : d;
      c.lineTo(s * (x - 10), top);
      c.lineTo(s * x, top + 10 * s);
      c.lineTo(s * x, end - 10 * s);
      c.lineTo(s * (x - 10), end);
    }
    c.closePath();
    c.strokeStyle = color;
    c.lineWidth = line;
    c.stroke();
  }

  // A dark recess behind the cut crystal, with the two lamps reflected inside.
  rect("#282327", -64, -8, width, height);
  bevel(2, "#ebc798", 2);
  c.clip();
  const smoke = c.createLinearGradient(0, 0, 0, 304);
  smoke.addColorStop(0, "#b28a61");
  smoke.addColorStop(0.17, "#624334");
  smoke.addColorStop(0.42, random() > 0.6 ? "#644534" : "#3c3840");
  smoke.addColorStop(0.73, "#393239");
  smoke.addColorStop(1, "#905027");
  rect(smoke, -56, 0, 112, 304);
  for (const s of [-1, 1]) {
    rect("#1f1a2280", 33 * s, 0, 9 * s, 304);
    rect("#ffbf6670", 36 * s, 0, s, 304);
    rect("#ffcb8455", 42 * s, 0, 3 * s, 304);
    halo(48 * s, 80 + 140 * random(), 13, 210, "#ff903d99");
  }
  halo(0, 45, 74, 49, "#ffb341e0");
  halo(0, 302, 68, 40, "#ffb038");
  halo(0, 266, 47, 61, "#231413");
  for (let i = 0; i < 78; i++) {
    const r = 0.6 + random() * 1.5;
    rect(
      i % 5 ? "#ffdb9f65" : "#fff2ce",
      random() * 96 - 48,
      random() * 304,
      r,
      r,
    );
  }

  // The station mark, shelf address and calibrated registration marks.
  c.save();
  c.transform(1, 0, -0.41, 1, 0, 143);
  for (const x of [-13, -1, 11]) rect("#fff1d0", x, -11, 7, 22);
  c.restore();
  c.font = "bold 15px monospace";
  c.textAlign = "center";
  c.fillStyle = "#ffe1ac";
  c.fillText(
    String.fromCharCode(65 + Math.floor(slot / perQuadrant)) +
      " / " +
      String(1 + (slot % perQuadrant)).padStart(2, "0"),
    0,
    203,
  );
  for (let k = 0; k < 19; k++) {
    rect("#ffcf94af", k * 3 - 28, 210, random() > 0.5 ? 2 : 1, 6);
    rect("#fff2ccaa", -43, k * 8 + 76, k % 4 ? 2 : 5, 1);
  }

  // Reflections in the polished face. Vary the angle and phase across bays.
  const x = random() * 65 - 30;
  const sheen = c.createLinearGradient(
    x - 58,
    146,
    x + 58,
    153 + random() * 10,
  );
  sheen.addColorStop(0, "#fff5db00");
  sheen.addColorStop(0.29, "#ffe6bb20");
  sheen.addColorStop(0.3, "#fff4d774");
  sheen.addColorStop(0.33, "#fff4d71a");
  sheen.addColorStop(0.46, "#eff6ff50");
  sheen.addColorStop(0.47, "#eff6ff00");
  sheen.addColorStop(1, "#fff5db00");
  rect(sheen, -56, 0, 112, 304);
  bevel(6, "#ffce8877", 5);
  bevel(10, "#ffe7b7", 1);
  bevel(14, "#ffc26c80", 1);
  for (const side of [-1, 1]) {
    rect("#fff3d6ac", 49 * side, 25, 1.5 * side, 253);
    for (const y of [20, 284]) {
      const sx = side * 37;
      c.beginPath();
      c.arc(sx, y, 4, 0, Math.PI * 2);
      c.fillStyle = "#594036";
      c.fill();
      c.strokeStyle = "#ffda97";
      c.stroke();
      rect("#ffc884", sx - 2, y - 0.5, 4, 1);
    }
  }
}

export function spineFaces(rack: T.Group, levels: number[]) {
  const canvas = document.createElement("canvas");
  // Use the same full-resolution panes on every quadrant. All three
  // storeys together occupy less than one megapixel.
  canvas.width = columns * width;
  canvas.height = levels.length * height;
  const c = canvas.getContext("2d");
  if (!c) return;
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  levels.forEach((y, tier) => {
    for (let i = 0; i < bays; i++) {
      if (reserved(i, y)) continue;
      const slot = tier * columns + (i % columns);
      const cx = (slot % columns) * width + 64;
      const top = Math.floor(slot / columns) * height + 8;
      if (i < columns) {
        c.save();
        c.translate(cx, top);
        engrave(c, slot);
        c.restore();
      }
      const angle = (i * Math.PI * 2) / bays;
      const sin = Math.sin(angle),
        cos = Math.cos(angle);
      // Recess the crown just behind the existing light bar. The lower
      // edge clears the glint below the latch, which projects through it.
      for (const [v, z] of [
        [0, 4.43],
        [56, 4.43],
        [72, 4.44],
        [304, 4.44],
      ]) {
        const n = positions.length / 3;
        for (const u of [-56, 56]) {
          const x = u / 200;
          positions.push(
            x * cos + z * sin,
            y + 0.795 - v / 200,
            z * cos - x * sin,
          );
          uv.push((cx + u) / canvas.width, 1 - (top + v) / canvas.height);
        }
        if (v) indices.push(n - 2, n, n - 1, n - 1, n, n + 1);
      }
    }
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  // A narrow moving reflection follows the glass facets as the archive
  // turns. Use the cylinder for the normal, leaving the etched addresses
  // and the colour atlas independent of the camera.
  const panes = new T.MeshBasicMaterial({ map });
  panes.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying vec3 paneNormal; varying vec3 toEye;\n" +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        `
      #include <project_vertex>
      paneNormal=normalMatrix*vec3(position.x,0.,position.z);
      toEye=-mvPosition.xyz;
    `,
      );
    shader.fragmentShader =
      "varying vec3 paneNormal; varying vec3 toEye;\n" +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
      vec3 n=normalize(paneNormal),eye=normalize(toEye);
      vec3 r=reflect(-eye,n);
      float glass=pow(1.-clamp(dot(n,eye),0.,1.),4.);
      float beam=abs(r.x+.24*r.y+.47);
      float trim=abs(r.x-.13*r.y-.16);
      float warm=.25*exp(-19.*trim)+.39*exp(-177.*trim);
      float cool=.29*exp(-12.*beam)+.46*exp(-115.*abs(beam-.031));
      float v=fract(vMapUv.y*3.);
      float inset=smoothstep(.02,.14,min(v,1.-v));
      outgoingLight*=.44+.35*inset;
      outgoingLight+=vec3(1.,.59,.21)*warm+vec3(.65,.82,1.)*(.28*glass+cool);
      #include <opaque_fragment>
    `,
      );
  };
  rack.add(new T.Mesh(geometry, panes));
}
