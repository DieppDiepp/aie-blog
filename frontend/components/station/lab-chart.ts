import type { Brush } from "./paint-paper";
import { labExample as shot, labPair as other } from "./lab-scene";
import { gravity, sample } from "./physics";

// The wall panel compares two complementary angles at the same speed.
export function labComparison(c: Brush) {
  const amber = "#ffb851",
    mint = "#89e5d4";
  const x = (m: number) => 25 + m * 3.31,
    y = (m: number) => 112 - m * 3.31;
  c.fillStyle = "#13232e";
  c.fillRect(0, 0, 256, 152);
  c.font = "bold 12px sans-serif";
  c.fillStyle = "#fff2da";
  c.fillText("CÙNG TẦM XA", 15, 21);
  c.font = "bold 10px monospace";
  c.fillText(shot.speed + " m/s", 203, 21);
  c.lineWidth = 0.7;
  for (let j = 0; j < 7; j++) {
    c.fillStyle = "#304650";
    c.fillRect(x(10 * j), 34, 0.7, 78);
    c.fillStyle = "#c4d2db";
    c.fillText(String(10 * j), x(10 * j) - 3, 125);
  }
  for (const m of [0, 10, 20]) {
    c.fillStyle = m ? "#304650" : "#8bafbc";
    c.fillRect(24, y(m), 207, 1);
    if (m) {
      c.fillStyle = "#c4d2db";
      c.fillText(String(m), 8, y(m) + 3);
    }
  }
  for (const [i, run] of [shot, other].entries()) {
    const col = i ? mint : amber;
    c.strokeStyle = col;
    c.lineWidth = 1.7;
    c.beginPath();
    for (let j = 0; j <= 64; j++) {
      const p = sample(run, (run.duration * j) / 64);
      c.lineTo(x(p.x), y(p.y));
    }
    c.stroke();
    c.fillStyle = col;
    c.beginPath();
    c.arc(x(run.distance / 2), y(run.height), 2.9, 0, 2 * Math.PI);
    c.fill();
    c.fillText(
      run.angle + "°   " + run.duration.toFixed(2).replace(".", ",") + " s",
      25 + i * 117,
      143,
    );
  }
  c.fillStyle = "#ffefbd";
  c.beginPath();
  c.arc(x(shot.distance), y(0), 3.2, 0, 2 * Math.PI);
  c.fill();
  c.fillText("m", 241, 114);
}

// A fixed calibration run, separate from the two adjustable curves.
// Shared by the monitor and its 2x close-up on the wall.
export function labChart(c: Brush) {
  const text = "#f3eddf",
    amber = "#ffb750",
    green = "#8edde0",
    muted = "#adbdc6";
  const sky = c.createLinearGradient(0, 0, 420, 280);
  sky.addColorStop(0, "#182634");
  sky.addColorStop(1, "#0c1721");
  c.fillStyle = sky;
  c.fillRect(0, 0, 512, 280);
  function line(
    x: number,
    y: number,
    u: number,
    v: number,
    ink: string,
    w = 1,
  ) {
    c.strokeStyle = ink;
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.stroke();
  }
  function label(
    s: string,
    x: number,
    y: number,
    size = 12,
    ink = text,
    face = "monospace",
  ) {
    c.font = "600 " + size + "px " + face;
    c.fillStyle = ink;
    c.fillText(s, x, y);
  }
  for (let i = 0; i < 3; i++)
    line(19 + 10 * i, 37, 28 + 10 * i, 18, "#ff792e", 5);
  label("PHYSICS QA", 62, 36, 22, text, "sans-serif");
  label("NÉM XIÊN    /    MẪU 01", 326, 33, 11, muted, "sans-serif");
  line(18, 50, 493, 50, "#758694");
  line(242, 64, 242, 211, "#435765");
  const lines = [
    ["from math import (cos,", "#daabff"],
    ["    radians, sin)", "#daabff"],
    ["", text],
    [`g = ${gravity}`, green],
    [`v = ${shot.speed}   # m/s`, green],
    [`a = radians(${shot.angle})`, green],
    ["t = v * sin(a) / g", green],
    ["x = v * cos(a) * t", text],
    ["y = (v * sin(a) * t", text],
    ["     - g * t**2 / 2)", text],
  ];
  lines.forEach(([s, ink], i) => label(s, 20, 76 + 14.2 * i, 13, ink));
  const x = (v: number) => 281 + v * 3.04;
  const y = (v: number) => 193 - v * 8.55;
  for (let i = 0; i <= 60; i += 15) {
    line(x(i), 68, x(i), 194, "#2c414f");
    label(String(i), x(i) - 4, 209, 10, muted);
  }
  for (let j = 0; j <= 12; j += 4) {
    line(281, y(j), 488, y(j), "#2c414f");
    if (j) label(String(j), j > 9 ? 258 : 264, y(j) + 4, 10, muted);
  }
  line(281, 69, 281, 193, muted);
  line(281, 193, 489, 193, muted);
  label("y (m)", 264, 65, 10, muted);
  label("x (m)", 408, 185, 10, muted);
  const points = Array.from({ length: 49 }, (_, i) =>
    sample(shot, (shot.duration * i) / 48),
  );
  c.beginPath();
  c.moveTo(x(0), y(0));
  for (const p of points) c.lineTo(x(p.x), y(p.y));
  c.strokeStyle = amber;
  c.lineWidth = 1.9;
  c.stroke();
  for (let i = 0; i < points.length; i += 3) {
    const p = points[i];
    c.beginPath();
    c.arc(x(p.x), y(p.y), i === 24 ? 5 : 2.4, 0, Math.PI * 2);
    c.fillStyle = i === 24 ? "#ff6126" : "#fff1af";
    c.fill();
  }
  line(18, 224, 493, 224, "#536a75");
  const values = [
    ["Góc", shot.angle + "°"],
    ["Thời gian", shot.duration.toFixed(2) + " s"],
    ["Độ cao", shot.height.toFixed(2) + " m"],
    ["Tầm xa", shot.distance.toFixed(2) + " m"],
  ];
  values.forEach(([key, v], i) => {
    label(key, 20 + 119 * i, 242, 11, muted, "sans-serif");
    label(v.replace(".", ","), 20 + i * 119, 263, 16, i === 0 ? amber : text);
  });
}
