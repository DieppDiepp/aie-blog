import { powerSlot, reserved, perQuadrant, bays } from "./extraction";
import * as T from "three";

// 200 texels per metre. Leave eight texels around each pane for mipmaps.
const columns = perQuadrant,
  width = 128,
  height = 320;

// The power column never needs a glass label. Its unused tile holds a
// stamped enamel plate shared by the eighty raised latch housings.
const plateColumn = Array.from({ length: columns }, (_, i) => i).findIndex(
  powerSlot,
);
function enamelPlate(c: CanvasRenderingContext2D) {
  c.save();
  c.translate((plateColumn + 0.5) * width, height / 2);
  const paint = c.createLinearGradient(0, -61, 0, 61);
  paint.addColorStop(0, "#ffad5a");
  paint.addColorStop(0.09, "#fc661e");
  paint.addColorStop(0.6, "#db4510");
  paint.addColorStop(1, "#99260a");
  c.fillStyle = paint;
  c.fillRect(-64, -80, 128, 160);
  c.fillStyle = "#662715";
  c.fillRect(-52, -57, 104, 2);
  c.fillRect(-52, 52, 104, 4);
  c.fillStyle = "#ffbf77";
  c.fillRect(-52, -55, 104, 1.5);
  c.fillRect(-52, 56, 104, 1);
  // The real black switch protrudes through this recessed gasket.
  c.fillStyle = "#ff963c";
  c.fillRect(-37, -22, 74, 60);
  c.fillStyle = "#71220b";
  c.fillRect(-37, -25, 74, 60);
  c.fillStyle = "#321c19";
  c.fillRect(-34, -21, 68, 54);
  for (const x of [-43, 43]) {
    for (const y of [-45, 44]) {
      c.beginPath();
      c.arc(x, y, 5, 0, Math.PI * 2);
      c.fillStyle = "#361e17";
      c.fill();
      c.strokeStyle = "#ffab67";
      c.lineWidth = 1.25;
      c.stroke();
      c.fillStyle = "#dbac74";
      c.fillRect(x - 3, y - 1, 6, 2);
    }
  }
  c.transform(1, 0, -0.45, 1, 0, -40);
  c.fillStyle = "#58251a";
  for (let i = -2; i <= 2; i++) c.fillRect(i * 10 - 2, -5, 5, 10);
  c.restore();
}

function paneRandom(slot: number) {
  let seed = 1219 + slot * 9973;
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

function castPane(c: CanvasRenderingContext2D, slot: number) {
  const random = paneRandom(slot);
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
  smoke.addColorStop(0.42, slot ? "#644534" : "#3c3840");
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

  // Soft seats for the crown light and the lock. Bake them where the
  // physical light bar and enamel housing meet the inset pane.
  halo(0, 48, 53, 12, "#ffa824b0");
  for (const s of [-1, 1]) {
    rect("#ffc66d95", s * 37, 42, s * 5, 7);
    rect("#ffeabe", s * 39, 42, s, 7);
    rect("#1b111697", s * 25, 228, s * 4, 64);
    rect("#ffb34f88", s * 29, 233, s, 54);
  }
  halo(0, 264, 50, 62, "#311819");
  rect("#211416bb", -27, 226, 54, 71);
  rect("#ffac57b0", -27, 225, 54, 1);
  // The inlaid station mark and four corner screws.
  c.save();
  c.transform(1, 0, -0.41, 1, 0, 143);
  for (const x of [-13, -1, 11]) rect("#fff1d0", x, -11, 7, 22);
  c.restore();
  c.fillStyle = "#fff2ccaa";
  for (let k = 0; k < 19; k++) c.fillRect(-43, k * 8 + 76, k % 4 ? 2 : 5, 1);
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

// Keep the expensive gradients, clipped rims and recessed lock seats on
// two reusable castings. The address, code and specular streak still vary
// by drawer. Only the finished atlas is submitted to the renderer.
function paneStamp() {
  const sheet = document.createElement("canvas");
  sheet.width = width * 2;
  sheet.height = height;
  const c = sheet.getContext("2d");
  if (!c) return;
  for (let i = 0; i < 2; i++) {
    c.save();
    c.translate((i + 0.5) * width, 8);
    castPane(c, i);
    c.restore();
  }
  return sheet;
}
function engrave(c: CanvasRenderingContext2D, slot: number) {
  const random = paneRandom(slot);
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
  c.fillStyle = "#ffcf94af";
  for (let k = 0; k < 19; k++) {
    c.fillRect(k * 3 - 28, 210, random() > 0.5 ? 2 : 1, 6);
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
  c.fillStyle = sheen;
  c.fillRect(-42, 15, 84, 274);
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
  const stamp = paneStamp();
  if (!stamp) return;
  c.save();
  c.fillStyle = c.createPattern(stamp, "repeat") ?? "#282327";
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.restore();
  enamelPlate(c);
  // Submit the top storey first, preserving the original A/B/C labels.
  for (let tier = levels.length - 1; tier >= 0; tier--) {
    const y = levels[tier];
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
      function quad(
        [halfWidth, upper, lower, front, foot]: [
          number,
          number,
          number,
          number,
          number,
        ],
        [texX, texTop, texWidth, texHeight]: [number, number, number, number],
      ) {
        const n = positions.length / 3;
        for (let row = 0; row < 2; row++) {
          const z = row ? foot : front;
          for (const s of [-1, 1]) {
            const x = s * halfWidth;
            positions.push(
              x * cos + z * sin,
              y + (row ? lower : upper),
              z * cos - x * sin,
            );
            uv.push(
              (texX + s * texWidth * 0.5) / canvas.width,
              1 - (texTop + row * texHeight) / canvas.height,
            );
          }
        }
        indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
      }
      // The crown slopes behind the light bar at z=4.435. The switch
      // sits just proud of the red casting, below the lip of its button.
      quad(
        [0.129, -0.3785, -0.6815, 4.507, 4.507],
        [(plateColumn + 0.5) * width, height / 2 - 61, 104, 122],
      );
      quad([0.28, 0.795, -0.725, 4.43, 4.44], [cx, top, 112, 304]);
    }
  }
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
      "varying vec3 paneNormal; varying vec3 toEye; varying float lacquer;\n" +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        `
      #include <project_vertex>
      paneNormal=normalMatrix*vec3(position.x,0.,position.z);
      toEye=-mvPosition.xyz;
      lacquer=step(4.49*4.49,dot(position.xz,position.xz));
    `,
      );
    shader.fragmentShader =
      "varying vec3 paneNormal; varying vec3 toEye; varying float lacquer;\n" +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
      vec3 n=normalize(paneNormal),eye=normalize(toEye);
      vec3 r=reflect(-eye,n);
      float glass=pow(1.-clamp(dot(n,eye),0.,1.),4.);
      float beam=abs(r.x+.24*r.y+.47);
      float trim=abs(r.x-.13*r.y-.16);
      // Keep the inspection lights broad enough to cross a pixel when
      // the rack turns, conserving energy as the highlight widens.
      vec2 width=vec2(.0087,.00565)+.44*fwidth(vec2(r.x-.13*r.y,r.x+.24*r.y));
      float warm=.25*exp(-19.*trim)+.0022/width.x*exp(-trim/width.x);
      float cool=.29*exp(-12.*beam)+.004/width.y*exp(-abs(beam-.031)/width.y);
      float v=fract(vMapUv.y*3.);
      float inset=smoothstep(.02,.14,min(v,1.-v));
      outgoingLight*=mix(.44+.35*inset,.77,lacquer);
      vec3 glint=vec3(1.,.59,.21)*warm+vec3(.65,.82,1.)*(.28*glass+cool);
      outgoingLight+=glint*(1.-.86*lacquer);
      #include <opaque_fragment>
    `,
      );
  };
  const mesh = new T.Mesh(geometry, panes);
  rack.add(mesh);
  return mesh;
}
