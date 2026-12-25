import { poolWaves, waveField } from "./pool-waves";
import type { Position } from "./movement";
import { waterGarden } from "./water-garden";
import * as T from "three";
import { fixLocal } from "./parts";
import { pondFish } from "./pond-fish";
import { solarImage, solarProjection } from "./archive-sun";

const level = 0.025;
const tau = 2 * Math.PI;

// Reflect the axis of the machine analytically. No mirror camera, offscreen
// pass or environment map. The fine light pattern fades below pixel size.
const waterVertex = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
const waterFragment = /* glsl */ `
  varying vec3 vWorld;
  uniform float phase;
  uniform vec2 lighting;
  uniform sampler2D contact;
  ${solarProjection}
  ${waveField}
  void main() {
    vec2 p = vWorld.xz;
    float r = length(p);
    float footprint = max(length(dFdx(p)), length(dFdy(p)));
    // Filter the three scales separately. At a grazing angle a pixel
    // can span several bright filaments while the large swell still reads.
    float detail = 1. - smoothstep(.009, .052, footprint);
    float chop = 1. - smoothstep(.084, .198, footprint);
    vec2 swell = sin(vec2(p.x * 4.1 + p.y * 3.7, p.x * 2.7 - p.y * 5.)
                    + vec2(phase, -phase * 2.));
    swell *= 1.-smoothstep(.15,.6,footprint);
    vec2 wave=vec2(0.);
    if(chop>0.){
      vec2 q = p + .078 * swell + .035 * sin(p.yx * 10. + phase);
      wave = chop * sin(q * vec2(13., 17.) + q.yx * 5. - phase * 3.);
    }
    vec4 pulse=disturbance(p);
    vec2 slope=swell+wave+1.92*pulse.xy;
    vec3 normal = normalize(vec3(.053*slope.x,1.,.053*slope.y));
    vec3 eye = normalize(cameraPosition - vWorld);
    vec3 ray = reflect(-eye, normal);

    // Trace the reflected ray to its closest approach to the central beam.
    float rr=dot(ray.xz,ray.xz);
    float pr=dot(p,ray.xz);
    float t=clamp(-pr/max(.001,rr),0.,10.);
    float miss=length(p+ray.xz*t);
    float h=solarDisc.x-vWorld.y;
    float beam=(1.-smoothstep(.09,.82,miss))*(1.-smoothstep(h-.46,h+.18,ray.y*t));
    // Both images bend with the same waves. Broaden the solar limb
    // before it becomes smaller than a pixel at the far bank.
    float gap=solarMiss(r*r,-pr,ray.y,h);
    float sun2=solarDisc.y*solarDisc.y;
    float blurDisc=min(.73,.22+footprint*3.);
    float discImage=1.-smoothstep(sun2-blurDisc,sun2+blurDisc,gap);
    float fresnel=clamp(1.-dot(eye,normal),0.,1.);
    fresnel*=fresnel;
    fresnel*=fresnel;
    vec3 sky = mix(vec3(.088, .48, .67), vec3(.53, .84, 1.),
                   smoothstep(-.1, .28, ray.y));
    float depth = smoothstep(3., 3.55, r) * (1. - smoothstep(4.19, 4.65, r));
    vec3 water = mix(vec3(.003, .077, .13), vec3(.01, .49, .52),
                     depth * (.78 + .22 * swell.y));
    vec3 shade = vec3(1.) - vec3(.28,.49,.34)*lighting.x - vec3(.91,.82,.6)*lighting.y;
    sky = sky * (1. - lighting.x - lighting.y)
        + vec3(1., .34, .12)*lighting.x + vec3(.021,.07,.17)*lighting.y;
    water = mix(water*shade, sky, .07 + .42 * fresnel);
    // Interference of two short wave trains refracts the surface
    // highlights onto the pool bed. Fade the fine lines in the distance.
    // Broaden a subpixel crest while conserving its integrated light.
    // Use the world footprint computed before this branch. No derivatives
    // inside divergent control flow, including the far edge of the pool.
    float ribbon=0., sparkle=0.;
    if(detail>0.){
      vec2 bed=p+.42*normal.xz+.045*swell;
      vec3 cells=sin(vec3(bed.x,bed.y,dot(bed,vec2(.72,.67)))*24.+wave.xyx-phase);
      vec3 crossWave=cos(vec3(bed.y,bed.x,dot(bed,vec2(-.81,.56)))*32.-wave.yxy+phase);
      float field=cells.x+cells.y+.62*cells.z+.59*crossWave.z;
      float blur=footprint*14.*mix(.25,1.,smoothstep(.001,.014,footprint));
      ribbon=(1.-smoothstep(.025,.17+blur,abs(field)))*(.195/(.195+blur));
      float second=(1.-smoothstep(.05,.32+blur,abs(crossWave.x+crossWave.y-.71*cells.z)))*(.37/(.37+blur));
      water+=vec3(.31,.53,.43)*shade*detail*depth*(ribbon*(.62+.45*wave.x)+second*.43);
      float glint=wave.x-wave.y+.34*sin(43.*p.y-61.*p.x+phase*3.);
      sparkle=detail*smoothstep(1.94-blur*.25,2.33+blur*.25,glint-.35*pulse.x);
    }
    // Carry the average glow beyond the last resolved filament.
    water+=vec3(.018,.031,.025)*shade*depth*(1.-detail);
    // Project the actual circular railing into the ripples.
    rr=max(.01,rr);
    float rimDistance=(sqrt(max(0.,pr*pr+rr*(4.74*4.74-r*r)))-pr)/rr;
    vec2 rim=p+ray.xz*rimDistance;
    // Fold 24 posts without a longitude or a trigonometric seam.
    // sin(12a) = 3 sin(4a) - 4 sin(4a)^3.
    vec2 unit=normalize(rim);
    float four=4.*unit.x*unit.y*(unit.y*unit.y-unit.x*unit.x);
    float postDistance=abs(four*(3.-4.*four*four));
    float railY=rimDistance*ray.y;
    float blurY=min(.48,.42*fwidth(railY));
    float rail=(1.-smoothstep(.04,.14+blurY,abs(railY-1.155)))*(.18/(.18+blurY));
    // Finite arc width avoids flicker at the azimuth seam.
    float blurX=min(.66,1.25*length(fwidth(rim)));
    float post=(1.-smoothstep(.08,.24+blurX,postDistance))*(.32/(.32+blurX));
    float reflection=smoothstep(.02,.22,railY)*(1.-smoothstep(1.08,1.24,railY));
    water=mix(water,vec3(.018,.04,.066),reflection*post*(.23+.6*fresnel));
    water=mix(water,vec3(.8,.42,.11)*shade,rail*(.29+.41*fresnel));
    water+=vec3(.4,.65,.62)*max(0.,pulse.z)*shade;
    vec3 sun = normalize(vec3(-16., 24., -9.));
    float shine = 0.;
    float facing = dot(ray,sun);
    if(facing>.90)shine=pow(min(facing,1.),86.);
    water += vec3(1., .92, .69) * shade * (shine + sparkle * (.14 + .87 * detail));
    water = mix(water, vec3(1.22, .56, .083), beam * (.54 + .29 * wave.y));
    water += vec3(1., .76, .28) * beam * sparkle;
    water += vec3(1.42,.74,.19)*discImage*(.76+.21*wave.x)
           + vec3(.39,.117,.017)/(1.+1.92*gap);
    // Leave the submerged meshes visible through the clear centre,
    // with stronger reflections near grazing incidence and in sun glints.
    float clear=depth*(1.-.93*fresnel)*(1.-.72*max(beam,discImage));
    float shadow=texture2D(contact,p*.1+.5).r;
    water*=1.-shadow*vec3(.86,.69,.65);
    // Preserve mean coverage instead of exposing the bed abruptly at range.
    float flecks=mix(.057,.17*ribbon,detail);
    float opacity=1.-.72*clear*(1.-clamp(shine+sparkle*.62+shadow*.76+flecks+.51*abs(pulse.z),0.,1.));
    gl_FragColor = vec4(water, opacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function reflectingPool(
  scene: T.Scene,
  land: T.Group,
  disc = solarImage().disc,
) {
  const waves = poolWaves();
  const lighting = { value: new T.Vector2() };
  const phase = { value: 0 };
  const { flowers, shadow } = waterGarden(
    land,
    level,
    phase,
    lighting,
    waves.uniforms,
  );
  const koi = pondFish(scene, level, lighting, waves.uniforms);
  const water = new T.Mesh(
    new T.RingGeometry(3.01, 4.62, 96)
      .rotateX(-Math.PI / 2)
      .deleteAttribute("normal")
      .deleteAttribute("uv"),
    new T.ShaderMaterial({
      uniforms: {
        ...waves.uniforms,
        phase,
        lighting,
        contact: { value: shadow },
        solarDisc: disc,
      },
      transparent: true,
      depthWrite: true,
      vertexShader: waterVertex,
      fragmentShader: waterFragment,
    }),
  );
  water.position.y = level;
  fixLocal(water);
  // Draw through the submerged layer before the glass handrail.
  water.name = "Lily pool";
  water.renderOrder = -10;
  scene.add(water);
  function advance(dt: number, reduce: boolean, landing?: Position) {
    if (reduce || !Number.isFinite(dt) || dt <= 0) return;
    phase.value = (phase.value + dt * 0.56) % tau;
    waves.tick(dt, landing);
    koi.advance(dt);
  }
  function illuminate(d: number, n: number) {
    lighting.value.set(d, n);
  }
  return Object.assign(advance, {
    illuminate,
    clip: koi.clip,
    material: water.material,
    fish: koi.material,
    flowers,
  });
}
