import * as T from "three";
import { deckY } from "./deck-bounds";
import { sole, treadDepth } from "./crew-step";
import { ShadowFootprint, shadowVertex, receiver } from "./shadow-footprint";

// One component carries a signed floor displacement and one pad's load.
// Steps of 1/16384 m plus 8 bits of pressure fit exactly in a Float32.
// Decode before interpolation so each shoe can turn independently
// without adding a 17th vertex attribute.
function tread(delta: number, gap: number) {
  const load = 1 - T.MathUtils.smoothstep(gap, 0.003, 0.051);
  return Math.round(delta * 16384) * 256 + Math.round(load * 255);
}

// Project the joints after animation, in metres relative to the root.
// The first six vec4s hold pairs of points, the last holds both treads.
// The patch follows root translation but its axes stay in world space.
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
  deck?: T.Texture | null,
  sunStrength?: T.Uniform<number>,
) {
  const geometry = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  // The seven joint pairs and their fitted bounds change together.
  // Keep a complete pedestrian in each row so the renderer can send the
  // visible prefix once, independently of camera-only opacity changes.
  const stride = 8 * 4;
  const poses = new T.InstancedInterleavedBuffer(
    new Float32Array(count * stride),
    stride,
  ).setUsage(T.DynamicDrawUsage);
  function channel(name: string, slot: number) {
    const view = new T.InterleavedBufferAttribute(poses, 4, slot * 4);
    geometry.setAttribute(name, view);
    return view;
  }
  const points = Array.from({ length: 7 }, (_, i) => channel("joint" + i, i));
  const bounds = channel("shadowBounds", 7);
  const footprint = new ShadowFootprint(slope.x, slope.y);
  const material = new T.ShaderMaterial({
    uniforms: {
      paving: { value: deck },
      sunStrength: sunStrength ?? new T.Uniform(1),
      shadowAxis: { value: footprint.axis },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `
    ${shadowVertex}
    attribute vec4 shadowBounds;
    attribute vec4 joint0,joint1,joint2,joint3,joint4,joint5,joint6;
    varying vec4 trunk,sleeves,knees;
    varying vec3 reach;
    varying vec4 spine,leftArm,rightArm,leftLeg,rightLeg,wrists,sole,pressure;
    vec2 along(vec4 segment){
      return vec2(dot(segment.xy,shadowAxis),dot(segment.zw,shadowAxis));
    }
    float first(vec2 p){return min(p.x,p.y);}
    void main(){
      spine=joint0;leftArm=joint1;rightArm=joint2;
      leftLeg=joint3;rightLeg=joint4;wrists=joint5;
      vec4 offsets=floor(joint6/256.);
      pressure=(joint6-256.*offsets)/255.;
      sole=offsets/16384.;
      ground=fitShadow(shadowBounds,instanceMatrix[3].xz);
      vec2 shoulder=(leftArm.xy+rightArm.xy)*.5;
      trunk=vec4(projectLine(spine.xy,shoulder),projectLine(shoulder,spine.zw),
                 projectLine(leftLeg.zw,leftLeg.zw+sole.xy),projectLine(rightLeg.zw,rightLeg.zw+sole.zw));
      sleeves=vec4(projectLine(leftArm.xy,leftArm.zw),projectLine(rightArm.xy,rightArm.zw),
                   projectLine(leftArm.zw,wrists.xy),projectLine(rightArm.zw,wrists.zw));
      knees=vec4(projectLine(spine.xy,leftLeg.xy),projectLine(spine.xy,rightLeg.xy),
                 projectLine(leftLeg.xy,leftLeg.zw),projectLine(rightLeg.xy,rightLeg.zw));
      // Every capsule lies between its endpoints plus the outer blur.
      // Compute three signed distances on the four corners of the patch.
      // Interpolation preserves each cut even through a tilted lens.
      vec2 body=along(spine),a=along(leftArm),b=along(rightArm);
      vec2 l=along(leftLeg),r=along(rightLeg);
      float upper=min(
        min(first(body),.5*(a.x+b.x))-.319,
        min(min(first(a),first(b)),first(along(wrists)))-.179
      );
      float ankle=max(l.y,r.y);
      float legs=max(max(l.x,r.x),max(body.x,ankle))+.173;
      float feet=max(ankle,max(l.y+dot(sole.xy,shadowAxis),r.y+dot(sole.zw,shadowAxis)))+.137;
      float u=dot(ground,shadowAxis);
      reach=vec3(u-upper,legs-u,feet-u);
      vec3 p=vec3(instanceMatrix[3].x+ground.x,-.064,instanceMatrix[3].z+ground.y);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    fragmentShader: `
    ${receiver(deck)}
    varying vec4 trunk,sleeves,knees;
    varying vec3 reach;
    varying vec4 spine,leftArm,rightArm,leftLeg,rightLeg,wrists,sole,pressure;
    void main(){
      float shade=0.,contact=0.;
      if(reach.x>=0.){
        vec2 shoulder=(leftArm.xy+rightArm.xy)*.5;
        shade=edge(line2(spine.xy,shoulder,trunk.x),.225,.092);
        shade=max(shade,edge(line2(shoulder,spine.zw,trunk.y),.164,.116));
        float upper=min(line2(leftArm.xy,leftArm.zw,sleeves.x),line2(rightArm.xy,rightArm.zw,sleeves.y));
        float lower=min(line2(leftArm.zw,wrists.xy,sleeves.z),line2(rightArm.zw,wrists.zw,sleeves.w));
        shade=max(shade,max(edge(upper,.095,.082),edge(lower,.078,.068)));
      }
      if(reach.y>=0.){
        float thigh=min(line2(spine.xy,leftLeg.xy,knees.x),line2(spine.xy,rightLeg.xy,knees.y));
        float shin=min(line2(leftLeg.xy,leftLeg.zw,knees.z),line2(rightLeg.xy,rightLeg.zw,knees.w));
        shade=max(shade,max(edge(thigh,.106,.065),edge(shin,.091,.052)));
      }
      if(reach.z>=0.){
        // Carry a soft cast under the whole boot. A firmer contact patch
        // transfers from heel to ball and vanishes during the swing.
        vec2 d=vec2(line2(leftLeg.zw,leftLeg.zw+sole.xy,trunk.z),
                    line2(rightLeg.zw,rightLeg.zw+sole.zw,trunk.w));
        shade=max(shade,1.-smoothstep(.0009,.018225,min(d.x,d.y)));
        vec2 load=mix(pressure.xz,pressure.yw,clamp(trunk.zw,0.,1.));
        vec2 pads=load*load*(1.-smoothstep(.0004,.0081,d));
        contact=max(pads.x,pads.y);
      }
      float alpha=castOpacity(shade*.4,.62*contact);
      gl_FragColor=vec4(.015,.028,.067,alpha*onDeck(alpha));
      #include <colorspace_fragment>
    }`,
  });
  const v = new T.Vector3();
  // Keep the endpoints under the round parts of the boot, but measure
  // ground clearance at the actual heel and toe pivots used by the IK.
  const heel = sole.center - sole.length / 2;
  const inset = 0.031;
  const span = sole.length - 2 * inset;
  function point(o: Joint, y = 0, z = 0) {
    v.set(0, y, z).applyMatrix4(o.matrixWorld);
    return v.y + 0.064;
  }
  function store(i: number, k: number, end: boolean, root: Joint, h: number) {
    const u = v.x - root.position.x + h * slope.x;
    const r = v.z - root.position.z + h * slope.y;
    const reach =
      k === 0 ? (end ? 0.28 : 0.317) : k <= 2 ? 0.177 : k <= 4 ? 0.171 : 0.146;
    footprint.include(u, r, reach);
    if (end) {
      points[k].setZ(i, u);
      points[k].setW(i, r);
    } else points[k].setXY(i, u, r);
  }
  // A guide can nod and breathe without changing either knee or boot.
  // Retain only the leg bounds so a shorter pose can shrink the patch.
  const legBounds = Array.from({ length: count }, () => new T.Vector4());
  function placeLegs(i: number, { root, limbs }: Pedestrian) {
    footprint.reset();
    for (let j = 0; j < 2; j++) {
      const { calf, shoe } = limbs[j];
      store(i, 3 + j, false, root, point(calf));
      const m = shoe.matrixWorld.elements;
      const height = point(shoe, -treadDepth, heel);
      const rear = v.y - deckY;
      const front = rear + sole.length * m[9];
      const h = Math.max(0, height + inset * m[9]);
      const rise = Math.max(0, height + (sole.length - inset) * m[9]) - h;
      const x = v.x - root.position.x + inset * m[8] + h * slope.x;
      const z = v.z - root.position.z + inset * m[10] + h * slope.y;
      const dx = span * m[8] + rise * slope.x;
      const dz = span * m[10] + rise * slope.y;
      points[3 + j].setZ(i, x);
      points[3 + j].setW(i, z);
      points[6].setComponent(i, 2 * j, tread(dx, rear));
      points[6].setComponent(i, 2 * j + 1, tread(dz, front));
      footprint.include(x, z, 0.143);
      footprint.include(x + dx, z + dz, 0.135);
    }
    legBounds[i].copy(footprint.bounds);
  }
  function place(i: number, person: Pedestrian, planted: boolean) {
    if (planted) footprint.bounds.copy(legBounds[i]);
    else placeLegs(i, person);
    const { root, hips, head, limbs } = person;
    store(i, 0, false, root, point(hips));
    store(i, 0, true, root, point(head, 0.137));
    for (let j = 0; j < 2; j++) {
      const { arm, elbow } = limbs[j];
      store(i, 1 + j, false, root, point(arm));
      store(i, 1 + j, true, root, point(elbow));
      store(i, 5, !!j, root, point(elbow, -0.301));
    }
    // The chest starts halfway between the two shoulders.
    footprint.include(
      (points[1].getX(i) + points[2].getX(i)) * 0.5,
      (points[1].getY(i) + points[2].getY(i)) * 0.5,
      0.317,
    );
    const b = footprint.bounds;
    bounds.setXYZW(i, b.x, b.y, b.z, b.w);
  }
  function upload(visible: number) {
    if (!visible) return;
    poses.clearUpdateRanges();
    poses.addUpdateRange(0, stride * visible);
    poses.needsUpdate = true;
  }
  return { geometry, material, place, upload };
}
