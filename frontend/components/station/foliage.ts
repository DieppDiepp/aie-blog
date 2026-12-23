import * as T from "three";
import { Crosswind } from "./crosswind";
import { scatter } from "./scatter";
import { localSheet, type LoadSheet } from "./scenery";
import { part } from "./parts";

// Two folded sprays and one inclined layer on a branch. The packed UVs
// and the daylight multiplier survive merging with the rest of the grove.
export function foliageCanopy(
  load: LoadSheet = localSheet,
  air = new Crosswind(),
) {
  const rand = scatter(81234);
  const foliage = (["fern", "flame", "olive"] as const).map((id) => {
    const mat = new T.MeshBasicMaterial({
      map: load(id),
      alphaTest: 0.39,
      side: T.DoubleSide,
      vertexColors: true,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.breeze = air.clock;
      shader.uniforms.crosswind = air.force;
      shader.vertexShader =
        "uniform float breeze;\nuniform vec2 crosswind;\nuniform vec3 diffuse;\n" +
        shader.vertexShader.replace(
          "#include <project_vertex>",
          `
      vec4 canopyWorld=modelMatrix*vec4(transformed,1.);
      vec3 w=canopyWorld.xyz;
      // Thin, backlit leaves transmit amber at the tips. The shared
      // daylight tint cools the undersides and suppresses the glow at night.
      vec3 ray=w-cameraPosition;
      float facingSun=max(0.,dot(ray,normalize(vec3(-16.,24.,-9.))));
      float through=facingSun*facingSun/max(.001,dot(ray,ray));
      vColor.rgb*=mix(vec3(.74,.85,1.06),vec3(1.18,1.1,.94),uv.y);
      vColor.rgb+=vec3(.85,.57,.16)*through*through*diffuse.r*(.21+.79*uv.y);
      float wave=sin(w.x*.87+w.z*.54+.87*breeze);
      float flutter=sin(breeze*2.3-.91*w.z+.94*w.y+2.7*uv.x);
      float lift=smoothstep(.2,3.7,w.y);
      float sway=.78*uv.y+.44*abs(uv.x-.5);
      float flex=(.012+.045*lift)*sway;
      canopyWorld.xz+=flex*(.59*crosswind+.36*vec2(.86,.48)*wave);
      canopyWorld.y+=.31*flex*flutter;
      vColor.rgb*=1.+.12*flutter*sway;
      vec4 mvPosition=viewMatrix*canopyWorld;
      gl_Position=projectionMatrix*mvPosition;
    `,
        );
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
      // Both UV derivatives are already needed to fade edge-on sprays.
      // Choose one slightly sharper mip of the 512px sheet. Thin orange
      // petals should disappear before the darker leaves beneath them.
      vec2 dx=dFdx(vMapUv),dy=dFdy(vMapUv);
      float footprint=max(1.e-12,dot(dx,dx)+dot(dy,dy));
      float leafArea=abs(dx.x*dy.y-dx.y*dy.x);
      float level=.5*log2(max(1.,footprint*(512.*512.*.275)));
      vec4 leaf=textureLod(map,vMapUv,level);
      float cover=smoothstep(.209*footprint,.462*footprint,leafArea);
      diffuseColor.rgb*=leaf.rgb*(.56+.44*cover);
      diffuseColor.a*=min(1.,leaf.a*mix(.13+.22*leaf.g-.12*leaf.r,1.08,cover));
      `,
      );
    };
    return mat;
  });
  // Each crown has the same two folded sprays and one plane on top. Use
  // the three tiny templates only to define vertex order and texture UVs.
  // The temporary crowns share one immutable UV and triangle stream.
  const templates = [2, 2, 1].map((n) => new T.PlaneGeometry(1, 1, n));
  const coords = new T.Uint8BufferAttribute(new Uint8Array(16 * 2), 2, true);
  const faces: number[] = [];
  const profile: T.Vector3[] = [];
  // The outer columns of the two folded sprays have empty corners.
  // Follow the painted hull in UV and world space with the six existing
  // vertices. The four-vertex cap needs the whole rectangular crop.
  const side = 10 / 255;
  let first = 0;
  for (const g of templates) {
    const uv = g.attributes.uv;
    const top = uv.count === 4;
    for (let j = 0; j < uv.count; j++) {
      const u = uv.getX(j);
      const trim = (top ? 11 : u === 0.5 ? 7 : 49) / 255;
      coords.setXY(
        first + j,
        side + (1 - 2 * side) * u,
        trim + (1 - 2 * trim) * uv.getY(j),
      );
      // Precompute the drooping tips and fold weight once for all trees.
      const x = coords.getX(first + j) - 0.5;
      profile.push(
        new T.Vector3(
          x * (top ? 2.18 : 2.28),
          (coords.getY(first + j) - 0.5) * 1.55 - (top ? 0 : 0.45 * Math.abs(x)),
          1 - Math.abs(x) * 2,
        ),
      );
    }
    for (const index of g.index!.array) faces.push(first + index);
    first += uv.count;
  }
  const index = new T.Uint16BufferAttribute(faces, 1);
  const orient = new T.Euler(0, 0, 0, "YXZ"),
    turn = new T.Quaternion(),
    point = new T.Vector3(),
    sun = new T.Vector3(-16, 24, -9),
    axis = new T.Vector3(),
    basis = new T.Matrix3(),
    up = new T.Vector3(0, 1, 0);
  const variation = new Float32Array(6);
  const depth = new Float32Array(6);
  function crown(
    p: T.Group,
    x: number,
    y: number,
    z: number,
    r: number,
    i: number,
    umbrella = false,
  ) {
    const yaw = rand() * Math.PI;
    const brightness = (umbrella ? 0.94 : 0.7) + 0.3 * rand();
    // Bake the fixed plaza sun into the existing vertex colours. Project
    // onto the parent's axes first so tilted and flattened beds agree.
    p.updateWorldMatrix(true, false);
    axis
      .copy(sun)
      .applyMatrix3(basis.setFromMatrix4(p.matrixWorld).transpose())
      .normalize()
      .applyAxisAngle(up, -yaw);
    const geo = new T.BufferGeometry();
    const color = new T.BufferAttribute(new Uint8Array(3 * first), 3, true);
    const position = new T.BufferAttribute(new Float32Array(3 * first), 3);
    let offset = 0;
    for (let k = 0; k < templates.length; k++) {
      const top = k === 2;
      const uv = templates[k].attributes.uv;
      const fold = 0.21 + rand() * 0.16;
      for (let j = 0; j < uv.count; j++) {
        variation[j] = rand();
        depth[j] = fold * profile[offset + j].z + (rand() - 0.5) * 0.285;
      }
      orient.set(
        top ? 1.11 + rand() * 0.31 : (rand() - 0.5) * 0.4,
        k * 1.48 + rand() * 0.21,
        rand() * 0.41 - 0.205,
        "YXZ",
      );
      turn.setFromEuler(orient);
      for (let j = 0; j < uv.count; j++) {
        const v = profile[offset + j];
        point.set(v.x, v.y, depth[j]).applyQuaternion(turn);
        if (top) point.y += 0.24;
        const light =
          brightness * (0.71 + 0.69 * point.dot(axis) + 0.22 * variation[j]);
        // Shade before spreading the crown to keep the sunlit face.
        // Bow the outer tips while leaving the central rib upright.
        if (umbrella) {
          point.x *= 1.19;
          point.z *= 1.19;
          point.y = point.y * 0.72 - 0.18 * (1 - v.z);
        }
        position.setXYZ(offset + j, point.x * r, point.y * r, point.z * r);
        color.setXYZ(
          offset + j,
          T.MathUtils.clamp(light, 0.11, 1),
          T.MathUtils.clamp(0.86 * light + 0.06, 0.15, 1),
          T.MathUtils.clamp(0.67 * light + 0.21, 0.26, 1),
        );
      }
      offset += uv.count;
    }
    geo.setAttribute("color", color);
    geo.setAttribute("uv", coords);
    geo.setAttribute("position", position);
    geo.setIndex(index);
    part(p, geo, foliage[i], x, y, z).rotation.y = yaw;
  }
  function breeze(dt: number, reduce: boolean) {
    air.advance(dt, reduce);
  }
  return { crown, foliage, breeze: Object.assign(breeze, { air }) };
}
