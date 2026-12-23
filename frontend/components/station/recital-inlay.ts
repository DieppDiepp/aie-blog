import * as T from "three";
import { legs, seatZ } from "./piano-case";

// A shallow bevel closes the 8 mm gap to the plaza. Share the lip
// vertices with the face. The enamel draw has no normal or UV buffer.
export function recitalDisc() {
  const sides = 72;
  const position = new T.BufferAttribute(new Float32Array((2 * sides + 1) * 3), 3);
  const index = new Uint16Array(9 * sides);
  position.setY(0, 0.008);
  for (let i = 0; i < sides; i++) {
    const a = 2 * Math.PI * i / sides;
    const x = Math.cos(a), z = -Math.sin(a);
    const j = 1 + 2 * i, k = 1 + 2 * ((i + 1) % sides);
    position.setXYZ(j, x * 1.733, 0.008, z * 1.733);
    position.setXYZ(j + 1, x * 1.738, 0, z * 1.738);
    index.set([0, j, k, j, j + 1, k, k, j + 1, k + 1], 9 * i);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", position);
  geo.setIndex(new T.BufferAttribute(index, 1));
  return geo;
}

// Map the lid's circle of fifths onto the stage. Measure the pixel in
// metres before folding the sectors, including the seam opposite C.
// A 6 mm fillet thinner than one pixel still contributes its coverage.
const marquetry = /* glsl */ `
  varying vec3 rosePoint, roseEye;
  uniform vec3 skyWeights;
  uniform int recitalNotes;
  float brassLine(float offset,float width,float pixel){
    float edge=width+.5*pixel;
    return clamp((edge-abs(offset))/pixel,0.,min(1.,2.*width/pixel));
  }
  vec3 recitalRose(vec2 p,vec2 dx,vec2 dy){
    float r=length(p);
    vec2 radial=p/max(r,.001);
    float pixel=max(.001,abs(dot(radial,dx))+abs(dot(radial,dy)));
    vec3 view=normalize(roseEye);
    float rim=1.-clamp(view.y,0.,1.);
    vec3 tint=vec3(.047,.092,.181)*skyWeights.x+vec3(.115,.047,.067)*skyWeights.y+
              vec3(.008,.024,.067)*skyWeights.z;
    // Soft pools under the casters and the bench remain when the sun sets.
    vec2 wheel=vec2(abs(p.x),p.y)-vec2(${legs[0][0]},${legs[0][1]});
    vec2 tail=p-vec2(${legs[2][0]},${legs[2][1]});
    vec2 foot=abs(vec2(p.x,p.y-(${seatZ})))-vec2(.265,.118);
    float gap=min(dot(foot,foot),min(dot(wheel,wheel),dot(tail,tail)));
    float uncovered=smoothstep(.38,1.56,r);
    float sheen=max(0.,dot(view,vec3(.77,.36,-.52)));
    sheen*=sheen;
    sheen*=sheen;
    vec3 enamel=tint*(.37+.7*uncovered+.84*rim*rim)+
                vec3(.26,.32,.42)*sheen*sheen*uncovered*(1.-.8*skyWeights.z);
    enamel*=.24+.76*smoothstep(0.,.038,gap);
    float accent=brassLine(r-.887,.003,pixel)*.27;
    vec3 brass=mix(vec3(.86,.49,.17),vec3(.45,.22,.061),skyWeights.z);
    if(r>1.22){
      float turn=atan(p.y,p.x==0.?.000001:p.x)*1.909859317;
      float sector=floor(turn+.5);
      float angle=abs(turn-sector);
      float arc=angle*.82;
      vec2 tangent=vec2(radial.y,-radial.x);
      float along=max(.001,abs(dot(tangent,dx))+abs(dot(tangent,dy)));
      // Four divisions per fifth. The twelve long spindles house opals.
      float tick=abs(fract(4.*angle+.5)-.5)*.205;
      float mark=brassLine(tick,.007,along)*brassLine(r-1.66,.022,pixel);
      float spine=brassLine(arc,.006,along)*brassLine(r-1.51,.19,pixel);
      float rings=brassLine(r-1.715,.01,pixel)+brassLine(r-1.622,.005,pixel)
                 +brassLine(r-1.465,.005,pixel);
      accent=max(max(mark,spine),rings);
      vec2 cut=vec2(arc,abs(r-1.545));
      float edge=cut.x+.59*cut.y;
      float aa=.5*(along+.59*pixel);
      float setting=1.-smoothstep(.073-aa,.073+aa,edge);
      float opal=1.-smoothstep(.053-aa,.053+aa,edge);
      accent=max(accent,setting);
      int pitchBit=1<<((7*(int(sector)+12))%12);
      bool struck=(recitalNotes&pitchBit)!=0;
      bool echo=(recitalNotes&(pitchBit<<12))!=0;
      vec3 jewel=struck?vec3(.46,1.35,1.62):echo?vec3(.11,.44,1.):vec3(.026,.29,.41);
      float face=1.-smoothstep(-aa,aa,cut.x-.59*cut.y);
      enamel=mix(enamel,brass,clamp(accent,0.,1.));
      enamel=mix(enamel,jewel*(.62+.71*face),opal);
      if(struck||echo){
        float bloom=1.-smoothstep(.04,.29,edge);
        enamel+=jewel*bloom*bloom*.47;
      }
      return enamel;
    }
    return mix(enamel,brass,accent);
  }
`;

export function recitalInlay(
  material: T.MeshBasicMaterial,
  notes: T.IUniform<number>,
  weights: T.IUniform<T.Vector3> = new T.Uniform(new T.Vector3(1, 0, 0)),
) {
  material.customProgramCacheKey = () => "Recital marquetry";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.skyWeights = weights;
    shader.uniforms.recitalNotes = notes;
    shader.vertexShader = "varying vec3 rosePoint, roseEye;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
        #include <begin_vertex>
        rosePoint=position;
        roseEye=cameraPosition-(modelMatrix*vec4(position,1.)).xyz;`,
      );
    shader.fragmentShader = marquetry + shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `
      vec2 dx=dFdx(rosePoint.xz),dy=dFdy(rosePoint.xz);
      bool onPlinth=rosePoint.y<.02;
      if(onPlinth)outgoingLight=recitalRose(rosePoint.xz,dx,dy);
      #include <opaque_fragment>`,
    );
  };
}
