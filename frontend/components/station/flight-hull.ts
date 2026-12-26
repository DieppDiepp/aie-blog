import * as T from "three";
import { dockMotion, dockTools, dockPaint, dockSheet } from "./dock-finish";
import { panelCoordinates } from "./skyline-panels";
import { compassDeck } from "./compass-deck";
import { gardenGlass, gardenReflection, winterTerraces } from "./garden-glass";
import { instanceUpdates } from "./instance-updates";
import { flowerBed } from "./ship-layout";
import { bridges } from "./archipelago";
import { deckY, islandRadius } from "./deck-bounds";
import { terrainHeight } from "./terrain";
import { surfaceNormals } from "./float-xyz";
import { sampleSky, type skyLighting } from "./glazing";

// Cross section of the ship, working down from the planted lip. The
// hard chines, sunken observation gallery and cooling slots are geometry,
// so the silhouette and the shadows in the reveals survive a side view.
// radius, height, finish of the following strip
const plating = [
  [30.5, -0.68, 6],
  [35.12, -0.68, 2],
  [35.42, -0.82, 6],
  [35.24, -1.36, 3],
  [34.86, -1.59, 4],
  [34.77, -2.9, 3],
  [35.21, -2.98, 6],
  [35.31, -3.14, 1],
  [34.13, -4.55, 0],
  [33.88, -4.66, 5],
  [33.1, -5.56, 2],
  [32.9, -5.72, 11],
  [29, -8.4, 3],
  [28.68, -8.58, 11],
  [23.8, -12, 0],
] as const;
// The narrow spars need one warm reveal rather than the three belts on
// the full ship. Preserve the six longitudinal stations and outline.
const sparProfile = [0, 1, 2, 3, 4, 5, 7, 9, 11, 14].map((i) => plating[i]);
// The collar flares through the last row of the 48-sided shell. The
// smaller engine needs only 24 bearings and closes at the old rock tip.
// Keep these pieces off the central collars surrounding the archive shaft.
const driveProfile = [
  [23.6, -11.44, 2],
  [24.54, -12.24, 5],
  [22.95, -13.87, 11],
  [16.1, -17.15, 3],
  [15.92, -17.94, 11],
  [7.18, -22.65, 2],
  [0, -24, 0],
] as const;
const tau = 2 * Math.PI;
const steps = 6;
// Each sector has independent vertices at the creases but shares them
// along the arc. A secondary sweep forms both fairings of each bridge.
function section(part: "shell" | "spar" | "drive") {
  const bridge = part === "spar",
    drive = part === "drive";
  const points: number[] = [],
    texture: number[] = [],
    normals: number[] = [],
    indices: number[] = [];
  const profile = bridge ? sparProfile : drive ? driveProfile : plating;
  for (let j = 0; j < profile.length - 1; j++) {
    // Use the slope of the lathed profile on both sides of a sector
    // seam. Face averages there would break the reflected sky every 45°.
    const run = profile[j + 1][0] - profile[j][0];
    const drop = profile[j][1] - profile[j + 1][1];
    const scale = 127 / Math.hypot(run, drop);
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const a = (u * tau) / (drive ? 4 : 8);
      const sn = Math.sin(a),
        cs = Math.cos(a);
      const start = points.length / 3;
      for (let k = 0; k < 2; k++) {
        const [r, y] = profile[j + k];
        // A single triangle per terminal bay. The final endpoint has
        // no following triangle, so it needs no copy of the apex.
        if (r === 0 && i === steps) break;
        if (bridge) {
          const curve = Math.sin(Math.PI * u);
          const half = 1.5 + 0.16 * (r - 32) + 2.7 * (1 - curve) ** 2;
          points.push(
            half,
            -1.86 + 0.48 * y - 2.68 * (1 - curve) ** 2,
            34 - 27 * u,
          );
        } else {
          points.push(r * sn, y, r * cs);
          normals.push(
            Math.round(scale * drop * sn),
            Math.round(scale * run),
            Math.round(scale * drop * cs),
          );
        }
        // Exact sixths of a panel and a strip code fit in two bytes.
        texture.push(i * (bridge ? 5 : 6), profile[j][2] * 2 + k);
      }
      if (i) {
        indices.push(start - 2, start - 1, start);
        if (profile[j + 1][0] !== 0) indices.push(start, start - 1, start + 1);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  g.setAttribute("uv", new T.Uint8BufferAttribute(texture, 2));
  g.setIndex(indices);
  if (bridge) surfaceNormals(g, 8);
  else g.setAttribute("normal", new T.Int8BufferAttribute(normals, 3, true));
  g.computeBoundingBox();
  return g;
}

// A rotated local box fills the space beside a diagonal bridge and
// inside a curved hull. Fit two world boxes to the actual strips once.
// Share the middle column so even triangles crossing the join are covered.
type SectionBounds = [T.Box3, T.Box3?];
function sectionBounds(
  geometry: T.BufferGeometry,
  pose: T.Matrix4,
): SectionBounds {
  const left = new T.Box3(),
    right = new T.Box3();
  const p = new T.Vector3();
  const positions = geometry.attributes.position;
  const middle = Math.floor(steps / 2);
  for (let i = 0; i < positions.count; i++) {
    p.fromBufferAttribute(positions, i).applyMatrix4(pose);
    const column = (i >> 1) % (steps + 1);
    if (column <= middle) left.expandByPoint(p);
    if (column >= middle) right.expandByPoint(p);
  }
  // The GPU reads single-precision instance transforms.
  return [left.expandByScalar(0.0001), right.expandByScalar(0.0001)];
}

// Where the eye is over a continuous island floor, even in-frustum
// plating can be entirely below the opaque terrain. Never use the plaza
// as a blocker: its central shaft and the gaps beside bridges are open.
export function islandScreen() {
  const radius = islandRadius - 0.2;
  const plane = deckY - 0.01;
  let x = 0,
    z = 0,
    dx = 0,
    dz = 0,
    height = 0;

  function exposed(box: T.Box3) {
    const depth = plane - box.max.y;
    if (depth <= 0) return true;
    // Project the top rectangle onto the floor. Lower points project
    // between it and the eye's footprint, both inside the same convex
    // disc. Use the most distant corner without dividing per box.
    const u = dx * depth,
      v = dz * depth;
    const farX = Math.max(
      Math.abs(u + height * (box.min.x - x)),
      Math.abs(u + height * (box.max.x - x)),
    );
    const farZ = Math.max(
      Math.abs(v + height * (box.min.z - z)),
      Math.abs(v + height * (box.max.z - z)),
    );
    return farX * farX + farZ * farZ >= (radius * (height + depth)) ** 2;
  }

  return (camera: T.Camera) => {
    if (!(camera instanceof T.PerspectiveCamera)) return;
    const m = camera.matrixWorld.elements,
      p = camera.projectionMatrix.elements;
    height = m[13] - plane;
    if (height <= 0) return;
    // Enclose the entire near plane, including off-axis photo lenses.
    // A slope under 1.5 means terrain clearance changes by < 2 metres
    // per metre along any ray. Leave room for packed floor vertices.
    const near =
      camera.near *
      Math.sqrt(
        1 +
          ((1 + Math.abs(p[8])) / p[0]) ** 2 +
          ((1 + Math.abs(p[9])) / p[5]) ** 2,
      );
    if (near >= radius) return;
    for (const { site } of bridges) {
      x = site.x;
      z = site.z;
      dx = m[12] - x;
      dz = m[14] - z;
      if (dx * dx + dz * dz >= (radius - near) ** 2) continue;
      if (height > 0.04 + near * 2 + terrainHeight(m[12], m[14]))
        return exposed;
      return;
    }
  };
}

// Rebuild only the visible prefix when a sector enters or leaves the
// lens. The island transforms never move relative to the walking deck.
export function shipSections(
  scene: T.Scene,
  geometry: T.BufferGeometry,
  paint: T.ShaderMaterial,
  poses: T.Matrix4[],
  name: string,
  bounds: (
    geometry: T.BufferGeometry,
    pose: T.Matrix4,
  ) => SectionBounds = sectionBounds,
) {
  const hull = new T.InstancedMesh(geometry, paint, poses.length);
  hull.name = name;
  hull.frustumCulled = false;
  // Fill depth with the walking deck (90) before shading the metal
  // underneath, then leave the sky (100) last. Falls blend over clouds.
  hull.renderOrder = paint.transparent ? -4 : 95;
  hull.matrixAutoUpdate = false;
  scene.add(hull);
  const boxes = poses.map((m) => bounds(geometry, m));
  const visible = new Int32Array(poses.length).fill(-1);
  hull.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const update = instanceUpdates(hull.instanceMatrix);
  hull.count = 0;
  hull.visible = false;
  return (lens: T.Frustum, exposed?: (box: T.Box3) => boolean) => {
    let count = 0,
      first = poses.length,
      last = -1;
    for (let i = 0; i < boxes.length; i++) {
      const [left, right] = boxes[i];
      if (
        (!lens.intersectsBox(left) || (exposed && !exposed(left))) &&
        (!right || !lens.intersectsBox(right) || (exposed && !exposed(right)))
      )
        continue;
      // Retain the authored order for translucent waterfalls. Slots
      // beyond a shortened draw still contain the previous transforms.
      if (visible[count] !== i) {
        hull.setMatrixAt(count, poses[i]);
        visible[count] = i;
        first = Math.min(first, count);
        last = count;
      }
      count++;
    }
    hull.visible = count > 0;
    hull.count = count;
    update(first, last);
  };
}

// Both programs use the same panels, sky, slab finish and gallery.
// Keep the garden's leaf projection and the hangar's moving hardware
// out of each other's pixel programs, even on a wide cinematic lens.
export function hullPaint(
  uniforms: T.ShaderMaterial["uniforms"],
  district: "gardens" | "dock",
) {
  const gardens = district === "gardens";
  return new T.ShaderMaterial({
    name: gardens ? "Winter garden and sails" : "Hull and service dock",
    // Use the same view depth and daylight fog as the trees planted
    // on these terraces, including the longer sightline during a flight.
    fog: true,
    uniforms: { ...uniforms, ...T.UniformsUtils.clone(T.UniformsLib.fog) },
    defines: gardens ? { GARDEN_DECK: 1 } : {},
    vertexShader: /* glsl */ `
 #include <fog_pars_vertex>
 varying vec3 world,N;
 varying vec2 panel;
 uniform float journey;
 ${panelCoordinates}
 ${gardens ? sampleSky + gardenReflection : dockMotion}
 void main(){
  panel=panelCoordinates(uv);
  world=(instanceMatrix*vec4(position,1.)).xyz;
  mat3 axes=mat3(instanceMatrix);
  N=axes*(normal/vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2])));
  ${gardens ? "skyFill=winterSky(panel,world,N);" : "dockPose(world,N,panel,journey);"}
  vec4 mvPosition=viewMatrix*vec4(world,1.);
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
 }`,
    fragmentShader:
      sampleSky +
      /* glsl */ `
 uniform float journey;
 #include <fog_pars_fragment>
 uniform sampler2D strata;
 varying vec3 world,N;
 varying vec2 panel;
 const vec3 gold=vec3(1.,.38,.078);

 // Box coverage for an isolated line and a repeating pattern. Include
 // the neighbouring stripe at cell edges. Once a pixel spans a whole
 // period its coverage is exactly 2*w, independent of camera phase.
 float strip(float d,float w,float aa){
   // Clip the overlap in panel units, then normalise only once.
   return clamp(w+aa-abs(d),0.,2.*min(w,aa))*(.5/aa);
 }
 float repeatLine(float d,float w,float aa){
   float r=min(.5,aa);
   float overlap=clamp(w+r-abs(d),0.,2.*min(w,r));
   return (overlap+max(0.,w+r+abs(d)-1.))*(.5/r);
 }

 ${gardens ? gardenGlass + compassDeck : dockTools}
 vec3 gallery(vec2 pane,vec2 aa,vec3 n,vec3 view,vec3 ray){
   vec2 p=vec2(3.*pane.x,1.-pane.y);
   vec2 offset=vec2(dot(view,vec3(n.z,0.,-n.x)),view.y)/max(.3,dot(n,view));
   // Deep ceiling cans and a closer handrail move behind fixed mullions.
   vec2 wall=p-.43*offset;
   float bay=abs(fract(wall.x)-.5);
   float wear=.68+.31*cos(7.54*floor(wall.x))*(1.-smoothstep(.04,.23,aa.x));
   float lamp=strip(wall.y-.78,.046,aa.y)*repeatLine(bay,.21,3.*aa.x);
   float rail=strip(p.y-.18*offset.y-.29,.019,aa.y);
   float post=repeatLine(.5-bay,.086,3.*aa.x);
   float shelf=strip(p.y-.18*offset.y-.325,.009,aa.y);
   vec3 room=vec3(.006,.016,.031)+gold*wear*
     (.21*(1.-smoothstep(.05,.72,abs(wall.y-.6)))+1.83*lamp+.029);
   room*=1.-.83*max(post,rail);
   room+=gold*.27*shelf;
   float rim=1.-clamp(dot(n,view),0.,1.);
   vec2 coord=skyProjection(ray);
   vec3 glass=skyColor(coord)*vec3(.28,.55,.74)*(.16+.66*rim*rim);
   float bar=repeatLine(fract(p.x+.5)-.5,.031,3.*aa.x);
   float edge=min(p.y,1.-p.y);
   float seal=strip(edge-.054,.014,aa.y);
   float transom=strip(p.y-.807,.012,aa.y);
   float frame=max(bar,transom);
   float lintel=1.-.56*smoothstep(.72,.99,p.y);
   return (room+glass*lintel)*smoothstep(.01,.11,edge)*(1.-.93*frame)
      +gold*(.16*seal+.036*frame);
 }

 void main(){
  vec3 n=normalize(N);
  vec3 eye=cameraPosition-world;
  vec3 view=normalize(eye);
  vec3 ray=reflect(-view,n);
  float kind=floor(panel.y*.5+.1);
  float v=panel.y-2.*kind;
  float u=panel.x;
  vec2 aa=clamp(.6*fwidth(panel),vec2(.001),vec2(.5));
  float dx=fract(u+.5)-.5;
  float edge=min(v,1.-v);
  float groove=repeatLine(dx,.006,aa.x);
  float frame=smoothstep(.01,.09,edge);
  vec3 sunDir=normalize(vec3(-16.,24.,-9.));
  float sun=max(.0,dot(n,sunDir));
  // Fixed exponent shared by the hull panels and glass.
  float spot=max(.0,dot(ray,sunDir));
  float fourth=spot*spot;
  fourth*=fourth;
  float twelfth=fourth*fourth*fourth;
  float glint=twelfth*twelfth;
  glint*=glint;
  vec3 light=skyWeights.x*vec3(1.,.93,.83)+skyWeights.y*vec3(.97,.55,.32)+skyWeights.z*vec3(.12,.22,.45);
  vec3 shell=vec3(.041,.054,.074);
  vec3 glow=vec3(0.);
  if(kind==10.){
    // Moss and loose petals in the two planted shoulders. Use the deck
    // aggregate for highlights and the slow strata for pools of sunlight.
    // Only the exposed soil pays for this lookup. Soften contact at the
    // trunk and below the ring of low foliage where it meets the soil.
    vec2 patchUV=2.*vec2(u,v)-1.;
    float r2=dot(patchUV,patchUV);
    vec4 lichen=texture2D(strata,world.xz*.91);
    float grain=lichen.r-.55;
    float dapple=smoothstep(.34,.9,lichen.r+.23*(lichen.a-.5));
    float root=smoothstep(.008,.118,r2+.023*grain);
    float shrubs=smoothstep(.035,.25,abs(r2-.325+grain*.18));
    float border=1.-.6*smoothstep(.72,.98,r2);
    // A short umbra from the trunk follows the noon key light.
    vec2 foot=patchUV*vec2(${flowerBed.soilX.toFixed(4)},${flowerBed.soilZ.toFixed(4)});
    vec2 along=normalize(vec2(16.,9.));
    float axis=clamp(dot(foot,along),0.,1.6);
    vec2 distanceToTrunk=foot-along*axis;
    float penumbra=smoothstep(.007,.14+.26*axis,dot(distanceToTrunk,distanceToTrunk));
    vec3 green=mix(vec3(.018,.062,.021),vec3(.23,.332,.055),dapple);
    vec3 soil=mix(vec3(.086,.038,.016),green,root);
    float petal=1.-smoothstep(.055,.142,lichen.a);
    soil=mix(soil,vec3(1.,.25,.048),petal);
    shell=soil*(.3+.7*shrubs)*(.43+.57*root)*border*(1.-.51*(1.-skyWeights.z)*(1.-penumbra));
    groove=0.;
    frame=1.;
    glint=0.;
  }else if(kind==1. || kind==6.){
    // Satin paint, runoff along the seams and the return of the lip.
    vec2 site=world.xz+world.y*vec2(.49,.73);
    vec4 grain=texture2D(strata,vec2(site.x+site.y*.67,world.y*.26-site.y*.15));
    float dirt=(grain.r-.5)*.17+(grain.a-.54)*.11;
    float joint=repeatLine(dx,.017,aa.x);
    shell=vec3(.91,.84,.73)*(.97+dirt-.14*joint+.034*cos(3.14159*u));
    if(kind==1.){
      float gasket=strip(v-.83,.009,aa.y);
      float catchPlate=strip(abs(dx)-.052,.025,aa.x)*strip(v-.72,.021,aa.y);
      shell*=1.-.49*gasket-.69*catchPlate;
      // One flight mark per sector, only on the long service panels.
      float x=u-.11*v;
      float slash=repeatLine(fract(x*9.)-.5,.267,(aa.x+.11*aa.y)*9.);
      float logo=strip(x-2.27778,.16667,aa.x+.11*aa.y)*strip(v-.455,.275,aa.y);
      shell=mix(shell,vec3(.94,.142,.026),slash*logo);
    }else if(n.y>.999 && abs(world.y+.68)<.005){
      // The four level planting shelves lie between radii 30.5 and 35.12.
      // Shade the inner return under the bank, keeping the outer rim
      // sunlit. Reuse the existing satin grain at the edge of the wash.
      float openSky=smoothstep(.4,.91,v+(.5-grain.r)*.11);
      float occlusion=.24+.76*openSky;
      shell*=occlusion;
      glint*=occlusion;
    }
  }else if(kind==2.){
    shell=vec3(.62,.26,.076)*(.57+.57*v);
    glow=gold*.3*strip(v-.86,.042,aa.y);
  }else if(kind==3.){
    float lamp=strip(v-.56,.126,aa.y);
    float gap=repeatLine(dx,.041,aa.x);
    glow=gold*(.21*frame+1.67*lamp)*(1.-.92*gap);
  }else if(kind==4.){
    glow=gallery(vec2(u,v),aa,n,view,ray);
    shell*=.28;
  }else if(kind==5.){
    float vent=repeatLine(fract(4.*u)-.5,.24,4.*aa.x);
    float pulse=pow(.5+.5*cos(world.z*.81-journey*6.2831853),4.);
    float fin=repeatLine(fract(5.*v)-.5,.28,5.*aa.y);
    glow=gold*vent*frame*(.1+1.16*pulse)*(.13+.87*fin);
  }else if(kind==11.){
    // Recessed graphite engine bays. Low raking light catches the
    // champagne ribs and the cables running between banks of radiators.
    float bay=abs(dx);
    float flange=strip(bay,.116,aa.x);
    float rim=strip(bay-.084,.011,aa.x);
    float sleeve=strip(bay,.052,aa.x)*strip(v-.49,.29,aa.y);
    float ribs=repeatLine(fract(v*7.)-.5,.14,7.*aa.y);
    float vent=strip(v-.48,.322,aa.y)*strip(bay-.295,.136,aa.x);
    float brace=strip(v-.835,.035,aa.y);
    float pipe=strip(bay-.158,.018,aa.x);
    float seam=strip(v-.123,.014,aa.y);
    vec3 brass=vec3(.57,.284,.105);
    vec3 steel=mix(vec3(.027,.04,.064),vec3(.176,.192,.219),flange);
    shell=mix(steel,brass,.57*max(pipe,brace));
    shell*=1.-.73*max(sleeve,vent);
    shell+=brass*(.94*rim+.19*ribs*vent);
    // A slow amber pulse moves aft with the ship. Follow the existing
    // travel clock, which also freezes the water in reduced motion.
    float passing=.5+.5*cos(world.z*.47-6.2831853*journey);
    float heat=passing*passing;
    glow=gold*((.10+.62*heat)*ribs*vent+.17*rim+.55*seam*(1.-flange));
    glow+=gold*.74*strip(bay,.03,aa.x)*strip(v-.6,.084,aa.y);
  #ifdef GARDEN_DECK
  }else if(kind==7. && u>1.5){
    // Recess the illuminated expansion joints between two rolled edges.
    float lip=strip(edge-.105,.067,aa.y);
    float bead=strip(edge-.142,.018,aa.y);
    float joint=repeatLine(dx,.022,aa.x);
    float washer=strip(abs(dx)-.052,.021,aa.x)*strip(edge-.25,.048,aa.y);
    float duct=strip(v-.5,.09,aa.y)*strip(dx,.265,aa.x);
    shell=mix(vec3(.98,.91,.76),vec3(.24,.132,.034),lip);
    shell*=1.-.61*joint-.84*washer-.85*duct;
    glow=gold*(.6*bead+1.88*strip(v-.5,.029,aa.y)*strip(dx,.21,aa.x)+.19*washer);
    frame=1.;
  }else if(kind==7.){
    // Flow lines on the tall vanes. u runs from the foot to the tip.
    float margin=min(v,1.-v);
    float flange=1.-smoothstep(.034,.063,margin);
    float seam=fract(u*9.+.5)-.5;
    float lap=repeatLine(seam,.008,9.*aa.x);
    // Recessed channels run up both edges of each foil. Two small
    // bronze fasteners straddle the vertical ends of each panel seam.
    float channel=strip(margin-.105,.018,aa.y);
    float bevel=strip(margin-.129,.006,aa.y);
    float stud=repeatLine(seam,.034,9.*aa.x)*strip(margin-.176,.026,aa.y);
    shell=mix(vec3(.96,.908,.79),vec3(.31,.173,.082),flange);
    shell*=.99-.32*lap-.24*(1.-smoothstep(.04,.22,u))+.03*cos(18.*v);
    shell=mix(shell,vec3(.28,.136,.054),max(.79*channel,stud));
    float mark=v+.91*u;
    float width=aa.y+.91*aa.x;
    float stripe=repeatLine(fract(6.*mark)-.5,.26,6.*width);
    float logo=strip(mark-.75,.25,width)*strip(u-.27778,.0475,aa.x);
    shell=mix(shell,vec3(.94,.126,.017),logo*stripe);
    glow=gold*strip(margin-.09,.009,aa.y)*(.29+skyWeights.z)+light*.24*bevel;
  }else if(kind==8.||kind>=12.){
    ${winterTerraces}
  #else
  }else if(kind==9.){
    ${dockPaint}
  #endif
  }
  float ambient=.44+.21*n.y;
  vec3 c=(shell*(ambient+.66*sun)+.46*glint)*light+glow;
  c*=(1.-.66*groove)*(.71+.29*frame);
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
  #include <fog_fragment>
 }`,
  });
}

export function flightHull(
  scene: T.Scene,
  sky: ReturnType<typeof skyLighting>,
  journey: { value: number },
  stone: T.DataTexture,
  leaves: T.Texture | null = null,
) {
  const sheet = dockSheet();
  const paint = hullPaint(
    {
      ...sky,
      journey,
      strata: { value: stone },
      orchard: { value: leaves },
      dockSheet: { value: sheet },
    },
    "dock",
  );
  paint.addEventListener("dispose", () => sheet.dispose());
  const rings: T.Matrix4[] = [],
    arms: T.Matrix4[] = [],
    engines: T.Matrix4[] = [];
  function wrap(x: number, z: number, r: number, h: number, y: number) {
    for (let j = 0; j < 8; j++)
      rings.push(
        new T.Matrix4()
          .makeRotationY((tau * j) / 8)
          .scale(new T.Vector3(r, h, r))
          .setPosition(x, y, z),
      );
  }
  for (const { site, x, z } of bridges) {
    wrap(site.x, site.z, 1, 1, 0);
    // Every second hull pose also orients a quarter of the engine.
    for (let i = rings.length - 8; i < rings.length; i += 2)
      engines.push(rings[i]);
    const az = Math.atan2(x, z);
    arms.push(new T.Matrix4().makeRotationY(az));
    arms.push(
      new T.Matrix4()
        .makeRotationY(az + Math.PI)
        .setPosition(41 * x, 0, 41 * z),
    );
  }
  // Two stepped collars below the well, outside the shaft camera.
  wrap(0, 0, 0.31, 0.68, -1);
  wrap(0, 0, 0.235, 0.65, -6);
  const decks = shipSections(
    scene,
    section("shell"),
    paint,
    rings,
    "Skyship hull",
  );
  const beams = shipSections(
    scene,
    section("spar"),
    paint,
    arms,
    "Bridge spars",
  );
  const drives = shipSections(
    scene,
    section("drive"),
    paint,
    engines,
    "Island drives",
  );
  return Object.assign(
    (lens: T.Frustum, exposed?: (box: T.Box3) => boolean) => {
      decks(lens, exposed);
      beams(lens, exposed);
      drives(lens, exposed);
    },
    { paint },
  );
}
