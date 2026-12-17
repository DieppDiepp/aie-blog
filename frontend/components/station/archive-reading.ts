import type { archive } from "./core";
import { articlePath } from "./catalog";
import type { ArchivePort } from "./archive-page";
import type { Leaf } from "./journal";
import type { Entry } from "./zones";
import type { StationSound } from "./sound";

export type ArchiveSession = {
  leaf: Leaf;
  port: ArchivePort;
  Sheet: typeof import("./ArticleSheet").default;
  close: () => void;
};

// Keep the canonical address for reload, sharing and opening another tab.
// In this document Back rewinds the same mechanism and retains its orbit.
export function archiveReading(
  canvas: HTMLCanvasElement,
  current: () => {
    machine: Pick<
      ReturnType<typeof archive>,
      "read" | "putBack" | "skipPage" | "reading" | "readable" | "browsing"
    > | null;
    entry: Entry | undefined;
    index: number;
  },
  sound: StationSound,
  show: (session: ArchiveSession | null) => void,
  suspend: () => void,
) {
  let active: string | undefined;
  let closing = false;
  let previousTitle = "";
  let serial = 0;
  const world = canvas.parentElement!;
  function close() {
    if (!active || closing) return;
    closing = true;
    current().machine?.putBack();
    sound.play("retract");
  }
  function dismiss() {
    if (history.state?.stationArchive === active) history.back();
    else close();
  }
  function open(push = true) {
    const { machine, entry, index } = current();
    if (!machine || machine.browsing || !entry) return false;
    if (active && !closing) return true;
    const path = articlePath(entry);
    if (push) {
      try {
        history.pushState(
          { ...history.state, stationArchive: entry.slug },
          "",
          path,
        );
      } catch {
        return false;
      }
    }
    if (!active) previousTitle = document.title;
    document.title = entry.title + " · AIE";
    active = entry.slug;
    const reversing = closing;
    closing = false;
    world.dataset.reading = "";
    canvas.removeAttribute("data-card");
    suspend();
    const port = machine.read();
    sound.play("slide");
    if (reversing && world.querySelector(".paper-window")) return true;
    const ticket = ++serial;
    void import("./ArticleSheet").then(
      ({ default: Sheet }) => {
        if (ticket !== serial || closing) return;
        show({
          leaf: { entry, number: index + 1, direction: 1 },
          port,
          close: dismiss,
          Sheet,
        });
      },
      () => {
        if (ticket === serial && !closing) location.assign(path);
      },
    );
    return true;
  }
  function sync() {
    const slug = history.state?.stationArchive;
    if (!slug) return close();
    const { entry } = current();
    // If the user has changed rooms or selected a different article
    // since Back, Forward must never put new text on an old engraving.
    if (
      !entry ||
      entry.slug !== slug ||
      articlePath(entry) !== location.pathname ||
      !open(false)
    )
      location.reload();
  }
  function key(e: KeyboardEvent) {
    if (!active || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    const machine = current().machine;
    if (machine?.readable) return; // the native dialog owns Esc and scrolling
    e.stopImmediatePropagation();
    e.preventDefault();
    if (e.repeat) return;
    if (e.key === "Escape") dismiss();
    if (e.code === "Space") machine?.skipPage();
  }
  function finish() {
    serial++;
    document.title = previousTitle;
    active = undefined;
    closing = false;
    delete world.dataset.reading;
    show(null);
  }
  window.addEventListener("popstate", sync);
  window.addEventListener("keydown", key, true);
  return {
    open,
    get active() {
      return !!active;
    },
    afterFrame() {
      if (active && !current().machine?.reading) {
        finish();
        canvas.focus({ preventScroll: true });
      }
    },
    dispose() {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("keydown", key, true);
      if (active) finish();
    },
  };
}
