import * as T from "three";
import { fixLocal, part } from "./parts";

const radius = 0.72;

// Plasma uses only local position. Share the two poles and the meridian
// and shorten each parallel as it approaches the axis. Join the nearest
// angular midpoints of consecutive rings so there are no T-junctions.
function photosphere() {
  const xyz: number[] = [];
  const indices: number[] = [];
  let count = 0;
  for (let row = 0; row <= 20; row++) {
    const lat = ((row - 10) * Math.PI) / 20;
    const r = Math.cos(lat);
    const next = Math.max(1, Math.round(44 * r));
    const start = xyz.length / 3;
    for (let k = 0; k < next; k++) {
      const phi = (k * 2 * Math.PI) / next;
      xyz.push(
        Math.round(radius * 32767 * r * Math.sin(phi)),
        Math.round(radius * 32767 * Math.sin(lat)),
        Math.round(radius * 32767 * r * Math.cos(phi)),
      );
    }
    if (count) {
      let i = 0,
        j = 0;
      while (i < count || j < next) {
        const a = start - count + (i % count);
        const b = start + (j % next);
        if ((2 * i + 1) * next <= (2 * j + 1) * count) {
          i++;
          if (count > 1) indices.push(a, start - count + (i % count), b);
        } else {
          j++;
          if (next > 1) indices.push(a, start + (j % next), b);
        }
      }
    }
    count = next;
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Int16BufferAttribute(xyz, 3, true));
  geometry.setIndex(indices);
  geometry.boundingSphere = new T.Sphere(new T.Vector3(), radius + 0.00003);
  return geometry;
}

export function miniatureSun(scene: T.Scene) {
  const phase = { value: 0 },
    charge = { value: 0 };
  const plasma = new T.ShaderMaterial({
    uniforms: { phase, charge },
    vertexShader: /* glsl */ `
      varying vec3 local;
      varying vec3 gaze;
      void main(){
        local=position;
        gaze=cameraPosition-(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 local;
      varying vec3 gaze;
      uniform float phase;
      uniform float charge;
      void main(){
        vec3 n=normalize(local);
        float z=max(0.,dot(n,normalize(gaze)));
        // Counterflow under the bright filaments. All phase harmonics
        // repeat after one turn and the field is seamless at both poles.
        vec3 tides=sin(n.yzx*5.+phase*vec3(1.,-2.,1.));
        vec3 stream=n*10.+tides*2.2;
        vec3 cell=sin(stream+1.38*sin(stream.zxy*1.5-phase));
        float flow=dot(cell,vec3(.46,.31,.23));
        vec3 curls=sin(stream.zxy*3.8+cell.yzx*2.7+phase*2.);
        float haze=dot(curls,vec3(.38,.2,.42));
        float width=fwidth(flow);
        float focus=1.-smoothstep(.09,.46,width);
        float field=flow+.185*haze*focus;
        float contour=abs(field);
        float thread=1.-smoothstep(.008,.066+width,contour);
        float flare=abs(haze+.39*cell.z);
        float fine=1.-smoothstep(.015,.18+fwidth(haze),flare);
        float limb=1.-smoothstep(.03,.38,z);
        float core=z*z*z;
        float heat=clamp(.43+.42*flow+.27*haze*focus+.21*core,0.,1.);
        vec3 c=mix(vec3(.38,.009,.001),vec3(1.54,.365,.014),heat*heat);
        c+=vec3(1.6,1.12,.28)*thread*(.28+.72*focus);
        c+=vec3(.59,.266,.035)*fine*focus*(.48+.86*thread);
        c+=vec3(1.64,1.23,.315)*(core*core+.11*charge)*(.55+.71*heat);
        c+=vec3(1.55,.84,.27)*limb;
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const sun = part(scene, photosphere(), plasma, 0, 0, 0);
  sun.name = "Archive sun";
  const clock = {
    sun,
    phase,
    charge,
    front: { value: 6 },
    height: { value: 0 },
  };
  lightColumn(scene, clock);
  return clock;
}

// One additive pass. The first strip faces the eye around the *sphere*,
// the second turns only around the vertical spindle. Cut out the opaque
// centre and the four empty corners that used to shade the entire quad.
function lightColumn(scene: T.Scene, clock: ReturnType<typeof miniatureSun>) {
  const xyz: number[] = [];
  const indices: number[] = [];
  for (let k = 0; k < 32; k++) {
    const a = (k * Math.PI) / 16;
    const x = Math.cos(a);
    const y = Math.sin(a);
    xyz.push(0.91 * x, 0.91 * y, 0, 2.15 * x, 2.15 * y, 0);
    const i = k * 2;
    const j = (i + 2) % 64;
    indices.push(i, i + 1, j, i + 1, j + 1, j);
  }
  xyz.push(-0.57, 0, 1, 0.57, 0, 1);
  xyz.push(-0.36, 0.57, 1, 0.36, 0.57, 1);
  xyz.push(-0.52, 1, 1, 0.52, 1, 1);
  indices.push(64, 65, 66, 65, 67, 66, 66, 67, 68, 67, 69, 68);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  geometry.setIndex(indices);
  // The centre travels from y=2.21 to 3.52. Add the maximum outer
  // radius of 1.765 m to the largest offset from the culling origin.
  geometry.boundingSphere = new T.Sphere(new T.Vector3(), 2.9);
  const mat = new T.ShaderMaterial({
    uniforms: {
      phase: clock.phase,
      height: clock.height,
      front: clock.front,
      charge: clock.charge,
    },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float height,charge;
      varying vec4 lightPoint;
      void main(){
        vec3 world;
        if(position.z<.5){
          vec3 center=vec3(0.,height,0.);
          vec3 delta=cameraPosition-center;
          vec3 gaze=delta*inversesqrt(max(dot(delta,delta),.000001));
          vec3 across=vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x);
          vec3 up=cross(gaze,across);
          up*=inversesqrt(max(dot(up,up),.000001));
          vec3 offset=cross(up,gaze)*position.x+up*position.y;
          lightPoint=vec4(offset,0.);
          world=center+offset*${radius}*(1.+.14*charge);
        }else{
          vec2 axis=cameraPosition.xz;
          axis*=inversesqrt(max(.000001,dot(axis,axis)));
          float h=mix(.532,height,position.y);
          vec2 xz=vec2(axis.y,-axis.x)*position.x;
          world=vec3(xz.x,h,xz.y);
          lightPoint=vec4(position.x,h,0.,1.);
        }
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec4 lightPoint;
      uniform float height,phase,front,charge;
      void main(){
        vec3 light;
        if(lightPoint.w<.5){
          float r=length(lightPoint.xyz);
          vec3 ray=lightPoint.xyz/max(.001,r);
          float d=max(0.,r-1.);
          vec3 wisps=sin(ray*15.+phase*vec3(1.,2.,-1.)+3.1*d);
          float flare=dot(wisps,vec3(.44,.33,.23));
          float air=exp2(-d*(5.7+2.3*flare));
          float rim=1.-smoothstep(.012,.078+.044*flare,d);
          float arch=abs(5.6*d+flare-.08);
          float arc=1.-smoothstep(.035,.14+fwidth(arch),arch);
          light=vec3(1.,.348,.056)*air*(.69-.24*flare+.55*arc);
          light+=vec3(.48,.31,.14)*rim;
          light*=1.-smoothstep(.82,1.12,d);
        }else{
          float x=lightPoint.x,y=lightPoint.y;
          float t=phase*4.;
          float width=fwidth(x);
          float axis=abs(x);
          float guide=.157+.039*sin(y*4.-t);
          float filament=abs(x-guide*sin(y*5.-t));
          float strand=1.-smoothstep(.006,.02+width,filament);
          float sheath=exp2(-12.*axis)*(.82+.24*sin(y*11.-t));
          float core=exp2(-31.*axis);
          float pulse=1.-smoothstep(.02,.52,abs(y-front));
          light=vec3(1.,.43,.082)*(sheath+core+.46*strand);
          light+=vec3(.48,.41,.24)*core+vec3(.22,.86,1.)*pulse*(sheath+strand);
          light*=(1.-smoothstep(.25,.355,axis))*(1.-smoothstep(height-.59,height,y));
          light*=smoothstep(.532,.61,y);
        }
        gl_FragColor=vec4(light,.79+.16*charge);
      }
    `,
  });
  const column = part(scene, geometry, mat, 0, 2.63, 0);
  column.name = "Archive corona";
  fixLocal(column);
}
