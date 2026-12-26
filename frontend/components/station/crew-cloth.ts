import * as T from "three";
import { atlasOptions } from "./paint-paper";
import { mapPanel, panelIndex } from "./crew-sheet";

// The seam of every lathed panel runs down the back. Across the front,
// 64..192 spans shoulder to shoulder, 128 is the centre button line.
const ink = "#18253d",
  shadow = "#121b32",
  gold = "#ffbd55",
  light = "#ffe7ac",
  white = "#fff6dd";
const dyes = [
  ["#0c5360", "#22a697", "#8cf3d9"],
  ["#733624", "#f37628", "#ffbc4f"],
  ["#422857", "#783e81", "#cfb4ff"],
];

function paintPanel(
  ctx: CanvasRenderingContext2D,
  id: number,
  sleeve: boolean,
) {
  const [deep, dye, trim] = dyes[id];
  function shape(color: string, path: string) {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(path));
  }
  function line(color: string, w: number, path: string) {
    ctx.lineWidth = w;
    ctx.strokeStyle = color;
    ctx.stroke(new Path2D(path));
  }
  function stud(x: number, y: number, r: number) {
    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.52, r, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = light;
    ctx.fillRect(x - r * 0.25, y - r * 0.66, r * 0.5, r * 0.55);
  }
  function stripe(color: string, y: number, h: number) {
    ctx.fillStyle = color;
    ctx.fillRect(0, y, 256, h);
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 256, 256);
  ctx.clip();
  const canvas = ctx.createLinearGradient(0, 18, 0, 230);
  canvas.addColorStop(0, white);
  canvas.addColorStop(0.42, "#fff9ed");
  canvas.addColorStop(0.96, "#cabfb4");
  ctx.fillStyle = canvas;
  ctx.fillRect(0, 0, 256, 256);
  if (sleeve) {
    stripe(ink, 0, 46);
    stripe(gold, 39, 4);
    stripe(deep, 137, 8);
    stripe(dye, 145, 23);
    stripe(trim, 162, 4);
    stripe(ink, 168, 5);
    stripe(ink, 204, 52);
    stripe(gold, 202, 3);
    for (const side of [64, 192]) {
      ctx.save();
      ctx.translate(side, 0);
      shape(ink, "M-23 33H23V93L0 107L-23 93Z");
      line(trim, 2, "M-19 47V89L0 101L19 89V47");
      for (let j = -1; j <= 1; j++) {
        ctx.save();
        ctx.translate(j * 9, 0);
        shape(j === 0 ? gold : white, "M-6 82L0 62H6L0 82Z");
        ctx.restore();
      }
      ctx.restore();
    }
    ctx.restore();
    return;
  }
  // Split tails, shoulder yoke, piping and three embroidered chevrons.
  for (const sign of [-1, 1]) {
    ctx.save();
    ctx.translate(128, 0);
    ctx.scale(sign, 1);
    shape(deep, "M40 58L62 86L75 184L46 256H24L36 180Z");
    shape(ink, "M33 0H84L104 41L70 61L47 54Z");
    shape(dye, "M36 0L76 0L96 34L64 45L48 42Z");
    line(gold, 2.2, "M39 0L51 38L67 41L99 29");
    line("#8d8587", 1.5, "M31 92L26 169L27 247");
    line(ink, 4, "M24 160L43 142");
    line(trim, 2, "M25 163L44 145");
    shape(ink, "M67 241L108 191L128 185V256H64Z");
    shape(dye, "M102 0L128 0V60L101 45L90 13Z");
    line(gold, 1.6, "M100 0L86 16L101 52L128 67");
    ctx.restore();
  }
  for (const x of [0, 256]) {
    for (let j = -1; j <= 1; j++) {
      ctx.save();
      ctx.translate(x + j * 8, 78);
      shape(ink, "M-6 23L0 0H6L0 23Z");
      ctx.restore();
    }
  }
  shape(ink, "M95 0H161L136 140L136 256H120L120 140Z");
  shape(deep, "M103 0H153L131 143V197H125V143Z");
  for (const sign of [-1, 1]) {
    ctx.save();
    ctx.translate(128, 0);
    ctx.scale(sign, 1);
    shape(dye, "M15 0L35 34L26 55L34 62L6 143L10 101Z");
    line(gold, 2.5, "M18 8L32 34L23 56L30 63L7 137");
    line(trim, 1.6, "M12 84L21 57");
    for (let j = 0; j < 3; j++) stud(15, 122 + 25 * j, 3.4);
    ctx.restore();
  }
  if (id === 0) {
    shape("#9d282c", "M117 33L140 34L148 107L130 90L116 128L113 124Z");
    shape("#ff6f4e", "M119 40L132 44L117 119Z");
    line(light, 1.8, "M116 115L126 56M138 54L146 100");
  } else if (id === 1) {
    shape("#c4591b", "M111 0H145L136 94L130 135L120 86Z");
    line(ink, 3, "M128 36V196");
    line(gold, 1, "M129 37V196");
    shape(ink, "M146 84H167V118H146Z");
    line(gold, 3, "M148 90H165M148 101H161");
  } else {
    shape(trim, "M113 0H143L130 116L118 141L124 91Z");
    line(gold, 2, "M118 43L129 106L139 44");
    shape(white, "M128 41L136 71L128 96L120 71Z");
  }
  stripe(shadow, 193, 23);
  stripe(gold, 197, 3);
  stripe(ink, 232, 24);
  stripe(trim, 232, 4);
  ctx.restore();
}

// Four smaller cuts share the former commuter tile. The satchel strap
// follows the jacket around both sides of the UV seam at the spine.
function paintJacket(ctx: CanvasRenderingContext2D, id: number) {
  const [base, inset, silk, lining] = [
    ["#246b7b", "#123753", "#efac49", "#ffefd4"],
    ["#38578b", "#162c53", "#f79342", "#96bedf"],
    ["#863e46", "#43203b", "#ffc460", "#ffe3ae"],
    ["#337666", "#16334b", "#ffcd72", "#e1ecda"],
  ][id];
  const courier = id === 0 || id === 2;
  function patch(color: string, path: string) {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(path));
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 256, 256);
  ctx.clip();
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  patch(
    inset,
    "M0 0H256V77L196 53L128 110L60 53L0 77ZM0 178L128 208L256 178V256H0Z",
  );
  patch(silk, "M0 74L61 50L62 54L0 78ZM256 74L195 50L194 54L256 78Z");
  // The service vest opens onto an ivory shirt. The flight jackets
  // cross high on the chest with a brighter band under the collar.
  if (courier) {
    patch(lining, "M93 0H163L128 139Z");
    patch(inset, "M116 23H140L134 50L137 87L128 121L119 87L122 50Z");
    patch(silk, "M128 49L133 62L128 90L123 62Z");
  } else {
    patch(lining, "M74 0H182L161 59L128 95L95 59Z");
    patch(silk, "M84 16H172L156 47L125 69L100 49Z");
    patch(inset, "M87 60L127 88L170 51L131 110V209H123V108Z");
  }
  for (const sign of [-1, 1]) {
    ctx.save();
    ctx.translate(128, 0);
    ctx.scale(sign, 1);
    patch(inset, "M88 57L67 100L82 134L72 186L40 213L53 138L46 107Z");
    patch("#fff6dd38", "M39 80L44 123L15 164L38 120ZM42 135L38 163L5 192Z");
    patch("#10152c54", "M44 119L44 151L12 168ZM39 168L36 197L11 201Z");
    patch(silk, "M19 169L44 153L44 159L20 175Z");
    if (courier) {
      patch(inset, "M26 13L48 50L31 61L39 73L0 151Z");
      patch(silk, "M35 59L43 72L3 147L36 72L30 62Z");
    } else {
      patch(lining, "M17 92L42 83L40 97L17 105Z");
      patch(silk, "M16 106L40 98L39 103L16 111Z");
    }
    ctx.restore();
  }
  // Brushed snaps in pairs and the station bars on the shoulder yoke.
  ctx.fillStyle = light;
  for (const x of [117, 139])
    for (let y = 144; y < 196; y += 21) ctx.fillRect(x - 2, y, 4, 7);
  for (const x of [0, 256]) {
    ctx.save();
    ctx.translate(x, 0);
    patch(
      lining,
      "M-16 56L-11 31H-5L-10 56ZM-6 56L-1 31H5L0 56ZM4 56L9 31H15L10 56Z",
    );
    if (courier) {
      patch("#321f2a", "M-51 13H-38L35 206H21Z");
      patch("#955039", "M-49 13H-40L33 206H23Z");
      patch("#efa94b", "M-24 98L-9 88L-5 99L-20 109Z");
    }
    ctx.restore();
  }
  if (courier) {
    patch("#442334", "M168 15L182 16L95 208L79 208Z");
    patch("#9b4c33", "M170 15L180 16L93 208L82 208Z");
    patch(light, "M112 135L130 149L125 157L108 143Z");
  }
  // Soft occlusion where the vest meets the belt and under the collar.
  const folds = ctx.createLinearGradient(0, 24, 0, 208);
  folds.addColorStop(0, "#1612297a");
  folds.addColorStop(0.28, "#ffecac18");
  folds.addColorStop(0.6, "#ffecac00");
  folds.addColorStop(1, "#15132792");
  ctx.fillStyle = folds;
  ctx.fillRect(0, 0, 256, 256);
  ctx.restore();
}

// Sixteen small panels fill the last quarter of the bottom row. The
// leather shares a half-cell with the white swatch for unprinted parts.
export const forearm = 7,
  plain = forearm + 7,
  gaiter = forearm + 8,
  pleats = gaiter + 7,
  leather = pleats + 1;
const commuter = leather + 1;
export function jacket(i: number) {
  return i < 3 ? i : commuter + i - 3;
}

function cellX(tile: number) {
  return 768 + ((tile - forearm) % 4) * 64;
}
function cellY(tile: number) {
  return 256 + Math.floor((tile - forearm) / 4) * 64;
}

function paintTailoring(ctx: CanvasRenderingContext2D, uniforms: number[][]) {
  const dye = (color: number) => "#" + color.toString(16).padStart(6, "0");
  function stripe(color: string, y: number, h: number) {
    ctx.fillStyle = color;
    ctx.fillRect(0, y, 64, h);
  }
  for (let i = 0; i < uniforms.length; i++) {
    const [coat, accent] = uniforms[i];
    for (const boot of [false, true]) {
      const tile = (boot ? gaiter : forearm) + i;
      ctx.save();
      ctx.translate(cellX(tile), cellY(tile));
      const base = boot || i === 1 ? 0x394153 : i < 3 ? 0xffefd4 : coat;
      const trim = dye(i === 2 && !boot ? 0xffb643 : accent);
      const edge = boot ? 39 : 49;
      stripe(dye(base), 0, 64);
      // Shade the fabric just below each knee or rolled sleeve.
      const seam = ctx.createLinearGradient(0, 5, 0, edge);
      seam.addColorStop(0, "#1d1e3d63");
      seam.addColorStop(0.3, "#26234215");
      seam.addColorStop(0.75, "#f2effc09");
      seam.addColorStop(1, "#22143738");
      ctx.fillStyle = seam;
      ctx.fillRect(0, 5, 64, edge - 5);
      for (const x of [18, 46]) {
        ctx.fillStyle = "#2624444c";
        ctx.fill(new Path2D(`M${x - 4} 12l9 6 -6 -2 2 18 -4 -17Z`));
        ctx.fillStyle = "#fff6d22a";
        ctx.fill(new Path2D(`M${x - 5} 14l3 3 2 14Z`));
      }
      stripe("#251c4033", edge - 1, 1);
      stripe("#191929", edge, boot ? 25 : 10);
      stripe("#32304a", edge + 1, boot ? 18 : 7);
      stripe(trim, edge + 2, boot ? 2.5 : 1.5);
      stripe("#fff8cc99", edge + 2, 0.7);
      stripe(trim, edge + (boot ? 17 : 7), 1);
      // Enamel boot clasps are centred at a quarter and three quarters
      // of the circumference, clear of the UV seam down the back.
      if (!boot && i < 3) stripe(ink, 0, 13);
      if (boot)
        for (const x of [18, 46]) {
          ctx.fillStyle = "#191929";
          ctx.fillRect(x - 3, 45, 6, 10);
          ctx.fillStyle = trim;
          ctx.fill(new Path2D(`M${x} 44l4 5 -4 5 -4 -5Z`));
          ctx.fillStyle = light;
          ctx.fillRect(x - 1, 48, 2, 2);
        }
      ctx.restore();
    }
  }
  // The welt and outsole follow the entire boot, including the heel.
  // Keep the lower half of this tile white for skin and solid fabrics.
  ctx.save();
  ctx.translate(cellX(plain), cellY(plain));
  const hide = ctx.createLinearGradient(0, 0, 0, 32);
  hide.addColorStop(0, "#161427");
  hide.addColorStop(0.32, "#333149");
  hide.addColorStop(0.45, "#444259");
  hide.addColorStop(0.66, "#242137");
  hide.addColorStop(1, "#161527");
  stripe("#161425", 0, 32);
  ctx.fillStyle = hide;
  ctx.fillRect(0, 0, 64, 22);
  ctx.fillStyle = "#18172999";
  ctx.fill(new Path2D("M10 4H23L18 16L9 21ZM54 4H41L46 16L55 21Z"));
  ctx.strokeStyle = "#91829a";
  ctx.lineWidth = 0.85;
  ctx.stroke(new Path2D("M21 21Q32 5 43 21M11 8L19 14M53 8L45 14"));
  ctx.fillStyle = "#c1b7d84d";
  ctx.fill(new Path2D("M26 18Q30 12 36 16Q31 15 26 18Z"));
  stripe("#a46c43", 22, 1.4);
  stripe("#37283b", 23.4, 1.8);
  ctx.restore();

  // One pleated hem is dyed by the three guides' individual coat colours.
  // This panel is upside down on the flared skirt.
  ctx.save();
  ctx.translate(cellX(pleats), cellY(pleats));
  // Carry the folded ribbon directly on the hem so it can never open
  // a gap when the cloth moves or switches to the simpler profiles.
  stripe("#282037", 0, 12);
  for (let i = 0; i < 8; i++) {
    const x = 4 + 7 * i;
    const fold = ctx.createLinearGradient(x, 0, x + 7, 0);
    fold.addColorStop(0, "#afa0c3");
    fold.addColorStop(0.26, "#fff7ea");
    fold.addColorStop(0.8, "#f4eeee");
    fold.addColorStop(1, "#cdc1d0");
    ctx.fillStyle = fold;
    ctx.fillRect(x, 12, 7, 52);
    // Pairs of ivory chevrons on the pressed edge of each fold.
    ctx.fillStyle = "#fff6d2";
    ctx.fill(new Path2D(`M${x + 0.4} 14l3 -3 3 3 -3 2Z`));
  }
  stripe("#fffddd", 8.5, 1.35);
  stripe("#625483", 10, 1);
  stripe("#302343", 12, 1.5);
  stripe("#fff2ce", 14, 0.85);
  const waist = ctx.createLinearGradient(0, 23, 0, 59);
  waist.addColorStop(0, "#1a143800");
  waist.addColorStop(0.72, "#1a143825");
  waist.addColorStop(1, "#1a14389a");
  ctx.fillStyle = waist;
  ctx.fillRect(0, 23, 64, 41);
  ctx.restore();
}

function coatSheet(uniforms: number[][]) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d", atlasOptions)!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 1024, 512);
  for (let tile = 0; tile < 7; tile++) {
    ctx.save();
    ctx.translate((tile % 4) * 256, tile < 4 ? 0 : 256);
    if (tile === 3) {
      ctx.scale(0.5, 0.5);
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.translate((i % 2) * 256, i < 2 ? 0 : 256);
        paintJacket(ctx, i);
        ctx.restore();
      }
    } else paintPanel(ctx, tile % 4, tile >= 4);
    ctx.restore();
  }
  paintTailoring(ctx, uniforms);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

export function crewCloth(
  geometry: T.BufferGeometry,
  count: number,
  uniforms: number[][],
) {
  geometry.rotateY(Math.PI);
  const { uv, position } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(
      i,
      (5 + 246 * uv.getX(i)) / 1024,
      (5 + 246 * (0.5 + position.getY(i))) / 512,
    );
  }
  const assign = panelIndex(geometry, count);
  const panel = geometry.getAttribute("panel");
  function select(slot: number, tile: number) {
    if (tile < forearm) return assign(slot, tile);
    if (tile === leather) {
      panel.setXY(slot, cellX(plain) / 1024, 1 - (cellY(plain) + 32) / 512);
    } else if (tile >= commuter) {
      const index = tile - commuter;
      panel.setXY(slot, 0.75 + (index % 2) * 0.125, index < 2 ? 0.75 : 0.5);
    } else panel.setXY(slot, cellX(tile) / 1024, 1 - (cellY(tile) + 64) / 512);
  }
  const material = new T.MeshStandardMaterial({
    map: coatSheet(uniforms),
    roughness: 0.88,
  });
  material.onBeforeCompile = (shader) => {
    // Keep the same fetch, draw range and panel upload at every distance.
    shader.vertexShader = mapPanel(
      shader.vertexShader,
      `
       if(panel.x>=.75 && panel.y>=.5){
         vMapUv=(vMapUv-vec2(5./1024.,5./512.))*(120./246.)+vec2(4./1024.,4./512.);
       } else if(panel.x>=.75){
         // Sample the blank half-cell at its centre, never across the seam.
         if(panel.x==.9375 && panel.y==.25) vMapUv=vec2(32./1024.,16./512.);
         else if(panel.x==.9375 && panel.y==.3125)
           vMapUv=(vMapUv-vec2(5./1024.,5./512.))*vec2(56.,26.)/246.+vec2(4./1024.,3./512.);
         else vMapUv=(vMapUv-vec2(5./1024.,5./512.))*(56./246.)+vec2(4./1024.,4./512.);
       }
       vMapUv+=panel;
    `,
    )
      // The three inverted hems share the sleeve mesh. Continue the flare
      // past its widest ring. The top stays inside the belt and the
      // underside closes just below the woven edge.
      .replace(
        "#include <beginnormal_vertex>",
        `#include <beginnormal_vertex>
        bool boot = panel.x == .9375 && panel.y == .3125;
        vec2 radial=vec2(0.);
        float toe=0.;
        if(boot && abs(position.y)<.49){
          radial=normalize(position.xz);
          // Ease the corners between the heel, toe and the sides. Axial
          // samples are unchanged so both IK pivots stay on the surface.
          radial*=1.+vec2(.13,.21)*radial.yx*radial.yx;
          toe=max(0.,radial.y);
          objectNormal=vec3(radial.x,position.y<0. ? -.09 : .28+.53*toe,radial.y);
        }
        bool hem = panel.x == .9375 && panel.y == 0.;
        if(hem && abs(position.y)<.49) objectNormal=vec3(position.x,-.095,position.z);`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        if(boot){
          // Flatten the tread, round the toe and draw the ankle back.
          // Using the unit radius cancels the horizon profile's extra flare.
          if(position.y<0.) transformed=vec3(.475*radial.x,-.5,.5*radial.y);
          else if(position.y<.4) transformed=vec3(.5*radial.x,-.046-.155*toe,.522*radial.y-.004);
          else if(position.y<.49) transformed=vec3(.455*radial.x,.32-.19*toe,.318*radial.y-.182);
          else transformed=vec3(0.,.5,-.17);
        } else if(hem) {
          transformed.xz *= position.y>.4 ? 1.474 : (position.y>0. ? .947 : 1.);
          if(position.y>.4) transformed.y = position.y>.49 ? .426 : .414;
        }`,
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      "outgoingLight += diffuseColor.rgb * .18;\n#include <opaque_fragment>",
    );
  };
  return { material, select };
}
