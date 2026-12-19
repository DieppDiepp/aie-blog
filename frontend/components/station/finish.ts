import * as T from "three";
import { bake } from "./parts";

// A tile of worn ivory enamel shared by the carriage and arm.
// Bake grain and edge dirt into the paint once. The light probe still
// supplies the moving highlights, including on the milled bevels.
export function enamelMap() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const c = canvas.getContext("2d", { alpha: false })!;
  let seed = 915;
  function rnd() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  c.fillStyle = "#fffdfa";
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4; i++) {
    const shade = c.createLinearGradient(0, 0, 0, 44);
    shade.addColorStop(0, "#49362aa8");
    shade.addColorStop(0.06, "#6a543944");
    shade.addColorStop(0.4, "#9472501e");
    shade.addColorStop(1, "#7d644300");
    c.fillStyle = shade;
    c.fillRect(0, 0, 256, 44);
    c.fillStyle = "#514130a6";
    for (let j = 0; j < 62; j++) {
      const y = rnd() ** 4 * 9;
      c.fillRect(rnd() * 256, y, rnd() * 5 + 0.2, 0.3 + rnd() * 0.9);
    }
    c.translate(256, 0);
    c.rotate(Math.PI / 2);
  }
  c.fillStyle = "#32231723";
  for (let i = 0; i < 3600; i++)
    c.fillRect(256 * rnd(), 256 * rnd(), rnd() + 0.3, rnd() + 0.2);
  for (let i = 0; i < 450; i++) {
    c.fillStyle = i % 3 ? "#8b6b4d0e" : "#fff8d555";
    c.fillRect(rnd() * 256, 256 * rnd(), 2 + 50 * rnd(), 0.35);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

// Cut both corners at the free edge of the latch. Keep the hinge edge
// square so the two leaves still meet flush over the glass.
export function doorPlate(
  side: number,
  width: number,
  height: number,
  depth: number,
) {
  const profile = new T.Shape();
  const w = width / 2,
    h = height / 2;
  profile.moveTo(side * w, h);
  profile.lineTo(-side * (w - 0.128), h);
  profile.lineTo(-side * w, h - 0.158);
  profile.lineTo(-side * w, -h + 0.095);
  profile.lineTo(-side * (w - 0.096), -h);
  profile.lineTo(side * w, -h);
  profile.closePath();
  const shape = new T.ExtrudeGeometry(profile, {
    depth: depth - 0.016,
    bevelThickness: 0.008,
    bevelSize: 0.009,
    bevelSegments: 1,
  });
  shape.translate(0, 0, -(depth - 0.016) / 2);
  const { position, uv } = shape.attributes;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(
      i,
      position.getX(i) / (width + 0.018) + 0.5,
      position.getY(i) / (height + 0.018) + 0.5,
    );
  }
  return shape;
}

// The same six metals recur across both links and all three hubs. Keep
// textured porcelain on its own pass. One byte per vertex selects the
// remaining finishes, without flattening their colour or specular response.
export function armFinish(palette: T.MeshStandardMaterial[]) {
  const stock = new T.MeshStandardMaterial();
  carriageFinish([stock]);
  const shade = stock.onBeforeCompile;
  stock.customProgramCacheKey = () => `archive-arm-${palette.length}`;
  stock.onBeforeCompile = (shader, renderer) => {
    shade.call(stock, shader, renderer);
    shader.uniforms.armColour = { value: palette.map((m) => m.color) };
    shader.uniforms.armSurface = {
      value: palette.map((m) => new T.Vector2(m.roughness, m.metalness)),
    };
    shader.vertexShader =
      `
     attribute float alloyIndex;
     uniform vec3 armColour[${palette.length}];
     uniform vec2 armSurface[${palette.length}];
     varying vec3 tint;
     varying vec2 polish;
   ` +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
    #include <begin_vertex>
    tint=armColour[int(alloyIndex)];
    polish=armSurface[int(alloyIndex)];
   `,
      );
    shader.fragmentShader =
      "varying vec3 tint; varying vec2 polish;\n" +
      shader.fragmentShader
        .replace(
          "#include <roughnessmap_fragment>",
          "diffuseColor.rgb=tint; float roughnessFactor=polish.x;",
        )
        .replace(
          "#include <metalnessmap_fragment>",
          "float metalnessFactor=polish.y;",
        );
  };
  return (root: T.Group) => {
    // Tool geometry can be shared across several different paints. Write
    // indices after the rigid merge, in the same traversal order as bake.
    const indices: number[] = [];
    root.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      const index = palette.indexOf(o.material);
      if (index < 0) return;
      indices.push(index);
      o.material = stock;
    });
    bake(root, "compact", (geo, sources, material) => {
      if (material !== stock) return;
      const ids = new Uint8Array(geo.attributes.position.count);
      let start = 0;
      sources.forEach((source, i) => {
        const end = start + source.attributes.position.count;
        ids.fill(indices[i], start, end);
        start = end;
      });
      geo.setAttribute("alloyIndex", new T.BufferAttribute(ids, 1));
    });
  };
}

// The same local coordinates survive both instancing and rigid baking.
// Evaluate short-range occlusion at the shoe, the two clamps and the
// bearing seats without rendering a shadow map for each light.
export function carriageFinish(materials: T.MeshStandardMaterial[]) {
  const footprint = new T.Vector3();
  for (const material of materials)
    material.onBeforeCompile = (shader) => {
      shader.uniforms.footprint = { value: footprint };
      shader.vertexShader =
        "varying vec3 stockPoint;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nstockPoint=position;",
        );
      shader.fragmentShader =
        `
    varying vec3 stockPoint;
    uniform vec3 footprint;
    float scuff(vec3 p) {
      vec3 a=fract(floor(p)*.1031);
      a+=dot(a,a.yxz+33.33);
      return fract((a.x+a.y)*a.z)-.5;
    }
    ` +
        shader.fragmentShader
          .replace(
            "#include <roughnessmap_fragment>",
            `
    #include <roughnessmap_fragment>
    vec3 joint=abs(stockPoint);
    float wear=scuff(stockPoint*vec3(72.,263.,26.)) / (1.+95.*length(fwidth(stockPoint)));
    roughnessFactor=clamp(roughnessFactor+.038+.18*wear,.175,.81);
    diffuseColor.rgb*=.88+.13*wear;
    `,
          )
          .replace(
            "#include <opaque_fragment>",
            `
    float ao=1.;
    #ifdef USE_INSTANCING
      // Both ends of an arm run beneath a circular joint. The hub is
      // built around X whereas a link runs along Z.
      float seat=length(vec2(joint.y,joint.z-1.225));
      ao*=mix(.18,1.,smoothstep(.235,.452,seat));
      float hub=length(joint.yz);
      if(joint.x>.255)ao*=mix(.46,1.,smoothstep(.128,.21,hub));
      if(joint.x<.15)ao*=mix(.48,1.,smoothstep(.165,.36,stockPoint.y));
    #else
      if(stockPoint.y < -.617) {
        vec2 deck=stockPoint.xz-vec2(0.,footprint.z);
        vec2 local=vec2(dot(deck,footprint.xy),dot(deck,vec2(-footprint.y,footprint.x)));
        vec2 gap=max(abs(local)-vec2(.532,.106),vec2(0.));
        float shoe=mix(.24,1.,smoothstep(.0,.23,length(gap)));
        ao*=mix(1.,shoe,smoothstep(-.79,-.67,stockPoint.y));
        float end=abs(joint.x-.576);
        ao*=.42+.58*smoothstep(.002,.098,end);
        ao*=.64+.36*smoothstep(-1.,-.72,stockPoint.y);
      }
    #endif
    outgoingLight*=ao;
    #include <opaque_fragment>
    `,
          );
    };
  return (yaw: number, z: number) =>
    footprint.set(Math.cos(yaw), -Math.sin(yaw), z);
}
