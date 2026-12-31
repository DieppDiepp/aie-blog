import { journalCover as cover } from "./pocket-journal";
import { heelDepth, heelRim } from "./gait";
import { bankAt } from "./reed-beds";
import { deckY } from "./deck-bounds";
import { mayTouchHills, terrainHeight, terrainProbe } from "./terrain";
import * as T from "three";
import { ShadowFootprint, shadowVertex, receiver } from "./shadow-footprint";
import type { explorer } from "./visitorModel";
import type { Position } from "./movement";

export type CapturePose = (at: Position) => Float32Array | undefined;

// A single ground patch avoids re-rendering the whole plaza into a shadow map.
// Project the actual animated joints along the same ray as the afternoon sun.
export function visitorShadow(
  scene: T.Object3D,
  rig: ReturnType<typeof explorer>,
  sun: T.Vector3,
  deck?: T.Texture | null,
  sunStrength?: T.Uniform<number>,
  capture?: CapturePose,
) {
  const joints = Array.from({ length: 16 }, () => new T.Vector2());
  const contact = new T.Vector4();
  const pads = [new T.Vector4(), new T.Vector4()];
  const padRadius = 0.16;
  const deckOffset = 0.063;
  const footprint = new ShadowFootprint(-sun.x, -sun.z);
  // A round shell with a 19 cm radius projects an ellipse along the
  // sunlight. Only penumbra and density change with altitude, not the shell itself.
  const shell = 0.19;
  const stretch = sun.length() / sun.y;
  const guide = new T.Vector4();
  const bodyBounds = new T.Vector4();
  // Largest radius + blur touching each joint, in the order used below.
  const side = [0.162, 0.162, 0.136, 0.173, 0.121, 0.12];
  const radii = [0.278, 0.289, 0.289, ...side, ...side, 0.35];
  // Two mass centres per side, in the same local frames as hairstyle
  // and eveningSkirt. Sample the outer lock at 81% and the long pleat at
  // 86%, before the tips narrow. The rest of the cloth still runs on GPU.
  const { pony, skirt, bend, flow, stride } = rig;
  const trails = Array.from({ length: 4 }, () => new T.Vector2());
  const points = [...joints, ...trails];
  // Only near a pool, retain the same twenty world points before the
  // sun projection. The viewing lens can change after the pose is set.
  let reflected: Float32Array | undefined;
  function project(
    i: number,
    node: T.Group,
    reach: number,
    floor = patch.position.y,
  ) {
    sample.applyMatrix4(node.matrixWorld);
    if (reflected) sample.toArray(reflected, 3 * i);
    const h = (sample.y - scene.matrixWorld.elements[13] - floor) / sun.y;
    const p = points[i].set(
      sample.x - patch.position.x - sun.x * h,
      sample.z - patch.position.z - sun.z * h,
    );
    footprint.include(p.x, p.y, reach);
  }
  function drape() {
    const tuck = T.MathUtils.smoothstep(
      rig.fabric.uniforms.gather.value,
      0,
      0.85,
    );
    const drive = stride.z,
      gust = Math.abs(flow.y);
    // Sample the squared weights from coat.ts. Average fine ripples
    // over each bundle rather than projecting individual flyaways.
    const lock = 0.81 ** 2,
      panel = 0.86 ** 2;
    const pitch = lock * bend.x,
      roll = lock * bend.y;
    const cx = 1 - 0.5 * pitch * pitch,
      cy = 1 - 0.5 * roll * roll;
    const drift = lock * (0.046 * flow.x + 0.075 * flow.y);
    const z = -0.177 - lock * 0.043 * gust,
      y = -0.739 * cx - pitch * z;
    const sail = panel * (0.125 * flow.x + 0.14 * flow.y),
      flare = panel * gust;
    const dy =
      panel * (0.126 * drive + 0.055 * Math.abs(bend.w)) +
      0.117 * flare +
      0.14 * Math.abs(sail);
    const dz =
      -(0.085 * panel + 0.86 * (0.19 + 0.125 * 0.86)) * drive - 0.073 * flare;
    for (let i = 0; i < 2; i++) {
      const s = i * 2 - 1;
      const x = 0.344 * s + drift;
      sample.set(x * cy - roll * y, y * cy + roll * x, z * cx - 0.739 * pitch);
      project(16 + i, pony, 0.196);

      // Lower side pleats take the same rearward pull as the slit and
      // ease back against the knees while crouching or sitting.
      const dx =
        panel * (0.077 * drive * s + 0.135 * bend.w) +
        s * (Math.max(s * sail, -0.103) + 0.136 * flare + 0.08 * 0.86 * drive);
      sample.set(
        0.35035 * s + T.MathUtils.lerp(dx, 0.08 * s, tuck),
        -0.63984 + T.MathUtils.lerp(dy, 0.0572, tuck),
        -0.09738 + T.MathUtils.lerp(dz, 0.004, tuck),
      );
      project(18 + i, skirt, 0.166);
    }
  }
  // The journal loads on demand and rests in one palm during the yawn.
  // Project its local axes only while it is open. Each fore-edge shares
  // the same spine, including the crease when a cover turns edge-on.
  const bookSpine = new T.Vector4(0, 0, 0, 0),
    boards = new T.Vector4(0, 0, 0, 0);
  function read(book?: T.Mesh) {
    if (!book?.visible) {
      bookSpine.set(0, 0, 0, 0);
      return;
    }
    book.updateWorldMatrix(false, false);
    const m = book.matrixWorld.elements,
      u = sun.x / sun.y,
      v = sun.z / sun.y;
    const h = m[13] - scene.matrixWorld.elements[13] - patch.position.y;
    const x = m[12] - patch.position.x - u * h,
      z = m[14] - patch.position.z - v * h;
    const dx = (m[8] - u * m[9]) * cover.halfHeight,
      dz = (m[10] - v * m[9]) * cover.halfHeight;
    bookSpine.set(x, z, dx, dz);
    for (let i = 0; i < 2; i++) {
      const s = i * 2 - 1;
      const a =
        cover.width * ((m[0] - u * m[1]) * s + (m[4] - u * m[5]) * cover.slope);
      const b =
        cover.width * ((m[2] - v * m[1]) * s + (m[6] - v * m[5]) * cover.slope);
      boards.setComponent(2 * i, a);
      boards.setComponent(2 * i + 1, b);
      // Support of the softened rectangle below, in page coordinates.
      for (let j = -1; j <= 1; j += 2) {
        footprint.include(
          x - 0.24 * a + j * 1.48 * dx,
          z - 0.24 * b + j * 1.48 * dz,
          0,
        );
        footprint.include(
          x + 1.24 * a + j * 1.48 * dx,
          z + 1.24 * b + j * 1.48 * dz,
          0,
        );
      }
    }
  }
  // Skip groups of capsule tests outside their penumbra. The guide
  // can stretch the patch well beyond the visitor's arms and feet.
  const regions = Array.from({ length: 4 }, () => new T.Vector4());
  // Bounds are in the fragment's deck coordinates, independent of
  // the light-aligned patch. Include the blur at each endpoint.
  function fit(box: T.Vector4, ids: number[], reaches: number[]) {
    let left = Infinity,
      right = -Infinity,
      near = Infinity,
      far = -Infinity;
    for (let i = 0; i < ids.length; i++) {
      const q = points[ids[i]],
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
    legReach = [0.173, 0.173, 0.121, 0.173, 0.121],
    soleReach = soles.map((i) => radii[i]);
  const cloth = [0, 2, 16, 17, 18, 19],
    clothReach = [0.166, 0.196, 0.196, 0.196, 0.166, 0.166];
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      paving: { value: deck },
      joints: { value: joints },
      trails: { value: trails },
      bookSpine: { value: bookSpine },
      boards: { value: boards },
      sunStrength: sunStrength ?? new T.Uniform(1),
      regions: { value: regions },
      contact: { value: contact },
      pads: { value: pads },
      shadowAxis: { value: footprint.axis },
      shadowBounds: { value: footprint.bounds },
      bodyBounds: { value: bodyBounds },
      guide: { value: guide },
    },
    vertexShader: `
      ${shadowVertex}
      uniform vec4 shadowBounds,bodyBounds,guide;
      varying vec2 hull;
      uniform vec2 joints[16], trails[4];
      varying vec4 trunk, sleeves, legs, trains;
      varying vec3 pleat;
      varying vec2 tread;
      uniform vec4 bookSpine,boards,pads[2];
      varying vec3 leftPage,rightPage;
      float cross2(vec2 a,vec2 b){ return a.x*b.y-a.y*b.x; }
      vec3 page(vec2 side){
        vec2 q=ground-bookSpine.xy;
        float area=cross2(side,bookSpine.zw);
        float inv=sign(area)/max(.00001,abs(area));
        return vec3(2.*cross2(q,bookSpine.zw)*inv-1.,cross2(side,q)*inv,
                    smoothstep(.001,.016,abs(area)));
      }
      float facingEdge(vec2 a,vec2 b){
        vec2 d=b-a;
        return cross2(d,ground-a)*inversesqrt(max(.00001,dot(d,d)));
      }
      void main(){
        vec4 box=shadowBounds;
        if(guide.w>0.){
          box=bodyBounds;
          // The second quad uses the four inner corners at +/- 1/4.
          if(max(abs(position.x),abs(position.z))<.5){
            vec2 centre=vec2(dot(shadowAxis,joints[15]),cross2(shadowAxis,joints[15]));
            vec2 span=2.*guide.w*vec2(guide.x,1.);
            box=vec4(centre-span,centre+span);
          }
        }
        ground=fitShadow(box,modelMatrix[3].xz);
        vec2 d=ground-joints[15];
        hull=vec2(dot(shadowAxis,d)/guide.x,cross2(shadowAxis,d));
        if(dot(bookSpine.zw,bookSpine.zw)>0.){
          leftPage=page(boards.xy);
          rightPage=page(boards.zw);
        }else leftPage=rightPage=vec3(0.);
        trunk=vec4(projectLine(joints[0],joints[1]),projectLine(joints[1],joints[2]),
                   projectLine(joints[7],joints[8]),projectLine(joints[13],joints[14]));
        sleeves=vec4(projectLine(joints[3],joints[4]),projectLine(joints[4],joints[5]),
                     projectLine(joints[9],joints[10]),projectLine(joints[10],joints[11]));
        legs=vec4(projectLine(joints[0],joints[6]),projectLine(joints[6],joints[7]),
                  projectLine(joints[0],joints[12]),projectLine(joints[12],joints[13]));
        trains=vec4(projectLine(joints[2],trails[0]),projectLine(joints[2],trails[1]),
                    projectLine(joints[0],trails[2]),projectLine(joints[0],trails[3]));
        // Fill the fabric between the two outer pleats. Either panel can
        // face the light after a turn. A grazing triangle fades out.
        vec2 a=joints[0], b=trails[2], c=trails[3];
        pleat=sign(cross2(b-a,c-a))*vec3(facingEdge(a,b),facingEdge(b,c),facingEdge(c,a));
        tread=vec2(projectLine(pads[0].xy,pads[0].zw),projectLine(pads[1].xy,pads[1].zw));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(ground.x,position.y,ground.y,1.);
      }`,
    fragmentShader: `
      ${receiver(deck)}
      uniform vec2 joints[16], trails[4];
      varying vec4 trunk, sleeves, legs, trains;
      varying vec3 pleat;
      varying vec2 tread;
      uniform vec4 bookSpine;
      varying vec3 leftPage,rightPage;
      uniform vec4 contact, pads[2];
      uniform vec4 regions[4],guide;
      varying vec2 hull;
      float sheet(vec3 uv){
        vec2 corner=max(abs(uv.xy)-.50,vec2(0.));
        return uv.z*(1.-smoothstep(.02,.98,length(corner)));
      }
      bool insideRegion(vec4 box){
        return all(lessThanEqual(abs(ground-box.xy),box.zw));
      }
      void main(){
        float body=0., feet=0., ambient=0.;
        if(insideRegion(regions[0])){
          body=edge(line2(joints[0],joints[1],trunk.x),.178,.10);
          body=max(body,edge(line2(joints[1],joints[2],trunk.y),.169,.12));
          float upper=min(line2(joints[3],joints[4],sleeves.x),line2(joints[9],joints[10],sleeves.z));
          float lower=min(line2(joints[4],joints[5],sleeves.y),line2(joints[10],joints[11],sleeves.w));
          body=max(body,max(edge(upper,.089,.073),edge(lower,.074,.062)));
        }
        if(insideRegion(regions[1])){
          float thigh=min(line2(joints[0],joints[6],legs.x),line2(joints[0],joints[12],legs.z));
          float shin=min(line2(joints[6],joints[7],legs.y),line2(joints[12],joints[13],legs.w));
          body=max(body,max(edge(thigh,.104,.069),edge(shin,.075,.046)));
        }
        if(insideRegion(regions[3])){
          float hair=min(line2(joints[2],trails[0],trains.x),line2(joints[2],trails[1],trains.y));
          float hem=min(line2(joints[0],trails[2],trains.z),line2(joints[0],trails[3],trains.w));
          // Stay strictly inside the triangle at acute corners. The
          // two capsule edges already supply their own penumbra.
          float inner=smoothstep(.0,.049,min(pleat.x,min(pleat.y,pleat.z)));
          body=max(body,max(.81*edge(hair,.091,.105),max(inner,edge(hem,.106,.06))));
        }
        if(insideRegion(regions[2])){
          feet=edge(min(line2(joints[7],joints[8],trunk.z),line2(joints[13],joints[14],trunk.w)),.08,.04);
          for(int i=0;i<2;i++){
            vec2 pressure=i==0?contact.xz:contact.yw;
            vec4 delta=ground.xyxy-pads[i];
            vec2 d2=vec2(dot(delta.xy,delta.xy),dot(delta.zw,delta.zw));
            // Fall away from the contact centre, without a flat dark disc.
            vec2 rim=max(vec2(0.),1.-d2/${(padRadius * padRadius).toFixed(6)});
            vec2 shade=pressure*rim*rim;
            // Retain the separate heel and ball when rolling off or
            // pedalling. Only a planted sole darkens under the arch.
            float arch=line2(pads[i].xy,pads[i].zw,tread[i]);
            float falloff=max(0.,1.-arch/.015);
            float sole=.78*min(pressure.x,pressure.y)*falloff*falloff;
            ambient=max(ambient,max(sole,max(shade.x,shade.y)));
          }
        }
        if(dot(bookSpine.zw,bookSpine.zw)>0.){
          float paper=1.-(1.-sheet(leftPage))*(1.-sheet(rightPage));
          body=max(body,paper);
        }
        float drone=guide.z*edge(dot(hull,hull),${shell.toFixed(3)},guide.y);
        float alpha=castOpacity(max(.42*body,max(.47*feet,drone)),.62*ambient);
        gl_FragColor=vec4(0.016,0.035,0.085,alpha*onDeck(alpha));
        #include <colorspace_fragment>
      }`,
  });
  const geometry = new T.PlaneGeometry(1, 1, 4, 4).rotateX(-Math.PI / 2);
  // Keep one static index buffer. On flat decks all projected varyings
  // are affine, so the four outer corners suffice. A distant companion
  // gets its own quad in the same draw, skipping the empty floor between.
  const grid = geometry.index!.array;
  const gridSize = grid.length;
  geometry.setIndex([
    ...grid,
    0, 20, 4, 20, 24, 4,
    6, 16, 8, 16, 18, 8,
  ]);
  const heights = geometry.attributes.position;
  const relief = Array.from({ length: heights.count }, () => terrainProbe());
  const solesAt = Array.from({ length: 4 }, () => terrainProbe());
  let bank: ReturnType<typeof bankAt>;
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
      // Only the tread probes follow small stones. The broad receiver
      // stays on the ground, with contact on the crown shaded in place.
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
  function drawReceiver() {
    guide.w = 0;
    if (raised) {
      geometry.setDrawRange(0, gridSize);
      return;
    }
    // Never blend two overlapping shadows. Keep the combined rectangle
    // for intersections and for the culling sphere in all three modes.
    const u = footprint.axis.dot(joints[15]);
    const v = footprint.axis.cross(joints[15]);
    const r = shell + guide.y + 0.002;
    if (
      u + stretch * r < bodyBounds.x ||
      u - stretch * r > bodyBounds.z ||
      v + r < bodyBounds.y ||
      v - r > bodyBounds.w
    )
      guide.w = r;
    geometry.setDrawRange(gridSize, guide.w ? 12 : 6);
  }
  const sphere = (geometry.boundingSphere = new T.Sphere());
  const patch = new T.Mesh(geometry, material);
  scene.add(patch);
  const sample = new T.Vector3();
  function joint(index: number, node: T.Group, y = 0, z = 0, floor?: number) {
    sample.set(0, y, z);
    project(index, node, radii[index], floor);
  }
  // Direct light projects along the sun. Contact darkening stays directly
  // below the tread, including when the heel rolls onto the toe or the
  // pianist raises the forefoot over the damper. XY are the two heels,
  // ZW the two forefeet. The pads share a 160 mm soft outer radius.
  const ballZ = 0.17, toeTravel = 0.039;
  function pad(boot: T.Group, i: number, toe: boolean) {
    const at = toe ? 2 : 0;
    // Keep the pedal pivot fixed. On release move the forefoot contact
    // from the ball to the two long toes, mirrored across the stride.
    if (toe) {
      const { s, toeRoll } = limbs[i];
      sample.set(
        -s * 0.06 * toeRoll,
        -0.112 + 0.005 * toeRoll,
        ballZ + toeTravel * toeRoll,
      );
    } else sample.set(0, -heelDepth, heelRim);
    sample.applyMatrix4(boot.matrixWorld);
    // A heel can be several decimetres above or below the root on a
    // hillside. Measure pressure at the tread, not the standing point.
    const floor = onHills
      ? solesAt[i + at](sample.x, sample.z) + (bank?.(sample.x, sample.z) ?? 0)
      : patch.position.y + deckOffset;
    const height = sample.y - scene.matrixWorld.elements[13] - floor - deckY;
    const pressure = 1 - T.MathUtils.smoothstep(height, 0.019, 0.133);
    contact.setComponent(i + at, pressure);
    const x = sample.x - patch.position.x,
      z = sample.z - patch.position.z;
    pads[i].setComponent(at, x);
    pads[i].setComponent(at + 1, z);
    if (pressure) footprint.include(x, z, padRadius);
    return floor - deckOffset;
  }
  const { body, torso, head, limbs, bot } = rig;
  // Parents precede their children, so each joint needs one matrix update.
  const nodes = [
    body,
    torso,
    head,
    pony,
    skirt,
    bot,
    ...limbs.flatMap((l) => [l.arm, l.forearm, l.thigh, l.calf, l.boot]),
  ];
  return (book?: T.Mesh) => {
    patch.position.set(
      body.position.x + 0.52,
      terrainHeight(body.position.x, body.position.z) - deckOffset,
      body.position.z + 0.32,
    );
    onHills = mayTouchHills(body.position.x, body.position.z, 1.12);
    bank = onHills ? bankAt(body.position.x, body.position.z) : undefined;
    for (const node of nodes) node.updateWorldMatrix(false, false);
    reflected = capture?.(body.position);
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
      const heel = pad(boot, i, false);
      const toe = pad(boot, i, true);
      // The root can be on the far side of a ridge. Interpolate the
      // receiver at each end of the cast from the two existing probes.
      const grade = onHills
        ? (toe - heel) / (ballZ + toeTravel * limbs[i].toeRoll - heelRim)
        : 0;
      const rear = -0.046, front = 0.16;
      joint(k + 4, boot, -0.064, rear, heel + (rear - heelRim) * grade);
      joint(k + 5, boot, -0.075, front, heel + (front - heelRim) * grade);
    }
    drape();
    read(book);
    bodyBounds.copy(footprint.bounds);
    const altitude = bot.position.y - patch.position.y - deckOffset;
    const flight = T.MathUtils.smoothstep(altitude, 1.2, 2.78);
    const blur = 0.074 + 0.113 * flight;
    guide.set(stretch, blur, 0.24 - 0.088 * flight, 0);
    radii[15] = Math.max(0.35, (shell + blur + 0.002) * stretch);
    joint(15, bot);
    fit(regions[3], cloth, clothReach);
    fit(regions[0], upper, upperReach);
    fit(regions[1], legs, legReach);
    fit(regions[2], soles, soleReach);
    footprint.sphere(sphere);
    conform();
    drawReceiver();
  };
}
