import type { Position } from "./movement";
import { interactionDistance, zones } from "./zones";

const well = zones.find((z) => z.id === "core")!;
const reach2 = (well.radius + interactionDistance) ** 2;
const approach2 = 9.5 ** 2;
export const assemblyRadius = 6.9;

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
    approach(
      { x, z }: Position,
      destination?: Position,
      island = false,
      velocity?: Position,
    ) {
      if (approached) return;
      const radius2 = x * x + z * z;
      if (!(radius2 < approach2)) return;
      // Every guided bridge crossing cuts through this circle. Follow the
      // final stop, not an intermediate waypoint skirting the well.
      if (destination) {
        if (destination.x ** 2 + destination.z ** 2 >= approach2) return;
      } else {
        if (island && radius2 > assemblyRadius ** 2) return;
        // Outside interaction range, a manual run should head towards
        // the well. A tangent crossing or a dash out to a bridge can wait.
        if (velocity && radius2 > reach2) {
          const speed2 = velocity.x ** 2 + velocity.z ** 2;
          if (
            speed2 > 0.1 ** 2 &&
            (x * velocity.x + z * velocity.z >= 0 ||
              (x * velocity.z - z * velocity.x) ** 2 > reach2 * speed2)
          )
            return;
        }
      }
      void load().catch(() => {});
    },
  };
}

export const archiveSource = archiveLoader();
