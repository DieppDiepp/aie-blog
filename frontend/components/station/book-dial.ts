import * as T from "three";
import { group, box, drum, bake, ring, part, lit, radial } from "./parts";

const tau = Math.PI * 2;
// Printed on both the fixed frontispiece and the reverse of the fold.
export function etchDial(c: CanvasRenderingContext2D) {
  c.save();
  c.translate(384, 698);
  const ink = "#235259",
    red = "#a63716";
  for (const r of [186, 189, 214, 219, 236]) {
    c.strokeStyle = r === 214 ? ink : "#926331";
    c.lineWidth = r === 219 ? 3 : 1.6;
    c.beginPath();
    c.arc(0, 0, r, 0, tau);
    c.stroke();
  }
  c.fillStyle = ink;
  for (let i = 0; i < 120; i++) {
    c.rotate(tau / 120);
    c.fillStyle = i % 10 ? ink : red;
    c.fillRect(-1, -214, 2, i % 10 === 0 ? 22 : i % 5 === 0 ? 15 : 8);
  }
  c.lineWidth = 2;
  c.strokeStyle = "#926331";
  for (let i = 0; i < 3; i++) {
    c.save();
    c.rotate((tau * i) / 3);
    c.translate(0, -235);
    c.fillStyle = "#ffebc5";
    c.beginPath();
    c.arc(0, 0, 21, 0, tau);
    c.fill();
    c.stroke();
    c.fillStyle = ink;
    c.font = "bold 21px Georgia";
    c.textAlign = "center";
    c.rotate((-tau * i) / 3);
    c.fillText(["I", "II", "III"][i], 0, 7);
    c.restore();
  }
  for (let i = 0; i < 6; i++) {
    c.rotate(Math.PI / 6);
    c.beginPath();
    c.ellipse(0, 0, 176, 54, 0, 0, tau);
    c.stroke();
  }
  for (const x of [-276, 276]) {
    c.fillStyle = red;
    c.fillRect(x - 20, -1, 40, 2);
    c.fillRect(x - 1, -20, 2, 40);
    c.beginPath();
    c.arc(x, 0, 7, 0, tau);
    c.fill();
    for (const y of [-188, 188]) {
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x * 0.78, y);
      c.lineTo(x * 0.62, y * 0.68);
      c.stroke();
      c.beginPath();
      c.arc(x, y, 5, 0, tau);
      c.fill();
    }
  }
  c.fillStyle = red;
  c.beginPath();
  c.arc(0, 0, 26, 0, tau);
  c.fill();
  c.restore();
}

// A collapsible index wheel recessed into the left board. +Y is the
// spindle axis. Its tip points to one of the three printed Roman numerals.
export function makeDial(
  parent: T.Group,
  m: Record<"gold" | "blue" | "red" | "ivory", T.Material>,
) {
  const root = group(parent, -0.302, -0.127, 0.1065);
  root.rotation.x = Math.PI / 2;
  const mount = group(root),
    key = lit(0xffd392);
  drum(mount, m.blue, 0, 0.002, 0, 0.126, 0.004, 80);
  for (const r of [0.043, 0.087, 0.121]) ring(mount, m.gold, r, 0.004, 0.003);
  radial(mount, 36, (g, i) => {
    box(
      g,
      i % 3 ? m.gold : m.ivory,
      0,
      0.005,
      0.109,
      0.0023,
      0.003,
      i % 3 ? 0.009 : 0.016,
    );
    box(g, m.gold, 0, 0.002, 0.126, 0.008, 0.004, 0.008);
  });
  bake(mount, "compact");
  const rotor = group(root);
  radial(rotor, 6, (g, i) => {
    box(g, m.gold, 0, 0.01, 0.058, 0.011, 0.007, 0.075);
    box(g, key, 0, 0.014, 0.063, 0.003, 0.001, 0.054);
    drum(g, m.gold, 0, 0.012, 0.088, 0.012, 0.009, 16);
    drum(g, i % 2 ? m.red : m.ivory, 0, 0.017, 0.088, 0.006, 0.003, 12);
  });
  ring(rotor, m.gold, 0.073, 0.011, 0.0035);
  ring(rotor, key, 0.069, 0.01, 0.0009);
  bake(rotor, "compact");
  const hand = group(root);
  box(hand, m.gold, 0, 0.019, -0.056, 0.013, 0.005, 0.169);
  box(hand, m.red, 0, 0.022, -0.082, 0.007, 0.003, 0.123);
  const pointer = part(
    hand,
    new T.ConeGeometry(0.016, 0.035, 4),
    m.red,
    0,
    0.023,
    -0.138,
  );
  pointer.rotation.x = -Math.PI / 2;
  drum(hand, m.gold, 0, 0.019, 0, 0.038, 0.023);
  drum(hand, m.blue, 0, 0.032, 0, 0.032, 0.005);
  ring(hand, key, 0.026, 0.035, 0.0017);
  part(hand, new T.OctahedronGeometry(0.022), m.red, 0, 0.038, 0);
  bake(hand, "compact");
  root.visible = false;
  return (rise: number, phase: number, turn: number) => {
    const smooth = T.MathUtils.smoothstep;
    const lift = rise * (1 - smooth(turn, 0.14, 0.5) + smooth(turn, 0.8, 1));
    root.visible = lift > 0.002;
    root.scale.set(1, lift, 1);
    root.position.z = 0.1065 - 0.062 * (1 - lift);
    rotor.rotation.y = phase * 2 + (1 - rise) * 1.1;
    hand.rotation.y = -phase - (1 - rise) * 1.7;
  };
}
