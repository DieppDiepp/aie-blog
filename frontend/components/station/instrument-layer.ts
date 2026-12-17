import * as T from "three";

// Only the active instrument can move once the camera is docked. Retain
// the surrounding architecture in a single GPU copy at the current pixel
// budget. No readback, second WebGL context, or per-frame texture uploads.
export function instrumentLayer(scene: T.Scene, model: T.Group) {
  const layer = 1;
  const added: T.Object3D[] = [];
  scene.traverse((o) => {
    if (o instanceof T.Light && !o.layers.isEnabled(layer)) {
      added.push(o);
      o.layers.enable(layer);
    }
  });
  model.traverse((o) => {
    if (o.layers.isEnabled(layer)) return;
    added.push(o);
    o.layers.enable(layer);
  });
  const projection = new T.Matrix4(),
    view = new T.Matrix4();
  let plate: T.FramebufferTexture | undefined;
  // Copy the default RGBA8 framebuffer verbatim. Flagging this texture as
  // sRGB would require a forbidden RGBA8 -> SRGB8_ALPHA8 WebGL copy. The
  // values are display-ready, so they also bypass the scene's tone mapping.
  const image = new T.Uniform<T.FramebufferTexture | null>(null);
  const screen = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: { plate: image },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader: "void main(){gl_Position=vec4(position.xy,1.,1.);}",
      fragmentShader:
        "uniform sampler2D plate;void main(){gl_FragColor=texelFetch(plate,ivec2(gl_FragCoord.xy),0);}",
    }),
  );
  screen.renderOrder = -1;
  screen.frustumCulled = false;
  screen.layers.set(layer);
  scene.add(screen);
  function clear() {
    image.value = null;
    plate?.dispose();
    plate = undefined;
  }
  return {
    clear,
    dispose() {
      clear();
      screen.removeFromParent();
      screen.material.dispose();
      screen.geometry.dispose();
      for (const item of added) item.layers.disable(layer);
    },
    draw(renderer: T.WebGLRenderer, camera: T.Camera) {
      const { width, height } = renderer.domElement;
      if (width < 1 || height < 1) return;
      if (
        !plate ||
        plate.image.width !== width ||
        plate.image.height !== height ||
        !view.equals(camera.matrixWorld) ||
        !projection.equals(camera.projectionMatrix)
      ) {
        clear();
        const visible = model.visible;
        model.visible = false;
        try {
          renderer.render(scene, camera);
          plate = new T.FramebufferTexture(width, height);
          image.value = plate;
          renderer.copyFramebufferToTexture(plate);
          view.copy(camera.matrixWorld);
          projection.copy(camera.projectionMatrix);
        } finally {
          model.visible = visible;
        }
      }
      const mask = camera.layers.mask;
      try {
        camera.layers.set(layer);
        renderer.render(scene, camera);
      } finally {
        camera.layers.mask = mask;
      }
    },
  };
}
