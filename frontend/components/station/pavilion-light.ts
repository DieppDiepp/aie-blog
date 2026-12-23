import * as T from "three";

// Three specialises each shader by the number of lights in the scene.
// Adding a PointLight on F would recompile the plaza, even the distant
// walls and trees. No point can lie in both the core's 7.8 m sphere and
// a room's 5.5 m sphere. Select the local source before Three evaluates
// the existing BRDF, with the same colour, falloff and view-space units.
const radius = 5.5;

// The wall shadow can expand Three's loop before the lamp binds.
function lighting(source: string) {
  return source
    .replace(
      "#include <lights_fragment_begin>",
      T.ShaderChunk.lights_fragment_begin,
    )
    .replace(
      "getPointLightInfo( pointLight, geometryPosition, directLight );",
      `
    if (roomLamp.w > 0.0) {
      vec3 delta = roomLamp.xyz - geometryPosition;
      if (dot(delta,delta) < roomLamp.w*roomLamp.w) {
        pointLight.position = roomLamp.xyz;
        pointLight.color = roomTint;
        pointLight.distance = roomLamp.w;
        pointLight.decay = 1.65;
      }
    }
    // The room and the core both have finite ranges. Reject in squared
    // metres before distance attenuation, including the decay power.
    // A zero cutoff retains Three's infinite point source convention.
    {
      vec3 gap = pointLight.position - geometryPosition;
      float cutoff = pointLight.distance;
      if (cutoff <= 0. || dot(gap,gap) < cutoff*cutoff) {
        getPointLightInfo( pointLight, geometryPosition, directLight );
      } else {
        directLight.visible = false;
        directLight.color = vec3(0.);
        directLight.direction = vec3(0.);
      }
    }`,
    )
    // Only the first RE_Direct is the point-light loop. Skip specular and
    // diffuse work on the many fragments outside both finite light volumes.
    .replace(
      "RE_Direct( directLight,",
      "if (directLight.visible) RE_Direct( directLight,",
    );
}

export function pavilionLight() {
  const lamp = new T.Uniform(new T.Vector4(0, 0, 0, 0));
  const color = new T.Color(0xffdea6).multiplyScalar(3.6);
  const tint = new T.Uniform(color.clone());
  const origin = new T.Vector3();
  const bound = new WeakSet<T.Material>();
  function receive(mat: T.Material) {
    if (!(mat instanceof T.MeshStandardMaterial) || bound.has(mat)) return;
    bound.add(mat);
    const compile = mat.onBeforeCompile;
    const key = mat.customProgramCacheKey() + "/pavilion-light";
    mat.customProgramCacheKey = () => key;
    mat.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      shader.uniforms.roomLamp = lamp;
      shader.uniforms.roomTint = tint;
      shader.fragmentShader =
        "uniform vec4 roomLamp; uniform vec3 roomTint;\n" +
        lighting(shader.fragmentShader);
    };
  }
  function bind(root: T.Object3D) {
    root.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      if (Array.isArray(o.material)) o.material.forEach(receive);
      else receive(o.material);
    });
  }
  function enter(room: T.Group) {
    bind(room);
    tint.value.copy(color);
    room.localToWorld(origin.set(0, 2.44, 0.1));
    lamp.value.w = radius;
  }
  function leave() {
    lamp.value.w = 0;
  }
  function view(camera: T.Camera) {
    if (!lamp.value.w) return;
    lamp.value
      .set(origin.x, origin.y, origin.z, 1)
      .applyMatrix4(camera.matrixWorldInverse);
    lamp.value.w = radius;
  }
  function fade(amount: number) {
    tint.value.copy(color).multiplyScalar(amount);
  }
  return { bind, receive, enter, leave, view, fade };
}
