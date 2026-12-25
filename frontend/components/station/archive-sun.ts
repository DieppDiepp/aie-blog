import * as T from "three";
import { fixLocal, part } from "./parts";

const radius = 0.72;

// Metres from the centre, except for the burial depth and half-width.
// Even with the ball raised, the loops must fit inside the first race.
export const prominence = {
  peak: 0.912,
  lift: 0.052,
  depth: 0.115,
  span: 0.226,
  flare: 0.04,
  width: 0.044,
};

// One world-space disc for the lily pool and the paving. Both shaders
// follow the true height and radius, including the parting of the races.
// The light stays a sibling: making it a child would exclude the
// photosphere from the leaf-only precompile before the first frame.
export function solarImage(light?: T.PointLight) {
  const disc = new T.Uniform(new T.Vector2(2.29, radius));
  function follow(sun: T.Mesh) {
    const y = sun.position.y;
    disc.value.set(y, radius * sun.scale.x);
    if (light && light.position.y !== y) {
      light.position.y = y;
      light.updateMatrix();
    }
  }
  return { disc, follow };
}

// Squared distance to the forward half-ray, with no divide by ray.y.
// At grazing angles and straight down the same expression still holds.
export const solarProjection = /* glsl */ `
  uniform vec2 solarDisc;
  float solarMiss(float r2,float toward,float rise,float height){
    float t=max(0.,toward+rise*height);
    return max(0.,r2+height*height-t*t);
  }
`;

// Plasma uses only local position. Share the two poles and the meridian
// and shorten each parallel as it approaches the axis. Join the nearest
// angular midpoints of consecutive rings so there are no T-junctions.
function photosphere() {
  const xyz: number[] = [];
  const indices: number[] = [];
  let count = 0;
  for (let row = 0; row <= 18; row++) {
    const lat = ((row - 9) * Math.PI) / 18;
    const r = Math.cos(lat);
    const next = Math.max(1, Math.round(41 * r));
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
        // Shear the small convection cells along the large flow. Cross
        // derivatives fade the grain before the crests alias on a phone.
        float blur=fwidth(haze);
        float detail=1.-smoothstep(.2,.81,blur);
        float flare=abs(haze+.39*cell.z);
        float fine=1.-smoothstep(.015,.17+blur,flare);
        float grain=0.;
        if(detail>0.){
          vec3 plume=sin(curls.yzx*2.+stream*7.6+flow*4.-phase*3.);
          grain=dot(plume,vec3(.41,.37,.22))*detail;
        }
        float limb=1.-smoothstep(.04,.34,z);
        float core=z*z;
        float heat=clamp(.36+.38*flow+.32*haze*focus+.21*core+.20*grain,0.,1.);
        vec3 c=mix(vec3(.32,.007,.002),vec3(1.82,.41,.012),heat*heat);
        c+=vec3(1.74,1.12,.32)*thread*(.22+.78*focus);
        c+=vec3(.69,.315,.046)*fine*focus*(.58+.92*thread);
        c+=vec3(1.62,1.02,.21)*(core*core+.075*charge)*(.4+.91*heat);
        c+=vec3(2.12,1.54,.58)*limb*limb;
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

// Glow, beam and six solar prominences share a depth-tested additive
// draw. The open ribbons run from one embedded foot to another. Keep
// their longitudinal parameter in x and their two edges in y.
function lightColumn(scene: T.Scene, clock: ReturnType<typeof miniatureSun>) {
  const xyz: number[] = [];
  const indices: number[] = [];
  function strip(n: number, loop: boolean, pair: (i: number) => void) {
    const start = xyz.length / 3;
    for (let i = 0; i < n; i++) {
      pair(i);
      if (!i) continue;
      const j = start + i * 2;
      indices.push(j - 2, j - 1, j, j - 1, j + 1, j);
    }
    if (loop) {
      const j = start + 2 * (n - 1);
      indices.push(j, j + 1, start, j + 1, start + 1, start);
    }
  }
  strip(24, true, (i) => {
    const a = (i * Math.PI) / 12;
    const x = Math.cos(a);
    const y = Math.sin(a);
    xyz.push(0.47 * x, 0.47 * y, 0, 0.97 * x, 0.97 * y, 0);
  });
  // The falloff is zero outside 35.5 cm at any viewing angle.
  strip(2, false, (i) => xyz.push(-0.36, i, 1, 0.36, i, 1));
  for (let k = 1; k <= 6; k++)
    strip(10, false, (i) => xyz.push(i / 9, -1, -k / 8, i / 9, 1, -k / 8));
  const geometry = new T.BufferGeometry();
  // Fit all three domains in signed shorts. Zero marks the half-scale
  // halo, one the column, and negative eighths identify the loops.
  geometry.setAttribute(
    "position",
    new T.Int16BufferAttribute(xyz.map((x) => Math.round(x * 32767)), 3, true),
  );
  geometry.setIndex(indices);
  // Centre travels from y=2.21 to 3.52. The 1.60 m halo is wider than
  // the loops, and the emitter is only 2.10 m below the culling origin.
  geometry.boundingSphere = new T.Sphere(new T.Vector3(), 2.52);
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
      uniform float height,charge,phase;
      varying vec4 lightPoint;
      void main(){
        vec3 world;
        if(position.z==0.){
          vec3 center=vec3(0.,height,0.);
          vec3 delta=cameraPosition-center;
          vec3 gaze=delta*inversesqrt(max(dot(delta,delta),.000001));
          vec3 across=vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x);
          vec3 up=cross(gaze,across);
          up*=inversesqrt(max(dot(up,up),.000001));
          vec3 offset=2.*(cross(up,gaze)*position.x+up*position.y);
          lightPoint=vec4(offset,0.);
          world=center+offset*${radius}*(1.+.14*charge);
        }else if(position.z>0.){
          vec2 axis=cameraPosition.xz;
          axis*=inversesqrt(max(.000001,dot(axis,axis)));
          float h=mix(.532,height,position.y);
          vec2 xz=vec2(axis.y,-axis.x)*position.x;
          world=vec3(xz.x,h,xz.y);
          lightPoint=vec4(position.x,h,0.,1.);
        }else{
          // Turn the planes of the arches around the solar axis, not
          // the lens. Only the thin cross section turns toward the eye.
          float k=floor(-position.z*8.+.5)-1.;
          float t=position.x;
          float a=k*1.04719755+.32;
          vec2 basis=vec2(cos(a),sin(a));
          float slant=.72*sin(2.3*k+.22);
          mat2 spin=mat2(cos(phase),-sin(phase),sin(phase),cos(phase));
          vec3 up=normalize(vec3(basis,slant));
          vec3 along=vec3(-basis.y,basis.x,0.);
          up.xz=spin*up.xz;
          along.xz=spin*along.xz;
          float rise=sin(phase*3.+k*2.87);
          float root=${radius}*(1.+.14*charge)-${prominence.depth};
          float lift=${prominence.peak}+${prominence.lift}*rise-root;
          float span=${prominence.span}+${prominence.flare}*rise;
          float h=sin(t*3.14159265), f=cos(t*3.14159265);
          world=vec3(0.,height,0.)+up*(root+h*lift)+along*(f*span);
          vec3 tangent=up*(f*lift)-along*(h*span);
          vec3 wing=cross(tangent,cameraPosition-world);
          wing*=inversesqrt(max(dot(wing,wing),.000001));
          world+=wing*(position.y*${prominence.width});
          lightPoint=vec4(position.y,t,k,2.);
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
          light*=1.-smoothstep(.64,.91,d);
        }else if(lightPoint.w<1.5){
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
        }else{
          // A hot knot travels along each field line. Conserve its energy
          // across a pixel at distance and feather both ends at the limb.
          float t=lightPoint.y, k=lightPoint.z;
          float wave=t*12.56637+k*2.5-phase*6.;
          float x=lightPoint.x+.21*sin(wave);
          float width=.155+min(.71,.38*fwidth(x));
          float filament=(1.-smoothstep(.0,width,abs(x)))*(.155/width);
          float knot=smoothstep(.32,.98,cos(wave*.5));
          float envelope=1.-smoothstep(.22,1.,abs(lightPoint.x));
          light=vec3(1.,.285,.035)*envelope*(.55+.49*knot);
          light+=vec3(1.,.87,.39)*filament*(1.2+1.5*knot);
        }
        gl_FragColor=vec4(light,.79+.16*charge);
      }
    `,
  });
  const column = part(scene, geometry, mat, 0, 2.63, 0);
  column.name = "Archive corona";
  fixLocal(column);
}
