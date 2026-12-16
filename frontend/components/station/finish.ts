import * as T from "three";

// A tile of worn ivory enamel shared by the two covers, carriage and arm.
// Bake grain and edge dirt into the paint once. The light probe still
// supplies the moving highlights, including on the milled bevels.
export function enamelMap() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const c = canvas.getContext("2d", { alpha: false })!;
  let seed = 915;
  function rnd() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  c.fillStyle = "#fffdfa";
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4; i++) {
    const shade = c.createLinearGradient(0, 0, 0, 44);
    shade.addColorStop(0, "#49362aa8");
    shade.addColorStop(0.06, "#6a543944");
    shade.addColorStop(0.4, "#9472501e");
    shade.addColorStop(1, "#7d644300");
    c.fillStyle = shade;
    c.fillRect(0, 0, 256, 44);
    c.fillStyle = "#514130a6";
    for (let j = 0; j < 62; j++) {
      const y = rnd() ** 4 * 9;
      c.fillRect(rnd() * 256, y, rnd() * 5 + 0.2, 0.3 + rnd() * 0.9);
    }
    c.translate(256, 0);
    c.rotate(Math.PI / 2);
  }
  c.fillStyle = "#32231723";
  for (let i = 0; i < 3600; i++)
    c.fillRect(256 * rnd(), 256 * rnd(), rnd() + 0.3, rnd() + 0.2);
  for (let i = 0; i < 450; i++) {
    c.fillStyle = i % 3 ? "#8b6b4d0e" : "#fff8d555";
    c.fillRect(rnd() * 256, 256 * rnd(), 2 + 50 * rnd(), 0.35);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

// Cut both corners at the free edge of the latch. Keep the hinge edge
// square so the two leaves still meet flush over the glass.
export function doorPlate(
  side: number,
  width: number,
  height: number,
  depth: number,
) {
  const profile = new T.Shape();
  const w = width / 2,
    h = height / 2;
  profile.moveTo(side * w, h);
  profile.lineTo(-side * (w - 0.128), h);
  profile.lineTo(-side * w, h - 0.158);
  profile.lineTo(-side * w, -h + 0.095);
  profile.lineTo(-side * (w - 0.096), -h);
  profile.lineTo(side * w, -h);
  profile.closePath();
  const shape = new T.ExtrudeGeometry(profile, {
    depth: depth - 0.016,
    bevelThickness: 0.008,
    bevelSize: 0.009,
    bevelSegments: 1,
  });
  shape.translate(0, 0, -(depth - 0.016) / 2);
  const { position, uv } = shape.attributes;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(
      i,
      position.getX(i) / (width + 0.018) + 0.5,
      position.getY(i) / (height + 0.018) + 0.5,
    );
  }
  return shape;
}
