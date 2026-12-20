import * as T from "three";

// The walk and the fitting room can coexist in one WebGL context. Give
// each material a disposable handle but keep the source (and the GPU
// allocation in that context) until its last user leaves.
export function atelierPrint(
  url: string,
  sheet?: {
    prepare: () => HTMLCanvasElement;
    finish: (canvas: HTMLCanvasElement, image: HTMLImageElement) => void;
  },
) {
  function create() {
    const canvas = sheet?.prepare();
    const image = typeof Image !== "undefined" ? new Image() : undefined;
    const users = new Map<T.Texture, () => void>();
    const print = {
      canvas,
      image,
      source: new T.Source(canvas ?? image),
      users,
      ready: false,
    };
    if (image) {
      image.decoding = "async";
      image.onload = () => {
        image.onload = null;
        if (!users.size) return;
        if (canvas) sheet?.finish(canvas, image);
        print.ready = true;
        // Invalidate every handle before any listener can request a draw.
        for (const texture of users.keys()) texture.needsUpdate = true;
        for (const notify of users.values()) notify();
      };
      image.src = url;
    }
    return print;
  }
  let active: ReturnType<typeof create> | undefined;
  return (wake?: () => void, bind?: (texture: T.Texture) => void) => {
    const print = (active ??= create());
    const texture = print.canvas
      ? new T.CanvasTexture(print.canvas)
      : new T.Texture(print.image);
    // Initialise the handle before attaching the existing source.
    // Texture.clone() would dirty that source on every fitting visit.
    if (!print.canvas && print.ready) texture.needsUpdate = true;
    texture.source = print.source;
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = 4;
    print.users.set(texture, () => {
      bind?.(texture);
      wake?.();
    });
    if (print.ready) bind?.(texture);
    function release() {
      texture.removeEventListener("dispose", release);
      print.users.delete(texture);
      if (print.users.size) return;
      if (print.image) print.image.onload = null;
      active = undefined;
    }
    texture.addEventListener("dispose", release);
    return texture;
  };
}
