import { mayTouchHills, terrainHeight } from "./terrain";
import * as T from "three";
import { ShadowFootprint, shadowVertex, receiver } from "./shadow-footprint";
import { tip } from "./sword";
import type { explorer } from "./visitorModel";

// A single ground patch avoids re-rendering the whole plaza into a shadow map.
// Project the actual animated joints along the same ray as the afternoon sun.
export function visitorShadow(
  scene: T.Object3D,
  rig: ReturnType<typeof explorer>,
  sun: T.Vector3,
  deck?: T.Texture | null,
) {
  const joints = Array.from({ length: 18 }, () => new T.Vector2());
  const contact = new T.Vector2();
  const footprint = new ShadowFootprint(-sun.x, -sun.z);
  // Largest radius + blur touching each joint, in the order used below.
  const side = [0.172, 0.172, 0.14, 0.185, 0.32, 0.32];
  const radii = [0.368, 0.368, 0.335, ...side, ...side, 0.35, 0.081, 0.081];
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      paving: { value: deck },
      joints: { value: joints },
      contact: { value: contact },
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
      uniform vec2 joints[18];
      uniform vec2 contact;
      float capsule(vec2 a,vec2 b,float r,float blur) {
        vec2 d=b-a, q=deck-a;
        float k=clamp(dot(q,d)/max(0.00001,dot(d,d)),0.0,1.0);
        return 1.0-smoothstep(r-blur,r+blur,length(q-d*k));
      }
      void main(){
        float body=capsule(joints[0],joints[1],0.25,0.118);
        body=max(body,capsule(joints[1],joints[2],0.195,0.14));
        float feet=0.0, ambient=0.0;
        for(int i=3;i<=9;i+=6){
          body=max(body,capsule(joints[i],joints[i+1],0.104,0.068));
          body=max(body,capsule(joints[i+1],joints[i+2],0.082,0.058));
          body=max(body,capsule(joints[0],joints[i+3],0.116,0.069));
          body=max(body,capsule(joints[i+3],joints[i+4],0.092,0.046));
          feet=max(feet,capsule(joints[i+4],joints[i+5],0.097,0.04));
          float grounded=i==3?contact.x:contact.y;
          ambient=max(ambient,grounded*capsule(joints[i+4],joints[i+5],.14,.18));
        }
        body=max(body,capsule(joints[16],joints[17],0.034,0.047));
        float drone=1.0-smoothstep(0.05,0.35,length(deck-joints[15]));
        float alpha=max(.42*body,max(.47*feet,.22*drone));
        alpha+=.52*ambient*(1.-alpha);
        gl_FragColor=vec4(0.016,0.035,0.085,alpha*onDeck());
        #include <colorspace_fragment>
      }`,
  });
  const geometry = new T.PlaneGeometry(1, 1, 4, 4).rotateX(-Math.PI / 2);
  const heights = geometry.attributes.position;
  const deckOffset = 0.063;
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
      const h = Math.fround(
        terrainHeight(x, z) - patch.position.y - deckOffset,
      );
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
  const { body, torso, head, limbs, bot } = rig;
  // Parents precede their children, so each joint needs one matrix update.
  const nodes = [
    body,
    torso,
    head,
    bot,
    rig.blade,
    ...limbs.flatMap((l) => [l.arm, l.forearm, l.thigh, l.calf, l.boot]),
  ];
  return () => {
    patch.position.set(
      body.position.x + 0.52,
      terrainHeight(body.position.x, body.position.z) - deckOffset,
      body.position.z + 0.32,
    );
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
      const heel = sample.y;
      joint(k + 5, boot, -0.075, 0.16);
      // A boot lifted during a stride loses its contact shadow independently.
      contact.setComponent(
        i,
        1 -
          T.MathUtils.smoothstep(
            Math.min(heel, sample.y) - patch.position.y,
            0.035,
            0.235,
          ),
      );
    }
    joint(15, bot);
    // The hilt is attached to the pack while resting, not the wrist.
    joint(16, rig.blade, 0, -0.16);
    joint(17, rig.blade, 0, tip);
    footprint.sphere(sphere);
    conform();
  };
}
