import * as T from "three";

// Local to the costume. The water bead only exists after the first turn
// and never participates in walking, camera obstruction or the sun pass.
export function waterSeat(body: T.Group) {
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
     varying vec3 eye,n;
     void main(){
       vec4 p=modelViewMatrix*vec4(position,1.);
       eye=-p.xyz;n=normalMatrix*normal;
       gl_Position=projectionMatrix*p;
     }`,
    fragmentShader: `
    varying vec3 eye,n;
    void main(){
      vec3 normalDir=normalize(n);
      float edge=1.-max(0.,dot(normalDir,normalize(eye)));
      float coat=edge*edge;
      float sparkle=pow(max(0.,dot(normalDir,normalize(vec3(-.49,.67,.55)))),92.);
      float arc=1.-smoothstep(.008,.047,abs(edge-.51));
      float tint=smoothstep(-.85,.62,normalDir.y);
      vec3 sea=mix(vec3(.27,.32,.99),vec3(.013,.28,.68),tint);
      float gleam=.91*sparkle+.46*arc*tint+.89*coat;
      gl_FragColor=vec4(sea+vec3(.8,1.,1.)*gleam,min(.94,.32+gleam));
      #include <colorspace_fragment>
    }`,
  });
  const seat = new T.Mesh(new T.SphereGeometry(1, 24, 16), mat);
  seat.name = "Sword water seat";
  body.add(seat);
  return seat;
}
