import * as T from "three";
import { align, quadrants, bays } from "./extraction";
import { bake, box, drum, group, lit, metal } from "./parts";
import { repeatAround } from "./bays";

// Four insulated feeds take the place of one column in each quadrant.
export function powerColumns(rack: T.Group, levels: readonly number[]) {
  const casing = metal(0x271e19, 0.75, 0.36);
  const brass = metal(0xe49b48, 0.81, 0.24);
  const white = lit(0xffe592);
  const shaft = new T.Group();
  const g = group(shaft);
  g.rotation.y = (-4 * Math.PI) / bays;
  box(g, casing, 0, 0, 3.91, 0.73, 1.86, 0.76);
  for (const side of [-1, 1]) {
    drum(g, brass, side * 0.308, 0, 4.37, 0.045, 1.86, 10);
    drum(g, casing, side * 0.224, 0, 4.36, 0.036, 1.85, 8);
    box(g, white, side * 0.188, 0, 4.38, 0.012, 1.64, 0.012);
    drum(g, casing, 0, side * 0.826, 4.34, 0.218, 0.213, 16);
    drum(g, brass, 0, side * 0.745, 4.34, 0.237, 0.052, 16);
    drum(g, white, 0, side * 0.714, 4.34, 0.194, 0.014, 14);
  }
  // Emissive column visible through a cage. A travelling wave follows the
  // extraction clock, so pausing, reversing and scrubbing all agree.
  const clock = { value: 0 };
  const beam = new T.ShaderMaterial({
    uniforms: { clock },
    vertexShader: `varying vec2 p;
  void main(){p=uv;gl_Position=projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);}`,
    fragmentShader: `varying vec2 p; uniform float clock;
  void main(){
    float x=abs(2.*p.x-1.);
    float band=sin(31.*p.y+clock*3.+p.x*5.);
    float spark=pow(max(0.,sin(156.*p.y-clock*6.+p.x*47.)*cos(p.x*39.+band)),4.);
    float tube=exp(-5.*x*x);
    float filament=pow(1.-x,6.)+0.56*exp(-520.*(x-.76)*(x-.76));
    vec3 c=vec3(.65,.18,.008)+tube*vec3(.43,.39,.04);
    c+=vec3(.98,.85,.43)*(filament+.25*spark+.06*band);
    c+=vec3(.62,.39,.09)*pow(.5+.5*sin(6.28*p.y+clock),7.);
    gl_FragColor=vec4(c,1.);
  }`,
  });
  const rod = new T.Mesh(new T.PlaneGeometry(0.334, 1.45), beam);
  rod.position.z = 4.45;
  g.add(rod);
  repeatAround(rack, quadrants, shaft, levels);
  // The additive halos are batched onto a single depth-tested plane mesh.
  const glow = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `varying vec2 p; void main(){ p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 p; void main(){
   float a=pow(max(0.,1.-abs(p.x)),2.)*(1.-smoothstep(.48,1.,abs(p.y)));
   gl_FragColor=vec4(1.,.43,.04,.52*a);
  }`,
  });
  const halos = group(rack);
  for (let i = 0; i < quadrants; i++) {
    const sector = group(halos);
    sector.rotation.y = (i * Math.PI * 2) / quadrants - (4 * Math.PI) / bays;
    for (const y of levels) {
      const lamp = new T.Mesh(new T.PlaneGeometry(1.7, 2.82), glow);
      lamp.position.set(0, y, 4.61);
      sector.add(lamp);
    }
  }
  bake(halos, "compact");
  return (ms: number) => {
    clock.value = ms * ((Math.PI * 2) / align);
  };
}
