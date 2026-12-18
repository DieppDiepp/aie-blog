import type { Pavilion } from "./entry-lens";

// Literal imports give each island its own dependency tree. Nothing in the
// shared room kit may import a device eagerly, even for a direct link.
async function equipment(id: Pavilion) {
  switch (id) {
    case "desk":
      return { id, tools: await import("./lectern") } as const;
    case "lab":
      return { id, tools: await import("./lab-instrument") } as const;
    case "plaza":
      return { id, tools: await import("./library-carousel") } as const;
    case "sky":
      return { id, tools: await import("./astronomy/foyer") } as const;
  }
}
export type RoomDevice = Awaited<ReturnType<typeof equipment>>;
type Common = typeof import("./room-kit");
type Kit = { common: Common; device: RoomDevice };

// Share successful downloads across bridge crossings and direct links.
// No room objects, canvases or GPU buffers belong to this cache.
export function roomLoader(
  fetchKit = () => import("./room-kit"),
  fetchDevice = equipment,
) {
  let shared: Promise<Common> | undefined;
  const requests = new Map<Pavilion, Promise<Kit>>();
  const loaded = new Map<Pavilion, Kit>();
  return {
    current(id: Pavilion) {
      return loaded.get(id);
    },
    load(id: Pavilion) {
      const existing = requests.get(id);
      if (existing) return existing;
      shared ??= fetchKit().catch((error) => {
        shared = undefined;
        throw error;
      });
      const request = Promise.all([shared, fetchDevice(id)]).then(
        ([common, device]) => {
          const kit = { common, device };
          loaded.set(id, kit);
          return kit;
        },
        (error) => {
          requests.delete(id);
          throw error;
        },
      );
      requests.set(id, request);
      return request;
    },
  };
}
export const roomSource = roomLoader();
