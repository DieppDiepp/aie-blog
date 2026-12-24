import * as T from "three";
import { atlasOptions } from "./paint-paper";
import { crewProfiles } from "./crew-profiles";
import { mapPanel, panelIndex } from "./crew-sheet";
import { faceSurface, paintFace, type FaceColors } from "./portrait-face";

// The seven people share one head, one draw and one atlas. Each 256 px tile
// reserves its top 32 px for the colour ramp sampled by sculpted hair.
type Style = FaceColors & { hair: string[]; short: boolean };
const honey = ["#a4534b", "#dd8963", "#f3ad77", "#e99b6d", "#f4ad7a"];
const umber = ["#6e383d", "#a2584b", "#bd7358", "#b6664d", "#d58364"];
const peach = ["#e08a81", "#ffccae", "#ffe2c7", "#ffccac", "#ffddbf"];
const amber = ["#371834", "#8c4327", "#ed932f", "#ffe699"];
const jade = ["#102039", "#0b4857", "#26a29b", "#a3ffe1"];
const lilac = ["#241845", "#47377e", "#8b73cd", "#e5ceff"];
const cocoa = ["#211522", "#402736", "#603743", "#92555a", "#f1a586"];
const midnight = ["#10132a", "#211e36", "#38304a", "#524866", "#9890bd"];
const frost = ["#66557c", "#998eb5", "#c4bcd9", "#e6ddf3", "#fff6e9"];
const chestnut = ["#38152c", "#6f2434", "#933738", "#c95634", "#ffa468"];
function style(
  skin: string[],
  iris: string[],
  hair: string[],
  short = false,
): Style {
  return {
    skin,
    iris,
    hair,
    short,
    brow: hair[1],
    lip: skin === umber ? "#622338" : "#943e40",
  };
}
const looks = [
  style(honey, jade, cocoa),
  style(umber, amber, midnight, true),
  style(peach, lilac, frost),
  style(peach, amber, cocoa),
  style(umber, jade, midnight, true),
  style(honey, lilac, midnight, true),
  style(peach, jade, chestnut),
];

export const portraitY = -0.016;
export const portraitScale = (i: number) => (i === 0 || i === 2 ? 1.16 : 1.095);

// The fourth expression cell holds one wire rim, mirrored at the nose.
// Leave the glass open so the eyes can change without redrawing the frame.
function spectacles(c: CanvasRenderingContext2D) {
  c.save();
  c.clearRect(896, 384, 128, 128);
  c.translate(960, 416);
  c.scale(1, 0.5);
  c.lineCap = "round";
  const wire = c.createLinearGradient(0, -40, 0, 46);
  wire.addColorStop(0, "#38202d");
  wire.addColorStop(0.36, "#552c3a");
  wire.addColorStop(0.46, "#b36935");
  wire.addColorStop(0.82, "#ffe393");
  wire.addColorStop(1, "#c77932");
  c.beginPath();
  c.moveTo(-50, -5);
  c.bezierCurveTo(-51, -40, 17, -52, 49, -29);
  c.bezierCurveTo(55, -9, 46, 45, 1, 45);
  c.bezierCurveTo(-31, 45, -49, 26, -50, -5);
  c.closePath();
  c.strokeStyle = "#5a302c";
  c.lineWidth = 6.5;
  c.stroke();
  c.strokeStyle = wire;
  c.lineWidth = 4;
  c.stroke();
  // Taper the lacquered brow out to the brass hinge.
  c.fillStyle = "#341e31";
  c.beginPath();
  c.moveTo(-51, -5);
  c.bezierCurveTo(-50, -42, 9, -53, 54, -33);
  c.lineTo(50, -9);
  c.bezierCurveTo(49, -42, -36, -44, -51, -5);
  c.fill();
  c.fillStyle = "#ffe298";
  c.fillRect(44, -29, 8, 5);
  c.strokeStyle = "#fff8df";
  c.lineWidth = 2.8;
  c.beginPath();
  c.moveTo(22, -26);
  c.quadraticCurveTo(33, -25, 37, -19);
  c.moveTo(-35, 14);
  c.lineTo(-30, 21);
  c.stroke();
  c.restore();
}

// The engineer's smoked lens occupies the lower half of the same cell.
// Bake the sky and the three sunlit fins into the enamel instead of using
// a second reflection camera or a stack of tiny solid highlights.
function goggles(c: CanvasRenderingContext2D) {
  c.save();
  c.translate(960, 480);
  c.scale(1, 0.5);
  const dial = (radius: number) => {
    c.beginPath();
    c.arc(0, 0, radius, 0, 2 * Math.PI);
  };
  const brass = c.createLinearGradient(0, -52, 0, 52);
  brass.addColorStop(0, "#fff0bb");
  brass.addColorStop(0.36, "#dd9142");
  brass.addColorStop(0.58, "#8d4229");
  brass.addColorStop(1, "#ffd684");
  dial(52);
  c.fillStyle = brass;
  c.fill();
  dial(43);
  c.strokeStyle = "#512736";
  c.lineWidth = 6;
  c.stroke();
  dial(40);
  c.clip();
  const sky = c.createLinearGradient(0, -40, 0, 40);
  sky.addColorStop(0, "#0b213f");
  sky.addColorStop(0.4, "#226984");
  sky.addColorStop(0.59, "#99e3e3");
  sky.addColorStop(0.64, "#36899c");
  sky.addColorStop(0.82, "#225278");
  sky.addColorStop(1, "#75d5e3");
  c.fillStyle = sky;
  c.fillRect(-40, -40, 80, 80);
  for (let j = 0; j < 3; j++) {
    const x = 10 + j * 8;
    c.fillStyle = "#173451b0";
    c.beginPath();
    c.moveTo(x - 6, 11);
    c.lineTo(x + 3, -5 - 6 * j);
    c.lineTo(x + 2, 10);
    c.fill();
  }
  c.fillStyle = "#e2ffff50";
  c.beginPath();
  c.ellipse(-14, -18, 28, 10, -0.7, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = "#fffdea";
  c.beginPath();
  c.ellipse(-20, -21, 13, 5, -0.75, 0, Math.PI * 2);
  c.fill();
  c.fillRect(16, 23, 7, 3);
  c.restore();
}

function portraitSheet() {
  if (typeof document === "undefined") return null;
  const paper = document.createElement("canvas");
  paper.width = 1024;
  paper.height = 512;
  const ctx = paper.getContext("2d", atlasOptions)!;
  const face = (item: Style, i: number, smile: boolean) => {
    ctx.translate(0, 32);
    ctx.scale(0.5, 224 / 512);
    paintFace(ctx, item.short ? "male" : "female", smile ? "smile" : "calm", item);
    if (i === 0 || i === 1) {
      ctx.fillStyle = i === 0 ? "#963a38a1" : "#692736b0";
      for (const side of [-1, 1]) {
        for (const [x, y, r] of [
          [68, 350, 3.5],
          [89, 340, 2.3],
          [103, 359, 3],
          [53, 341, 1.7],
        ]) {
          ctx.beginPath();
          ctx.arc(256 + side * x, y + side * 2, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  };
  looks.forEach((item, i) => {
    ctx.save();
    ctx.translate(256 * (i % 4), 256 * Math.floor(i / 4));
    // An interpolated UV crosses every shade between the roots and
    // the specular ridge. Keep the colour continuous across the lock.
    const gloss = ctx.createLinearGradient(25, 0, 229, 0);
    item.hair.forEach((tone, k) => gloss.addColorStop(k / 4, tone));
    ctx.fillStyle = gloss;
    ctx.fillRect(0, 0, 256, 32);
    // V runs across a ribbon, U runs from the roots to the light ridge.
    // Leave the central scanline smooth for the unbroken crown.
    for (const [y, radius, length, shade] of [
      [7, 1, 92, "#200e3370"],
      [10, 0.9, 84, "#fff2cf50"],
      [12, 0.5, 42, "#fff8ec6b"],
      [18.5, 0.75, 70, "#28143458"],
      [21, 1.05, 68, "#ffe6c746"],
      [24, 1.4, 88, "#18082850"],
    ] as const) {
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.ellipse(132, y, length, radius, 0, 0, 2 * Math.PI);
      ctx.fill();
    }
    face(item, i, false);
    ctx.restore();
    if (i < 3) {
      // Three 128 px expressions in the unused eighth tile. Only the
      // face changes during a greeting, never the hair above it.
      ctx.save();
      ctx.translate(768 + (i % 2) * 128, 256 + Math.floor(i / 2) * 128);
      ctx.scale(0.5, 0.5);
      face(item, i, true);
      ctx.restore();
    }
  });
  spectacles(ctx);
  goggles(ctx);
  const texture = new T.CanvasTexture(paper);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

type Point = [number, number, number];
function headShape(distant: boolean) {
  const skin = faceSurface("female", distant ? "distant" : true);
  const pos = Array.from(skin.attributes.position.array),
    indices = Array.from(skin.index!.array);
  const uv: number[] = [],
    colors: number[] = [];
  const coords = skin.attributes.uv;
  for (let i = 0; i < coords.count; i++) {
    uv.push(
      (5 + coords.getX(i) * 246) / 1024,
      (6 + coords.getY(i) * 212) / 512,
    );
    const shade = skin.attributes.color.getX(i);
    colors.push(shade * 255, shade ** 1.6 * 255, shade ** 1.85 * 255);
  }
  skin.dispose();
  function hair(x: number, y: number, z: number, tint: number, edge = 0) {
    const id = pos.length / 3;
    pos.push(x * 0.001, y * 0.001, z * 0.001);
    uv.push((25 + 51 * tint) / 1024, (240 + edge * 10) / 512);
    colors.push(255, 255, 255);
    return id;
  }
  // An unbroken crown wraps round to the nape. Raise the front hairline
  // for the temples so the painted eyelids remain clear in profile.
  const sides = distant ? 8 : 16;
  const pole = hair(0, 343, -15, 1.65);
  for (const [j, [r, y]] of [
    [0.666, 314],
    [1.012, 239],
    [0.966, 138],
    [0.736, 64],
  ].entries()) {
    for (let i = 0; i < sides; i++) {
      const a = (i * Math.PI * 2) / sides;
      const front = T.MathUtils.smoothstep(Math.cos(a), 0.05, 0.92);
      const neck =
        j === 3 ? (1 - front) * (9 * Math.cos(5 * a) + 3 * Math.sin(3 * a)) : 0;
      const k = hair(
        Math.sin(a) * 154 * r,
        y + front * [0, 14, 82, 145][j] + neck,
        Math.cos(a) * 158 * r - 15,
        [2.23, 1.68, 0.98, 0.26][j],
      );
      const n = i === sides - 1 ? k + 1 - sides : k + 1;
      if (j) indices.push(k - sides, n - sides, k);
      indices.push(k, j ? n - sides : pole, n);
    }
  }
  // Parted locks with a narrow ridge. A second strip of highlights breaks
  // up the silhouette in the sun, without alpha blended planes.
  function lock(
    start: Point,
    bend: Point,
    end: Point,
    width: number,
    angle: number,
    light: number,
  ) {
    const dx = Math.cos(angle),
      dz = -Math.sin(angle);
    const curl =
      end[2] > 80 && Math.abs(angle) < 0.7
        ? T.MathUtils.clamp((end[0] - bend[0]) * 0.009, -0.8, 0.8)
        : 0;
    for (const [j, t] of [0, 0.38, 0.54, 0.77, 1].entries()) {
      if (distant && (j === 1 || j === 3)) continue;
      const q = 1 - t;
      const at = (axis: number) =>
        q * q * start[axis] + 2 * q * t * bend[axis] + t * t * end[axis];
      const x = at(0),
        y = at(1),
        z = at(2);
      if (j === 4) {
        // Both halves converge at the tip. Use the two triangles saved
        // on every strand for locks that sweep around the nape.
        const tip = hair(x, y, z, 0.46);
        indices.push(tip - 3, tip - 2, tip, tip - 2, tip - 1, tip);
        continue;
      }
      // Roll the ribbon across the parting instead of leaving a flat ledge
      // as the fringe turns from the crown to the eyebrows.
      const span = width * [0.095, 0.94, 1, 0.62][j];
      const slope = curl * t;
      const roll = slope * span;
      const across = span * Math.sqrt(1 - slope * slope);
      const first = hair(
        x - dx * across,
        y - roll,
        z - dz * across,
        j === 2 ? 1.85 : 0.86,
        -1,
      );
      hair(
        x - dz * span * 0.41,
        y + 2,
        z + dx * span * 0.41,
        j === 2 ? light : j === 1 ? 2.72 : 1.73,
      );
      hair(
        x + dx * across,
        y + roll - 3,
        z + dz * across,
        j === 2 ? 1.4 : 0.44,
        1,
      );
      if (j)
        for (let i = first; i < first + 2; i++)
          indices.push(i - 3, i - 2, i, i, i - 2, i + 1);
    }
  }
  const fringe = pos.length / 3;
  // Stagger the part and let the ends curl away from the brow.
  lock([-22, 338, 8], [-29, 292, 174], [-137, 196, 83], 49, -0.57, 3.1);
  lock([-30, 339, 6], [-32, 277, 193], [-85, 181, 138], 35, -0.26, 3.8);
  lock([-21, 334, 42], [-23, 221, 219], [49, 171, 147], 33, 0.04, 3.48);
  lock([-33, 339, 4], [23, 274, 201], [124, 196, 108], 44, 0.39, 3.8);
  lock([-38, 321, 63], [-3, 255, 173], [-40, 170, 145], 18, -0.07, 3.52);
  lock([1, 316, 73], [40, 232, 173], [92, 180, 127], 21, 0.37, 3.78);
  for (const s of [-1, 1]) {
    lock(
      [-10 * s, 337, -40],
      [105 * s, 241, -256],
      [19 * s, 19 + s * 8, -126],
      74,
      s * 2.86,
      2.78,
    );
    // A pair of longer locks forms the low fall at the nape. They share
    // the same roots as the short cuts and fan apart over the shoulders.
    lock(
      [-41 * s, 319, -52],
      [52 * s, 238, -259],
      [112 * s, 22, -101],
      63,
      s * 2.72,
      3.08,
    );
    lock(
      [-18, 337, 13],
      [169 * s, 330, 86],
      [140 * s, 134, 80],
      49,
      s * 1.02,
      3,
    );
    lock(
      [79 * s, 268, 74],
      [164 * s, 169, 107],
      [106 * s, 57, 98],
      32,
      s * 0.92,
      3,
    );
    lock(
      [-6, 335, -5],
      [180 * s, 349, -22],
      [154 * s, 112, -55],
      43,
      s * 1.62,
      3,
    );
    lock(
      [-9, 325, -64],
      [181 * s, 294, -175],
      [73 * s, 51, -126],
      61,
      s * 2.3,
      2.75,
    );
  }
  for (const s of [-1, 1]) {
    lock(
      [s * 133, 225, 37],
      [s * 205, 153, 41],
      [s * 139, 47, 56],
      31,
      s * 1.08,
      3,
    );
    lock(
      [s * 91, 244, 99],
      [s * 181, 141, 121],
      [s * 122, 62, 113],
      17,
      s * 0.76,
      4,
    );
  }
  // Two curved panes share one continuous print. The wider lens can use
  // flat panes. Express coordinates at the hinge alongside the temples.
  const rims = pos.length / 3;
  const scale = portraitScale(0);
  const panels = distant ? 1 : 2;
  for (const side of [-1, 1]) {
    for (let j = 0; j <= panels; j++) {
      const u = j / panels;
      const x = side * (0.068 + (u - 0.5) * 0.126);
      const z = 0.165 - 0.025 * u * u;
      const k = pos.length / 3;
      for (const v of [0, 1]) {
        pos.push(
          x / scale,
          (0.14 + (v - 0.5) * 0.116 - portraitY) / scale,
          z / scale,
        );
        uv.push((8 + 112 * u) / 1024, (8 + 112 * v) / 512);
        colors.push(255, 255, 255);
      }
      if (j) indices.push(k - 2, k, k - 1, k - 1, k, k + 1);
    }
  }
  const lenses = pos.length / 3;
  const engineer = portraitScale(1);
  for (const side of [-1, 1]) {
    const k = pos.length / 3;
    for (const v of [0, 1]) {
      for (const u of [0, 1]) {
        pos.push(
          (side * 0.075 + (u - 0.5) * 0.126) / engineer,
          (0.274 + (v - 0.5) * 0.126 - portraitY) / engineer,
          0.21 / engineer,
        );
        uv.push((8 + 112 * u) / 1024, (8 + 112 * v) / 512);
        colors.push(255, 255, 255);
      }
    }
    indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  const geo = new T.BufferGeometry();
  // The face and the spectacles stay rigid under every haircut.
  const part = new Uint8Array(pos.length / 3);
  part.fill(1, fringe, rims);
  part.fill(2, rims, lenses);
  part.fill(3, lenses);
  geo.setAttribute("headPart", new T.Uint8BufferAttribute(part, 1));
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new T.Uint8BufferAttribute(colors, 3, true));
  geo.setAttribute(
    "uv",
    new T.Uint16BufferAttribute(
      uv.map((x) => Math.round(x * 65535)),
      2,
      true,
    ),
  );
  geo.setIndex(indices);
  return geo;
}

export function crewHeads(count: number, wind = new T.Uniform(new T.Vector2())) {
  const { geometry, distance } = crewProfiles(
    headShape(false),
    headShape(true),
  );
  const assign = panelIndex(geometry, count);
  const style = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4);
  geometry.setAttribute("haircut", style);
  const material = new T.MeshBasicMaterial({
    map: portraitSheet(),
    alphaTest: 0.34,
    vertexColors: true,
    side: T.DoubleSide,
    toneMapped: false,
  });
  // Address the face by its original atlas column, independent of
  // visibility compaction. Keep the same single texture fetch.
  const smile = new T.Vector3();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.crewSmile = { value: smile };
    shader.uniforms.crewWind = wind;
    shader.vertexShader =
      "attribute vec4 haircut; attribute float headPart; uniform vec3 crewSmile; uniform vec2 crewWind;\n" +
      mapPanel(
        shader.vertexShader,
        `
        if(headPart>1.5) {
          vMapUv.x+=.875;
          vMapUv.y=.5*vMapUv.y+(headPart<2.5 ? .125 : 0.);
        } else if(panel.y==.5 && panel.x<.75 && vMapUv.y<.44 &&
           (panel.x==0. ? crewSmile.x : (panel.x==.25 ? crewSmile.y : crewSmile.z))>.5) {
          vec2 corner = vec2(panel.x==.25 ? .875 : .75, panel.x==.5 ? 0. : .25);
          vMapUv = corner + .5 * vMapUv;
        } else vMapUv += panel;
        `,
      ).replace(
        "#include <begin_vertex>",
        `
        #include <begin_vertex>
        if(headPart>1.5){
          // Match Mai and Khoa by their atlas columns, not instance slots.
          float owner=(headPart-2.)*.25;
          if(panel.x!=owner || panel.y!=.5) transformed=vec3(0.);
        } else if(headPart>.5){
          float edge = smoothstep(.09,.14,abs(position.x));
          float low = 1.-smoothstep(.025,.22,position.y);
          float bang = smoothstep(.08,.15,position.z)*(1.-edge);
          transformed.x = position.x * haircut.x;
          transformed.x += haircut.z*bang*(1.-smoothstep(.17,.36,position.y));
          transformed.y += haircut.w*bang;
          float back=smoothstep(.06,.13,-position.z);
          float fall=haircut.y*low;
          transformed.y -= fall*mix(.17,1.,max(edge,back));
          transformed.x += sign(transformed.x)*fall*(.17+position.z);
          transformed.z += fall*(edge*.14-back*.38);
          // Project the shared plaza gust onto the local right axis. Pin
          // roots to the skull and limit the bangs to a few millimetres.
          float flutter=.004*bang*(1.-smoothstep(.17,.29,position.y));
          float sway=.013*low*low+flutter;
          transformed.x+=dot(crewWind,instanceMatrix[0].xz)*sway;
        }
        // Tuck the courier's hair under the band, keeping the ends loose.
        if(panel.x==.25 && panel.y==0.)
          transformed.xz*=1.-.29*smoothstep(.18,.23,position.y);
      `,
      );
  };
  // Mirror, side length, fringe sweep and lift, in local metres.
  const cuts = [
    [1, 0.044, -0.036, 0.016],
    [-1, -0.025, 0.015, 0.031],
    [-1, 0.209, 0.021, 0.004],
    [1, 0.144, 0.038, 0.023],
    [-1, -0.03, -0.055, 0.046],
    [1, -0.018, -0.045, 0.044],
    [1, 0.111, 0.007, 0.01],
  ];
  function select(slot: number, person: number) {
    const tile = person % looks.length;
    assign(slot, tile);
    style.set(cuts[tile], slot * 4);
  }
  return { geometry, material, select, distance, smile };
}
