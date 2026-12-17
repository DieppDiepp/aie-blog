// Seconds of active plaza time. The tangent to this arc is also the
// forward axis of the whale. Each exhalation is released in that frame.
export const duration = 15,
  period = 87,
  firstDelay = 5;
export const blowTime = 4.12;
export function passage(t: number) {
  const s = Math.sin(Math.PI * t);
  return {
    x: (t - 0.5) * 87,
    y: -17 + 37.5 * s,
    pitch: Math.atan2(37.5 * Math.PI * Math.cos(Math.PI * t), 87),
    roll: 0.23 * Math.sin(2 * Math.PI * t - 0.55),
    bend: 0.012 + 0.021 * s,
  };
}

// Rotate the paired blowholes around the same curved spine as the skin.
// The vapour then drifts independently of the diving animal.
export function vent(t: number, side: number) {
  const { x, y, pitch, roll, bend } = passage(t);
  const a = 7.88 * bend;
  const b = Math.cos(roll) * 3.07 - Math.sin(roll) * side * 0.29;
  const u = Math.sin(a) * (1 / bend + b),
    v = (Math.cos(a) - 1) / bend + b * Math.cos(a);
  return [
    x + Math.cos(pitch) * u - Math.sin(pitch) * v,
    y + Math.sin(pitch) * u + Math.cos(pitch) * v,
    Math.sin(roll) * 3.07 + Math.cos(roll) * side * 0.29,
  ];
}
