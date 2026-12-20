import * as T from "three";
import { waveField, type Waves } from "./pool-waves";

// Opposing shoals pass one another without sharing the same depth or
// lane. Parent and follower share the long acceleration of each glide.
const stock = [
  // radius, starting angle, scale, pigment, beat
  [3.48, 0.04, 1.03, 0, 0.25],
  [3.48, -0.31, 0.73, 1, 2.04],
  [3.48, 3.51, 0.86, 2, 4.82],
  [4.17, 0.79, 0.96, 2, 3.63],
  [4.17, 1.11, 0.78, 0, 5.4],
  [4.17, 4.57, 0.91, 1, 1.23],
];
const tau = Math.PI * 2;
const cycle = 120;

// Local +X points to the snout. The body has round shoulders and
// narrows to a peduncle between the two lobes of the caudal fin.
function carp() {
  const pos: number[] = [],
    fins: number[] = [],
    idx: number[] = [];
  function point(x: number, y: number, z: number, fin = 0) {
    pos.push(x, y, z);
    fins.push(fin);
    return fins.length - 1;
  }
  const sections = [
    [-0.216, 0.014, 0.009, 0],
    [-0.158, 0.036, 0.029, 0],
    [-0.074, 0.069, 0.057, 0.003],
    [0.038, 0.087, 0.072, 0.009],
    [0.127, 0.078, 0.069, 0.006],
    [0.196, 0.061, 0.056, 0],
    [0.266, 0.027, 0.029, -0.01],
    [0.284, 0.007, 0.009, -0.009],
  ];
  for (const [i, [x, h, w, lift]] of sections.entries()) {
    for (let j = 0; j < 8; j++) {
      const a = (j * tau) / 8;
      const p = point(x, lift + h * Math.cos(a), w * Math.sin(a));
      const q = j === 7 ? p - 7 : p + 1;
      if (i) idx.push(p - 8, q - 8, p, p, q - 8, q);
    }
  }
  for (const start of [0, (sections.length - 1) * 8]) {
    for (let i = 1; i < 7; i++) {
      if (start === 0) idx.push(0, i + 1, i);
      else idx.push(start, start + i, start + i + 1);
    }
  }
  for (const side of [-1, 1]) {
    const k = point(-0.191, 0, 0, 1);
    point(-0.244, 0.053 * side, 0, 1);
    point(-0.347, 0.098 * side, 0, 1);
    point(-0.316, 0.037 * side, 0, 1);
    point(-0.277, 0, 0, 1);
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3, k, k + 3, k + 4);
    const f = point(0.132, -0.012, 0.049 * side, 1);
    point(0.067, -0.01, 0.128 * side, 2);
    point(-0.016, -0.019, 0.15 * side, 2);
    point(-0.042, -0.029, 0.111 * side, 2);
    point(0.041, -0.03, 0.049 * side, 1);
    idx.push(f, f + 1, f + 2, f, f + 2, f + 3, f, f + 3, f + 4);
    const v = point(-0.046, -0.026, 0.041 * side, 1);
    point(-0.15, -0.052, 0.084 * side, 1);
    point(-0.13, -0.044, 0.024 * side, 1);
    idx.push(v, v + 1, v + 2);
  }
  const crest = point(0.061, 0.078, 0, 1);
  point(-0.046, 0.117, 0, 1);
  point(-0.156, 0.052, 0, 1);
  point(-0.122, 0.033, 0, 1);
  idx.push(crest, crest + 1, crest + 2, crest, crest + 2, crest + 3);
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("fin", new T.Float32BufferAttribute(fins, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const vertexShader = /* glsl */ `
 uniform float tide;
 uniform float level;
 ${waveField}
 attribute float fin;
 attribute vec2 markings;
 varying vec3 skin;
 varying vec3 vWorld;
 varying vec3 detail;
 void main(){
   float stroke=tide*138.+markings.y+.45*sin(tide*14.+markings.y);
   float dive=disturbance(instanceMatrix[3].xz).w;
   stroke+=1.4*dive;
   vec3 p=position;
   // A travelling bend reaches the forked tail a little after the hip.
   float flex=smoothstep(-.08,.65,.28-p.x);
   float sweep=sin(stroke+8.*p.x)*flex;
   p.z+=.094*sweep;
   p.x+=.019*flex*sweep*sweep;
   if(fin>1.5)p.y+=.026*sin(stroke*.5+sign(p.z)*.21);
   vec3 body=(instanceMatrix*vec4(p,1.)).xyz;
   body.y-=.045*dive;
   skin=position;
   detail=vec3(fin,markings.x,max(0.,normal.y));
   // Apparent depth from Snell's law. At a grazing angle the fish
   // remains visible near the surface instead of slipping behind the lip.
   vec3 eye=normalize(cameraPosition-vec3(body.x,level,body.z));
   float under=level-body.y;
   float apparent=max(.05,eye.y)*inversesqrt(.778+eye.y*eye.y);
   body.y=level-under*apparent;
   body.xz+=.031*under*sin(body.zx*21.+tide*11.);
   vWorld=body;
   gl_Position=projectionMatrix*viewMatrix*vec4(body,1.);
 }`;
const fragmentShader = /* glsl */ `
 uniform float tide;
 uniform vec2 lighting;
 varying vec3 skin;
 varying vec3 vWorld;
 varying vec3 detail;
 void main(){
   float pattern=detail.y;
   // Work in rest coordinates so markings travel with the bending body.
   // Thin scales, fin rays and the iris fade before their projected width
   // falls below one pixel, independently of the large colour patches.
   float footprint=max(length(dFdx(skin)),length(dFdy(skin)));
   float blur=min(.72,13.*footprint);
   float vein=sin(58.*skin.z+21.*skin.x+pattern*2.);
   float patches=sin(34.*skin.x+vein*.84)+.4*vein;
   vec3 ivory=vec3(1.,.945,.79);
   vec3 red=vec3(1.1,.087,.009);
   vec3 ink=vec3(.012,.024,.047);
   vec3 paint=mix(ivory,red,smoothstep(-.08-blur,.03+blur,patches));
   if(pattern>.5&&pattern<1.5)paint=mix(vec3(1.,.38,.023),ivory,smoothstep(.96-blur,1.2+blur,patches));
   if(pattern>1.5)paint=mix(paint,ink,smoothstep(.38-blur,.5+blur,cos(44.*skin.x-1.1*vein)));
   float fine=1.-smoothstep(.002,.011,footprint);
   if(detail.x>.5){
     float rays=cos(260.*(abs(skin.z)+.54*skin.x+.48*skin.y));
     paint=mix(paint,ivory,.53+.14*fine*rays);
   }else{
     float flank=abs(skin.z)-.72*skin.y;
     if(fine>0.){
       float rows=abs(sin(168.*flank));
       float shell=sin(293.*skin.x-1.41*rows);
       float luster=smoothstep(.73,1.,shell)*rows;
       float body=smoothstep(-.205,-.127,skin.x)*(1.-smoothstep(.105,.16,skin.x));
       paint+=(vec3(.18,.154,.114)*luster-.045*paint)*fine*body;
       float gill=abs(skin.x-.127-.69*flank);
       paint*=1.-.26*fine*(1.-smoothstep(.001,.006,gill))*smoothstep(.012,.061,abs(skin.z));
     }
     vec3 eyePos=vec3(skin.xy-vec2(.196,.037),abs(skin.z)-.04);
     float eye=length(eyePos);
     float rim=smoothstep(.006,.01,eye);
     vec3 iris=mix(ink,vec3(.97,.62,.13),rim*fine);
     iris+=fine*(1.-smoothstep(.001,.004,length(eyePos.xy-vec2(.002,.002))));
     paint=mix(iris,paint,smoothstep(.009,.015,eye));
   }
   float caustic=sin(28.*vWorld.x+tide*11.)+sin(34.*vWorld.z-tide*22.);
   paint*=.59+.53*detail.z+.29*(1.-smoothstep(0.,.31,abs(caustic)));
   paint=mix(paint,vec3(.018,.39,.46),.13);
   paint*=1.-lighting.x*vec3(.06,.34,.47)-lighting.y*vec3(.73,.68,.48);
   gl_FragColor=vec4(paint,1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
 }`;

export function pondFish(
  scene: T.Scene,
  level: number,
  lighting: { value: T.Vector2 },
  waves: Waves,
) {
  const g = carp();
  const tide = { value: 0 };
  const m = new T.ShaderMaterial({
    uniforms: { ...waves, tide, level: { value: level }, lighting },
    side: T.DoubleSide,
    vertexShader,
    fragmentShader,
  });
  const shoal = new T.InstancedMesh(g, m, stock.length);
  shoal.name = "Garden koi";
  g.setAttribute(
    "markings",
    new T.InstancedBufferAttribute(
      new Float32Array(
        stock.flatMap(([, , , pigment, beat]) => [pigment, beat]),
      ),
      2,
    ),
  );
  shoal.instanceMatrix.setUsage(T.DynamicDrawUsage);
  shoal.boundingSphere = new T.Sphere(new T.Vector3(0, -0.14, 0), 4.6);
  shoal.matrixAutoUpdate = false;
  scene.add(shoal);
  // Include the pectoral fins, the landing dive and the apparent lift
  // through the water. A flat box rejects low shots over the pond that
  // would still intersect the original 4.6 m bounding sphere.
  const bounds = new T.Box3(
    new T.Vector3(-4.6, level - 0.55, -4.6),
    new T.Vector3(4.6, level + 0.04, 4.6),
  );
  const matrix = new T.Matrix4();
  let elapsed = 0,
    placedAt = 0;
  function place() {
    const t = tide.value;
    for (let i = 0; i < stock.length; i++) {
      const [lane, start, size, , beat] = stock[i];
      const direction = lane < 4 ? 1 : -1;
      const a =
        start +
        direction *
          (2 * t +
            0.092 * Math.sin(5 * t + lane) +
            0.033 * Math.sin(9 * t + beat));
      const speed =
        direction *
        (2 + 0.46 * Math.cos(5 * t + lane) + 0.297 * Math.cos(9 * t + beat));
      const r = lane + 0.116 * Math.sin(6 * t + beat);
      const dr = 0.696 * Math.cos(6 * t + beat);
      const h =
        level - (direction > 0 ? 0.205 : 0.26) + 0.047 * Math.sin(7 * t + beat);
      // The tangent is local +X. Build its two orthogonal axes directly
      // from the horizontal and vertical velocities, avoiding the round
      // trip through heading, pitch and a quaternion on every frame.
      const s = Math.sin(a),
        c = Math.cos(a);
      const vx = c * r * speed + s * dr,
        vz = c * dr - s * r * speed;
      const vy = 0.329 * Math.cos(7 * t + beat);
      const horizontal = Math.sqrt(vx * vx + vz * vz);
      const along = size / Math.sqrt(horizontal * horizontal + vy * vy);
      const side = size / horizontal;
      const lean = (vy * along) / horizontal;
      matrix.set(
        vx * along,
        -vx * lean,
        -vz * side,
        r * s,
        vy * along,
        horizontal * along,
        0,
        h,
        vz * along,
        -vz * lean,
        vx * side,
        r * c,
        0,
        0,
        0,
        1,
      );
      shoal.setMatrixAt(i, matrix);
    }
    placedAt = t;
    shoal.instanceMatrix.needsUpdate = true;
  }
  place();
  return {
    material: m,
    clip(view: T.Frustum) {
      const visible = view.intersectsBox(bounds);
      if (visible && !shoal.visible && placedAt !== tide.value) place();
      shoal.visible = visible;
    },
    advance(dt: number) {
      if (!(dt > 0 && Number.isFinite(dt))) return;
      elapsed = (elapsed + dt) % cycle;
      tide.value = (tau * elapsed) / cycle;
      if (shoal.visible) place();
    },
  };
}
