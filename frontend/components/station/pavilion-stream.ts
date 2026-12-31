import { preparation, schedule, type Schedule } from "./idle";
import * as T from "three";
import type { domeShutters } from "./astronomy/shutters";
import { observatoryOutline } from "./astronomy/outline";
import type { observatoryRoom } from "./astronomy/foyer";
import type { Pavilion } from "./entry-lens";
import { roomSource } from "./room-loader";
import { disposeScene } from "./parts";
import { bridges } from "./archipelago";
import { assembly } from "./assembly";
import type { installLab } from "./lab-instrument";
import type { libraryIndex } from "./library-carousel";
import type { Entry } from "./zones";
import type { Leaf } from "./journal";
import type { installJournal, lecternWindow } from "./lectern";
import { requestSheet } from "./pavilion-paint";
import { prepareGlobes } from "./astronomy/globes";

export type PavilionReading = {
  entries: () => Entry[];
  journal: () => Leaf | undefined;
};
type Position = { x: number; z: number };
// Measure against the traveller, not the orbiting camera. A second,
// wider boundary prevents repeated allocation while backing off a bridge.
export function nearbyPavilion(point: Position, previous?: Pavilion) {
  let keep: Pavilion | undefined;
  for (const { site, x, z, start, half, radius, length } of bridges) {
    const dx = point.x - site.x,
      dz = point.z - site.z;
    const d2 = dx * dx + dz * dz;
    const along = x * point.x + z * point.z;
    const across = Math.abs(x * point.z - z * point.x);
    if (
      site.id === previous &&
      along >= start - 2.5 &&
      along <= start + length &&
      across < half + 1.2
    )
      keep = previous;
    // A nearby building can be on the other side of a gap. Warm its
    // interior only on its own bank, approach or bridge. Fast travel
    // directly to the far side of the island doesn't need a bridge event.
    if (d2 <= (radius + 0.02) ** 2) return site.id;
    if (
      along >= start - 0.45 &&
      along <= start + length &&
      across <= half + 0.45
    )
      return site.id;
  }
  return keep;
}

type BridgeWork = { read?: () => boolean; upload?: () => boolean };

type LocalRoom = {
  room: T.Group;
  journal?: ReturnType<typeof installJournal>;
  window?: ReturnType<typeof lecternWindow>;
  bench?: ReturnType<typeof assembly<ReturnType<typeof installLab>>>;
  dome?: ReturnType<typeof observatoryRoom>;
  library?: ReturnType<typeof libraryIndex>;
  lectern?: ReturnType<typeof assembly<ReturnType<typeof installJournal>>>;
};
export function pavilionStream(
  scene: T.Scene,
  skySite: T.Group,
  count: number,
  bind: (room: T.Group) => void,
  wake: () => void,
  defer: Schedule = schedule,
  launch?: () => Worker,
  shutters?: ReturnType<typeof domeShutters>,
  reading?: PavilionReading,
  source = roomSource,
  display?: (id: Pavilion, room: T.Group) => () => void,
  prime?: (room: T.Group) => BridgeWork | undefined,
) {
  const outline = observatoryOutline(scene, skySite, count);
  let kit: ReturnType<typeof source.current>;
  let failed = false;
  let staged: { sheet?: T.Texture; plate?: Uint8Array } | undefined;
  let region: Pavilion | undefined;
  let pending: (() => void) | undefined;
  const interior = preparation(defer);
  const door = preparation(defer);
  let furniture:
    | { sheet: T.Texture; work: ReturnType<typeof assembly<T.Group>> }
    | undefined;
  let glass: Uint8Array | undefined;
  let prepared: LocalRoom | undefined;
  let generation = 0;
  let onIsland = false;
  let nearBank = false;
  let distance2 = 0;
  const printRange = 24 ** 2;
  let warming: { room: T.Group; work?: BridgeWork } | undefined;
  let conceal: (() => void) | undefined;
  function expose(id: Pavilion, local: LocalRoom) {
    if (local.dome || !display || conceal) return;
    warming = undefined;
    conceal = display(id, local.room);
    wake();
  }
  function release() {
    generation++;
    onIsland = nearBank = false;
    distance2 = 0;
    warming = undefined;
    conceal?.();
    conceal = undefined;
    pending?.();
    pending = undefined;
    staged?.sheet?.dispose();
    staged = undefined;
    failed = false;
    kit = undefined;
    interior.clear();
    door.clear();
    shutters?.evict();
    glass = undefined;
    // Unfinished buffers have never been attached or uploaded.
    furniture?.sheet.dispose();
    furniture = undefined;
    if (prepared) {
      if (prepared.dome) {
        outline.recover();
        disposeScene(prepared.dome.standby);
      }
      prepared.room.removeFromParent();
      disposeScene(prepared.room);
      prepared = undefined;
    }
    region = undefined;
  }
  function builders(id: Pavilion) {
    // A direct hash link can target a different island while the last
    // bridge still owns a warm room. Never substitute that room's device.
    const code = kit?.device.id === id ? kit : source.current(id);
    if (!code) throw new Error("Room code is still loading");
    return code;
  }
  function build(id: Pavilion, distant = false): LocalRoom {
    const { common, device } = builders(id);
    // A direct arrival can skip preparation. F during a crossing finishes
    // the same buffers and hands their atlas to the completed room.
    const warm = !!furniture;
    const room = furniture?.work.finish() ?? common.roomInterior(id);
    furniture = undefined;
    if (device.id === "sky") {
      const dome = device.tools.observatoryRoom(
        scene,
        skySite,
        count,
        room,
        outline,
      );
      bind(room);
      return { room, dome };
    }
    // Keep tools in their local coordinate system until the final moving
    // assembly has been baked. Only complete rooms reach the windows.
    if (warm && device.id === "desk") {
      const window = distant ? device.tools.lecternWindow(room) : undefined;
      return {
        room,
        window,
        lectern: assembly(
          device.tools.assembleLectern(window?.rig ?? room, reading?.journal()),
        ),
      };
    }
    if (warm && device.id === "plaza")
      return {
        room,
        library: device.tools.libraryIndex(room, reading?.entries),
      };
    if (device.id === "lab") {
      const bench = assembly(device.tools.experiment(room, glass));
      glass = undefined;
      return { room, bench };
    }
    return { room };
  }
  function study(local: LocalRoom) {
    const { window, lectern } = local;
    if (!window || !lectern) return;
    if (local.journal) {
      // Don't chatter between representations at the edge of the path.
      const close = distance2 <= (window.rig.visible ? 18 : 15) ** 2;
      if (close) warming = undefined;
      window.detail(close);
    } else if (distance2 <= printRange && !interior.busy) {
      // Finish behind the window. F can take over this same generator
      // between any two steps, without ever showing a partial binding.
      const step = () => {
        if (!lectern.advance()) return interior.queue(step);
        local.journal = lectern.finish();
        const { root } = local.journal;
        bind(root);
        if (prime) warming = { room: root };
        study(local);
        wake();
      };
      interior.queue(step);
    }
  }
  function approach(point: Position, destination?: Position) {
    const next = nearbyPavilion(point, region);
    // The route from the library to the chess court brushes the study
    // bridge. Don't start a new painter for a bank we're only passing.
    // An existing room keeps its normal eviction boundary on a U-turn.
    if (
      next &&
      next !== region &&
      destination &&
      nearbyPavilion(destination) !== next
    ) {
      prepare(undefined);
      return;
    }
    prepare(next);
    // Prepare on the bridge but spend the extra draws only once on the
    // island. Keep the view intact when backing away from the door.
    if (next && next !== "sky" && display && (!conceal || prepared?.window)) {
      const { site, radius, length } = bridges.find((b) => b.site.id === next)!;
      distance2 = (point.x - site.x) ** 2 + (point.z - site.z) ** 2;
      // Leave the plaza and the first woodland batches their own frames.
      // A passer-by at the mouth of a bridge needs no room textures.
      nearBank = distance2 <= (radius + length * 0.4) ** 2;
      onIsland = distance2 <= radius ** 2;
      if (onIsland && prepared && !interior.busy) expose(next, prepared);
      if (conceal && prepared?.window) study(prepared);
    }
  }
  function prepare(next: Pavilion | undefined, visit = false) {
    // Don't retry a failed chunk on every frame. F can retry without
    // stepping off the island and back onto the bridge.
    if (next === region && !(visit && failed)) return;
    release();
    if (!next) return;
    region = next;
    kit = source.current(next);
    const ticket = generation;
    function assemble(step: (until: number) => boolean) {
      interior.queue((until) => {
        if (!step(until)) assemble(step);
      });
    }
    const furnish = (sheet: T.Texture) => {
      const work = assembly(builders(next).common.assembleRoom(next, sheet));
      furniture = { sheet, work };
      assemble((until) => {
        // Let small builds finish in one slot. On a slower device check
        // the clock between batches and give the next frame priority.
        while (!work.advance()) {
          if (performance.now() >= until) return false;
        }
        prepared = build(next, !visit && distance2 > printRange);
        if (prepared.dome) {
          const dome = prepared.dome;
          assemble((until) => prepareGlobes(until) && dome.prepare());
          wake();
        } else {
          const local = prepared;
          const device = local.window
            ? undefined
            : local.bench ?? local.library ?? local.lectern;
          assemble(() => {
            if (device && !device.advance()) return false;
            if (onIsland) expose(next, local);
            else if (!visit && prime) warming = { room: local.room };
            return true;
          });
        }
        return true;
      });
    };
    const receive = (sheet?: T.Texture, plate?: Uint8Array) => {
      if (ticket !== generation) {
        sheet?.dispose();
        return;
      }
      pending = undefined;
      if (!kit) {
        staged = { sheet, plate };
        return;
      }
      if (sheet) {
        glass = plate;
        furnish(sheet);
      } else {
        interior.queue(() => {
          furnish(builders(next).common.roomSheet(next));
        });
      }
    };
    // The door faces the bridge. Fit its two leaves and drive in parallel
    // with the off-thread interior painting, before the visitor reaches it.
    if (next === "sky" && shutters) {
      const step = () => {
        if (!shutters.prepare()) {
          door.queue(step);
          return;
        }
        bind(skySite);
        wake();
      };
      door.queue(step);
    }
    // Start both requests on the bridge. Either the paint or the module
    // can arrive first, even after a teleport to another island.
    if (!kit) {
      source.load(next).then(
        (code) => {
          if (ticket !== generation) return;
          kit = code;
          if (staged) {
            const result = staged;
            staged = undefined;
            receive(result.sheet, result.plate);
          }
          wake();
        },
        () => {
          if (ticket !== generation) return;
          failed = true;
          pending?.();
          pending = undefined;
          staged?.sheet?.dispose();
          staged = undefined;
          wake();
        },
      );
    }
    pending = launch && requestSheet(next, launch, receive);
    if (!pending) receive();
  }
  function enter(id: Pavilion) {
    if (region !== id) release();
    warming = undefined;
    generation++;
    pending?.();
    pending = undefined;
    interior.clear();
    door.clear();
    region = id;
    if (id === "sky" && shutters) {
      shutters(0);
      bind(skySite);
    }
    // A direct map arrival or an immediate F can beat either idle task.
    const local = prepared ?? build(id);
    local.window?.detail(true);
    // An occupied room stays under the visit’s control. Its window
    // display survives the return walk until we cross the bridge.
    prepared = local.dome ? local : undefined;
    return local;
  }
  // Re-entering from the landing should not repeat the paint, assembly or
  // GPU upload. The same region boundary evicts a parked or a warmed room.
  function park(id: Pavilion, local: LocalRoom) {
    if (!conceal) local.room.removeFromParent();
    if (region === id && !prepared) prepared = local;
    else if (prepared !== local) disposeScene(local.room);
  }
  return {
    approach,
    prepare,
    planets: outline.preview.orbs,
    // Optional work only. Neither room readiness nor entry waits for it.
    cachePrograms(gpu: { readonly hasFrame: boolean; readonly drained: boolean }) {
      // Don't let a saved bridge position add the room to primeFirstView.
      if (!warming || !prime || !gpu.hasFrame) return;
      if (conceal && distance2 > printRange) return;
      const work = warming.work;
      if (!work) {
        // Bind the same hooks as display without moving the lamp.
        if (!conceal) bind(warming.room);
        warming.work = prime(warming.room);
        if (!warming.work) warming = undefined;
        // The upcoming outdoor fence will also cover our link requests.
        return;
      }
      if (work.read) {
        if (!gpu.drained || !work.read()) return;
        work.read = undefined;
        if (work.upload) return;
      } else if (work.upload) {
        // Don't even poll the fence while the visitor is far away.
        if (!nearBank || !gpu.drained || !work.upload()) return;
      }
      warming = undefined;
    },
    // Never block the first exterior frame or wait for a worker. Once
    // the camera is moving, finish small batches along the approach.
    advance(dt: number) {
      // Check between steps at roughly a quarter of a frame. Bound the
      // target even on a long frame so a hitch doesn't start a larger job.
      const budget = T.MathUtils.clamp(dt * 1000 * 0.24, 3, 8);
      const until = performance.now() + budget;
      while (door.advance(until) || interior.advance(until)) {
        if (performance.now() >= until) break;
      }
    },
    builders,
    expose,
    get loaded() {
      return !!kit;
    },
    get failed() {
      return failed;
    },
    get ready() {
      return !!prepared && !interior.busy && !door.busy;
    },
    enter,
    park,
    dispose: release,
    get local() {
      return !!region;
    },
  };
}
