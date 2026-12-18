// Stable scatter when the user re-enters the scene.
export function scatter(seed: number) {
  function next() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  next.snapshot = () => seed;
  return next;
}
