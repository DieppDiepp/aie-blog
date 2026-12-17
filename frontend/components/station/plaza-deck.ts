import {
  deckRadius,
  gardenRadius,
  elderRadius,
  lampRadius,
} from "./deck-bounds";
import * as T from "three";
import { deckLight } from "./deck-light";
import { part } from "./parts";
import { zones } from "./zones";

// Stable scatter when the user re-enters the scene.
export function scatter(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function surface(
  size: number,
  paint: (c: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  paint(canvas.getContext("2d")!);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// Paint in deck coordinates so every approach and contact shadow lines up
// with the navigation circles. No dynamic shadow-map pass on mobile.
export function deck(parent: T.Group, stone: T.DataTexture) {
  const rand = scatter(11);
  const map = surface(2048, (c) => {
    c.translate(1024, 1024);
    const scale = 1024 / deckRadius;
    c.scale(scale, scale);
    c.fillStyle = "#8a827f";
    c.fillRect(-deckRadius, -deckRadius, 2 * deckRadius, 2 * deckRadius);
    for (let i = -18; i < 18; i++)
      for (let j = -18; j < 18; j++) {
        const x = i * 1.5,
          z = j * 1.5;
        // Warm bevels face the sun on the northwest edges of each tile.
        c.fillStyle = "#fff4d8";
        c.fillRect(x + 0.017, z + 0.017, 1.463, 1.458);
        c.fillStyle = ["#c3b8a8", "#b9b6ae", "#bdc1c2", "#c8c1b7", "#bcb8b4"][
          Math.floor(rand() * 5)
        ];
        c.fillRect(x + 0.04, z + 0.035, 1.445, 1.44);
        if (rand() < 0.28) {
          c.fillStyle = "#847b74";
          for (const a of [0.1, 1.4])
            for (const b of [0.1, 1.4]) c.fillRect(x + a, z + b, 0.03, 0.03);
        }
      }
    const orbit = (r: number, w: number, col: string) => {
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.strokeStyle = col;
      c.lineWidth = w;
      c.stroke();
    };
    const shade = (x: number, z: number, r: number, a: number) => {
      const g = c.createRadialGradient(x, z, 0, x, z, r);
      g.addColorStop(0, `rgba(19,27,49,${a})`);
      g.addColorStop(0.63, `rgba(27,36,64,${a * 0.8})`);
      g.addColorStop(1, "rgba(27,36,64,0)");
      c.fillStyle = g;
      c.fillRect(x - r, z - r, 2 * r, 2 * r);
    };
    for (const r of [9.45, 18.6, 22.1]) {
      orbit(r, 0.32, "#817773");
      orbit(r, 0.24, "#c9aa81");
      orbit(r, 0.12, "#514e50");
      c.setLineDash([0.05, 0.09]);
      orbit(r, 0.12, "#d8d5c5");
      c.setLineDash([]);
    }
    for (const { x, z, radius: r, id } of zones) {
      c.save();
      c.translate(x, z);
      orbit(r, 0.38, "#55525a");
      orbit(r, 0.29, "#bd8e59");
      orbit(r, 0.12, "#ffedb4");
      orbit(r + 0.38, 0.028, "#686472");
      for (let i = 0; i < 48; i++) {
        c.rotate(Math.PI / 24);
        c.fillStyle = i % 6 ? "#82756c" : "#524e4a";
        c.fillRect(-0.025, r + 0.2, 0.05, i % 6 ? 0.16 : 0.34);
        if (i % 6 === 0) {
          c.transform(1, 0, -0.32, 1, 0, 0);
          c.fillStyle = "#b95b29";
          for (let j = 0; j < 3; j++)
            c.fillRect(
              (r + 0.91) * 0.32 + j * 0.21 - 0.27,
              r + 0.78,
              0.145,
              0.65,
            );
          c.transform(1, 0, 0.32, 1, 0, 0);
        }
      }
      // A tight contact gradient grounds each plinth independently of
      // the directional shadows painted over the finished deck.
      const base = id === "core" ? 4.82 : r - 0.22;
      const contact = c.createRadialGradient(0, 0, base, 0, 0, base + 1.14);
      contact.addColorStop(0, "rgba(23,31,48,0.53)");
      contact.addColorStop(0.24, "rgba(23,31,48,0.24)");
      contact.addColorStop(1, "rgba(23,31,48,0)");
      c.fillStyle = contact;
      const extent = base + 1.14;
      c.fillRect(-extent, -extent, 2 * extent, 2 * extent);
      c.restore();
    }
    // Dappled canopy shadows cast inward from the edge of the station.
    for (let i = 0; i < 24; i++) {
      const t = (i * Math.PI) / 12;
      const bed = gardenRadius + (i % 3 ? 0 : 0.39);
      const u = bed * Math.sin(t);
      const v = bed * Math.cos(t);
      const lx = lampRadius * Math.sin(t) + 2.82 * Math.cos(t),
        lz = lampRadius * Math.cos(t) - 2.82 * Math.sin(t);
      shade(lx, lz, 0.29, 0.74);
      if (i !== 12) {
        const r = i % 3 ? 1.71 : 1.46;
        shade(u + 0.32, v + 0.18, r + 0.78, 0.56);
        const foot = c.createRadialGradient(u, v, r - 0.16, u, v, r + 0.36);
        foot.addColorStop(0, "rgba(9,15,26,.85)");
        foot.addColorStop(0.32, "rgba(18,23,37,.42)");
        foot.addColorStop(1, "rgba(23,33,49,0)");
        c.fillStyle = foot;
        c.fillRect(u - r - 0.4, v - r - 0.4, 2 * r + 0.8, 2 * r + 0.8);
      }
      const x = u + 3;
      const z = v + 1.69;
      // The elder has its own canopy. Avoid stacking two dense patches
      // over the same roots, keeping the seed stable for the leaf scatter.
      if (i !== 12) shade(x, z, 3.2, 0.26);
      for (let j = 0; j < 112; j++) {
        const a = rand() * 6.28,
          d = Math.sqrt(rand()) * 2.84,
          r = 0.05 + rand() * 0.49;
        if (i !== 12) shade(x + d * Math.cos(a), z + d * Math.sin(a), r, 0.155);
      }
    }
    for (let j = 0; j < 440; j++) {
      const a = rand() * 6.28,
        d = 14 + rand() * 8;
      c.fillStyle = j % 3 ? "#a2502d" : "#be8039";
      c.beginPath();
      c.ellipse(
        Math.sin(a) * d,
        Math.cos(a) * d,
        0.051,
        0.022,
        a + j,
        0,
        Math.PI * 2,
      );
      c.fill();
    }
    shade(0, -elderRadius, 4.4, 0.6);
    shade(3, -elderRadius + 3.8, 6.8, 0.29);
    for (let j = 0; j < 340; j++) {
      const a = rand() * Math.PI * 2,
        d = Math.sqrt(rand()) * 7;
      shade(
        3 + d * Math.cos(a),
        -elderRadius + 3.8 + d * 0.79 * Math.sin(a),
        0.08 + rand() * 0.61,
        0.19,
      );
    }
    deckLight(c, rand);
  });
  const material = new T.MeshStandardMaterial({
    map,
    metalness: 0.055,
    roughness: 0.422,
  });
  // Broad, view-dependent reflections in the polished ceramic. Derive the
  // contact point in metres from the original UVs even after batch packing.
  // The emissive map already carries the same dusk/night interpolation.
  material.onBeforeCompile = (shader) => {
    shader.uniforms.strata = { value: stone };
    shader.fragmentShader =
      "uniform sampler2D strata;\n" +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `
      #include <color_fragment>
      vec2 slab=(vMapUv-.5)*vec2(${deckRadius * 2},-${deckRadius * 2});
      vec2 uv=slab/1.5;
      vec2 panelId=floor(uv);
      vec2 seam=fract(uv)-.5;
      vec2 edge=abs(seam);
      float joint=max(edge.x,edge.y);
      vec4 sampleStone=texture2D(strata,slab*.47+panelId*.374);
      vec4 sediment=texture2D(strata,mat2(.72,.68,-.68,.72)*slab*vec2(.18,.53)+sampleStone.r*.063);
      float chalk=sampleStone.r-.5;
      float flecks=sampleStone.a-.54;
      float wear=smoothstep(.435,.499,joint);
      float fissure=1.-smoothstep(.0,.04,abs(sediment.r-.394));
      float clarity=1.-smoothstep(.009,.057,max(fwidth(uv.x),fwidth(uv.y)));
      diffuseColor.rgb*=.98+.29*chalk+.28*flecks+.29*(sediment.r-.5);
      diffuseColor.rgb*=1.-.088*fissure-.23*wear*clarity;
      diffuseColor.rgb+=vec3(.025,.014,.002)*max(0.,chalk);
    `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `
     #include <roughnessmap_fragment>
     roughnessFactor=clamp(.43+.13*chalk+.19*flecks+.19*wear,.31,.74);
    `,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `
     #include <normal_fragment_maps>
     vec2 bevel=sign(seam)*smoothstep(vec2(.467),vec2(.494),edge);
     vec2 ripple=(sampleStone.gb-.5)*.18+(sediment.gb-.5)*.083;
     normal=normalize(normal+mat3(viewMatrix)*vec3(bevel.x*.27+ripple.x,0.,bevel.y*.27+ripple.y)*clarity);
    `,
        )
        .replace(
          "#include <opaque_fragment>",
          /* glsl */ `
      vec2 deckPoint=(vMapUv-.5)*vec2(${(deckRadius * 2).toFixed(3)},-${(deckRadius * 2).toFixed(3)});
      vec2 panel=deckPoint/1.5;
      vec2 border=abs(fract(panel)-.5);
      float gloss=1.-smoothstep(.455,.492,max(border.x,border.y));
      float grain=fract(dot(floor(panel),vec2(.314,.711)));
      vec3 eye=cameraPosition-vec3(deckPoint.x,-.078,deckPoint.y);
      vec3 ray=normalize(vec3(-eye.x,eye.y,-eye.z));
      float spread=max(length(dFdx(deckPoint)),length(dFdy(deckPoint)));
      float detail=1.-smoothstep(.025,.11,spread);
      float pore=chalk+flecks;
      float slope=(grain-.5)*.063+detail*pore*.023;
      float streak=abs(dot(deckPoint,vec2(ray.z,-ray.x))+slope*6.);
      float glint=1.-smoothstep(.03,.75+grain*.64,streak);
      float height=length(deckPoint)*ray.y;
      float face=smoothstep(.35,1.4,-dot(deckPoint,ray.xz));
      float gold=glint*face*(1.-smoothstep(1.,5.5,abs(height-2.65)));
      float sky=pow(1.-clamp(ray.y+slope,0.,1.),3.);
      float power=gloss*(.5+.4*grain+.22*detail*pore);
      outgoingLight+=vec3(.13,.22,.33)*sky*power*(1.-emissive.r);
      outgoingLight+=vec3(1.,.54,.15)*gold*power*(.35+.25*emissive.r);
      #include <opaque_fragment>
      `,
        );
  };
  part(
    parent,
    new T.RingGeometry(4.71, deckRadius, 128),
    material,
    0,
    -0.078,
    0,
  ).rotation.x = -Math.PI / 2;
  return material;
}
