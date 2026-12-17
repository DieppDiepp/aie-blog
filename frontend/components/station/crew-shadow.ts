import * as T from "three";

// Project the joints after animation, in metres relative to the root.
// Each vec4 holds a pair of points. Matrix translation locates the
// patch, but its axes stay in world space as the traveller turns.
type Joint = T.Object3D;
type Pedestrian = {
  root: Joint;
  hips: Joint;
  head: Joint;
  limbs: { arm: Joint; elbow: Joint; calf: Joint; shoe: Joint }[];
};
export function crewShadow(
  count: number,
  slope = new T.Vector2(16 / 24, 9 / 24),
) {
  const geometry = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const points = Array.from({ length: 7 }, (_, i) => {
    const a = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    a.setUsage(T.DynamicDrawUsage);
    geometry.setAttribute("joint" + i, a);
    return a;
  });
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
    attribute vec4 joint0,joint1,joint2,joint3,joint4,joint5,joint6;
    varying vec2 ground;
    varying vec4 spine,leftArm,rightArm,leftLeg,rightLeg,wrists,sole;
    void main(){
      spine=joint0;leftArm=joint1;rightArm=joint2;
      leftLeg=joint3;rightLeg=joint4;wrists=joint5;sole=joint6;
      ground=position.xz*vec2(2.72,2.3)+vec2(.58,.29);
      vec3 p=vec3(instanceMatrix[3].x+ground.x,-.064,instanceMatrix[3].z+ground.y);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    fragmentShader: `
    varying vec2 ground;
    varying vec4 spine,leftArm,rightArm,leftLeg,rightLeg,wrists,sole;
    float castSegment(vec2 a,vec2 b,float radius,float penumbra){
      vec2 u=b-a;
      float t=clamp(dot(ground-a,u)/max(.00001,dot(u,u)),0.,1.);
      float d=length(ground-a-t*u);
      return 1.-smoothstep(radius-penumbra,radius+penumbra,d);
    }
    void main(){
      vec2 shoulder=(leftArm.xy+rightArm.xy)*.5;
      float shade=castSegment(spine.xy,shoulder,.225,.092);
      shade=max(shade,castSegment(shoulder,spine.zw,.164,.116));
      shade=max(shade,castSegment(leftArm.xy,leftArm.zw,.095,.082));
      shade=max(shade,castSegment(rightArm.xy,rightArm.zw,.095,.082));
      shade=max(shade,castSegment(leftArm.zw,wrists.xy,.078,.068));
      shade=max(shade,castSegment(rightArm.zw,wrists.zw,.078,.068));
      shade=max(shade,castSegment(spine.xy,leftLeg.xy,.106,.065));
      shade=max(shade,castSegment(spine.xy,rightLeg.xy,.106,.065));
      shade=max(shade,castSegment(leftLeg.xy,leftLeg.zw,.091,.052));
      shade=max(shade,castSegment(rightLeg.xy,rightLeg.zw,.091,.052));
      float a=castSegment(leftLeg.zw,leftLeg.zw+sole.xy,.109,.062);
      float b=castSegment(rightLeg.zw,rightLeg.zw+sole.xy,.109,.062);
      float contact=max(a*sole.z,b*sole.w);
      float alpha=max(shade*.4,max(a,b)*.41);
      alpha+=.51*contact*(1.-alpha);
      gl_FragColor=vec4(.015,.028,.067,alpha);
      #include <colorspace_fragment>
    }`,
  });
  const v = new T.Vector3(),
    w = new T.Vector3();
  function point(o: Joint, y = 0, z = 0) {
    v.set(0, y, z).applyMatrix4(o.matrixWorld);
    return v.y + 0.064;
  }
  function store(i: number, k: number, end: boolean, root: Joint, h: number) {
    const u = v.x - root.position.x + h * slope.x;
    const r = v.z - root.position.z + h * slope.y;
    if (end) {
      points[k].setZ(i, u);
      points[k].setW(i, r);
    } else points[k].setXY(i, u, r);
  }
  function place(i: number, person: Pedestrian) {
    const { root, hips, head, limbs } = person;
    store(i, 0, false, root, point(hips));
    store(i, 0, true, root, point(head, 0.137));
    for (let j = 0; j < 2; j++) {
      const { arm, elbow, calf, shoe } = limbs[j];
      store(i, 1 + j, false, root, point(arm));
      store(i, 1 + j, true, root, point(elbow));
      store(i, 5, !!j, root, point(elbow, -0.301));
      store(i, 3 + j, false, root, point(calf));
      const height = point(shoe, -0.097, -0.036);
      store(i, 3 + j, true, root, height);
      const touch = 1 - T.MathUtils.smoothstep(height, 0.03, 0.155);
      if (j) points[6].setW(i, touch);
      else points[6].setZ(i, touch);
    }
    w.set(0, 0, 0.199).applyQuaternion(root.quaternion);
    points[6].setXY(i, w.x, w.z);
  }
  function upload(visible: number) {
    if (!visible) return;
    for (const a of points) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, 4 * visible);
      a.needsUpdate = true;
    }
  }
  return { geometry, material, place, upload };
}
