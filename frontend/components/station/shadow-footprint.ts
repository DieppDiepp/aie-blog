import * as T from "three";
import { deckRadius } from "./deck-bounds";

// A penumbra is the union of a series of soft capsules. Enclosing both
// endpoint discs encloses the whole segment, even mid-stride. Fit along
// the sunlight so the expensive fragment shader runs on a narrow strip.
export class ShadowFootprint {
  readonly axis: T.Vector2;
  readonly bounds = new T.Vector4();

  constructor(x: number, z: number) {
    this.axis = new T.Vector2(x, z).normalize();
    if (!this.axis.lengthSq()) this.axis.set(1, 0);
  }
  reset() {
    this.bounds.set(Infinity, Infinity, -Infinity, -Infinity);
  }
  include(x: number, z: number, reach: number) {
    const u = this.axis.x * x + this.axis.y * z;
    const v = this.axis.x * z - this.axis.y * x;
    // Include the very last samples at the softened edge after Float32 upload.
    const r = reach + 0.002;
    const b = this.bounds;
    b.x = Math.min(b.x, u - r);
    b.y = Math.min(b.y, v - r);
    b.z = Math.max(b.z, u + r);
    b.w = Math.max(b.w, v + r);
  }
  sphere(out: T.Sphere) {
    const { x, y, z, w } = this.bounds;
    const u = (x + z) * 0.5,
      v = (y + w) * 0.5;
    out.center.set(
      this.axis.x * u - this.axis.y * v,
      0,
      this.axis.y * u + this.axis.x * v,
    );
    out.radius = Math.sqrt((z - x) ** 2 + (w - y) ** 2) * 0.5;
  }
}

// Both meshes are unit squares facing up. Keep the original metre-space
// coordinates for the capsule, contact and screen-door coverage calculations.
export const shadowVertex = `
  uniform vec2 shadowAxis;
  varying vec2 pavingUV;
  vec2 fitShadow(vec4 bounds, vec2 origin){
    vec2 uv=mix(bounds.xy,bounds.zw,position.xz+.5);
    vec2 p=mat2(shadowAxis,vec2(-shadowAxis.y,shadowAxis.x))*uv;
    pavingUV=.5+(origin+p)*vec2(1.,-1.)/${(deckRadius * 2).toFixed(1)};
    return p;
  }
`;

// Match the main deck UV, including the worker canvas Y flip. Isolated
// rigs and non-plaza portraits have no floor atlas.
export function receiver(deck?: T.Texture | null) {
  return deck
    ? `
    uniform sampler2D paving;
    varying vec2 pavingUV;
    float onDeck(){ return smoothstep(.55,.95,texture2D(paving,pavingUV).a); }
  `
    : "float onDeck(){return 1.;}";
}
