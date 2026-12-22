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
      float wave=sin(w.x*.87+w.z*.54+.87*breeze)*sin(breeze*1.45-.91*w.z);
      float lift=smoothstep(.2,3.7,w.y);
      float flex=(.012+.045*lift)*uv.y;
      canopyWorld.xz+=flex*(.56*crosswind+.44*vec2(wave,0.));
      canopyWorld.y+=.44*flex*sin(breeze*2.3+.94*w.y+w.x);
      vec4 mvPosition=viewMatrix*canopyWorld;
      gl_Position=projectionMatrix*mvPosition;
    `,
        );
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
      #include <map_fragment>
      // A spray seen edge-on can collapse to a solid streak in the
      // smallest mip. Fade only that sliver, regardless of zoom.
      vec2 dx=dFdx(vMapUv),dy=dFdy(vMapUv);
      float footprint=max(1.e-12,dot(dx,dx)+dot(dy,dy));
      float leafArea=abs(dx.x*dy.y-dx.y*dy.x);
      diffuseColor.a*=smoothstep(.049*footprint,.146*footprint,leafArea);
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
  // All three 512 px sheets have at least 25 empty pixels left/right
  // and 27 top/bottom. Trim inside that border in both UV and geometry
  // so the silhouette and tile scale stay fixed, including the shadow pass.
  const side = 10 / 255,
    tip = 11 / 255;
  let first = 0;
  for (const g of templates) {
    const uv = g.attributes.uv;
    for (let j = 0; j < uv.count; j++)
      coords.setXY(
        first + j,
        side + (1 - 2 * side) * uv.getX(j),
        tip + (1 - 2 * tip) * uv.getY(j),
      );
    for (const index of g.index!.array) faces.push(first + index);
    first += uv.count;
  }
  const index = new T.Uint16BufferAttribute(faces, 1);
  const orient = new T.Euler(0, 0, 0, "YXZ"),
    turn = new T.Quaternion(),
    point = new T.Vector3();
  function crown(
    p: T.Group,
    x: number,
    y: number,
    z: number,
    r: number,
    i: number,
  ) {
    const yaw = rand() * Math.PI;
    const brightness = 0.64 + 0.36 * rand();
    const geo = new T.BufferGeometry();
    const color = new T.BufferAttribute(new Uint8Array(3 * first), 3, true);
    const position = new T.BufferAttribute(new Float32Array(3 * first), 3);
    let offset = 0;
    for (let k = 0; k < templates.length; k++) {
      const top = k === 2;
      const uv = templates[k].attributes.uv;
      const fold = (0.23 + rand() * 0.21) * r;
      for (let j = 0; j < uv.count; j++) {
        const u = coords.getX(offset + j),
          v = coords.getY(offset + j);
        const light = Math.min(
          1,
          brightness * (0.45 + 0.54 * v + 0.22 * rand() + (top ? 0.1 : 0)),
        );
        color.setXYZ(
          offset + j,
          light,
          light * 0.94 + 0.036,
          0.89 * light + 0.07,
        );
        position.setXYZ(
          offset + j,
          (u - 0.5) * 2.28 * r,
          (v - 0.5) * 1.56 * r,
          fold * (1 - Math.abs(u - 0.5) * 2) + r * (rand() - 0.5) * 0.19,
        );
      }
      orient.set(
        top ? 0.81 + rand() * 0.41 : (rand() - 0.5) * 0.51,
        k * 1.41 + rand() * 0.27,
        rand() * 0.61 - 0.305,
        "YXZ",
      );
      turn.setFromEuler(orient);
      for (let j = offset; j < offset + uv.count; j++) {
        point.fromBufferAttribute(position, j).applyQuaternion(turn);
        position.setXYZ(j, point.x, point.y + (top ? r * 0.18 : 0), point.z);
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
