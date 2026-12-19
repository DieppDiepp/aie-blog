import type { SceneryPacket } from "./scenery.worker";

type Inbox = { worker: Worker; packets: SceneryPacket[] };
export type LaunchScenery = () => Worker | Inbox | undefined;

export function closeSheet(data: SceneryPacket) {
  if (data && typeof data === "object" && "image" in data)
    data.image?.close?.();
}

// Start painting only after navigation into the plaza. The 3D bundle
// and the worker can then arrive in either order. Keep this module free
// of Three and the procedural generators so the overview stays light.
export function sceneryStart(launch: () => Worker | undefined) {
  // A failed launch stays on the local painter for this visit.
  let reserved: Inbox | null | undefined;
  function cancel() {
    const inbox = reserved;
    reserved = undefined;
    if (!inbox) return;
    const { worker, packets } = inbox;
    worker.onmessage = worker.onerror = worker.onmessageerror = null;
    worker.terminate();
    packets.forEach(closeSheet);
    packets.length = 0;
  }
  function start() {
    if (reserved !== undefined) return;
    let worker;
    try {
      worker = launch();
    } catch {
      reserved = null;
      return;
    }
    if (!worker) {
      reserved = null;
      return;
    }
    const inbox: Inbox = { worker, packets: [] };
    reserved = inbox;
    worker.onmessage = ({ data }: MessageEvent<SceneryPacket>) => {
      if (reserved === inbox) inbox.packets.push(data);
      else closeSheet(data);
    };
    const fail = () => {
      if (reserved !== inbox) return;
      cancel();
      reserved = null;
    };
    worker.onerror = (e) => {
      e.preventDefault();
      fail();
    };
    worker.onmessageerror = fail;
  }
  const take: LaunchScenery = () => {
    const inbox = reserved;
    if (inbox === null) return;
    // A renderer remount has no pending import. Start a fresh painter.
    if (!inbox) return launch();
    reserved = undefined;
    return inbox;
  };
  return { start, take, cancel };
}
