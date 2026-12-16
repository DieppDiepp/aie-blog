import { Vector3 } from "three";
export const armLength = 3.15;
export const shoulderPosition = [3.42, 1.49, 3.46] as const;
// The two rigid sections share a hinge axis. Project the desired elbow
// direction into the plane perpendicular to the shoulder-to-wrist line.
export function armSolver() {
  const axis = new Vector3(),
    normal = new Vector3(),
    bend = new Vector3();
  const pole = new Vector3(1, 0.23, 0.76);
  return (shoulder: Vector3, elbow: Vector3, wrist: Vector3, tray: number) => {
    shoulder.set(...shoulderPosition);
    wrist.set(1.66, -0.82, tray + 0.18);
    axis.subVectors(wrist, shoulder);
    const span = axis.length();
    axis.normalize();
    normal.crossVectors(axis, pole).normalize();
    bend.crossVectors(normal, axis);
    const height = Math.sqrt(Math.max(0, armLength ** 2 - span ** 2 / 4));
    elbow.lerpVectors(shoulder, wrist, 0.5).addScaledVector(bend, height);
    return normal;
  };
}
