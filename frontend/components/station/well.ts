import * as T from "three";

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
  void main() {
    vec2 p = vWorld.xz;
    float r = length(p);
    float footprint = max(length(dFdx(p)), length(dFdy(p)));
    float detail = 1. - smoothstep(.035, .19, footprint);
    vec2 swell = sin(vec2(p.x * 4.1 + p.y * 3.7, p.x * 2.7 - p.y * 5.)
                    + vec2(phase, -phase * 2.));
    vec2 q = p + .078 * swell + .035 * sin(p.yx * 10. + phase);
    vec2 wave = sin(q * vec2(13., 17.) + q.yx * 5. - phase * 3.);
    vec3 normal = normalize(vec3(.053 * (swell.x + wave.x), 1.,
                                 .053 * (swell.y + wave.y)));
    vec3 eye = normalize(cameraPosition - vWorld);
    vec3 ray = reflect(-eye, normal);

    // Trace the reflected ray to its closest approach to the central beam.
    float t = clamp(-dot(p, ray.xz) / max(.001, dot(ray.xz, ray.xz)), 0., 10.);
    float miss = length(p + ray.xz * t);
    float beam = (1. - smoothstep(.16, 1.06, miss)) *
                 (1. - smoothstep(2.6, 3.6, vWorld.y + ray.y * t));
    float fresnel = pow(clamp(1. - dot(eye, normal), 0., 1.), 4.);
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
    vec2 bed=p+.42*normal.xz+.045*swell;
    vec3 cells=sin(vec3(bed.x,bed.y,dot(bed,vec2(.72,.67)))*24.+wave.xyx-.56*phase);
    vec3 crossWave=cos(vec3(bed.y,bed.x,dot(bed,vec2(-.81,.56)))*32.-wave.yxy+phase);
    float field=cells.x+cells.y+.62*cells.z+.59*crossWave.z;
    float ribbon=1.-smoothstep(.025,.17+.23*fwidth(field),abs(field));
    float second=1.-smoothstep(.05,.32,abs(crossWave.x+crossWave.y-.71*cells.z));
    water+=vec3(.31,.53,.43)*shade*detail*depth*(ribbon*(.62+.45*wave.x)+second*.43);
    // Project the actual circular railing into the ripples.
    float rr=max(.01,dot(ray.xz,ray.xz));
    float pr=dot(p,ray.xz);
    float rimDistance=(sqrt(max(0.,pr*pr+rr*(4.74*4.74-r*r)))-pr)/rr;
    vec2 rim=p+ray.xz*rimDistance;
    float azimuth=atan(rim.x,rim.y+.00001);
    float railY=rimDistance*ray.y;
    float rail=1.-smoothstep(.04,.14,abs(railY-1.13));
    float post=1.-smoothstep(.08,.24,abs(sin(12.*azimuth)));
    float reflection=smoothstep(.02,.22,railY)*(1.-smoothstep(1.08,1.24,railY));
    water=mix(water,vec3(.018,.04,.066),reflection*post*(.23+.6*fresnel));
    water=mix(water,vec3(.8,.42,.11)*shade,rail*(.29+.41*fresnel));
    float sparkle = smoothstep(1.59, 1.98, wave.x - wave.y);
    vec3 sun = normalize(vec3(-16., 24., -9.));
    float shine = pow(clamp(dot(ray, sun), 0., 1.), 86.);
    water += vec3(1., .92, .69) * shade * (shine + sparkle * (.14 + .87 * detail));
    water = mix(water, vec3(1.22, .56, .083), beam * (.54 + .29 * wave.y));
    water += vec3(1., .76, .28) * beam * sparkle;
    gl_FragColor = vec4(water, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// The bronze lip, split pads and two tiers of cupped petals share one
// opaque vertex-painted mesh. The little dark disks sit just above water.
function basin(land: T.Group) {
  const position: number[] = [],
    color: number[] = [],
    uv: number[] = [];
  const indices: number[] = [];
  const tint = new T.Color();
  function vertex(x: number, y: number, z: number, hex: number, light = 1) {
    tint.setHex(hex).multiplyScalar(light);
    color.push(tint.r, tint.g, tint.b);
    position.push(x, level + y, z);
    uv.push(x * 0.1 + 0.5, z * 0.1 + 0.5);
    return position.length / 3 - 1;
  }
  function quad(a: number, b: number, c: number, d: number) {
    indices.push(a, b, c, a, c, d);
  }
  for (const [radius, side] of [
    [3.02, -1],
    [4.61, 1],
  ]) {
    for (let i = 0; i <= 96; i++) {
      const a = (i * tau) / 96;
      const x = Math.sin(a),
        z = Math.cos(a);
      const r = radius + side * 0.047;
      const k = vertex(x * radius, 0.013, z * radius, 0xa86532);
      vertex(x * r, 0.013, z * r, 0xffdfa1);
      vertex(x * r, -0.014, z * r, 0xc88a53);
      vertex(x * r, -0.035, z * r, 0x265261);
      vertex(x * r, -0.18, z * r, 0x0e2632);
      if (i) for (let j = k; j < k + 4; j++) quad(j - 5, j - 4, j + 1, j);
    }
  }
  function pad(x: number, z: number, r: number, a: number, shade: number) {
    const root = vertex(x, 0.012, z, 0x477523);
    const shadow = vertex(x + 0.025, 0.003, z + 0.02, 0x104d4b);
    for (let j = 0; j <= 14; j++) {
      const b = a + (j * (tau - 0.39)) / 14;
      const dx = r * Math.sin(b),
        dz = r * Math.cos(b);
      const rim = vertex(
        x + dx,
        0.026 + 0.009 * Math.sin(b * 4),
        z + dz,
        shade,
        0.9 - 0.24 * Math.sin(b),
      );
      vertex(x + dx + 0.025, 0.003, z + dz + 0.02, 0x12615c);
      if (j) indices.push(root, rim - 2, rim, shadow, rim - 1, rim + 1);
    }
  }
  function lotus(x: number, z: number, size: number, blush: boolean) {
    const heart = vertex(x, 0.13 * size, z, 0xffdb43);
    for (let i = 0; i < 8; i++) {
      const a = (tau * i) / 8;
      const dx = size * Math.cos(a),
        dz = size * Math.sin(a);
      const k = vertex(x + dx * 0.05, 0.08 * size, z + dz * 0.05, 0xff971e);
      if (i) indices.push(heart, k - 1, k);
    }
    indices.push(heart, heart + 8, heart + 1);
    for (const count of [8, 5]) {
      const inner = count === 5;
      for (let i = 0; i < count; i++) {
        const a = (tau * i) / count + (inner ? 0.39 : 0);
        const dx = size * Math.cos(a),
          dz = size * Math.sin(a);
        const reach = inner ? 0.095 : 0.18;
        const h = inner ? 0.21 : 0.145;
        const petal = blush ? 0xffb6aa : 0xfff5d7;
        const k = vertex(x, 0.035, z, 0xe88640);
        for (const side of [-1, 1]) {
          vertex(
            x + dx * reach * 0.57 + dz * 0.038 * side,
            size * h * 0.58,
            z + dz * reach * 0.57 - dx * 0.038 * side,
            petal,
            0.9 + 0.1 * side,
          );
        }
        vertex(
          x + dx * reach,
          size * (h + 0.02 * Math.sin(3 * a)),
          z + dz * reach,
          0xfffdf2,
        );
        quad(k, k + 1, k + 3, k + 2);
      }
    }
  }
  for (let i = 0; i < 8; i++) {
    const a = 0.47 + (i * tau) / 8 + 0.14 * Math.sin(4 * i);
    const r = 3.8 + 0.16 * Math.sin(5 * i);
    const x = Math.sin(a) * r,
      z = Math.cos(a) * r;
    pad(x, z, 0.231, i, 0x96b83d);
    for (let j = 0; j < 4; j++) {
      const b = a + j * 1.53 + 0.6;
      pad(
        x + 0.405 * Math.cos(b),
        z + 0.405 * Math.sin(b),
        0.14 + j * 0.014,
        b * 2,
        j % 2 ? 0xb2ca42 : 0x689934,
      );
    }
    lotus(x, z, 1.18, false);
    if (i % 3 !== 1)
      lotus(
        x + 0.405 * Math.cos(a + 0.6),
        z + 0.405 * Math.sin(a + 0.6),
        0.77,
        true,
      );
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(color, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const paint = new T.MeshBasicMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  land.add(new T.Mesh(geo, paint));
  return paint;
}

export function reflectingPool(scene: T.Scene, land: T.Group) {
  const flowers = basin(land);
  const lighting = { value: new T.Vector2() };
  const phase = { value: 0 };
  const water = new T.Mesh(
    new T.RingGeometry(3.01, 4.62, 96).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      uniforms: { phase, lighting },
      vertexShader: waterVertex,
      fragmentShader: waterFragment,
    }),
  );
  water.position.y = level;
  scene.add(water);
  function advance(dt: number, reduce: boolean) {
    if (!reduce) phase.value = (phase.value + dt * 0.56) % tau;
  }
  function illuminate(d: number, n: number) {
    lighting.value.set(d, n);
    flowers.color.setRGB(
      1 - 0.08 * d - 0.52 * n,
      1 - 0.21 * d - 0.44 * n,
      1 - 0.35 * d - 0.22 * n,
    );
  }
  return Object.assign(advance, {
    illuminate,
    material: water.material,
    flowers,
  });
}
