import * as T from "three";
import { sampleSky, type skyLighting } from "./glazing";
import { duration, period, firstDelay, passage, blowTime } from "./whale-path";
import { whaleLane, type cloudSea } from "./cloud-sea";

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
export type WhaleSight = Readonly<{
  position: Readonly<T.Vector3>;
  since: number;
  breath: boolean;
}>;

export function cloudWhale(
  scene: T.Scene,
  sky: ReturnType<typeof skyLighting>,
  sea?: ReturnType<typeof cloudSea>,
  breath?: () => void,
) {
  const beat = { value: 0 },
    bend = { value: 0.01 },
    bankAngle = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { ...sky, beat, bend, bankAngle },
    vertexShader: `
 attribute vec2 mark;
 uniform float beat, bend, bankAngle;
 varying vec3 point,N,world;
 varying vec2 skin;
 mat2 turn(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
 void main(){
 vec3 p=position,n=normal;
 point=p;skin=mark;
 float tail=smoothstep(2.,17.,-p.x);
 float wave=beat+.217*p.x;
 // A wave travels aft, then pitches the flukes at the end of the stroke.
 float stroke=2.43*sin(wave)+.48;
 p.y+=tail*stroke;
 p.z+=tail*.63*cos(.5*wave);
 float f=clamp((-p.x-2.)/15.,0.,1.);
 n.x-=n.y*(.527*tail*cos(wave)-.4*f*(1.-f)*stroke);
 if(mark.y!=0.&&p.x>-9.){
    // Sweep the long pectoral fins down and back about their sockets.
    float side=sign(mark.y);
    mat2 tilt=turn(side*(.35+.37*sin(.53*beat+.28*side)));
    vec2 pivot=vec2(-.53,2.5*side);
    p.yz=pivot+tilt*(p.yz-pivot);
    n.yz=tilt*n.yz;
 }
 mat2 roll=turn(bankAngle);
 p.yz=roll*p.yz;
 n.yz=roll*n.yz;
 // Arc length is constant along the curved centreline. Both normal
 // and tangent follow the same local frame during the dive.
 float a=p.x*bend;
 p.xy=vec2(sin(a),cos(a)-1.)/bend+turn(-a)*vec2(0.,p.y);
 n.xy=turn(-a)*n.xy;
 N=mat3(modelMatrix)*n;
 world=(modelMatrix*vec4(p,1.)).xyz;
 gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
 }`,
    fragmentShader: `
 varying vec3 point,N,world;varying vec2 skin;
 ${sampleSky}
 float grain(vec3 v){
 vec3 q=fract(v*.1031);q+=dot(q,q.yzx+33.33);
 return fract((q.x+q.y)*q.z);
 }
 float mottling(vec3 p){
   vec3 i=floor(p),f=fract(p);
   f=f*f*(3.-2.*f);
   vec3 x=vec3(1.,0.,0.), y=x.yxz, z=x.yzx;
   return mix(mix(mix(grain(i),grain(i+x),f.x),mix(grain(i+y),grain(i+y+x),f.x),f.y),
      mix(mix(grain(i+z),grain(i+z+x),f.x),mix(grain(i+z+y),grain(i+z+y+x),f.x),f.y),f.z);
 }
 void main(){
 vec3 n=normalize(N),v=normalize(cameraPosition-world);
 float edge=pow(1.-abs(clamp(dot(n,v),-1.,1.)),3.);
 vec3 sun=normalize(vec3(-16.,24.,-9.));
 float key=max(0.,dot(n,sun));
 float m=mottling(point*1.34),speck=mottling(point*6.8);
 float spots=smoothstep(.72,.91,speck+.15*m)*smoothstep(.45,.76,m);
 float belly=1.-smoothstep(-.53,-.21,skin.x+.13*(m-.5)+.09*sin(point.x*1.6));
 float ribs=point.z*12.+point.x*.3;
 float grooves=cos(ribs)*smoothstep(1.,6.,point.x)*(1.-smoothstep(1.,3.2,fwidth(ribs)));
 vec3 back=vec3(.006,.034,.074)*(.69+.63*m)+vec3(.21,.26,.28)*spots;
 float pearl=smoothstep(5.3,8.,abs(skin.y)+m-.38);
 vec3 paint=mix(back,vec3(.73,.81,.80)*(.86+.12*grooves+.08*speck),max(belly,pearl));
 float line=abs(point.y+.25-.014*pow(max(0.,point.x-9.),2.));
 float jaw=smoothstep(8.5,9.,point.x)*(1.-smoothstep(.036,.115,line));
 float eyeDistance=length(point.xy-vec2(8.71,-.49));
 float eye=1.-smoothstep(.14,.218,eyeDistance);
 paint+=vec3(.18,.125,.056)*(1.-smoothstep(.18,.26,eyeDistance));
 paint*=1.-max(eye,.87*jaw);
 vec3 light=skyWeights.x*vec3(1.,.96,.89)+skyWeights.y*vec3(1.,.52,.31)+skyWeights.z*vec3(.11,.21,.45);
 vec3 mist=skyWeights.x*vec3(.57,.77,.96)+skyWeights.y*vec3(.89,.48,.34)+skyWeights.z*vec3(.04,.09,.2);
 float sheen=pow(max(0.,dot(reflect(-v,n),sun)),34.)*(.27+.6*speck);
 vec3 col=paint*(.52+key)*light+(edge*(.25+.67*key)+sheen)*light;
 col+=mist*(.1+.16*max(0.,n.y))*(.7+.42*m);
 col=mix(col,mist,.062+.26*(1.-smoothstep(1.,12.,world.y)));
 float fog=sin(world.x*.74)+.68*sin(world.z*1.5+world.x*.33)+.28*cos(world.x*3.14);
 float veil=smoothstep(.5,6.5,world.y+fog);
 if(veil<=.001)discard;
 if(veil<1.){
    vec2 horizon=vec2(atan(-v.z,v.x+.000001)*.15915494,.5-.95492966*asin(clamp(v.y,-1.,1.)));
    col=mix(skyColor(horizon),col,veil);
 }
 gl_FragColor=vec4(col,1.);
 #include <colorspace_fragment>
 }`,
  });
  const whale = new T.Mesh(humpback(), material);
  whale.visible = false;
  whale.renderOrder = 90;
  scene.add(whale);
  let clock = -firstDelay;
  const sight = { position: whale.position, since: 0, breath: false };
  return function surface(dt: number, reduce: boolean): WhaleSight | undefined {
    const step = reduce ? 0 : dt;
    const before = clock;
    clock += step;
    const pass = Math.floor(clock / period);
    const seconds = clock % period;
    // Alternate open sea lanes. Offset the first crest from the elder
    // and vary where the whale surfaces along each sheltered channel.
    const angle = (pass % 2) * Math.PI;
    const offset = -13.2 * Math.cos(pass * 2.39996);
    whale.visible = !reduce && seconds > 0 && seconds < duration;
    sea?.(step, whale.visible ? seconds : -1, angle, offset);
    if (!whale.visible) return;
    const t = seconds / duration;
    const { x, y, pitch, roll, bend: curvature } = passage(t);
    whale.position.set(
      whaleLane * Math.sin(angle) + (x + offset) * Math.cos(angle),
      y,
      -whaleLane * Math.cos(angle) + (x + offset) * Math.sin(angle),
    );
    whale.rotation.set(0, -angle, pitch, "YZX");
    beat.value = t * 16;
    bankAngle.value = roll;
    bend.value = curvature;
    // Trigger once even on a slow frame, never replay when a panel closes.
    sight.since = seconds - blowTime;
    sight.breath =
      before < pass * period + blowTime &&
      seconds >= blowTime &&
      seconds < blowTime + 0.25;
    if (sight.breath) breath?.();
    if (sight.since >= -1.5 && sight.since < 3.7) return sight;
  };
}
