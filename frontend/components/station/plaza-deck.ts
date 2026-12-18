import {
  deckRadius,
  deckOpening,
  deckY,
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

// The stone resolves only the broad bands of the nearest facade. Trace
// the reflection to its cylindrical plinth and let the local slope of
// each slab break up vertical highlights. No mirror camera is needed.
const facade = zones
  .filter((z) => z.id !== "core")
  .map(
    (z) =>
      `nearestWall=nearer(nearestWall,vec3(vec2(${z.x.toFixed(1)},${z.z.toFixed(1)})-slab,${z.id === "desk" || z.id === "plaza" ? "1." : "0."}));`,
  )
  .join("\n");
const polishedStone = `
vec3 nearer(vec3 a,vec3 b){return dot(a.xy,a.xy)<dot(b.xy,b.xy)?a:b;}
vec3 galleryBounce(vec2 slab,vec3 ray,vec2 noise,float night,vec3 light){
   vec3 nearestWall=vec3(80.);
   ${facade}
   // No wall beyond this radius can contribute. The closest hit is at
   // most sqrt(11.83) from its centre, plus the small noise offset.
   if(dot(nearestWall.xy,nearestWall.xy)>110.)return vec3(0.);
   vec2 dir=ray.xz*inversesqrt(max(.001,dot(ray.xz,ray.xz)));
   vec2 delta=nearestWall.xy;
   float along=dot(delta,dir);
   float across=dot(delta,vec2(dir.y,-dir.x))+noise.x*.21;
   if(along<-.07||abs(across)>=3.59)return vec3(0.);
   float dist=along-sqrt(max(.0,11.83-across*across));
   float y=dist*ray.y/max(.05,length(ray.xz))+.17*noise.y;
   float wall=(1.-smoothstep(2.77,3.59,abs(across)))*smoothstep(-.07,.25,dist)
             *(1.-smoothstep(2.58,3.77,y))*(1.-smoothstep(4.38,6.35,dist));
   float arch=1.-smoothstep(.13,.98,abs(y-2.63));
   float bars=smoothstep(.13,.9,cos(across*5.1+.24*noise.y));
   float trim=1.-smoothstep(.02,.28,abs(y-.45));
   vec3 tint=mix(vec3(.39,.75,1.),vec3(1.,.52,.19),nearestWall.z);
   return wall*((.19+.45*night)*tint*(arch*(.45+bars)+trim*.62)-light*(.31+.11*bars));
}`;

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
    // Contact alone is painted here. Branches and posts cast from the actual meshes.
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
      polishedStone +
      "\n" +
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
      // The per-tile offset jumps at grout lines. Keep the continuous
      // slope for mip selection so the stone stays sharp on both edges.
      vec2 slopeX=dFdx(slab);
      vec2 slopeY=dFdy(slab);
      vec4 sampleStone=textureGrad(strata,slab*.47+panelId*.374,slopeX*.47,slopeY*.47);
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
      vec2 deckPoint=slab;
      float gloss=1.-smoothstep(.455,.492,joint);
      float grain=fract(dot(panelId,vec2(.314,.711)));
      vec3 eye=cameraPosition-vec3(deckPoint.x,${deckY},deckPoint.y);
      vec3 ray=normalize(vec3(-eye.x,eye.y,-eye.z));
      float spread=max(length(slopeX),length(slopeY));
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
      vec2 scatterLight=vec2(.55*chalk+1.14*flecks,sediment.a-.5+chalk);
      outgoingLight+=galleryBounce(deckPoint,ray,scatterLight,emissive.r,outgoingLight)*gloss;
      // Light from the west clerestory grazes the polished floor.
      float windowRay=dot(ray,normalize(vec3(-.79,.315,-.51)));
      float shine=smoothstep(.895,1.,windowRay+.021*pore);
      outgoingLight+=vec3(.54,.39,.22)*shine*shine*power*(1.-emissive.r);
      outgoingLight+=vec3(.13,.22,.33)*sky*power*(1.-emissive.r);
      outgoingLight+=vec3(1.,.54,.15)*gold*power*(.35+.25*emissive.r);
      #include <opaque_fragment>
      `,
        );
  };
  part(
    parent,
    new T.RingGeometry(deckOpening, deckRadius, 128),
    material,
    0,
    deckY,
    0,
  ).rotation.x = -Math.PI / 2;
  return material;
}
