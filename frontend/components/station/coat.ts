import * as T from "three";

// Two broad tones, a soft penumbra and a thin edge light. Normals and the
// light vector are both in view space. Keep the sun fixed as the lens turns.
export function coatMaterial() {
  const key = new T.Color(),
    shade = new T.Color(),
    rim = new T.Color();
  const fabric = new T.ShaderMaterial({
    vertexColors: true,
    uniforms: {
      keyTone: { value: key },
      shadowTone: { value: shade },
      edgeTone: { value: rim },
    },
    vertexShader: `
     varying vec3 pigment, n, eye, sun;
     void main(){
       vec4 v=modelViewMatrix*vec4(position,1.);
       n=normalMatrix*normal;
       eye=-v.xyz;
       sun=mat3(viewMatrix)*normalize(vec3(-16.,24.,-9.));
       pigment=color;
       gl_Position=projectionMatrix*v;
     }
   `,
    fragmentShader: `
     uniform vec3 keyTone,shadowTone,edgeTone;
     varying vec3 pigment, n, eye, sun;
     void main(){
       vec3 N=normalize(n);
       float d=dot(N,sun);
       float band=smoothstep(-.15,.01,d);
       float ambient=0.8+0.2*smoothstep(-.7,.25,d);
       float edge=1.-abs(dot(N,normalize(eye)));
       vec3 light=mix(shadowTone*ambient,keyTone,band);
       vec3 outColor=pigment*light;
       outColor+=edgeTone*smoothstep(.59,.78,edge)*(.015+.11*band)*(.18+.82*smoothstep(.01,.29,max(pigment.r,pigment.b)));
       gl_FragColor=vec4(outColor,1.);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
     }
   `,
  });
  function illuminate(d: number, n: number) {
    const day = 1 - d - n;
    key.setRGB(
      1.1 * day + 1.49 * d + 0.66 * n,
      1.05 * day + 0.83 * d + 0.76 * n,
      0.95 * day + 0.53 * d + 1.12 * n,
    );
    shade.setRGB(
      0.77 * day + 0.66 * d + 0.34 * n,
      0.73 * day + 0.45 * d + 0.42 * n,
      0.82 * day + 0.55 * d + 0.71 * n,
    );
    rim.setRGB(0.94 - 0.62 * n, 0.69 - 0.3 * d, 0.42 + 0.57 * n);
  }
  illuminate(0, 0);
  return { fabric, illuminate };
}
