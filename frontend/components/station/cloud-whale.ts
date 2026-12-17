import * as T from "three";
import type { skyLighting } from "./glazing";

// Ring lofts along the spine and across each fin. Local +X is the nose.
function humpback() {
  const vertices: number[] = [],
    marks: number[] = [],
    indices: number[] = [];
  function loft(
    stations: number[][],
    axis: "body" | "fin" | "crest",
    side = 1,
  ) {
    const n = axis === "body" ? 24 : 10;
    for (const [j, [x, y, z, w, h]] of stations.entries()) {
      const start = vertices.length / 3;
      for (let i = 0; i < n; i++) {
        const a = (2 * Math.PI * i) / n,
          c = Math.cos(a),
          s = Math.sin(a);
        if (axis === "body") vertices.push(x, y + h * c, z + w * s);
        else if (axis === "fin") vertices.push(x + w * c, y + h * s, side * z);
        else vertices.push(x + w * c, y, h * s);
        marks.push(axis === "body" ? c : 2, axis === "fin" ? side * z : 0);
        if (j) {
          const k = start + i,
            l = start + ((i + 1) % n);
          if (axis === "crest" || (axis === "fin" && side < 0))
            indices.push(k - n, k, l - n, k, l, l - n);
          else indices.push(k - n, l - n, k, k, l - n, l);
        }
      }
    }
  }
  loft(
    [
      [-16, 0, 0, 0, 0],
      [-15, 0, 0, 1, 0.34],
      [-13, 0, 0, 0.65, 0.62],
      [-10, 0.15, 0, 0.84, 1.08],
      [-7, 0.47, 0, 1.36, 1.61],
      [-4, 0.46, 0, 2.09, 2.29],
      [0, 0.19, 0, 2.86, 2.98],
      [4, 0.02, 0, 3.3, 3.34],
      [7, -0.12, 0, 3.28, 3.23],
      [9, -0.19, 0, 3.19, 2.98],
      [11, -0.27, 0, 2.99, 2.63],
      [13, -0.17, 0, 2.53, 2.1],
      [15, 0.14, 0, 1.68, 1.39],
      [16, 0.39, 0, 0.94, 0.78],
      [16.45, 0.51, 0, 0, 0],
    ],
    "body",
  );
  loft(
    [
      [-6, 1.6, 0, 2, 0.44],
      [-6.5, 2.42, 0, 1.29, 0.32],
      [-7, 3, 0, 0.51, 0.2],
      [-7.57, 3.33, 0, 0, 0],
    ],
    "crest",
  );
  for (const side of [-1, 1]) {
    loft(
      [
        [-14.6, 0, 0, 1.2, 0.34],
        [-14.73, 0.18, 1.83, 2.04, 0.38],
        [-15.27, 0.49, 3.62, 1.73, 0.31],
        [-16.28, 0.84, 5.4, 1.02, 0.22],
        [-17.52, 1.38, 6.78, 0, 0],
      ],
      "fin",
      side,
    );
    loft(
      [
        [5, -0.53, 2.18, 1.09, 0.49],
        [4.26, -1, 3.5, 1.51, 0.48],
        [2.74, -1.61, 5.36, 1.47, 0.38],
        [0.54, -2.34, 7, 1.03, 0.29],
        [-1.34, -2.56, 8.1, 0.6, 0.17],
        [-2.65, -2.41, 8.78, 0, 0],
      ],
      "fin",
      side,
    );
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  g.setAttribute("mark", new T.Float32BufferAttribute(marks, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.boundingSphere = new T.Sphere(new T.Vector3(), 24);
  return g;
}
export function cloudWhale(
  scene: T.Scene,
  sky: ReturnType<typeof skyLighting>,
) {
  const beat = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { skyWeights: sky.skyWeights, beat },
    transparent: true,
    depthWrite: false,
    vertexShader: `
 attribute vec2 mark; uniform float beat;
 varying vec3 point,N,world;
 varying vec2 skin;
 void main(){
 vec3 p=position;
 point=p;skin=mark;
 float tail=smoothstep(2.,17.,-p.x);
 float wave=beat+.21*p.x;
 p.y+=tail*(2.8*sin(wave)+1.34)+smoothstep(3.,9.,abs(mark.y))*sin(.6*beat);
 p.z+=tail*.72*cos(.5*wave);
 vec3 n=normal;
 n.x-=n.y*tail*(.59*cos(wave)-.32*sin(wave));
 N=mat3(modelMatrix)*n;
 world=(modelMatrix*vec4(p,1.)).xyz;
 gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
 }`,
    fragmentShader: `
 varying vec3 point,N,world;varying vec2 skin;
 uniform vec3 skyWeights;
 float grain(vec3 v){
 vec3 q=fract(v*.1031);q+=dot(q,q.yzx+33.33);
 return fract((q.x+q.y)*q.z);
 }
 void main(){
 vec3 n=normalize(N),v=normalize(cameraPosition-world);
 float edge=pow(1.-abs(clamp(dot(n,v),-1.,1.)),3.);
 float key=max(0.,dot(n,normalize(vec3(-16.,24.,-9.))));
 float fleck=grain(floor(point*6.));
 float spots=smoothstep(.9,1.,fleck)*smoothstep(.1,.7,cos(2.*point.x)*sin(point.y*4.));
 float belly=1.-smoothstep(-.51,-.16,skin.x+.045*sin(point.x*1.6));
 float grooves=cos(point.z*12.+point.x*.3)*smoothstep(1.,6.,point.x);
 vec3 paint=mix(vec3(.019,.072,.135)+vec3(.091,.15,.18)*spots,vec3(.64,.76,.78)*(.89+.11*grooves),max(belly,smoothstep(6.,8.7,abs(skin.y))));
 float jaw=smoothstep(8.5,9.,point.x)*(1.-smoothstep(.032,.11,abs(point.y+.25-.014*pow(max(0.,point.x-9.),2.))));
 float eye=1.-smoothstep(.13,.23,length(point.xy-vec2(8.71,-.49)));
 paint*=1.-max(eye,.8*jaw);
 vec3 light=skyWeights.x*vec3(1.,.96,.89)+skyWeights.y*vec3(1.,.52,.31)+skyWeights.z*vec3(.11,.21,.45);
 vec3 mist=skyWeights.x*vec3(.57,.77,.96)+skyWeights.y*vec3(.89,.48,.34)+skyWeights.z*vec3(.04,.09,.2);
 vec3 col=paint*(.42+key)*light+edge*(.14+.57*key)*light;
 col=mix(col,mist,.14+.23*(1.-smoothstep(2.,12.,world.y)));
 float fog=sin(world.x*.74)+.68*sin(world.z*1.5+world.x*.33)+.28*cos(world.x*3.14);
 gl_FragColor=vec4(col,smoothstep(-1.,5.,world.y+fog));
 #include <colorspace_fragment>
 }`,
  });
  const whale = new T.Mesh(humpback(), material);
  whale.visible = false;
  whale.renderOrder = -3;
  scene.add(whale);
  let clock = -5;
  return function surface(dt: number, reduce: boolean) {
    if (!reduce) clock += dt;
    const t = (clock % 87) / 15;
    whale.visible = !reduce && t > 0 && t < 1;
    if (!whale.visible) return;
    const angle = Math.floor(clock / 87) * 2.39996 - 0.44;
    const x = (t - 0.5) * 71;
    whale.position.set(
      73 * Math.sin(angle) + x * Math.cos(angle),
      -14 + 31 * Math.sin(Math.PI * t),
      -73 * Math.cos(angle) + x * Math.sin(angle),
    );
    whale.rotation.set(
      0.16 * Math.sin(t * 6.28),
      -angle,
      0.86 * Math.cos(t * Math.PI),
      "YZX",
    );
    beat.value = t * 16;
  };
}
