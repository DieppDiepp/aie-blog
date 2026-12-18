import * as T from "three";
import { bake, group, lit, metal, part } from "../parts";
import { assembly } from "../assembly";
import { orrerySteps } from "./model";
import { closestTurn, pitch, dialScale } from "./orbits";

// A brass-edged field stop expands behind the telescope's original armillary.
// Stars use local compass coordinates: the iris uncovers them without stretching
// the sky or rebuilding a texture as the viewport changes.
export function canopy(parent: T.Group) {
  const hub = group(parent, 0, 0, -1.065);
  const extent = new T.Uniform(1);
  const sky = new T.ShaderMaterial({
    uniforms: { extent },
    vertexShader: `
      varying vec2 sky;
      uniform float extent;
      void main(){
        sky=position.xy*extent;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 sky;
      float hash(vec2 p){
        vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float cloud(vec2 p){
        vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
          mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);
      }
      vec3 stars(vec2 p,float density){
        vec2 cell=floor(p);
        float a=hash(cell);
        vec2 q=fract(p)-.17-.66*vec2(hash(cell+1.),hash(cell+7.));
        float d=length(q),r=max(.014,fwidth(p.x)*.45);
        float sparkle=smoothstep(.975,1.,a);
        float intensity=1.-smoothstep(0.,r+sparkle*.048,d);
        intensity+=sparkle*.37*exp(-13.*d);
        return mix(vec3(.43,.65,1.),vec3(1.,.77,.48),hash(cell+3.))*intensity*step(density,a);
      }
      void main(){
        vec2 p=sky;
        float noise=.56*cloud(p*4.)+.29*cloud(p*11.)+.15*cloud(p*31.);
        float dust=abs(p.y-.52*p.x-.52+.33*(noise-.5));
        float lane=exp(-7.*dust);
        vec3 color=vec3(.003,.008,.024)+vec3(.009,.023,.058)*noise;
        color+=lane*noise*noise*vec3(.36,.23,.42);
        color+=stars(p*24.,.47)+stars(p*53.,.77)*(.18+lane);
        color+=vec3(.075,.03,.004)*exp(-3.*length(p));
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`,
  });
  part(hub, new T.CircleGeometry(1, 96), sky, 0, 0, 0);
  const brass = metal(0xcd8841, 0.47, 0.32),
    key = lit(0xffca80);
  const rim = group(hub);
  for (const [radius, tube] of [
    [1, 0.015],
    [0.958, 0.003],
    [0.935, 0.006],
  ])
    part(
      rim,
      new T.TorusGeometry(radius, tube, 6, 96),
      radius === 0.958 ? key : brass,
      0,
      0,
      0.015,
    );
  bake(rim, "compact");
  const grid = group(parent, 0, 0, -1.047);
  for (const r of [1.03, 1.08, 1.49, 1.52, 2.38]) {
    const arc = part(
      grid,
      new T.TorusGeometry(r, 0.005, 6, 96),
      brass,
      0,
      0,
      0,
    );
    arc.scale.y = 0.85;
  }
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    const rod = part(
      grid,
      new T.BoxGeometry(0.012, 1.42, 0.012),
      brass,
      -1.73 * Math.sin(a),
      1.73 * Math.cos(a),
      0,
    );
    rod.rotation.z = a;
    part(
      grid,
      new T.OctahedronGeometry(0.022),
      key,
      -1.49 * Math.sin(a),
      1.49 * Math.cos(a) * 0.85,
      0.014,
    );
  }
  bake(grid, "compact");
  // The field stop is a backdrop. Hidden meshes still receive Three rays.
  for (const layer of [hub, grid])
    layer.traverse((o) => {
      o.raycast = () => {};
    });
  return (focus: number, outer: number) => {
    // Keep the opening behind the carriage, clear of the outermost planet.
    const f = T.MathUtils.smoothstep(focus, 0.08, 0.99);
    hub.visible = grid.visible = f > 0;
    const radius = 0.56 + f * (outer - 0.56);
    extent.value = radius;
    hub.scale.set(radius, radius, 1);
    grid.scale.setScalar(0.2 + 0.8 * f);
    grid.rotation.z = 0.46 * (1 - f);
  };
}
// Keep the axial spin continuous, including a return across topic zero.
export function* assembleDial(dial: T.Group, count: number, initial = -0.25) {
  const rotate = yield* orrerySteps(dial, count);
  const period = Math.max(1, count);
  let rest = initial,
    previous = rest;
  return {
    park() {
      rest = previous;
      return rest;
    },
    turn(seconds: number, focus: number, position?: number) {
      const drift = rest + seconds * 0.16;
      const target = closestTurn(drift, position ?? 0, period);
      previous = closestTurn(
        previous,
        drift + (target - drift) * focus,
        period,
      );
      rotate(previous);
      return previous;
    },
  };
}

export function telescope(model: T.Group, cradle: T.Group, count: number) {
  const dial = group(model);
  const motion = assembly(assembleDial(dial, count)).finish();
  const open = canopy(cradle);
  return (
    seconds: number,
    focus: number,
    position: number | undefined,
    outer: number,
  ) => {
    motion.turn(seconds, focus, position);
    dial.rotation.x = pitch + 0.15 * (1 - focus);
    dial.scale.setScalar(0.105 + (dialScale - 0.105) * focus);
    open(focus, outer);
  };
}
