type Kit = typeof import("./room-kit");

// Crossing two bridges quickly shares one download. The stream owns
// cancellation of each island's painter and geometry, never the module.
export function roomLoader(fetchKit = () => import("./room-kit")) {
  let current: Kit | undefined;
  let pending: Promise<Kit> | undefined;
  return {
    get current() {
      return current;
    },
    load() {
      return (pending ??= fetchKit().then(
        (kit) => (current = kit),
        (error) => {
          pending = undefined;
          throw error;
        },
      ));
    },
  };
}
export const roomSource = roomLoader();
