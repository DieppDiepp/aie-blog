import * as T from "three";
import type { explorer } from "./visitorModel";
type Rig = ReturnType<typeof explorer>;

// Aim a point on the palm in torso space. The tailored upper sleeve
// compresses the lower link along Z, so solve for cos(elbow) in that
// ellipse rather than stretching the forearm to reach its target.
export class PalmReach {
  readonly target = new T.Vector3();
  readonly pole = new T.Vector3();
  private dir = new T.Vector3();
  private y = new T.Vector3();
  private z = new T.Vector3();
  private x = new T.Vector3();
  private basis = new T.Matrix4();
  private rotation = new T.Quaternion();
  private fold = new T.Euler();
  place(
    limb: Rig["limbs"][number],
    weight: number,
    roll: number,
    length = 0.37,
  ) {
    const { arm, forearm } = limb;
    const { dir, pole, x, y, z, basis, rotation, fold } = this;
    dir.subVectors(this.target, arm.position);
    const d2 = dir.lengthSq();
    dir.normalize();
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const upper = -forearm.position.y;
    const depth = arm.scale.z * length;
    const a = length * length - depth * depth;
    const b = upper * length;
    const c = upper * upper + depth * depth - d2;
    const cos = T.MathUtils.clamp(
      -c / (b + Math.sqrt(Math.max(0, b * b - a * c))),
      -1,
      1,
    );
    const down = upper + length * cos,
      forward = depth * Math.sqrt(1 - cos * cos);
    y.copy(dir)
      .multiplyScalar(-down)
      .addScaledVector(pole, -forward)
      .normalize();
    z.copy(dir)
      .multiplyScalar(forward)
      .addScaledVector(pole, -down)
      .normalize();
    x.crossVectors(y, z);
    arm.quaternion.slerp(
      rotation.setFromRotationMatrix(basis.makeBasis(x, y, z)),
      weight,
    );
    forearm.quaternion.slerp(
      rotation.setFromEuler(fold.set(-Math.acos(cos), roll, 0)),
      weight,
    );
  }
}
