import { deckY } from "./deck-bounds";
import { mayTouchHills, terrainHeight, terrainProbe } from "./terrain";
import * as T from "three";
import { ShadowFootprint, shadowVertex, receiver } from "./shadow-footprint";
import type { explorer } from "./visitorModel";

// A single ground patch avoids re-rendering the whole plaza into a shadow map.
// Project the actual animated joints along the same ray as the afternoon sun.
export function visitorShadow(
  scene: T.Object3D,
  rig: ReturnType<typeof explorer>,
  sun: T.Vector3,
  deck?: T.Texture | null,
) {
  const joints = Array.from({ length: 16 }, () => new T.Vector2());
  const contact = new T.Vector4();
  const pads = [new T.Vector4(), new T.Vector4()];
  const padRadius = 0.192;
  const deckOffset = 0.063;
  const footprint = new ShadowFootprint(-sun.x, -sun.z);
  // Largest radius + blur touching each joint, in the order used below.
  const side = [0.172, 0.172, 0.14, 0.185, 0.138, 0.137];
  const radii = [0.368, 0.368, 0.335, ...side, ...side, 0.35];
  // Skip groups of capsule tests outside their penumbra. The guide
  // can stretch the patch well beyond the visitor's arms and feet.
  const regions = [new T.Vector4(), new T.Vector4(), new T.Vector4()];
  // Bounds are in the fragment's deck coordinates, independent of
  // the light-aligned patch. Include the blur at each endpoint.
  function fit(box: T.Vector4, ids: number[], reaches: number[]) {
    let left = Infinity,
      right = -Infinity,
      near = Infinity,
      far = -Infinity;
    for (let i = 0; i < ids.length; i++) {
      const q = joints[ids[i]],
        r = reaches[i];
      left = Math.min(left, q.x - r);
      right = Math.max(right, q.x + r);
      near = Math.min(near, q.y - r);
      far = Math.max(far, q.y + r);
    }
    // Only grounded pads need deck coverage. The two projected foot capsules
    // still cast a directional shadow in midair.
    if (ids === soles) {
      for (let j = 0; j < 4; j++) {
        if (contact.getComponent(j) === 0) continue;
        const pad = pads[j % 2],
          k = j < 2 ? 0 : 2;
        const x = pad.getComponent(k),
          z = pad.getComponent(k + 1);
        left = Math.min(left, x - padRadius);
        right = Math.max(right, x + padRadius);
        near = Math.min(near, z - padRadius);
        far = Math.max(far, z + padRadius);
      }
    }
    const margin = 0.002;
    box.set(
      (left + right) * 0.5,
      (near + far) * 0.5,
      (right - left) * 0.5 + margin,
      (far - near) * 0.5 + margin,
    );
  }
  const upper = [0, 1, 2, 3, 4, 5, 9, 10, 11],
    legs = [0, 6, 7, 12, 13],
    soles = [7, 8, 13, 14];
  const upperReach = upper.map((i) => radii[i]),
    legReach = [0.185, 0.185, 0.138, 0.185, 0.138],
    soleReach = soles.map((i) => radii[i]);
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      paving: { value: deck },
      joints: { value: joints },
      regions: { value: regions },
      contact: { value: contact },
      pads: { value: pads },
      shadowAxis: { value: footprint.axis },
      shadowBounds: { value: footprint.bounds },
    },
    vertexShader: `
      ${shadowVertex}
      uniform vec4 shadowBounds;
      varying vec2 deck;
      void main(){
        deck=fitShadow(shadowBounds,modelMatrix[3].xz);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(deck.x,position.y,deck.y,1.);
      }`,
    fragmentShader: `
      ${receiver(deck)}
      varying vec2 deck;
      uniform vec2 joints[16];
      uniform vec4 contact, pads[2];
      uniform vec4 regions[3];
      bool insideRegion(vec4 box){
        return all(lessThanEqual(abs(deck-box.xy),box.zw));
      }
      float distanceToSegment(vec2 a,vec2 b) {
        vec2 d=b-a, q=deck-a;
        float k=clamp(dot(q,d)/max(0.00001,dot(d,d)),0.0,1.0);
        return length(q-d*k);
      }
      float capsule(vec2 a,vec2 b,float r,float blur) {
        return 1.0-smoothstep(r-blur,r+blur,distanceToSegment(a,b));
      }
      void main(){
        float body=0., feet=0., ambient=0.;
        if(insideRegion(regions[0])){
          body=capsule(joints[0],joints[1],0.25,0.118);
          body=max(body,capsule(joints[1],joints[2],0.195,0.14));
          for(int i=3;i<=9;i+=6){
            body=max(body,capsule(joints[i],joints[i+1],0.104,0.068));
            body=max(body,capsule(joints[i+1],joints[i+2],0.082,0.058));
          }
        }
        if(insideRegion(regions[1])){
          for(int i=6;i<=12;i+=6){
            body=max(body,capsule(joints[0],joints[i],0.116,0.069));
            body=max(body,capsule(joints[i],joints[i+1],0.092,0.046));
          }
        }
        if(insideRegion(regions[2])){
          for(int i=7;i<=13;i+=6){
            feet=max(feet,capsule(joints[i],joints[i+1],.097,.04));
            vec2 pressure=i==7?contact.xz:contact.yw;
            vec4 delta=deck.xyxy-pads[(i-7)/6];
            vec2 d2=vec2(dot(delta.xy,delta.xy),dot(delta.zw,delta.zw));
            vec2 shade=pressure*(1.-smoothstep(.0025,${(padRadius * padRadius).toFixed(6)},d2));
            ambient=max(ambient,max(shade.x,shade.y));
          }
        }
        float drone=1.0-smoothstep(0.05,0.35,length(deck-joints[15]));
        float alpha=max(.42*body,max(.47*feet,.22*drone));
        alpha+=.52*ambient*(1.-alpha);
        gl_FragColor=vec4(0.016,0.035,0.085,alpha*onDeck());
        #include <colorspace_fragment>
      }`,
  });
  const geometry = new T.PlaneGeometry(1, 1, 4, 4).rotateX(-Math.PI / 2);
  const heights = geometry.attributes.position;
  const relief = Array.from({ length: heights.count }, () => terrainProbe());
  const solesAt = Array.from({ length: 4 }, () => terrainProbe());
  let onHills = false;
  let raised = false;
  function conform() {
    const { axis, bounds } = footprint;
    // Include the offset of the fitted shadow, not just the walker's
    // position. Always flatten stale heights after leaving a hillside.
    if (
      !raised &&
      patch.position.y === -deckOffset &&
      !mayTouchHills(
        patch.position.x + sphere.center.x,
        patch.position.z + sphere.center.z,
        sphere.radius,
      )
    )
      return;
    let changed = false;
    raised = false;
    for (let i = 0; i < heights.count; i++) {
      const u = T.MathUtils.lerp(bounds.x, bounds.z, heights.getX(i) + 0.5);
      const v = T.MathUtils.lerp(bounds.y, bounds.w, heights.getZ(i) + 0.5);
      const x = patch.position.x + axis.x * u - axis.y * v;
      const z = patch.position.z + axis.y * u + axis.x * v;
      const h = Math.fround(relief[i](x, z) - patch.position.y - deckOffset);
      if (h !== 0) raised = true;
      if (heights.getY(i) !== h) {
        heights.setY(i, h);
        changed = true;
      }
    }
    if (changed) heights.needsUpdate = true;
    if (raised) sphere.radius += 1;
  }
  const sphere = (geometry.boundingSphere = new T.Sphere());
  const patch = new T.Mesh(geometry, material);
  scene.add(patch);
  const sample = new T.Vector3();
  function joint(index: number, node: T.Group, y = 0, z = 0) {
    sample.set(0, y, z).applyMatrix4(node.matrixWorld);
    sample.y -= scene.matrixWorld.elements[13];
    const t = (sample.y - patch.position.y) / sun.y;
    joints[index].set(
      sample.x - patch.position.x - sun.x * t,
      sample.z - patch.position.z - sun.z * t,
    );
    footprint.include(joints[index].x, joints[index].y, radii[index]);
  }
  // Direct light projects along the sun. Contact darkening stays directly
  // below the tread, including when the heel rolls onto the toe or the
  // pianist raises the forefoot over the damper. XY are the two heels,
  // ZW the two forefeet. The pads share a 192 mm soft outer radius.
  function pad(boot: T.Group, i: number, toe: boolean) {
    const at = toe ? 2 : 0;
    // Use the same heel rim as the pedal pivot and the flat of the ball.
    sample
      .set(0, toe ? -0.112 : -0.105, toe ? 0.17 : -0.099)
      .applyMatrix4(boot.matrixWorld);
    // A heel can be several decimetres above or below the root on a
    // hillside. Measure pressure at the tread, not the standing point.
    const floor = onHills
      ? solesAt[i + at](sample.x, sample.z)
      : patch.position.y + deckOffset;
    const height = sample.y - scene.matrixWorld.elements[13] - floor - deckY;
    const pressure = 1 - T.MathUtils.smoothstep(height, 0.019, 0.133);
    contact.setComponent(i + at, pressure);
    const x = sample.x - patch.position.x,
      z = sample.z - patch.position.z;
    pads[i].setComponent(at, x);
    pads[i].setComponent(at + 1, z);
    if (pressure) footprint.include(x, z, padRadius);
  }
  const { body, torso, head, limbs, bot } = rig;
  // Parents precede their children, so each joint needs one matrix update.
  const nodes = [
    body,
    torso,
    head,
    bot,
    ...limbs.flatMap((l) => [l.arm, l.forearm, l.thigh, l.calf, l.boot]),
  ];
  return () => {
    patch.position.set(
      body.position.x + 0.52,
      terrainHeight(body.position.x, body.position.z) - deckOffset,
      body.position.z + 0.32,
    );
    onHills = mayTouchHills(body.position.x, body.position.z, 1.12);
    for (const node of nodes) node.updateWorldMatrix(false, false);
    footprint.reset();
    joint(0, torso);
    joint(1, torso, 0.48);
    joint(2, head, 0.16);
    for (let i = 0; i < limbs.length; i++) {
      const { arm, forearm, calf, boot } = limbs[i];
      const k = i * 6 + 3;
      joint(k, arm);
      joint(k + 1, forearm);
      joint(k + 2, forearm, -0.39);
      joint(k + 3, calf);
      joint(k + 4, boot, -0.064, -0.046);
      joint(k + 5, boot, -0.075, 0.16);
      pad(boot, i, false);
      pad(boot, i, true);
    }
    joint(15, bot);
    fit(regions[0], upper, upperReach);
    fit(regions[1], legs, legReach);
    fit(regions[2], soles, soleReach);
    footprint.sphere(sphere);
    conform();
  };
}
