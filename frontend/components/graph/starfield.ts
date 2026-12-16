// A single deterministic paint, independent of the WebGL layer and its lifecycle.
export function drawSky(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const c = context;
  let seed = 1606;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const width = canvas.width,
    height = canvas.height;
  c.clearRect(0, 0, width, height);
  function point(
    x: number,
    y: number,
    r: number,
    color: string,
    alpha: number,
  ) {
    c.fillStyle = color;
    c.globalAlpha = alpha;
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.fill();
  }
  // Distant dust lane across the dome.
  for (let i = 0; i < 14000; i++) {
    const x = random() * width;
    const y =
      height * 0.82 -
      x * 0.54 +
      (random() + random() + random() - 1.5) * height * 0.29;
    point(
      x,
      y,
      0.25 + random() * 0.8,
      i % 4 ? "#ffe3c2" : "#9ba6ff",
      0.06 + random() * 0.22,
    );
  }
  for (let i = 0; i < 2400; i++) {
    const x = random() * width,
      y = random() * height,
      r = 0.35 + random() ** 3 * 1.45;
    const color = ["#ffe1ab", "#93c6ff", "#fff8de", "#ccccff"][i % 4];
    if (i % 23 === 0) {
      const g = c.createRadialGradient(x, y, 0, x, y, 11);
      g.addColorStop(0, color + "65");
      g.addColorStop(0.23, color + "28");
      g.addColorStop(1, color + "00");
      c.globalAlpha = 0.62;
      c.fillStyle = g;
      c.fillRect(x - 16, y - 16, 32, 32);
      if (i % 5 === 0) {
        c.fillStyle = color;
        c.fillRect(x - 8, y - 0.48, 16, 0.96);
        c.fillRect(x - 0.48, y - 8, 0.96, 16);
      }
    }
    point(x, y, r, color, 0.32 + random() * 0.68);
  }
  c.globalAlpha = 1;
}
