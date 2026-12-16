// The three views share a horizon and floor plane. Keep the focal point
// above eye height so the doorway still reads over the visitor's shoulder.
export function paintAlcove(
  c: CanvasRenderingContext2D,
  id: "desk" | "lab" | "plaza",
) {
  c.save();
  c.beginPath();
  c.rect(0, 0, 320, 480);
  c.clip();
  type Paint = string | CanvasGradient;
  const rect = (color: Paint, x: number, y: number, w: number, h: number) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  function path(points: number[]) {
    c.beginPath();
    for (let i = 0; i < points.length; i += 2)
      c.lineTo(points[i], points[i + 1]);
  }
  function polygon(color: Paint, ...points: number[]) {
    path(points);
    c.fillStyle = color;
    c.fill();
  }
  function line(color: string, width: number, ...points: number[]) {
    path(points);
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  }
  function oval(
    color: Paint,
    x: number,
    y: number,
    w: number,
    h = w,
    tilt = 0,
    stroke = 0,
  ) {
    c.beginPath();
    c.ellipse(x, y, w, h, tilt, 0, Math.PI * 2);
    if (stroke) {
      c.strokeStyle = color;
      c.lineWidth = stroke;
      c.stroke();
    } else {
      c.fillStyle = color;
      c.fill();
    }
  }
  function fade(a: number, b: number, ...colors: string[]) {
    const g = c.createLinearGradient(0, a, 0, b);
    colors.forEach((color, i) =>
      g.addColorStop(i / (colors.length - 1), color),
    );
    return g;
  }
  function glow(color: string, x: number, y: number, radius: number) {
    const g = c.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, color);
    g.addColorStop(1, color.slice(0, 7) + "00");
    rect(g, x - radius, y - radius, 2 * radius, 2 * radius);
  }
  function paired(draw: () => void) {
    draw();
    c.save();
    c.translate(320, 0);
    c.scale(-1, 1);
    draw();
    c.restore();
  }
  const lab = id === "lab",
    desk = id === "desk";
  const shadow = lab ? "#0a1c31" : "#45202a";
  const light = lab ? "#a3fff9" : "#ffe793";
  const copper = "#eb8030";
  const wood = "#8f4529";
  const florals = ["#104e51", "#268355", "#63a441", "#a5cb53"];
  function leaves(x: number, y: number, size: number) {
    for (let i = -4; i <= 4; i++) {
      const a = i * 0.36,
        r = size * (0.8 + 0.2 * Math.cos(i * 4));
      oval(
        florals[(i + 4) % 4],
        x + r * Math.sin(a),
        y - r * Math.cos(a),
        size * 0.34,
        r,
        a,
      );
    }
  }
  rect(fade(0, 301, shadow, lab ? "#307098" : "#ffad4a"), 0, 0, 320, 302);
  rect(
    fade(301, 480, lab ? "#6190ad" : "#ffd693", lab ? "#11304a" : "#744032"),
    0,
    301,
    320,
    179,
  );
  for (let i = -6; i <= 6; i++)
    line("#24243e55", 2, 160 + i * 24, 301, 160 + i * 96, 480);
  for (const y of [314, 335, 368, 420]) rect("#25192755", 0, y, 320, 2);
  if (lab) {
    paired(() => {
      polygon(shadow, 0, 0, 71, 87, 71, 301, 0, 355);
      for (const x of [12, 40, 62]) {
        line("#607b96", 8, x, 325, x, x + 60, x + 20, x + 35);
        rect(copper, x - 4, 190, 8, 40);
        for (let j = 0; j < 5; j++)
          rect(j === 1 ? copper : light, x - 7, 239 + j * 9, 14, 3);
      }
      line("#101f34", 33, 0, 120, 96, 38, 160, 38);
      line(light, 6, 2, 122, 96, 42, 160, 42);
      rect("#192d49", 80, 70, 14, 232);
      rect("#4ad8f6", 84, 76, 4, 200);
    });
    for (const y of [70, 288]) oval(shadow, 160, y, 59, 13);
    polygon(
      fade(167, 288, "#00ecff00", "#00f1ff99"),
      87,
      163,
      232,
      163,
      193,
      288,
      127,
      288,
    );
    glow("#26dfffde", 160, 173, 140);
    oval(fade(92, 252, "#c5ffff", "#11ccdba3", "#1063a8cf"), 160, 173, 78);
    for (const w of [24, 54, 78]) oval("#baffffbb", 160, 173, w, 78, 0.29, 2);
    for (const y of [-45, 0, 45])
      oval("#baffff99", 160 - y * 0.28, 173 + y, y ? 62 : 78, 13, 0.29, 2);
    oval("#ffac42", 160, 173, 112, 32, -0.55, 5);
    for (const [x, y] of [
      [69, 234],
      [229, 102],
      [151, 214],
    ]) {
      glow("#ff9321", x, y, 29);
      oval("#fffbe1", x, y, 8);
    }
    paired(() => {
      polygon(shadow, 0, 250, 56, 265, 84, 352, 0, 395);
      polygon("#288499", 0, 258, 50, 272, 63, 311, 0, 327);
      for (let i = 0; i < 4; i++)
        line(light, 3, 0, 267 + i * 13, 40, 275 + i * 9);
      line(copper, 8, 0, 364, 78, 331);
    });
  } else {
    // A cloud deck seen through the arch or the glazed roof.
    c.save();
    if (desk) {
      c.beginPath();
      c.arc(160, 140, 89, Math.PI, Math.PI * 2);
      c.lineTo(249, 278);
      c.lineTo(71, 278);
      c.clip();
    }
    rect(
      desk
        ? fade(50, 228, "#72a3da", "#ffc585", "#fffcb7")
        : fade(0, 208, "#2786ce", "#9ce9ff", "#fffcc5"),
      0,
      0,
      320,
      301,
    );
    oval("#fffcea", 185, 147, 31);
    for (let i = 0; i < 17; i++)
      oval(
        i % 2 ? "#ffefcc" : "#fff9e7",
        i * 20,
        197 + 15 * Math.sin(i * 6.9),
        36,
        20,
      );
    polygon(
      "#9e8f93",
      0,
      215,
      97,
      197,
      139,
      218,
      216,
      184,
      240,
      197,
      320,
      160,
      320,
      301,
      0,
      301,
    );
    polygon(
      "#516875",
      0,
      208,
      75,
      228,
      109,
      220,
      238,
      258,
      320,
      199,
      320,
      301,
      0,
      301,
    );
    c.restore();
    if (desk) {
      rect(wood, 156, 50, 8, 227);
      rect(wood, 66, 140, 188, 7);
      paired(() => {
        rect(wood, 107, 62, 6, 222);
        polygon(shadow, 0, 0, 75, 64, 75, 301, 0, 359);
        for (let j = 0; j < 5; j++) {
          const y = 80 + j * 54;
          for (let k = 0; k < 7; k++) {
            const h = 25 + ((j * 19 + k * 13) % 24);
            const x = k * 10,
              foot = y - 0.24 * x;
            rect(
              [wood, copper, "#24666e", "#edb653"][(j + k) % 4],
              x,
              foot - h,
              8,
              h,
            );
            rect("#ffe6a2", x, foot - 10, 8, 3);
          }
          line(wood, 10, 0, y, 75, y - 18);
          line(light, 2, 0, y - 4, 75, y - 22);
        }
        line(shadow, 4, 78, 0, 78, 106);
        oval(light, 78, 120, 14, 16);
        polygon(wood, 50, 118, 67, 91, 89, 91, 106, 118);
        glow("#ffbc50bb", 78, 128, 55);
      });
      glow("#fffbbda8", 183, 150, 82);
      polygon("#bc692c", 60, 286, 257, 286, 294, 320, 23, 320);
      rect(shadow, 23, 320, 271, 13);
      for (const x of [36, 266]) rect(wood, x, 333, 16, 72);
      line(shadow, 8, 85, 298, 68, 244, 104, 227);
      oval(wood, 108, 237, 23, 15, 0.5);
      oval(light, 104, 244, 22, 5, 0.5);
      glow("#ffdd80b0", 106, 255, 46);
      polygon(
        "#fff9db",
        113,
        287,
        160,
        294,
        209,
        287,
        222,
        310,
        160,
        316,
        99,
        310,
      );
      leaves(235, 274, 20);
      rect("#ffe1ad", 223, 272, 24, 24);
    } else {
      c.save();
      c.beginPath();
      c.rect(0, 0, 320, 267);
      c.clip();
      for (const w of [85, 142, 211]) {
        oval("#295261", 160, 237, w, w * 1.35, 0, 8);
        oval("#fff4c5", 160, 237, w - 3, w * 1.35 - 4, 0, 2);
      }
      c.restore();
      paired(() => {
        line("#3b6271", 5, 127, 0, 149, 136);
        line("#3b6271", 4, 103, 139, 160, 134);
        line("#3b6271", 6, 49, 0, 117, 142);
        line("#3b6271", 7, 0, 143, 160, 177);
      });
      glow("#fffcbbcc", 181, 146, 88);
      rect("#87ab50", 0, 267, 320, 36);
      oval("#f6edc1", 160, 342, 149, 63);
      oval(fade(290, 391, "#14a8ba", "#8fffe5", "#298999"), 160, 342, 138, 54);
      for (let i = 0; i < 9; i++)
        oval("#eaffebae", 97 + i * 17, 341 + 27 * Math.cos(i * 5), 19, 2);
      paired(() => {
        line("#673b27", 15, 38, 318, 37, 220, 61, 119);
        for (let i = -3; i <= 3; i++) {
          const a = i * 0.59;
          const x = 59 + Math.sin(a) * 98,
            y = 148 - Math.cos(a) * 97;
          for (let j = 0; j < 9; j++) {
            const t = j / 9;
            oval(
              florals[(i + 3) % 4],
              59 + (x - 59) * t,
              128 + (y - 128) * t - 35 * Math.sin(t * Math.PI),
              7,
              29 - 17 * t,
              a + 1.35 - 0.7 * t,
            );
          }
        }
        for (let i = 0; i < 4; i++) leaves(i * 30, 295, 44 - i * 4);
        oval("#357642", 109, 342, 23, 8);
        for (let i = -2; i <= 2; i++)
          oval("#fff5bd", 109 + 6 * i, 336 + Math.abs(i) * 2, 5, 11, i * 0.55);
        oval("#ff9c2e", 109, 342, 6, 3);
        leaves(14, 426, 72);
        for (let i = 0; i < 12; i++)
          oval(
            i % 2 ? "#ff541f" : "#ffae2a",
            13 + i * 8,
            256 + 14 * Math.sin(3 * i),
            7,
            12,
            i,
          );
      });
    }
  }
  rect(fade(350, 480, "#10152500", "#0a1326c9"), 0, 350, 320, 130);
  c.restore();
}
