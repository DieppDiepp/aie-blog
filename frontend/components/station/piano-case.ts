import { Shape } from "three";

// Metres, relative to the centre of the concert terrace. Both profiles
// follow the same bent rim, including the straight bass-side lid hinge.
export const seatZ = -1.09;
export const hinge = { x: 0.77, y: 0.981, angle: -0.659 };
export const legs = [
  [0.664, -0.413],
  [-0.664, -0.413],
  [0.4, 1.282],
] as const;
export function pianoOutline() {
  const outline = new Shape();
  outline.moveTo(0.77, -0.474);
  outline.lineTo(0.77, 1.097);
  outline.bezierCurveTo(0.77, 1.6, 0.05, 1.692, -0.075, 1.288);
  outline.bezierCurveTo(-0.188, 0.82, -0.147, 0.729, -0.533, 0.573);
  outline.bezierCurveTo(-0.786, 0.456, -0.77, 0.303, -0.77, 0.066);
  outline.lineTo(-0.77, -0.474);
  outline.closePath();
  return outline;
}
