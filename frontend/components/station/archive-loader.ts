export type ArchiveKit = typeof import("./core");

// Share the download between a visit to #machine and a descent from the
// square. Only code is retained. Every hall still owns its GPU resources.
export function archiveLoader(fetchKit = () => import("./core")) {
  let current: ArchiveKit | undefined;
  let pending: Promise<ArchiveKit> | undefined;
  let approached = false;
  function load() {
    if (!pending) {
      approached = true;
      pending = fetchKit().then(
        (kit) => (current = kit),
        (err) => {
          // Only an explicit request may retry, never the walk frame loop.
          pending = undefined;
          throw err;
        },
      );
    }
    return pending;
  }
  return {
    get current() {
      return current;
    },
    load,
    approach({ x, z }: { x: number; z: number }) {
      // The starting point is 11 m away. Leave the first walk and island
      // trips alone, but give the well a head start before F becomes active.
      if (!approached && x * x + z * z < 9.5 ** 2) void load().catch(() => {});
    },
  };
}

export const archiveSource = archiveLoader();
