import * as T from "three";
import { Finish } from "./pet-models";
import { sunProjection } from "./sun-pass";
import type { MeadowSun } from "./pet-shadows";

// Each rigid joint has an affine transform, even when an eyelid scales
// down. Store its three non-constant rows directly in the upload buffer.
// The index run and uniform window always describe the same animals.
export function petPalette(
  joints: T.Matrix4[],
  starts: number[],
  sun?: MeadowSun,
) {
  const packed = new Float32Array(joints.length * 12);
  const firstJoint = new T.Uniform(0);
  const articulation = new T.Uniform(packed);
  const windows = starts
    .slice(0, -1)
    .map((first, i) =>
      starts.slice(i + 1).map((end) => packed.subarray(12 * first, 12 * end)),
    );
  function select(first: number, last: number) {
    firstJoint.value = starts[first];
    articulation.value = windows[first][last - first];
  }
  function pose(index: number) {
    for (let i = starts[index]; i < starts[index + 1]; i++) {
      const m = joints[i].elements;
      for (let row = 0; row < 3; row++) {
        const k = i * 12 + row * 4;
        packed[k] = m[row];
        packed[k + 1] = m[row + 4];
        packed[k + 2] = m[row + 8];
        packed[k + 3] = m[row + 12];
      }
    }
  }
  // D3D11 ANGLE can translate even textureLod(sampler2DShadow, ...)
  // to SampleCmp, which is invalid in vs_5_0 (X4532). Interpolate the
  // projection and only the part of the key light a shadow can remove.
  const shadowVaryings = sun ? "varying vec3 shadeCoord,shadowLoss;" : "";
  const paint = new T.ShaderMaterial({
    lights: true,
    vertexColors: true,
    fog: true,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.lights),
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      articulation,
      firstJoint,
      ...(sun
        ? {
            shadowSlope: { value: sun.slope },
            shadeMap: { value: sun.shadeMap },
            sunStrength: sun.strength,
          }
        : {}),
    },
    vertexShader: `
      #include <common>
      #include <lights_pars_begin>
      ${
        sun
          ? sunProjection +
            `
        ${shadowVaryings}
        uniform float sunStrength;
      `
          : ""
      }
      #include <fog_pars_vertex>
      attribute vec2 joint;
      uniform int firstJoint;
      uniform vec4 articulation[${joints.length * 3}];
      flat out int finish;
      varying vec3 fur,local,light;
      varying vec3 facing;
      void main(){
        int j=3*(int(joint.x)-firstJoint);
        mat3x4 rows=mat3x4(articulation[j],articulation[j+1],articulation[j+2]);
        vec3 world=vec4(position,1.)*rows;
        vec4 mvPosition=modelViewMatrix*vec4(world,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
        vec3 n=normalize(normalMatrix*(vec4(normal,0.)*rows));
        // The well lamp is local to the hub. On the islands only the
        // sun, sky and fill reach the trail. Soft wrap for down and fur.
        vec3 bounce=ambientLightColor;
        #if NUM_HEMI_LIGHTS > 0
          bounce+=getHemisphereLightIrradiance(hemisphereLights[0],n);
        #endif
        vec3 key=vec3(0.);
        #if NUM_DIR_LIGHTS > 0
          for(int i=0;i<NUM_DIR_LIGHTS;i++){
            float cosL=dot(n,directionalLights[i].direction);
            key+=directionalLights[i].color*max(0.,.84*cosL+.16);
          }
        #endif
        ${
          sun
            ? `
          shadeCoord=projectPlaza(world);
          shadeCoord.z-=.003;
          shadowLoss=key*vec3(.78,.69,.5)*(sunStrength*RECIPROCAL_PI);
        `
            : ""
        }
        light=(bounce*1.30+key)*RECIPROCAL_PI;
        facing=n;
        finish=int(joint.y);
        // Once the lids meet, even the painted catchlight disappears.
        if(finish==${Finish.Jade} || finish==${Finish.Amber}){
          vec3 up=vec4(0.,1.,0.,0.)*rows;
          if(dot(up,up)<.14)finish=${Finish.Plain};
        }
        fur=color;
        local=position;
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      ${shadowVaryings}
      ${sun ? "uniform highp sampler2DShadow shadeMap;" : ""}
      flat in int finish;
      varying vec3 fur,local,light,facing;
      float spot(vec2 d,float size,float aa){
        return 1.-smoothstep(size-aa,size+aa,length(d));
      }
      void main(){
        vec3 n=normalize(facing);
        float rim=1.-abs(n.z);
        vec3 albedo=fur;
        vec2 p=vec2(abs(local.x),local.y);
        vec3 width=fwidth(local);
        float aa=max(.00035,max(max(width.x,width.y),width.z));
        float detail=1.-smoothstep(.002,.009,aa);
        vec3 gleam=vec3(0.);
        if(finish==${Finish.Jade} || finish==${Finish.Amber}){
          vec2 q=(p-vec2(.065,0.))/vec2(.023,.031);
          float d=length(q);
          float band=1.-smoothstep(.67,.92,d);
          bool jade=finish==${Finish.Jade};
          vec3 iris=jade ? vec3(.056,.64,.57) : vec3(.87,.36,.066);
          float pupil=smoothstep(.36,.48,length(q*vec2(jade?1.65:1.,.78)));
          float fire=band*pupil*smoothstep(.54,1.87,1.-q.y);
          albedo+=iris*fire;
          gleam=.38*iris*fire+vec3(.014,.023,.055)*(1.-pupil);
          gleam+=vec3(.62,.88,1.)*detail*spot(q-vec2(.34,-.36),.112,.057+aa*28.);
        }else if(finish==${Finish.Spark}){
          gleam+=vec3(.87,.95,1.);
        }else if(detail>0.){
          if(finish==${Finish.Stripes} || finish==${Finish.Saddle}){
            float back=smoothstep(-.05,.091,p.y);
            float z=local.z+.25*local.y-.018*sin(local.x*37.);
            float tuft=1.-smoothstep(.094,.109,abs(z+.057));
            if(finish==${Finish.Stripes}){
              float d=abs(fract(z*14.75+.5)-.5);
              float w=.26*back;
              tuft*=1.-smoothstep(w-aa*14.75,w+aa*14.75,d);
            }
            albedo*=1.-back*tuft*detail*vec3(.54,.61,.48);
          }else if(finish==${Finish.Paw}){
            float crease=abs(p.x-.015);
            float tips=smoothstep(.028,.057,local.z);
            albedo*=1.-.33*detail*tips*(1.-smoothstep(0.,.004+aa,crease));
          }else if(finish==${Finish.Tabby} || finish==${Finish.Puppy}){
            // Flicks taper up the forehead and break at the white blaze.
            float front=smoothstep(.04,.09,local.z)*detail;
            if(finish==${Finish.Tabby}){
              float w=smoothstep(.041,.116,p.y);
              float x=p.x-.21*p.y;
              float stripe=min(abs(x-.009),abs(x-.037)+.005);
              float taper=.016*w;
              float mark=1.-smoothstep(taper-.002-aa,taper+.002+aa,stripe);
              albedo*=1.-.61*w*mark*front;
            }
            vec2 eye=(p-vec2(.065,.012))*vec2(1.,.83);
            float lid=spot(eye,.031,.007+aa);
            albedo*=1.-.58*lid*front;
            albedo+=vec3(.79,.39,.17)*.24*front*spot(eye-vec2(.04,-.025),.023,.012+aa);
          }else if(finish==${Finish.Muzzle}){
            vec2 q=p-vec2(.044,-.042);
            float d=min(length(q),min(length(q+vec2(.011,.009)),length(q-vec2(.011,-.005))));
            albedo*=1.-.66*(1.-smoothstep(.002-aa,.003+aa,d))*detail;
          }else if(finish==${Finish.Kerchief}){
            float hem=p.y-.91*p.x+.031;
            float border=min(abs(hem),abs(hem-.009)+.0007);
            float thread=1.-smoothstep(.002-aa,.002+aa,border);
            float stitch=abs(fract((p.x+.01)*38.)-.5)+abs(hem-.022)*38.;
            float braid=1.-smoothstep(.15-aa*32.,.25+aa*32.,stitch);
            albedo=mix(albedo,vec3(1.,.69,.23),detail*max(thread,.8*braid)*smoothstep(.24,.268,local.z));
          }else if(finish==${Finish.Clasp}){
            vec2 q=abs(p-vec2(0.,.026));
            float gem=q.x+q.y*.94;
            float star=gem+2.*min(q.x,q.y);
            albedo=mix(albedo,vec3(.014,.106,.162),1.-smoothstep(.014-aa,.015+aa,gem));
            gleam=vec3(.99,.89,.55)*(1.-smoothstep(.01-aa,.012+aa,star));
          }else if(finish==${Finish.Down}){
            float cheek=spot((p-vec2(.096,-.026))*vec2(1.,1.35),.029,.014+aa);
            albedo=mix(albedo,vec3(.98,.28,.105),.62*cheek*detail*smoothstep(0.,.068,local.z));
          }else if(finish==${Finish.Flight} || finish==${Finish.Feather}){
            float quill=fract(23.*p.y+local.z*3.)-.5;
            float trace=fract(local.z*14.-quill*quill);
            float edge=smoothstep(.76,.91,trace)*(1.-smoothstep(.91,1.,trace));
            albedo*=1.+detail*(.21*edge-.15*abs(quill));
          }
        }
        vec3 lit=light;
        ${sun ? "lit-=shadowLoss*(1.-texture(shadeMap,shadeCoord));" : ""}
        vec3 shade=albedo*lit;
        shade+=rim*rim*lit*(vec3(.069,.076,.11)+albedo*.31);
        gl_FragColor=vec4(shade+gleam,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
  return { paint, pose, select };
}
